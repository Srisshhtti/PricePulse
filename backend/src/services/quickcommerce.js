const axios = require("axios");

const API_URL = "https://api.quickcommerceapi.com/v1/groupsearch";

async function searchQuickCommerce({ query, lat, lon, platforms }) {
  const apiKey = process.env.QUICKCOMMERCE_API_KEY;

  if (!apiKey) {
    throw new Error("QUICKCOMMERCE_API_KEY is not configured");
  }

  const response = await axios.get(API_URL, {
    headers: { "X-API-Key": apiKey },
    params: {
      q: query,
      lat,
      lon,
      platforms: platforms.join(","),
    },
    timeout: 30000,
  });

  const payload = response.data?.data || response.data;
  const rawResults = payload?.results || {};
  const products = [];

  for (const [retailer, items] of Object.entries(rawResults)) {
    if (!Array.isArray(items)) continue;

    for (const item of items) {
      products.push({
        retailer,
        id: item.id || null,
        name: item.name || "",
        brand: item.brand || null,
        mrp: item.mrp ?? null,
        offerPrice: item.offer_price ?? null,
        currency: item.currency || "INR",
        available: item.available ?? false,
        quantity: item.quantity ?? null,
        image: item.images?.[0] || null,
        images: item.images || [],
        productUrl: item.deeplink || null,
        rating: item.rating ?? null,
        ratingCount: item.rating_count ?? null,
        inventory: item.inventory ?? null,
        delivery: item.platform?.sla ?? null,
        retailerOpen: item.platform?.open ?? null,
      });
    }
  }

  return {
    query,
    products,
    totalResults: products.length,
    retailers: payload?.platforms || [],
    failedRetailers: payload?.failed_platforms || [],
    creditsRemaining: response.data?.credits_remaining ?? payload?.credits_remaining ?? null,
    creditCost: payload?.credit_cost ?? null,
    requestId: response.data?.request_id ?? payload?.request_id ?? null,
    fetchedAt: new Date().toISOString(),
  };
}

module.exports = { searchQuickCommerce };
