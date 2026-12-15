const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ ok: false, error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  try {
    const body = await req.json();
    const itemId = String(body?.itemId ?? "");
    if (!/^\d{1,20}$/.test(itemId)) return Response.json({ ok: false, error: "Invalid Roblox item ID" }, { status: 400, headers: corsHeaders });
    const upstream = await fetch(`https://catalog.roblox.com/v1/catalog/items/${itemId}/details?itemType=Asset`, {
      method: "GET", headers: { Accept: "application/json", "User-Agent": "M61Hub-StockMonitor/1.0" },
    });
    if (!upstream.ok) return Response.json({
      ok: false, error: upstream.status === 429 ? "Roblox rate limit" : `Roblox API returned HTTP ${upstream.status}`,
    }, { status: upstream.status === 429 ? 429 : 502, headers: corsHeaders });
    const item = await upstream.json();
    const totalValue = item?.totalQuantity;
    const remainingValue = item?.unitsAvailableForConsumption;
    const total = totalValue !== null && totalValue !== undefined && Number.isFinite(Number(totalValue))
      ? Number(totalValue) : null;
    const remaining = remainingValue !== null && remainingValue !== undefined && Number.isFinite(Number(remainingValue))
      ? Number(remainingValue) : null;
    const isOffSale = Boolean(item?.isOffSale);
    const checkedAt = new Date().toISOString();
    if (total !== null && remaining !== null) {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (supabaseUrl && serviceKey) {
        const checkedMinute = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
        const save = await fetch(`${supabaseUrl}/rest/v1/roblox_stock_history?on_conflict=item_id,checked_minute`, {
          method: "POST",
          headers: {
            "apikey": serviceKey, "Authorization": `Bearer ${serviceKey}`,
            "Content-Type": "application/json", "Prefer": "resolution=ignore-duplicates,return=minimal",
          },
          body: JSON.stringify({
            item_id: itemId, total_quantity: total, remaining_quantity: remaining,
            is_off_sale: isOffSale, checked_at: checkedAt, checked_minute: checkedMinute,
          }),
        });
        if (!save.ok) console.error("Stock history save failed:", save.status, await save.text());
      } else console.error("Stock history skipped: Supabase server environment variables are missing.");
    }
    return Response.json({ ok: true, itemId, total, remaining, isOffSale, checkedAt }, { headers: corsHeaders });
  } catch (error) {
    console.error("roblox-stock error:", error);
    return Response.json({ ok: false, error: "Unable to retrieve Roblox stock" }, { status: 500, headers: corsHeaders });
  }
});
