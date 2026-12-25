import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import TrendChart from "./TrendChart";
import "./App.css";

const API_URL = "https://openapiv1.coinstats.app/coins?";
const API_HEADERS = {
  "X-API-KEY": "e9IAGKqNYDBK8Oh0ex/wGv+888KeOgezyFe+0uRjGmM=",
};

function formatCompactCurrency(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(2)}K`;
  return `$${value.toFixed(2)}`;
}

function formatCompactNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function formatPrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value >= 1) {
    return value.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 5,
  });
}

function ChangePill({ value }) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return <span className="change-pill is-flat">—</span>;
  }
  const isPos = value >= 0;
  return (
    <span className={`change-pill ${isPos ? "is-pos" : "is-neg"}`}>
      {isPos ? "▲" : "▼"} {Math.abs(value).toFixed(2)}%
    </span>
  );
}

function App() {
  const [theme, setTheme] = useState("dark");
  const [search, setSearch] = useState("");
  const [currency, setCurrency] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState({ key: "rank", dir: "asc" });
  const [lastUpdated, setLastUpdated] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const chartRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#090d14" : "#f6f8fb");
  }, [theme]);

  const fetchCoins = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const res = await axios.get(API_URL, { headers: API_HEADERS });
      const list = Array.isArray(res?.data?.result) ? res.data.result : [];
      setCurrency(list);
      if (list.length > 0) {
        setSelectedId((prev) => prev || list[0].id);
      }
      setLastUpdated(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    } catch (err) {
      console.error(err);
      setError("Unable to load live market prices right now. Please try again.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCoins(false);
  }, [fetchCoins]);

  const stats = useMemo(() => {
    const totalMarketCap = currency.reduce((sum, c) => sum + (Number(c.marketCap) || 0), 0);
    const totalVolume = currency.reduce((sum, c) => sum + (Number(c.volume) || 0), 0);
    const gainers = currency.filter((c) => Number(c.priceChange1d) > 0).length;
    const topGainer = currency.reduce((best, c) => {
      if (!best) return c;
      return (Number(c.priceChange1d) || -Infinity) > (Number(best.priceChange1d) || -Infinity)
        ? c
        : best;
    }, null);
    return { totalMarketCap, totalVolume, gainers, topGainer };
  }, [currency]);

  const topThree = useMemo(() => currency.slice(0, 3), [currency]);

  const selectedCoin = useMemo(() => {
    if (!currency.length) return null;
    return currency.find((c) => c.id === selectedId) || currency[0];
  }, [currency, selectedId]);

  const handleSelectCoin = (coin, shouldScroll = false) => {
    if (!coin?.id) return;
    setSelectedId(coin.id);
    if (shouldScroll && chartRef.current) {
      chartRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleSort = (key) => {
    setSortBy((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "rank" ? "asc" : "desc" }
    );
  };

  const filteredCoins = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = currency.filter((coin) => {
      if (!q) return true;
      return (
        coin.name?.toLowerCase().includes(q) ||
        coin.symbol?.toLowerCase().includes(q)
      );
    });

    if (filter === "top10") {
      list = list.filter((c) => Number(c.rank) <= 10);
    } else if (filter === "gainers") {
      list = list.filter((c) => Number(c.priceChange1d) > 0);
    } else if (filter === "losers") {
      list = list.filter((c) => Number(c.priceChange1d) < 0);
    }

    const sorted = [...list].sort((a, b) => {
      const av = Number(a[sortBy.key]) || 0;
      const bv = Number(b[sortBy.key]) || 0;
      return sortBy.dir === "asc" ? av - bv : bv - av;
    });

    return sorted;
  }, [currency, search, filter, sortBy]);

  const sortArrow = (key) => {
    if (sortBy.key !== key) return <span className="sort-ind">⇅</span>;
    return <span className="sort-ind is-active">{sortBy.dir === "asc" ? "↑" : "↓"}</span>;
  };

  return (
    <div className="app-shell">
      <div className="bg-glow bg-glow--one" aria-hidden="true" />
      <div className="bg-glow bg-glow--two" aria-hidden="true" />

      <header className="topbar">
        <div className="container topbar__inner">
          <div className="brand">
            <div className="brand__icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 17l5-5 4 4 7-8"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M15 8h5v5"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <h1 className="brand__title">Crypto Trend Tracker</h1>
              <p className="brand__subtitle">Live market prices, volume &amp; rankings</p>
            </div>
          </div>

          <div className="topbar__actions">
            <div className="live-pill">
              <span className="live-dot" aria-hidden="true" />
              <span>{lastUpdated ? `Updated ${lastUpdated}` : "Live API"}</span>
            </div>

            <button
              type="button"
              className={`icon-btn ${refreshing ? "is-spinning" : ""}`}
              onClick={() => fetchCoins(true)}
              aria-label="Refresh prices"
              title="Refresh live prices"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4.5" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="container main-content">
        {/* KPI Summary Row */}
        <section className="kpi-grid" aria-label="Market overview">
          <div className="kpi-card">
            <span className="kpi-card__label">Total Market Cap</span>
            <strong className="kpi-card__value">
              {loading ? "—" : formatCompactCurrency(stats.totalMarketCap)}
            </strong>
            <span className="kpi-card__meta">Across {currency.length || 0} tracked assets</span>
          </div>

          <div className="kpi-card">
            <span className="kpi-card__label">24h Trading Volume</span>
            <strong className="kpi-card__value">
              {loading ? "—" : formatCompactCurrency(stats.totalVolume)}
            </strong>
            <span className="kpi-card__meta">Aggregate spot market flow</span>
          </div>

          <div className="kpi-card">
            <span className="kpi-card__label">Assets in Green (24h)</span>
            <strong className="kpi-card__value is-emerald">
              {loading ? "—" : `${stats.gainers} / ${currency.length}`}
            </strong>
            <span className="kpi-card__meta">Positive daily momentum</span>
          </div>

          <div className="kpi-card">
            <span className="kpi-card__label">Top Daily Mover</span>
            <strong className="kpi-card__value">
              {loading || !stats.topGainer ? "—" : stats.topGainer.symbol}
            </strong>
            <span className="kpi-card__meta">
              {stats.topGainer ? (
                <ChangePill value={Number(stats.topGainer.priceChange1d)} />
              ) : (
                "Waiting for feed"
              )}
            </span>
          </div>
        </section>

        {/* Top 3 Spotlight Cards */}
        {!loading && topThree.length > 0 && (
          <section className="spotlight-grid" aria-label="Top cryptocurrencies">
            {topThree.map((coin) => {
              const isSelected = selectedCoin?.id === coin.id;
              return (
                <button
                  key={coin.id || coin.symbol}
                  type="button"
                  onClick={() => handleSelectCoin(coin, false)}
                  className={`spotlight-card ${isSelected ? "is-selected" : ""}`}
                >
                  <div className="spotlight-card__top">
                    <div className="coin-identity">
                      <img src={coin.icon} alt={`${coin.name} logo`} className="coin-icon coin-icon--lg" />
                      <div style={{ textAlign: "left" }}>
                        <div className="coin-name">{coin.name}</div>
                        <div className="coin-symbol">
                          #{coin.rank} · {coin.symbol}
                        </div>
                      </div>
                    </div>
                    <ChangePill value={Number(coin.priceChange1d)} />
                  </div>
                  <div className="spotlight-card__bottom">
                    <div className="spotlight-price">{formatPrice(Number(coin.price))}</div>
                    <div className="spotlight-mcap">
                      MCap {formatCompactCurrency(Number(coin.marketCap))}
                    </div>
                  </div>
                </button>
              );
            })}
          </section>
        )}

        {/* Interactive Price Trend Chart */}
        {!loading && selectedCoin && (
          <TrendChart
            coin={selectedCoin}
            apiHeaders={API_HEADERS}
            formatPrice={formatPrice}
            chartRef={chartRef}
          />
        )}

        {/* Controls Bar */}
        <section className="toolbar" aria-label="Filter and search">
          <div className="search-wrap">
            <svg
              className="search-icon"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7.5" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              type="text"
              className="search-input"
              placeholder="Search coin name or symbol (e.g. BTC, Solana)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="filter-tabs" role="tablist" aria-label="Market filters">
            {[
              { id: "all", label: "All Coins" },
              { id: "top10", label: "Top 10" },
              { id: "gainers", label: "Gainers" },
              { id: "losers", label: "Losers" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                className={`filter-tab ${filter === tab.id ? "is-active" : ""}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {/* Market Table Card */}
        <section className="table-card">
          {error ? (
            <div className="state-box">
              <p className="state-box__title">{error}</p>
              <button type="button" className="retry-btn" onClick={() => fetchCoins(true)}>
                Retry live feed
              </button>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="market-table">
                <thead>
                  <tr>
                    <th className="col-rank" onClick={() => handleSort("rank")}>
                      # {sortArrow("rank")}
                    </th>
                    <th className="col-name">Asset</th>
                    <th className="col-num" onClick={() => handleSort("price")}>
                      Price {sortArrow("price")}
                    </th>
                    <th className="col-num" onClick={() => handleSort("priceChange1h")}>
                      1h % {sortArrow("priceChange1h")}
                    </th>
                    <th className="col-num" onClick={() => handleSort("priceChange1d")}>
                      24h % {sortArrow("priceChange1d")}
                    </th>
                    <th className="col-num" onClick={() => handleSort("marketCap")}>
                      Market Cap {sortArrow("marketCap")}
                    </th>
                    <th className="col-num" onClick={() => handleSort("volume")}>
                      Volume (24h) {sortArrow("volume")}
                    </th>
                    <th className="col-num col-supply">Supply</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    Array.from({ length: 8 }).map((_, idx) => (
                      <tr key={`sk-${idx}`} className="skeleton-row">
                        <td colSpan={8}>
                          <div className="skeleton-bar" />
                        </td>
                      </tr>
                    ))
                  ) : filteredCoins.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="empty-cell">
                        No cryptocurrencies match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredCoins.map((val) => {
                      const isSelected = selectedCoin?.id === val.id;
                      return (
                        <tr
                          key={val.id || `${val.rank}-${val.symbol}`}
                          className={`coin-row ${isSelected ? "is-selected" : ""}`}
                          onClick={() => handleSelectCoin(val, true)}
                        >
                          <td className="col-rank">{val.rank}</td>
                          <td className="col-name">
                            <div className="coin-link">
                              <img
                                src={val.icon}
                                alt={`${val.name} icon`}
                                className="coin-icon"
                                loading="lazy"
                              />
                              <div className="coin-meta">
                                <span className="coin-meta__name">{val.name}</span>
                                <span className="coin-meta__symbol">
                                  {val.symbol}
                                  {isSelected ? " · Viewing chart" : ""}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="col-num price-cell">{formatPrice(Number(val.price))}</td>
                          <td className="col-num">
                            <ChangePill value={Number(val.priceChange1h)} />
                          </td>
                          <td className="col-num">
                            <ChangePill value={Number(val.priceChange1d)} />
                          </td>
                          <td className="col-num muted-num">
                            {formatCompactCurrency(Number(val.marketCap))}
                          </td>
                          <td className="col-num muted-num">
                            {formatCompactCurrency(Number(val.volume))}
                          </td>
                          <td className="col-num col-supply muted-num">
                            {formatCompactNumber(Number(val.availableSupply))}{" "}
                            <span className="supply-sym">{val.symbol}</span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className="footer">
        <div className="container footer__inner">
          <span>Data powered by CoinStats API · Built with React</span>
          <span>Cryptocurrency Trend Tracker · Rudraksha Kambale</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
