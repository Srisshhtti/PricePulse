# 30-minute submission checklist

## 0–5 min — Supabase
1. Open Supabase SQL Editor.
2. Run `database/schema.sql`.
3. Confirm tables: `tracked_products`, `price_history`, `scrape_attempts`.

## 5–10 min — Render
1. Push this repo to GitHub.
2. Render → New Web Service → repo → root directory `backend`.
3. Build: `npm ci && npx playwright install --with-deps chromium`.
4. Start: `npm start`.
5. Add `SUPABASE_URL`, `SUPABASE_KEY`, `CRON_SECRET`.
6. Copy the Render URL.
7. Test `<render-url>/api/health`.

## 10–15 min — Vercel
1. Vercel → New Project → same repo.
2. Root directory: `frontend`.
3. Build: `npm run build`.
4. Environment variable: `VITE_API_URL=<render-url>`.
5. Deploy.

## 15–20 min — Real data
1. Open the Vercel site.
2. Search for a product.
3. Select it and choose an option.
4. Track 2–3 different products/options.
5. Click **Scrape Now** on each. Confirm price/stock appears.
6. Reload the page and confirm history/logs persist.

## 20–23 min — Cron
cron-job.org:
- POST `<render-url>/api/cron/scrape`
- Header `x-cron-secret: <CRON_SECRET>`
- Every 2 hours

Run it once manually from cron-job.org now. Confirm the dashboard/logs show another attempt.

## 23–26 min — Export
Click **Export CSV** and verify rows include both successful and failed/retried attempts when available.

## 26–30 min — Headed recording
On your local machine:

```bash
cd backend
npm ci
npx playwright install chromium
npm run scrape:headed -- 2655 "64 GB" o1
```

Record 2–4 minutes showing:
1. Chrome opens visibly.
2. Cookie consent is handled.
3. Option is selected.
4. Price button is clicked.
5. If the mock store produces a slow/failing response, the first attempt fails and a later retry is visible in the terminal.
6. Successful price/stock is finally printed.

If the first run succeeds immediately, run it again; the mock store's deliberately intermittent behavior is what the recording should demonstrate.

## Before submission
- Rotate any Supabase key that was ever committed publicly.
- Do **not** commit `.env`; only `.env.example` files belong in GitHub.
- Submit Vercel URL, GitHub URL, recording link, and PDF resume.
