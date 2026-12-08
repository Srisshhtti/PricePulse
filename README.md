
# PricePulse

🚀 Live Demo: https://pricepulse-6i0.pages.dev

A multi-retailer price comparison and tracking platform for comparing product prices and availability across online stores.

**Compare product offers. Track prices. Monitor availability. Make informed buying decisions.**

PricePulse is a web-based price intelligence platform that helps users compare electronic product listings across multiple online retailers and maintain a personal watchlist of offers.

The platform integrates retailer search results through the QuickCommerce API and uses Supabase to store tracked products and their historical price observations.

---

## Key Features

- **Multi-Retailer Comparison:** Search for electronic products and retrieve listings from Amazon and Flipkart.
- **Offer Comparison:** View product prices, MRP, availability, retailer details, and product links.
- **Electronics Watchlist:** Save individual retailer offers for continued monitoring.
- **Price History Tracking:** Store multiple price observations for tracked offers.
- **Price Trend Visualization:** Explore historical price movements through interactive charts.
- **Availability Tracking:** Record product availability alongside price observations.
- **Persistent Storage:** Store watchlist entries and price history using Supabase.
- **On-Demand Search:** Trigger retailer searches only when the user explicitly requests a comparison.

> **Note:** Retailer search results may include different variants, storage configurations, or related listings. Product matches should be verified on the retailer's website before purchasing. Prices and availability may change.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, CSS |
| Backend | Node.js, Express.js |
| Database | Supabase, PostgreSQL |
| Product Search | QuickCommerce API |
| HTTP Client | Axios |
| Data Visualization | Recharts |
| Deployment | Render, Cloudflare Pages / Netlify |

---

## System Architecture

```text
                   User
                     |
                     v
            React + Vite Frontend
                     |
                     v
              Express Backend
                /         \
               /           \
              v             v
      QuickCommerce API   Supabase
              |             |
              v             v
       Amazon / Flipkart  PostgreSQL
                            |
                     ----------------
                     |              |
                  Watchlist     Price History
```

---

## Project Structure

```text
PricePulse/
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   └── services/
│   ├── server.js
│   └── package.json
│
├── frontend/
│   ├── src/
│   ├── public/
│   └── package.json
│
├── database/
│   └── electronics_schema.sql
│
├── render.yaml
├── README.md
└── .gitignore
```

*The structure above highlights the main application directories. Individual files may vary.*

---

## Getting Started

### Prerequisites

Make sure the following are installed or available:

- Node.js 20 or later
- npm
- A Supabase project
- QuickCommerce API credentials

### 1. Clone the Repository

```bash
git clone https://github.com/<YOUR_USERNAME>/pricepulse.git
cd pricepulse
```

### 2. Set Up the Database

1. Create a project in Supabase.
2. Open the Supabase SQL Editor.
3. Execute the SQL script located at:

   `database/electronics_schema.sql`

4. Copy your Supabase project URL and API key.

This initializes the database tables required for the electronics watchlist and price history.

### 3. Configure the Backend

Navigate to the backend directory:

```bash
cd backend
npm install
```

Create a `.env` file inside the `backend` directory.

Add the required environment variables using the exact names expected by the backend configuration:

- Server port
- Supabase project URL
- Supabase API key
- QuickCommerce API key
- Any additional API configuration required by the integration

Start the backend development server:

```bash
npm run dev
```

### 4. Configure the Frontend

Open a separate terminal and navigate to the frontend directory:

```bash
cd frontend
npm install
```

Create a `.env` file inside the `frontend` directory:

```env
VITE_API_URL=http://localhost:5000
```

Start the frontend:

```bash
npm run dev
```

Open the local URL displayed by Vite in your browser.

---

## Environment Configuration

Keep credentials in environment files and never commit actual secrets to GitHub.

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_KEY` | Backend Supabase API key |
| `VITE_API_URL` | Backend API base URL used by the frontend |
| QuickCommerce API key variable | Authentication for retailer search |
| `PORT` | Backend server port, if configurable |

Refer to the backend source code and deployment configuration for the exact environment variable names.

---

## Deployment

PricePulse can be deployed using separate hosting services for the frontend and backend.

### Backend — Render

- Runtime: Node.js
- Root directory: `backend`
- Install dependencies using the backend package configuration.
- Configure the production start command.
- Add the required Supabase and QuickCommerce environment variables in the Render dashboard.

### Frontend — Cloudflare Pages / Netlify

- Framework: Vite
- Root directory: `frontend`
- Build command: `npm run build`
- Build output directory: `dist`
- Set `VITE_API_URL` to the deployed backend URL.

Configure backend CORS settings to allow requests from the deployed frontend domain.

---

## Important Considerations

- Retailer listings are retrieved through the integrated product search API.
- Search results are not guaranteed to represent exact product variants.
- Price history observations are recorded when an offer is saved to the watchlist.
- Repeated observations allow the application to build historical price trends.
- Product availability and prices are subject to change.
- The application does not process purchases or guarantee retailer inventory.

---

## Future Improvements

- Integration with additional online retailers.
- Improved product and variant matching.
- Automated scheduled price checks.
- Price-drop notifications.
- Historical price analytics and insights.
- Advanced product filtering and sorting.

---

## License

This project is intended for educational and portfolio purposes. A separate license file can be added if the project is distributed under a specific open-source license.

---

**PricePulse — Making product price comparison more transparent, organized, and data-driven.**
