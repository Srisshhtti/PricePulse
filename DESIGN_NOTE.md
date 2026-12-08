# Design Note — INE Price Tracker

## Reliability strategy

The mock store is intentionally asynchronous and occasionally unreliable, so I chose Playwright rather than HTTP-only parsing. HTTP parsing would be simpler, but the important price action is browser-driven: the selected option must be clicked and the live price is revealed after the page's JavaScript completes.

Each scrape is treated as an observation pipeline:

1. Open the product page with a bounded navigation timeout.
2. Wait briefly for hydration/network activity without making `networkidle` the only success condition.
3. Dismiss the cookie overlay.
4. Select the exact tracked option.
5. Wait for the price button to become visible and enabled.
6. Click it and poll the DOM for valid price and stock values.
7. Reject missing, zero/invalid-price, or non-integer/negative-stock observations.
8. Retry up to three times with increasing delays.
9. Write one log row for every physical attempt.
10. Write price history and update current values only after a validated successful observation.

## Failure semantics

- Attempt 1 fails and attempt 2 succeeds → attempt 1 is `retried`, attempt 2 is `success`.
- All three fail → attempts 1 and 2 are `retried`, attempt 3 is `failed`.
- Failed attempts always have `price = NULL` and `stock = NULL`.
- A failure never replaces the last known-good current price or stock.

## Scheduling

Render free instances may sleep, so an always-on Node timer is deliberately avoided. cron-job.org calls the authenticated `/api/cron/scrape` endpoint every two hours. The endpoint executes the scrape worker directly for every active tracked product.

## Trade-offs

Playwright is heavier than Cheerio/HTTP fetching, but it is justified by the mock store's JavaScript-driven interaction and intentionally delayed/failed responses. The implementation keeps the browser lifetime short and processes only the user's tracked options.

## What the first AI-assisted attempt got wrong

The first version used fixed waits and generic page-text extraction. It could proceed while the cookie overlay was still present or while the price button was disabled, and the retry logs used one timestamp for all attempts. Debugging the actual page showed the consent modal and delayed price control. The corrected version explicitly handles consent, waits for control readiness, polls for the rendered result, validates observations, and timestamps each physical attempt separately.
