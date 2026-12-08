require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { chromium } = require("playwright");
const supabase = require("./src/config/supabase");
const { scrapeProduct } = require("./src/scraper/scraper");
const { withRetry } = require("./src/scraper/retry");
const { validateObservation } = require("./src/scraper/validator");
const { searchQuickCommerce } = require("./src/services/quickcommerce");

const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const STORE_URL = (process.env.STORE_URL || "https://books.toscrape.com").replace(/\/$/, "");

app.get("/", (req, res) => {
  res.json({ message: "PricePulse API is running" });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});


// QUICKCOMMERCE MULTI-RETAILER PRODUCT SEARCH
app.get("/api/compare/search", async (req, res) => {
  const query = String(req.query.q || "").trim();

  if (!query) {
    return res.status(400).json({
      error: "Search query is required",
    });
  }

  if (query.length > 150) {
    return res.status(400).json({
      error: "Search query is too long",
    });
  }

  const lat = Number(
    req.query.lat || process.env.QC_DEFAULT_LAT
  );

  const lon = Number(
    req.query.lon || process.env.QC_DEFAULT_LON
  );

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return res.status(400).json({
      error: "Valid latitude and longitude are required",
    });
  }

  const allowedPlatforms = ["Amazon", "Flipkart"];

  const requestedPlatforms = String(
    req.query.platforms || "Amazon,Flipkart"
  )
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  const platforms = [
    ...new Set(requestedPlatforms.filter(
      (item) => allowedPlatforms.includes(item)
    )),
  ];

  if (!platforms.length) {
    return res.status(400).json({
      error: "Select Amazon or Flipkart",
    });
  }

  try {
    const result = await searchQuickCommerce({
      query,
      lat,
      lon,
      platforms,
    });

    res.json(result);
  } catch (err) {
    console.error(
      "QuickCommerce search error:",
      err.response?.data || err.message
    );

    const status = err.response?.status === 401 ||
      err.response?.status === 403
      ? 502
      : 500;

    res.status(status).json({
      error: "QuickCommerce search failed",
      details: err.response?.data?.message ||
        err.message,
    });
  }
});



