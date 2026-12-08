
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
  Bar,
} from "recharts";
import "./App.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000";
const RETAILERS = ["Amazon", "Flipkart"];
const INITIAL_VISIBLE_OFFERS = 6;

const money = (value) =>
  value == null || value === ""
    ? "—"
    : `₹${Number(value).toLocaleString("en-IN", {
        maximumFractionDigits: 2,
      })}`;

const dateLabel = (value) =>
  value ? new Date(value).toLocaleDateString() : "";

function App() {
  const [query, setQuery] = useState("");
  const [retailers, setRetailers] = useState(RETAILERS);
  const [results, setResults] = useState(null);
  const [watchlist, setWatchlist] = useState([]);
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  const [watchlistError, setWatchlistError] = useState("");
  const [history, setHistory] = useState({});
  const [expanded, setExpanded] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showAllOffers, setShowAllOffers] = useState(false);

  const resultsRef = useRef(null);

  const loadWatchlist = async () => {
    setWatchlistError("");

    try {
      const response = await axios.get(`${API}/api/electronics/watchlist`);
      setWatchlist(Array.isArray(response.data) ? response.data : []);
    } catch (e) {
      const status = e.response?.status;
      const detail = e.response?.data?.error;

      if (status === 404) {
        setWatchlistError(
          "The running backend does not have the electronics watchlist API. Start the updated PricePulse backend."
        );
      } else if (
        detail &&
        /does not exist|relation .* not found|could not find the table/i.test(
          detail
        )
      ) {
        setWatchlistError(
          "Electronics watchlist tables are missing in Supabase. Run backend/database/electronics_schema.sql in the Supabase SQL Editor."
        );
      } else if (detail) {
        setWatchlistError(`Watchlist could not load: ${detail}`);
      } else {
        setWatchlistError(
          `Cannot reach the PricePulse backend at ${API}. Check that the backend is running and VITE_API_URL is correct.`
        );
      }
    } finally {
      setWatchlistLoading(false);
    }
  };

  useEffect(() => {
    loadWatchlist();
  }, []);

  useEffect(() => {
    if (results && resultsRef.current) {
      resultsRef.current.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [results]);

  const compare = async (event) => {
    event?.preventDefault();

    const searchQuery = query.trim();

    if (!searchQuery) {
      setError("Enter an electronics product to compare.");
      return;
    }

    if (!retailers.length) {
      setError("Select at least one retailer.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");
    setResults(null);
    setShowAllOffers(false);

    try {
      const response = await axios.get(`${API}/api/compare/search`, {
        params: {
          q: searchQuery,
          platforms: retailers.join(","),
        },
      });

      const data = response.data;
      setResults(data);

      if (!data.products?.length) {
        setMessage(
          "No offers were returned. Try a more specific product name or model."
        );
      }
    } catch (e) {
      setError(
        e.response?.data?.error ||
          e.response?.data?.details ||
          "Comparison search failed. Check the backend and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const addOffer = async (offer) => {
    const key = `${offer.retailer}-${offer.id}`;

    setSavingId(key);
    setError("");
    setMessage("");

    try {
      await axios.post(`${API}/api/electronics/watchlist`, {
        retailer: offer.retailer,
        retailer_product_id: String(offer.id || ""),
        product_name: offer.name,
        brand: offer.brand,
        offer_price: offer.offerPrice,
        mrp: offer.mrp,
        currency: offer.currency || "INR",
        available: offer.available,
        product_url: offer.productUrl,
        image_url: offer.image,
        search_query: results?.query || query.trim(),
      });

      setMessage("Offer added to your electronics watchlist.");
      setHistory({});
      await loadWatchlist();
    } catch (e) {
      setError(
        e.response?.data?.error || "Could not save this offer to your watchlist."
      );
    } finally {
      setSavingId(null);
    }
  };

  const toggleHistory = async (id) => {
    if (expanded === id) {
      setExpanded(null);
      return;
    }

    setExpanded(id);

    if (history[id]) return;

    try {
      const response = await axios.get(
        `${API}/api/electronics/watchlist/${id}/history`
      );

      setHistory((current) => ({
        ...current,
        [id]: Array.isArray(response.data) ? response.data : [],
      }));
    } catch {
      setError("Could not load price history.");
    }
  };

  const removeOffer = async (id) => {
    if (
      !window.confirm(
        "Remove this offer from your watchlist? Its saved price history will also be deleted."
      )
    ) {
      return;
    }

    try {
      await axios.delete(`${API}/api/electronics/watchlist/${id}`);

      setWatchlist((current) => current.filter((item) => item.id !== id));

      setHistory((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });

      if (expanded === id) setExpanded(null);

      setMessage("Offer removed from your watchlist.");
    } catch (e) {
      setError(e.response?.data?.error || "Could not remove this offer.");
    }
  };

  const products = results?.products || [];

  const bestPrice = useMemo(() => {
    const priced = products.filter(
      (product) =>
        product.available &&
        product.offerPrice != null &&
        Number.isFinite(Number(product.offerPrice))
    );

    return priced.length
      ? Math.min(...priced.map((product) => Number(product.offerPrice)))
      : null;
  }, [products]);

  const retailerComparison = useMemo(() => {
    return retailers
      .map((retailer) => {
        const retailerOffers = products.filter(
          (product) =>
            product.retailer?.toLowerCase() === retailer.toLowerCase() &&
            product.available &&
            product.offerPrice != null &&
            Number.isFinite(Number(product.offerPrice))
        );

        if (!retailerOffers.length) return null;

        const lowest = retailerOffers.reduce((best, current) =>
          Number(current.offerPrice) < Number(best.offerPrice)
            ? current
            : best
        );

        return {
          retailer,
          price: Number(lowest.offerPrice),
          productName: lowest.name,
        };
      })
      .filter(Boolean);
  }, [products, retailers]);

  const visibleOffers = showAllOffers
    ? products
    : products.slice(0, INITIAL_VISIBLE_OFFERS);

  const handleRetailerChange = (retailer, checked) => {
    setRetailers((current) =>
      checked
        ? [...current, retailer]
        : current.filter((item) => item !== retailer)
    );
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark">P</span>
          <span>PricePulse</span>
        </a>

        <span className="topbar-caption">
          ELECTRONICS PRICE INTELLIGENCE
        </span>

        <a className="nav-watchlist" href="#watchlist">
          My watchlist <b>{watchlist.length}</b>
        </a>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">COMPARE SMARTER. BUY BETTER.</span>

            <h1>
              Every store.
              <br />
              <em>One clear price.</em>
            </h1>

            <p>
              Compare electronics offers across retailers, save the listings
              you care about, and track price changes over time.
            </p>

            <a className="hero-cta" href="#compare">
              Start comparing <span>↓</span>
            </a>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-a" />
            <div className="orbit orbit-b" />

            <div className="device device-phone">
              <div className="device-screen">
                <span>GALAXY</span>
                <b>S25</b>
                <i>256 GB</i>
              </div>
            </div>

            <div className="price-float">
              <small>EXAMPLE BEST OFFER</small>
              <strong>₹61,745</strong>
              <span>Illustrative price display</span>
            </div>
          </div>
        </section>

        <section className="section-intro" id="compare">
          <div>
            <span className="eyebrow">01 / DISCOVER</span>
            <h2>Find the best offer</h2>
            <p>
              Search an electronics model and compare listings returned by
              selected retailers.
            </p>
          </div>

          <span className="section-tag">LIVE SEARCH · ON DEMAND</span>
        </section>

        <section className="search-panel">
          <form onSubmit={compare}>
            <label className="search-label" htmlFor="product-query">
              What electronics are you looking for?
            </label>

            <div className="search-row">
              <input
                id="product-query"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="e.g. Samsung Galaxy S25 256GB"
              />

              <button type="submit" disabled={loading}>
                {loading ? "Searching…" : "Compare offers"}
              </button>
            </div>
          </form>

          <div className="filter-row">
            <span>Retailers</span>

            {RETAILERS.map((retailer) => (
              <label key={retailer} className="check-label">
                <input
                  type="checkbox"
                  checked={retailers.includes(retailer)}
                  onChange={(event) =>
                    handleRetailerChange(retailer, event.target.checked)
                  }
                />
                {retailer}
              </label>
            ))}

            <span className="credit-note">
              Search runs only when you click Compare offers.
            </span>
          </div>
        </section>

        {error && <div className="notice error">{error}</div>}
        {message && <div className="notice success">{message}</div>}

        {loading && (
          <div className="loading-state">
            <span className="spinner" />
            Contacting selected retailers…
          </div>
        )}

        {results && (
          <section className="results-section" ref={resultsRef}>
            <div className="results-top">
              <div>
                <span className="eyebrow">SEARCH RESULTS</span>
                <h2>Offers for “{results.query}”</h2>
                <p>
                  {results.totalResults ?? products.length} listings returned
                  {" · "}
                  {results.retailers?.join(", ") || "Retailer results"}
                </p>
              </div>

              {bestPrice != null && (
                <div className="best-price">
                  <small>LOWEST AVAILABLE LISTING</small>
                  <strong>{money(bestPrice)}</strong>
                </div>
              )}
            </div>

            {retailerComparison.length > 0 && (
              <div className="comparison-panel">
                <div className="comparison-heading">
                  <div>
                    <h3>Retailer price comparison</h3>
                    <p>
                      Lowest available listing returned by each selected
                      retailer
                    </p>
                  </div>
                  <span className="comparison-tag">LIVE SEARCH RESULTS</span>
                </div>

                <div className="comparison-chart">
                  <ResponsiveContainer width="100%" height={230}>
                    <BarChart
                      data={retailerComparison}
                      margin={{ top: 12, right: 18, left: 8, bottom: 8 }}
                    >
                      <CartesianGrid
                        stroke="#29364c"
                        strokeDasharray="3 3"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="retailer"
                        stroke="#8996ad"
                        tick={{ fill: "#b9c2d3", fontSize: 12 }}
                      />
                      <YAxis
                        stroke="#8996ad"
                        tick={{ fill: "#8996ad", fontSize: 10 }}
                        tickFormatter={(value) =>
                          `₹${Number(value).toLocaleString("en-IN")}`
                        }
                        width={85}
                      />
                      <Tooltip
                        formatter={(value) => money(value)}
                        labelStyle={{ color: "#111827" }}
                      />
                      <Bar
                        dataKey="price"
                        name="Lowest listed price"
                        fill="#a995ff"
                        radius={[7, 7, 0, 0]}
                        maxBarSize={90}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="comparison-values">
                  {retailerComparison.map((item) => (
                    <div className="comparison-value" key={item.retailer}>
                      <span>{item.retailer}</span>
                      <strong>{money(item.price)}</strong>
                      <small title={item.productName}>
                        {item.productName}
                      </small>
                    </div>
                  ))}
                </div>

                <p className="chart-disclaimer">
                  This chart compares the lowest available listing returned
                  for each retailer. Listings may differ in model, storage,
                  seller or condition, so verify the exact product before
                  purchasing.
                </p>
              </div>
            )}

            {results.failedRetailers?.length > 0 && (
              <p className="warning-text">
                No response from: {results.failedRetailers.join(", ")}
              </p>
            )}

            {products.length > 0 ? (
              <>
                <div className="offers-heading">
                  <h3>Retailer listings</h3>
                  <span>{products.length} offers found</span>
                </div>

                <div className="offer-grid">
                  {visibleOffers.map((offer, index) => {
                    const key = `${offer.retailer}-${offer.id || index}`;
                    const isBest =
                      offer.available &&
                      offer.offerPrice != null &&
                      bestPrice != null &&
                      Number(offer.offerPrice) === bestPrice;

                    return (
                      <article
                        className={`offer-card ${
                          isBest ? "best-offer" : ""
                        }`}
                        key={key}
                      >
                        <div className="offer-card-head">
                          <span className="retailer-pill">
                            {offer.retailer}
                          </span>
                          {isBest && (
                            <span className="best-pill">Lowest listed</span>
                          )}
                        </div>

                        <div className="offer-image">
                          {offer.image ? (
                            <img
                              src={offer.image}
                              alt={offer.name || "Product"}
                              loading="lazy"
                            />
                          ) : (
                            <span>NO IMAGE</span>
                          )}
                        </div>

                        <h3>{offer.name || "Unnamed listing"}</h3>

                        {offer.brand && (
                          <p className="muted">{offer.brand}</p>
                        )}

                        <div className="offer-price">
                          {money(offer.offerPrice)}
                        </div>

                        {offer.mrp != null && (
                          <p className="mrp">MRP {money(offer.mrp)}</p>
                        )}

                        <span
                          className={`availability ${
                            offer.available ? "yes" : "no"
                          }`}
                        >
                          {offer.available
                            ? "Available"
                            : "Unavailable / not confirmed"}
                        </span>

                        {offer.delivery && (
                          <p className="muted">
                            Delivery estimate: {offer.delivery}
                          </p>
                        )}

                        <div className="offer-actions">
                          <button
                            className="save-button"
                            onClick={() => addOffer(offer)}
                            disabled={savingId === key}
                          >
                            {savingId === key
                              ? "Saving…"
                              : "＋ Track this offer"}
                          </button>

                          {offer.productUrl && (
                            <a
                              href={offer.productUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View retailer ↗
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {products.length > INITIAL_VISIBLE_OFFERS && (
                  <button
                    className="show-offers-button"
                    onClick={() => setShowAllOffers((current) => !current)}
                  >
                    {showAllOffers
                      ? "Show fewer offers ↑"
                      : `Show all ${products.length} offers ↓`}
                  </button>
                )}
              </>
            ) : (
              <div className="empty-results">
                <h3>No retailer offers found</h3>
                <p>
                  Try another product name or a more specific model number.
                </p>
              </div>
            )}

            <p className="disclaimer">
              Retailer search results are listings, not guaranteed exact
              product matches. Confirm model, storage, seller and condition
              on the retailer page before buying. Prices and availability can
              change.
            </p>
          </section>
        )}

        <section className="section-intro watchlist-intro" id="watchlist">
          <div>
            <span className="eyebrow">02 / MONITOR</span>
            <h2>Your electronics watchlist</h2>
            <p>
              Saved retailer offers. Save the same offer again after a new
              search to record another price observation.
            </p>
          </div>

          <span className="watch-count">
            {watchlist.length} saved offers
          </span>
        </section>

        {watchlistError && (
          <div className="notice error">{watchlistError}</div>
        )}

        {watchlistLoading ? (
          <div className="empty-watchlist">
            <div className="empty-symbol">⌁</div>
            <h3>Loading your watchlist</h3>
            <p>Connecting to your saved electronics offers…</p>
          </div>
        ) : watchlist.length === 0 ? (
          <div className="empty-watchlist">
            <div className="empty-symbol">⌁</div>
            <h3>Your watchlist is empty</h3>
            <p>
              Search for an electronic product and choose “Track this offer”
              to save a retailer listing.
            </p>
          </div>
        ) : (
          <div className="watchlist-grid">
            {watchlist.map((item) => (
              <article className="watch-card" key={item.id}>
                <div className="watch-card-top">
                  <span className="retailer-pill">{item.retailer}</span>

                  <button
                    className="remove-button"
                    onClick={() => removeOffer(item.id)}
                    aria-label="Remove offer"
                  >
                    ×
                  </button>
                </div>

                {item.image_url && (
                  <img
                    className="watch-image"
                    src={item.image_url}
                    alt={item.product_name}
                    loading="lazy"
                  />
                )}

                <h3>{item.product_name}</h3>

                <p className="muted">
                  {item.brand || item.search_query || "Electronics offer"}
                </p>

                <div className="watch-price">
                  {money(item.current_price)}
                </div>

                <span
                  className={`availability ${
                    item.available ? "yes" : "no"
                  }`}
                >
                  {item.available
                    ? "Available at last check"
                    : "Availability not confirmed"}
                </span>

                <p className="last-observed">
                  Last observed:{" "}
                  {item.last_observed_at
                    ? new Date(item.last_observed_at).toLocaleString()
                    : "Not recorded"}
                </p>

                <div className="watch-actions">
                  <button onClick={() => toggleHistory(item.id)}>
                    {expanded === item.id
                      ? "Hide price history"
                      : "View price history"}
                  </button>

                  {item.product_url && (
                    <a
                      href={item.product_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open listing ↗
                    </a>
                  )}
                </div>

                {expanded === item.id && (
                  <div className="history-chart">
                    {(history[item.id] || []).length > 1 ? (
                      <ResponsiveContainer width="100%" height={190}>
                        <LineChart data={history[item.id]}>
                          <CartesianGrid
                            stroke="#26344a"
                            strokeDasharray="3 3"
                          />
                          <XAxis
                            dataKey="observed_at"
                            tickFormatter={dateLabel}
                            stroke="#8492aa"
                          />
                          <YAxis
                            stroke="#8492aa"
                            domain={["auto", "auto"]}
                          />
                          <Tooltip
                            formatter={(value) => money(value)}
                            labelFormatter={(value) =>
                              new Date(value).toLocaleString()
                            }
                          />
                          <Line
                            type="monotone"
                            dataKey="price"
                            stroke="#a995ff"
                            strokeWidth={2}
                            dot={false}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <p className="muted">
                        Only the initial observation is saved. Run another
                        comparison and save this same retailer offer again
                        to record another observation.
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        <section className="how-section">
          <span className="eyebrow">HOW PRICEPULSE WORKS</span>

          <div className="how-grid">
            <div>
              <b>01</b>
              <h3>Search</h3>
              <p>Search electronics across selected retailers on demand.</p>
            </div>

            <div>
              <b>02</b>
              <h3>Compare</h3>
              <p>Review listings, prices and retailer links side by side.</p>
            </div>

            <div>
              <b>03</b>
              <h3>Save</h3>
              <p>Add a specific retailer offer to your watchlist.</p>
            </div>

            <div>
              <b>04</b>
              <h3>Monitor</h3>
              <p>
                Save the same offer after another search to build its price
                history.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <strong>PricePulse</strong>
        <span>
          Electronics price intelligence · Prices are indicative and may
          change at retailer checkout.
        </span>
      </footer>
    </div>
  );
}

export default App;
