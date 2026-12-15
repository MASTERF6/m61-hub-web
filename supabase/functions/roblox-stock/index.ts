const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" }, {
      status: 405,
      headers: corsHeaders,
    });
  }

  try {
    const body = await req.json();
    const itemId = String(body?.itemId ?? "");

    if (!/^\d{1,20}$/.test(itemId)) {
      return Response.json({ ok: false, error: "Invalid Roblox item ID" }, {
        status: 400,
        headers: corsHeaders,
      });
    }

    const upstream = await fetch(
      `https://catalog.roblox.com/v1/catalog/items/${itemId}/details?itemType=Asset`,
      {
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": "M61Hub-StockMonitor/1.0" },
      },
    );

    if (!upstream.ok) {
      return Response.json({
        ok: false,
        error: upstream.status === 429
          ? "Roblox rate limit"
          : `Roblox API returned HTTP ${upstream.status}`,
      }, {
        status: upstream.status === 429 ? 429 : 502,
        headers: corsHeaders,
      });
    }

    const item = await upstream.json();
    const totalValue = item?.totalQuantity;
    const remainingValue = item?.unitsAvailableForConsumption;
    const total = Number.isFinite(Number(totalValue)) ? Number(totalValue) : null;
    const remaining = Number.isFinite(Number(remainingValue)) ? Number(remainingValue) : null;

    return Response.json({
      ok: true,
      itemId,
      total,
      remaining,
      isOffSale: Boolean(item?.isOffSale),
      checkedAt: new Date().toISOString(),
    }, { headers: corsHeaders });
  } catch (error) {
    console.error("roblox-stock error:", error);
    return Response.json({ ok: false, error: "Unable to retrieve Roblox stock" }, {
      status: 500,
      headers: corsHeaders,
    });
  }
});
