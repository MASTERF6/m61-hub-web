const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CACHE_TTL_MS = 60_000;
const ROBLOX_TIMEOUT_MS = 8_000;
const MAX_ITEM_ID_LENGTH = 20;

function jsonResponse(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { ...corsHeaders, "Cache-Control": "no-store" },
  });
}

function getRobloxCatalogId(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      !(hostname === "roblox.com" || hostname.endsWith(".roblox.com"))
    ) return null;

    const match = url.pathname.match(/^\/catalog\/(\d{1,20})(?:\/|$)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

async function supabaseRequest(
  url: string,
  serviceKey: string,
  init: RequestInit = {},
) {
  return await fetch(url, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      ...(init.headers ?? {}),
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > 1024) {
    return jsonResponse({ ok: false, error: "Request too large" }, 413);
  }

  try {
    const body = await req.json();
    const itemId = typeof body?.itemId === "string" || typeof body?.itemId === "number"
      ? String(body.itemId)
      : "";

    if (
      itemId.length > MAX_ITEM_ID_LENGTH ||
      !/^\d{1,20}$/.test(itemId)
    ) {
      return jsonResponse({ ok: false, error: "Invalid Roblox item ID" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceKey) {
      console.error("Required Supabase server environment variables are missing.");
      return jsonResponse({ ok: false, error: "Stock service is temporarily unavailable" }, 503);
    }

    // Dynamic allowlist: only Catalog IDs linked to currently published products.
    // New products become eligible automatically when their status changes to published.
    const productsUrl = new URL(`${supabaseUrl}/rest/v1/products`);
    productsUrl.searchParams.set("select", "item_url");
    productsUrl.searchParams.set("status", "eq.published");
    productsUrl.searchParams.set("limit", "1000");

    const productsResponse = await supabaseRequest(productsUrl.toString(), serviceKey);
    if (!productsResponse.ok) {
      console.error("Published product lookup failed:", productsResponse.status);
      return jsonResponse({ ok: false, error: "Unable to verify this product" }, 503);
    }

    const products = await productsResponse.json();
    const isAllowed = Array.isArray(products) && products.some(
      (product) => getRobloxCatalogId(product?.item_url) === itemId,
    );

    if (!isAllowed) {
      return jsonResponse({ ok: false, error: "This item is not an active published product" }, 403);
    }

    // Reuse the latest public stock record for up to one minute.
    const historyUrl = new URL(`${supabaseUrl}/rest/v1/roblox_stock_history`);
    historyUrl.searchParams.set(
      "select",
      "item_id,total_quantity,remaining_quantity,is_off_sale,checked_at",
    );
    historyUrl.searchParams.set("item_id", `eq.${itemId}`);
    historyUrl.searchParams.set("order", "checked_at.desc");
    historyUrl.searchParams.set("limit", "1");

    const cachedResponse = await supabaseRequest(historyUrl.toString(), serviceKey);
    if (cachedResponse.ok) {
      const cachedRows = await cachedResponse.json();
      const cached = Array.isArray(cachedRows) ? cachedRows[0] : null;
      const cachedAt = cached?.checked_at ? Date.parse(cached.checked_at) : NaN;

      if (
        cached &&
        Number.isFinite(cachedAt) &&
        Date.now() - cachedAt >= 0 &&
        Date.now() - cachedAt < CACHE_TTL_MS
      ) {
        return jsonResponse({
          ok: true,
          itemId,
          total: cached.total_quantity,
          remaining: cached.remaining_quantity,
          isOffSale: cached.is_off_sale,
          checkedAt: cached.checked_at,
          cached: true,
        });
      }
    } else {
      console.error("Stock cache lookup failed:", cachedResponse.status);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ROBLOX_TIMEOUT_MS);

    let upstream: Response;
    try {
      upstream = await fetch(
        `https://catalog.roblox.com/v1/catalog/items/${itemId}/details?itemType=Asset`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            "User-Agent": "M61Hub-StockMonitor/1.0",
          },
          signal: controller.signal,
        },
      );
    } finally {
      clearTimeout(timeout);
    }

    if (!upstream.ok) {
      return jsonResponse({
        ok: false,
        error: upstream.status === 429
          ? "Roblox rate limit"
          : "Roblox stock service returned an error",
      }, upstream.status === 429 ? 429 : 502);
    }

    const item = await upstream.json();
    const totalValue = item?.totalQuantity;
    const remainingValue = item?.unitsAvailableForConsumption;

    const total = Number(totalValue);
    const remaining = Number(remainingValue);

    if (
      totalValue === null || totalValue === undefined ||
      remainingValue === null || remainingValue === undefined ||
      !Number.isSafeInteger(total) || total < 0 ||
      !Number.isSafeInteger(remaining) || remaining < 0
    ) {
      return jsonResponse({ ok: false, error: "Roblox returned invalid stock data" }, 502);
    }

    const isOffSale = item?.isOffSale === true;
    const checkedAt = new Date().toISOString();
    const checkedMinute = new Date(
      Math.floor(Date.now() / 60000) * 60000,
    ).toISOString();

    const saveResponse = await supabaseRequest(
      `${supabaseUrl}/rest/v1/roblox_stock_history?on_conflict=item_id,checked_minute`,
      serviceKey,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Prefer": "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          item_id: itemId,
          total_quantity: total,
          remaining_quantity: remaining,
          is_off_sale: isOffSale,
          checked_at: checkedAt,
          checked_minute: checkedMinute,
        }),
      },
    );

    if (!saveResponse.ok) {
      console.error("Stock history save failed:", saveResponse.status, await saveResponse.text());
    }

    return jsonResponse({ ok: true, itemId, total, remaining, isOffSale, checkedAt });
  } catch (error) {
    console.error("roblox-stock error:", error);
    const message = error instanceof Error && error.name === "AbortError"
      ? "Roblox stock request timed out"
      : "Unable to retrieve Roblox stock";
    return jsonResponse({ ok: false, error: message }, 502);
  }
});
