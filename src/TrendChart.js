import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";

const PERIODS = [
  { id: "24h", label: "24H" },
  { id: "1w", label: "1W" },
  { id: "1m", label: "1M" },
  { id: "3m", label: "3M" },
  { id: "1y", label: "1Y" },
];

function formatAxisPrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  if (value >= 1000) {
    return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  if (value >= 1) {
    return `$${value.toFixed(2)}`;
  }
  return `$${value.toFixed(4)}`;
}

function formatTooltipTime(unixSeconds, period) {
  const date = new Date(unixSeconds * 1000);
  if (period === "24h") {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (period === "1w" || period === "1m") {
    return date.toLocaleDateString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "2-digit" });
}

function formatAxisLabel(unixSeconds, period) {
  const date = new Date(unixSeconds * 1000);
  if (period === "24h") {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (period === "1y") {
    return date.toLocaleDateString([], { month: "short", year: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export default function TrendChart({ coin, apiHeaders, formatPrice, chartRef }) {
  const [period, setPeriod] = useState("1w");
  const [series, setSeries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hoverIdx, setHoverIdx] = useState(null);
  const [retryTick, setRetryTick] = useState(0);

  const cacheRef = useRef(new Map());
  const svgRef = useRef(null);

  useEffect(() => {
    if (!coin?.id) return;
    const cacheKey = `${coin.id}:${period}`;
    setHoverIdx(null);

    if (cacheRef.current.has(cacheKey) && retryTick === 0) {
      setSeries(cacheRef.current.get(cacheKey));
      setError("");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError("");

    axios
      .get(`https://openapiv1.coinstats.app/coins/${encodeURIComponent(coin.id)}/charts`, {
        params: { period },
        headers: apiHeaders,
      })
      .then((res) => {
        if (cancelled) return;
        const raw = Array.isArray(res?.data) ? res.data : [];
        const parsed = raw
          .map((item) => ({
            t: Number(item[0]),
            p: Number(item[1]),
          }))
          .filter((pt) => Number.isFinite(pt.t) && Number.isFinite(pt.p));

        if (parsed.length === 0) {
          setError("No historical chart points returned for this coin.");
          setSeries([]);
        } else {
          cacheRef.current.set(cacheKey, parsed);
          setSeries(parsed);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error(err);
        setError("Unable to load chart trend right now. Please retry.");
        setSeries([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [coin?.id, period, apiHeaders, retryTick]);

  const metrics = useMemo(() => {
    if (series.length < 2) return null;
    const prices = series.map((pt) => pt.p);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const first = prices[0];
    const last = prices[prices.length - 1];
    const avg = prices.reduce((s, v) => s + v, 0) / prices.length;
    const pctChange = first > 0 ? ((last - first) / first) * 100 : 0;
    const isUp = pctChange >= 0;
    return { min, max, first, last, avg, pctChange, isUp };
  }, [series]);

  // SVG Coordinate Geometry
  const W = 900;
  const H = 260;
  const PAD_L = 10;
  const PAD_R = 76;
  const PAD_T = 18;
  const PAD_B = 34;
  const PLOT_W = W - PAD_L - PAD_R;
  const PLOT_H = H - PAD_T - PAD_B;

  const geometry = useMemo(() => {
    if (!metrics || series.length < 2) return null;
    const span = metrics.max - metrics.min || metrics.max * 0.02 || 1;
    const minPad = metrics.min - span * 0.08;
    const maxPad = metrics.max + span * 0.08;
    const range = maxPad - minPad || 1;

    const coords = series.map((pt, idx) => {
      const x = PAD_L + (idx / (series.length - 1)) * PLOT_W;
      const y = PAD_T + (1 - (pt.p - minPad) / range) * PLOT_H;
      return { x, y, t: pt.t, p: pt.p };
    });

    const linePath = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(2)},${c.y.toFixed(2)}`)
      .join(" ");
    const baselineY = PAD_T + PLOT_H;
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(2)},${baselineY} L${coords[0].x.toFixed(2)},${baselineY} Z`;

    const yTicks = [0, 0.33, 0.66, 1].map((f) => {
      const val = maxPad - f * range;
      const y = PAD_T + f * PLOT_H;
      return { val, y };
    });

    const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const idx = Math.round(f * (coords.length - 1));
      return { x: coords[idx].x, label: formatAxisLabel(coords[idx].t, period) };
    });

    return { coords, linePath, areaPath, yTicks, xTicks, baselineY };
  }, [metrics, series, period, PLOT_W, PLOT_H]);

  if (!coin) return null;

  const activePoint =
    geometry && hoverIdx !== null && geometry.coords[hoverIdx]
      ? geometry.coords[hoverIdx]
      : null;

  const handlePointerMove = (e) => {
    if (!svgRef.current || !geometry) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.max(PAD_L, Math.min(PAD_L + PLOT_W, relX));
    const ratio = (clamped - PAD_L) / PLOT_W;
    const idx = Math.round(ratio * (geometry.coords.length - 1));
    setHoverIdx(Math.max(0, Math.min(geometry.coords.length - 1, idx)));
  };

  const accentColor = metrics ? (metrics.isUp ? "#34d399" : "#fb7185") : "#34d399";
  const gradId = `trend-grad-${coin.id}-${metrics?.isUp ? "up" : "dn"}`;

  return (
    <section className="trend-card" ref={chartRef} aria-label={`${coin.name} price trend chart`}>
      <div className="trend-card__header">
        <div className="trend-coin">
          <img src={coin.icon} alt={`${coin.name} logo`} className="coin-icon coin-icon--lg" />
          <div>
            <div className="trend-coin__title-row">
              <h2 className="trend-coin__name">{coin.name}</h2>
              <span className="trend-symbol-pill">{coin.symbol}</span>
              <span className="trend-rank-pill">#{coin.rank}</span>
              {coin.websiteUrl && (
                <a
                  href={coin.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trend-ext-link"
                  title={`Open ${coin.name} official website`}
                  aria-label={`Open ${coin.name} official website`}
                >
                  ↗
                </a>
              )}
            </div>
            <div className="trend-price-row">
              <span className="trend-price">
                {activePoint ? formatPrice(activePoint.p) : formatPrice(Number(coin.price))}
              </span>
              {metrics && !activePoint && (
                <span className={`change-pill ${metrics.isUp ? "is-pos" : "is-neg"}`}>
                  {metrics.isUp ? "▲" : "▼"} {Math.abs(metrics.pctChange).toFixed(2)}% ({period.toUpperCase()})
                </span>
              )}
              {activePoint && (
                <span className="trend-hover-time">
                  {formatTooltipTime(activePoint.t, period)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="period-tabs" role="tablist" aria-label="Chart timeframe">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={period === p.id}
              className={`period-tab ${period === p.id ? "is-active" : ""}`}
              onClick={() => {
                setRetryTick(0);
                setPeriod(p.id);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {metrics && (
        <div className="trend-stats-row">
          <div className="trend-stat">
            <span>{period.toUpperCase()} High</span>
            <strong>{formatPrice(metrics.max)}</strong>
          </div>
          <div className="trend-stat">
            <span>{period.toUpperCase()} Low</span>
            <strong>{formatPrice(metrics.min)}</strong>
          </div>
          <div className="trend-stat">
            <span>Average</span>
            <strong>{formatPrice(metrics.avg)}</strong>
          </div>
          <div className="trend-stat">
            <span>Period Return</span>
            <strong className={metrics.isUp ? "is-up" : "is-down"}>
              {metrics.isUp ? "+" : ""}
              {metrics.pctChange.toFixed(2)}%
            </strong>
          </div>
        </div>
      )}

      <div className="chart-stage">
        {loading ? (
          <div className="chart-state">
            <div className="chart-skeleton" />
          </div>
        ) : error ? (
          <div className="chart-state">
            <p className="state-box__title">{error}</p>
            <button
              type="button"
              className="retry-btn"
              onClick={() => setRetryTick((n) => n + 1)}
            >
              Retry chart
            </button>
          </div>
        ) : geometry ? (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="trend-svg"
            onMouseMove={handlePointerMove}
            onMouseLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={`${coin.name} ${period} price chart`}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity="0.34" />
                <stop offset="100%" stopColor={accentColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Gridlines & Y-Axis Labels */}
            {geometry.yTicks.map((tick, idx) => (
              <g key={`yt-${idx}`}>
                <line
                  x1={PAD_L}
                  x2={PAD_L + PLOT_W}
                  y1={tick.y}
                  y2={tick.y}
                  className="chart-gridline"
                />
                <text
                  x={PAD_L + PLOT_W + 10}
                  y={tick.y + 4}
                  className="chart-axis-text"
                >
                  {formatAxisPrice(tick.val)}
                </text>
              </g>
            ))}

            {/* X-Axis Labels */}
            {geometry.xTicks.map((tick, idx) => (
              <text
                key={`xt-${idx}`}
                x={tick.x}
                y={H - 8}
                textAnchor={idx === 0 ? "start" : idx === geometry.xTicks.length - 1 ? "end" : "middle"}
                className="chart-axis-text"
              >
                {tick.label}
              </text>
            ))}

            {/* Area & Price Line */}
            <path d={geometry.areaPath} fill={`url(#${gradId})`} />
            <path
              d={geometry.linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Hover Crosshair & Active Dot */}
            {activePoint && (
              <g pointerEvents="none">
                <line
                  x1={activePoint.x}
                  x2={activePoint.x}
                  y1={PAD_T}
                  y2={geometry.baselineY}
                  stroke={accentColor}
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                  opacity="0.7"
                />
                <circle cx={activePoint.x} cy={activePoint.y} r="8" fill={accentColor} opacity="0.22" />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="4.5"
                  fill={accentColor}
                  stroke="#090d14"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>
        ) : null}
      </div>

      <div className="trend-hint">
        Click any coin card or table row below to switch its live trend chart. Hover over the graph to inspect prices.
      </div>
    </section>
  );
}
