
const { chromium } = require("playwright");

const DEFAULT_TIMEOUT = 35_000;

async function scrapeProduct({
  productId,
  productUrl,
  optionId,
  optionLabel,
  headless = true,
}) {
  const start = Date.now();
  let browser;

  try {
    browser = await chromium.launch({ headless });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });

    const page = await context.newPage();

    await page.goto(productUrl, {
      waitUntil: "domcontentloaded",
      timeout: DEFAULT_TIMEOUT,
    });

    // Wait until the product information is available.
    await page.locator("h1").waitFor({
      state: "visible",
      timeout: 10_000,
    });

    const priceText = await page
      .locator("p.price_color")
      .first()
      .innerText();

    const availabilityText = await page
      .locator(".product_main .availability")
      .first()
      .innerText();

    const price = parsePrice(priceText);
    const stock = parseStock(availabilityText);

    if (price === null) {
      throw new Error("PRICE_NOT_AVAILABLE");
    }

    if (stock === null) {
      throw new Error("STOCK_NOT_AVAILABLE");
    }

    return {
      success: true,
      productId,
      optionId,
      optionLabel,
      price,
      stock,
      error: null,
      durationMs: Date.now() - start,
    };

  } catch (error) {
    return {
      success: false,
      productId,
      optionId,
      optionLabel,
      price: null,
      stock: null,
      error: error.message || "UNKNOWN_ERROR",
      durationMs: Date.now() - start,
    };

  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

function parsePrice(text) {
  if (!text) return null;

  const match = text.match(/[£$€₹]\s?([\d,]+(?:\.\d{1,2})?)/);

  if (!match) return null;

  const value = Number(match[1].replace(/,/g, ""));

  return Number.isFinite(value) && value > 0
    ? value
    : null;
}

function parseStock(text) {
  if (!text) return null;

  if (/out\s+of\s+stock|unavailable/i.test(text)) {
    return 0;
  }

  const match = text.match(/\((\d+)\s+available\)/i)
    || text.match(/(\d+)\s+available/i);

  if (match) {
    const stock = Number(match[1]);

    return Number.isInteger(stock) && stock >= 0
      ? stock
      : null;
  }

  return null;
}

module.exports = { scrapeProduct };