// ELECTRONICS WATCHLIST — separate from the preserved Books to Scrape demo.
app.get("/api/electronics/watchlist", async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from("electronics_watchlist")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/electronics/watchlist", async (req, res) => {
  try {
    const {
      retailer, retailer_product_id, product_name, brand, offer_price, mrp,
      currency = "INR", available = false, product_url, image_url, search_query,
    } = req.body || {};

    if (!["Amazon", "Flipkart"].includes(retailer) ||
        !String(retailer_product_id || "").trim() ||
        !String(product_name || "").trim()) {
      return res.status(400).json({ error: "Retailer, retailer product ID and product name are required." });
    }

    const numericPrice = offer_price == null || offer_price === "" ? null : Number(offer_price);
    if (numericPrice !== null && (!Number.isFinite(numericPrice) || numericPrice < 0)) {
      return res.status(400).json({ error: "Invalid offer price." });
    }

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("electronics_watchlist")
      .upsert({
        retailer,
        retailer_product_id: String(retailer_product_id),
        product_name: String(product_name).trim(),
        brand: brand || null,
        current_price: numericPrice,
        mrp: mrp == null ? null : Number(mrp),
        currency,
        available: Boolean(available),
        product_url: product_url || null,
        image_url: image_url || null,
        search_query: search_query || null,
        last_observed_at: now,
        updated_at: now,
      }, { onConflict: "retailer,retailer_product_id" })
      .select()
      .single();

    if (error) throw error;

    if (numericPrice !== null) {
      const { error: historyError } = await supabase
        .from("electronics_price_history")
        .insert({ watchlist_id: data.id, price: numericPrice, available: Boolean(available), observed_at: now });
      if (historyError) throw historyError;
    }

    res.json(data);
  } catch (err) {
    console.error("Electronics watchlist save error:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/electronics/watchlist/:id/history", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid watchlist ID." });
  try {
    const { data, error } = await supabase
      .from("electronics_price_history")
      .select("id, price, available, observed_at")
      .eq("watchlist_id", id)
      .order("observed_at", { ascending: true });
    if (error) throw error;
    res.json(data || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/electronics/watchlist/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid watchlist ID." });
  try {
    const { error } = await supabase.from("electronics_watchlist").delete().eq("id", id);
    if (error) throw error;
    res.json({ message: "Electronics offer removed from watchlist." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// SEARCH PRODUCTS
app.get("/api/products/search", async (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();

  if (!q) return res.json([]);

  let browser;

  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    const products = [];
    const seen = new Set();

    // Search all 50 catalogue pages.
    for (let pageNo = 1; pageNo <= 50; pageNo++) {
      const catalogueUrl = pageNo === 1
        ? `${STORE_URL}/`
        : `${STORE_URL}/catalogue/page-${pageNo}.html`;

      await page.goto(catalogueUrl, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      const pageProducts = await page.locator("article.product_pod").evaluateAll(
        (cards) => cards.map((card) => {
          const link = card.querySelector("h3 a");
          if (!link) return null;

          return {
            name: link.getAttribute("title") || link.innerText.trim(),
            url: new URL(link.getAttribute("href"), location.href).href,
          };
        }).filter(Boolean)
      );

      for (const product of pageProducts) {
        const match = product.url.match(/_(\d+)\/index\.html$/);
        if (!match) continue;

        const id = Number(match[1]);

        if (seen.has(id)) continue;
        seen.add(id);

        if (product.name.toLowerCase().includes(q)) {
          products.push({
            id,
            name: product.name,
            url: product.url,
          });
        }
      }

      if (products.length >= 20) break;
    }

    res.json(products.slice(0, 20));

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Product search failed" });

  } finally {
    if (browser) await browser.close();
  }
});


// PRODUCT DETAILS / OPTIONS
app.get("/api/products/:id", async (req, res) => {
  const id = Number(req.params.id);
  let browser;

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid product ID" });
  }

  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    let productUrl = null;

    // Find the product URL using its numeric catalogue ID.
    for (let pageNo = 1; pageNo <= 50; pageNo++) {
      const catalogueUrl = pageNo === 1
        ? `${STORE_URL}/`
        : `${STORE_URL}/catalogue/page-${pageNo}.html`;

      await page.goto(catalogueUrl, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });

      const matchingLink = page.locator(
        `article.product_pod h3 a[href*="_${id}/index.html"]`
      ).first();

      if (await matchingLink.count()) {
        const href = await matchingLink.getAttribute("href");
        productUrl = new URL(href, catalogueUrl).href;
        break;
      }
    }

    if (!productUrl) {
      return res.status(404).json({ error: "Product not found" });
    }

    await page.goto(productUrl, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    const data = await page.evaluate(() => ({
      name: document.querySelector("h1")?.innerText.trim() || "",
      price: document.querySelector("p.price_color")?.innerText.trim() || "",
      availability:
        document.querySelector(".product_main .availability")?.innerText.trim() || "",
    }));

    if (!data.name || !data.price) {
      return res.status(404).json({ error: "Product details unavailable" });
    }

    res.json({
      id,
      name: data.name,
      price: data.price,
      availability: data.availability,
      options: [
        {
          id: "default",
          label: "Default",
        },
      ],
      url: productUrl,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load product" });

  } finally {
    if (browser) await browser.close();
  }
});


// TRACK PRODUCT
app.post("/api/tracked", async (req, res) => {
  try {
    const {
      store_product_id,
      product_name,
      product_url,
      selected_option,
      selected_option_id,
    } = req.body;

    if (
      !store_product_id ||
      !product_name ||
      !product_url ||
      !selected_option ||
      !selected_option_id
    ) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const { data, error } = await supabase
      .from("tracked_products")
      .insert({
        store_product_id,
        product_name,
        product_url,
        selected_option,
        selected_option_id,
        active: true,
        tracking_enabled: true,
      })
      .select()
      .single();

    if (error) throw error;

    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// GET TRACKED PRODUCTS
app.get("/api/tracked", async (req, res) => {
  const { data, error } = await supabase
    .from("tracked_products")
    .select("*")
    .eq("active", true)
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  res.json(data);
});

// GET ARCHIVED PRODUCTS
app.get("/api/tracked/archived", async (req, res) => {
  const { data, error } = await supabase
    .from("tracked_products")
    .select("*")
    .eq("active", false)
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  res.json(data);
});


// DASHBOARD STATISTICS
app.get("/api/dashboard/stats", async (req, res) => {
  try {
    const [success, failed] = await Promise.all([
      supabase
        .from("scrape_attempts")
        .select("id", { count: "exact", head: true })
        .eq("outcome", "success"),

      supabase
        .from("scrape_attempts")
        .select("id", { count: "exact", head: true })
        .eq("outcome", "failed"),
    ]);

    if (success.error) throw success.error;
    if (failed.error) throw failed.error;

    res.json({
      successfulScrapes: success.count || 0,
      failedScrapes: failed.count || 0,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});



// VALIDATE TRACKED PRODUCT ID
function getTrackedId(req, res) {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid product ID" });
    return null;
  }

  return id;
}

// COMMON PRODUCT UPDATE HANDLER
async function updateTrackedProduct(id, updates, filters = {}) {
  let query = supabase
    .from("tracked_products")
    .update(updates)
    .eq("id", id);

  for (const [key, value] of Object.entries(filters)) {
    query = query.eq(key, value);
  }

  return await query.select().maybeSingle();
}

// ARCHIVE PRODUCT
app.post("/api/tracked/:id/archive", async (req, res) => {
  const id = getTrackedId(req, res);
  if (!id) return;

  try {
    const { data, error } = await updateTrackedProduct(id, {
      active: false,
    });

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json({
      message: "Product archived successfully",
      product: data,
    });
  } catch (err) {
    console.error("Archive error:", err);
    res.status(500).json({ error: err.message });
  }
});

// RESTORE PRODUCT
app.post("/api/tracked/:id/restore", async (req, res) => {
  const id = getTrackedId(req, res);
  if (!id) return;

  try {
    const { data, error } = await updateTrackedProduct(id, {
      active: true,
    });

    if (error) {
      if (error.code === "23505") {
        return res.status(409).json({
          error: "An active copy of this product already exists.",
        });
      }
      throw error;
    }

    if (!data) {
      return res.status(404).json({ error: "Product not found" });
    }

    res.json({
      message: "Product restored successfully",
      product: data,
    });
  } catch (err) {
    console.error("Restore error:", err);
    res.status(500).json({ error: err.message });
  }
});

// STOP TRACKING
app.post("/api/tracked/:id/stop", async (req, res) => {
  const id = getTrackedId(req, res);
  if (!id) return;

  try {
    const { data, error } = await updateTrackedProduct(
      id,
      { tracking_enabled: false },
      { active: true }
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        error: "Active product not found",
      });
    }

    res.json({
      message: "Tracking stopped successfully",
      product: data,
    });
  } catch (err) {
    console.error("Stop tracking error:", err);
    res.status(500).json({ error: err.message });
  }
});

// RESUME TRACKING
app.post("/api/tracked/:id/resume", async (req, res) => {
  const id = getTrackedId(req, res);
  if (!id) return;

  try {
    const { data, error } = await updateTrackedProduct(
      id,
      { tracking_enabled: true },
      { active: true }
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({
        error: "Active product not found",
      });
    }

    res.json({
      message: "Tracking resumed successfully",
      product: data,
    });
  } catch (err) {
    console.error("Resume tracking error:", err);
    res.status(500).json({ error: err.message });
  }
});

// PERMANENT DELETE
app.delete("/api/tracked/:id", async (req, res) => {
  const id = getTrackedId(req, res);
  if (!id) return;

  try {
    // First verify that the product exists.
    const { data: existing, error: findError } = await supabase
      .from("tracked_products")
      .select("id")
      .eq("id", id)
      .maybeSingle();

    if (findError) throw findError;

    if (!existing) {
      return res.status(404).json({ error: "Product not found" });
    }

    // Delete dependent history first.
    const { error: historyError } = await supabase
      .from("price_history")
      .delete()
      .eq("tracked_product_id", id);

    if (historyError) throw historyError;

    // Delete associated scraping logs.
    const { error: logsError } = await supabase
      .from("scrape_attempts")
      .delete()
      .eq("tracked_product_id", id);

    if (logsError) throw logsError;

    // Finally delete the tracked product.
    const { error: productError } = await supabase
      .from("tracked_products")
      .delete()
      .eq("id", id);

    if (productError) throw productError;

    res.json({
      message: "Product and associated records permanently deleted",
      deletedId: id,
    });
  } catch (err) {
    console.error("Delete error:", err);
    res.status(500).json({ error: err.message });
  }
});


// SCRAPE ONE TRACKED PRODUCT
async function scrapeTrackedProduct(trackedId) {
  const { data: product, error } = await supabase
    .from("tracked_products")
    .select("*")
    .eq("id", trackedId)
    .single();

  if (error || !product) throw new Error("Tracked product not found");

  if (!product.active) {
  throw new Error("This product is archived. Restore it before scraping.");
}

if (!product.tracking_enabled) {
  throw new Error("Tracking is stopped. Resume tracking before scraping.");
}

  const result = await withRetry(
    () => scrapeProduct({
      productId: product.store_product_id,
      productUrl: product.product_url,
      optionId: product.selected_option_id,
      optionLabel: product.selected_option,
      headless: true,
    }),
    { maxAttempts: 3, delayMs: 1500 }
  );

  // Every physical attempt is logged. A failed intermediate attempt is "retried";
  // the final failed attempt is "failed". Failed rows never contain price/stock.
  for (let i = 0; i < result.attempts.length; i++) {
    const attempt = result.attempts[i];
    const outcome = attempt.success
      ? "success"
      : i < result.attempts.length - 1
        ? "retried"
        : "failed";

    await supabase.from("scrape_attempts").insert({
      tracked_product_id: trackedId,
      attempt_number: attempt.attempt,
      timestamp: attempt.timestamp || new Date().toISOString(),
      outcome,
      price: attempt.success ? attempt.price : null,
      stock: attempt.success ? attempt.stock : null,
      error_message: attempt.success ? null : attempt.error || "UNKNOWN_ERROR",
      http_status: attempt.httpStatus || null,
      duration_ms: attempt.durationMs || null,
    });
  }

  const final = result.result;
  const now = new Date().toISOString();

  const update = { last_scraped_at: now };
  if (result.success) {
    const validation = validateObservation(final);
    if (!validation.valid) {
      // Never write an unvalidated observation as current data.
      throw new Error(`INVALID_OBSERVATION:${validation.reason}`);
    }
    update.current_price = final.price;
    update.current_stock = final.stock;
    update.last_success_at = now;

    await supabase.from("price_history").insert({
      tracked_product_id: trackedId,
      price: final.price,
      stock: final.stock,
      timestamp: now,
    });
  }

  await supabase.from("tracked_products").update(update).eq("id", trackedId);
  return result;
}


app.post("/api/tracked/:id/scrape", async (req, res) => {
  const id = getTrackedId(req, res);
  if (!id) return;

  try {
    const result = await scrapeTrackedProduct(id);
    res.json(result);
  } catch (err) {
    console.error("Manual scrape error:", err);

    const status = err.message === "Tracked product not found"
      ? 404
      : 400;

    res.status(status).json({ error: err.message });
  }
});

// HISTORY
app.get("/api/tracked/:id/history", async (req, res) => {
  const { data, error } = await supabase
    .from("price_history")
    .select("*")
    .eq("tracked_product_id", Number(req.params.id))
    .order("timestamp", { ascending: true });

  if (error) return res.status(500).json({ error: error.message });

  res.json(data);
});

// LOGS
app.get("/api/tracked/:id/logs", async (req, res) => {
  const { data, error } = await supabase
    .from("scrape_attempts")
    .select("*")
    .eq("tracked_product_id", Number(req.params.id))
    .order("timestamp", { ascending: false })
    .limit(50);

  if (error) return res.status(500).json({ error: error.message });

  res.json(data);
});

// CSV EXPORT
app.get("/api/export.csv", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("scrape_attempts")
      .select(`
        tracked_product_id,
        attempt_number,
        timestamp,
        outcome,
        price,
        stock,
        tracked_products (
          store_product_id,
          product_name,
          selected_option
        )
      `)
      .order("timestamp", { ascending: true });

    if (error) throw error;

    const header =
      "product_id,product_name,selected_option,timestamp_utc,price,stock,outcome\n";

    const rows = data
      .map((r) => {
        const p = r.tracked_products;
        const escape = (v) =>
          `"${String(v ?? "").replace(/"/g, '""')}"`;

        return [
          p?.store_product_id,
          escape(p?.product_name),
          escape(p?.selected_option),
          r.timestamp,
          r.price ?? "",
          r.stock ?? "",
          r.outcome,
        ].join(",");
      })
      .join("\n");

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="scrape-history.csv"'
    );

    res.send(header + rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CRON: called by cron-job.org every 2 hours. Work is performed in-process so
// the Render instance does not need to make a second request to itself.
app.post("/api/cron/scrape", async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers["x-cron-secret"] !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { data: products, error } = await supabase
    .from("tracked_products")
    .select("id")
    .eq("active", true)
    .eq("tracking_enabled", true);

  if (error) return res.status(500).json({ error: error.message });

  const results = [];
  for (const product of products || []) {
    try {
      const result = await scrapeTrackedProduct(product.id);
      results.push({ id: product.id, status: result.success ? "completed" : "failed", attempts: result.attempts.length });
    } catch (err) {
      results.push({ id: product.id, status: "failed", error: err.message });
    }
  }

  res.json({ ran_at: new Date().toISOString(), results });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
