import React, { useState } from 'react';

const formatRupeeCompact = (num) => {
  const n = Number(num) || 0;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(1)}k`;
  return `₹${Math.round(n)}`;
};

/**
 * Interactive SVG line & bar chart combining historical daily revenue
 * with optional future predictive trend + uncertainty band.
 */
export function RevenueForecastChart({
  historical = [],
  forecast = [],
  showForecast = true,
  title = 'Daily Revenue & Trend',
  subtitle = ''
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const series = [
    ...historical.map((d) => ({
      dateKey: d.dateKey,
      label: d.label,
      actual: Number(d.revenue) || 0,
      orders: Number(d.orders) || 0,
      isForecast: false
    })),
    ...(showForecast
      ? forecast.map((f) => ({
          dateKey: f.dateKey,
          label: f.label,
          predicted: Number(f.predictedRevenue) || 0,
          low: Number(f.lowRevenue) || 0,
          high: Number(f.highRevenue) || 0,
          orders: Number(f.predictedOrders) || 0,
          isForecast: true
        }))
      : [])
  ];

  if (historical.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 p-5">
        <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500 mt-0.5">{subtitle}</p>}
        <div className="mt-4 py-12 text-center bg-neutral-50 rounded-lg border border-dashed border-neutral-200 text-xs text-neutral-500">
          No analytics data available yet. Graph updates automatically as orders arrive.
        </div>
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const pad = { top: 20, right: 20, bottom: 36, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allYValues = series.flatMap((pt) =>
    pt.isForecast ? [pt.predicted, pt.high] : [pt.actual]
  );
  const rawMax = Math.max(100, ...allYValues);
  const maxY = rawMax * 1.15;

  const xStep = series.length > 1 ? plotW / (series.length - 1) : 0;
  const getX = (idx) => (series.length === 1 ? pad.left + plotW / 2 : pad.left + idx * xStep);
  const getY = (val) => pad.top + plotH - (Math.max(0, val) / maxY) * plotH;

  const actualPts = series
    .map((pt, idx) => (!pt.isForecast ? `${getX(idx)},${getY(pt.actual)}` : null))
    .filter(Boolean);

  const lastActualIdx = historical.length - 1;
  const forecastPts = [];
  if (showForecast && forecast.length > 0 && lastActualIdx >= 0) {
    const anchor = series[lastActualIdx];
    forecastPts.push(`${getX(lastActualIdx)},${getY(anchor.actual)}`);
    series.forEach((pt, idx) => {
      if (pt.isForecast) forecastPts.push(`${getX(idx)},${getY(pt.predicted)}`);
    });
  }

  let bandPolygon = '';
  if (showForecast && forecast.length > 0 && lastActualIdx >= 0) {
    const anchor = series[lastActualIdx];
    const upper = [`${getX(lastActualIdx)},${getY(anchor.actual)}`];
    const lower = [`${getX(lastActualIdx)},${getY(anchor.actual)}`];
    series.forEach((pt, idx) => {
      if (pt.isForecast) {
        upper.push(`${getX(idx)},${getY(pt.high)}`);
        lower.unshift(`${getX(idx)},${getY(pt.low)}`);
      }
    });
    bandPolygon = [...upper, ...lower].join(' ');
  }

  const hovered = hoverIdx !== null ? series[hoverIdx] : null;
  const labelStride = Math.max(1, Math.ceil(series.length / 8));
  const barW = Math.max(8, Math.min(26, plotW / Math.max(series.length, 4) * 0.55));

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
          {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-neutral-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-neutral-900 inline-block" /> Actual Revenue
          </span>
          {showForecast && forecast.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-emerald-600 inline-block" /> AI Forecast
            </span>
          )}
        </div>
      </div>

      <div className="min-h-[24px] px-3 py-1.5 rounded-lg bg-neutral-50 border border-neutral-200 text-xs flex flex-wrap items-center justify-between gap-2">
        {hovered ? (
          <>
            <span className="font-bold text-neutral-900">
              {hovered.label} ({hovered.dateKey}) —{' '}
              <span className={hovered.isForecast ? 'text-emerald-700' : 'text-neutral-700'}>
                {hovered.isForecast ? 'Predicted' : 'Recorded'}
              </span>
            </span>
            <span className="font-mono text-neutral-800">
              {hovered.isForecast
                ? `₹${hovered.predicted.toFixed(2)} (range ₹${hovered.low.toFixed(0)}–₹${hovered.high.toFixed(0)}) • ~${hovered.orders} orders`
                : `₹${hovered.actual.toFixed(2)} • ${hovered.orders} order(s)`}
            </span>
          </>
        ) : (
          <span className="text-neutral-500">
            Hover over any point to inspect daily revenue{showForecast ? ' and forecasted range' : ''}.
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[520px] h-60 select-none">
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const yVal = maxY * frac;
            const yPos = getY(yVal);
            return (
              <g key={frac}>
                <line
                  x1={pad.left}
                  y1={yPos}
                  x2={width - pad.right}
                  y2={yPos}
                  stroke="#e5e5e5"
                  strokeDasharray="3 3"
                />
                <text
                  x={pad.left - 8}
                  y={yPos + 4}
                  textAnchor="end"
                  className="fill-neutral-500 text-[10px] font-mono"
                >
                  {formatRupeeCompact(yVal)}
                </text>
              </g>
            );
          })}

          {bandPolygon && <polygon points={bandPolygon} fill="#10b981" fillOpacity="0.12" />}

          {series.map((pt, idx) => {
            const cx = getX(idx);
            const val = pt.isForecast ? pt.predicted : pt.actual;
            const yPos = getY(val);
            const barH = Math.max(0, pad.top + plotH - yPos);
            return (
              <rect
                key={`bar-${pt.dateKey}`}
                x={cx - barW / 2}
                y={yPos}
                width={barW}
                height={barH}
                rx="3"
                fill={pt.isForecast ? '#d1fae5' : '#e5e5e5'}
              />
            );
          })}

          {actualPts.length > 1 && (
            <polyline
              fill="none"
              stroke="#171717"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={actualPts.join(' ')}
            />
          )}

          {forecastPts.length > 1 && (
            <polyline
              fill="none"
              stroke="#059669"
              strokeWidth="2.5"
              strokeDasharray="6 4"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={forecastPts.join(' ')}
            />
          )}

          {series.map((pt, idx) => {
            const cx = getX(idx);
            const cy = getY(pt.isForecast ? pt.predicted : pt.actual);
            const isHovered = hoverIdx === idx;
            const showLabel = idx % labelStride === 0 || idx === series.length - 1;
            return (
              <g
                key={pt.dateKey}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={cx - Math.max(12, xStep / 2)}
                  y={pad.top}
                  width={Math.max(24, xStep || 40)}
                  height={plotH}
                  fill="transparent"
                />
                {isHovered && (
                  <line
                    x1={cx}
                    y1={pad.top}
                    x2={cx}
                    y2={pad.top + plotH}
                    stroke="#a3a3a3"
                    strokeDasharray="2 2"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 5 : 3.5}
                  fill={pt.isForecast ? '#059669' : '#171717'}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
                {showLabel && (
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    className={`text-[10px] font-mono ${
                      pt.isForecast ? 'fill-emerald-700 font-semibold' : 'fill-neutral-500'
                    }`}
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * Hourly order density bar chart highlighting predicted peak service hour.
 */
export function HourlyRushChart({ bars = [], peakHour = null }) {
  const [hoveredHour, setHoveredHour] = useState(null);

  if (bars.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 p-5">
        <h3 className="text-sm font-bold text-neutral-900">Hourly Order Rush Pattern</h3>
        <div className="mt-4 py-10 text-center bg-neutral-50 rounded-lg border border-dashed border-neutral-200 text-xs text-neutral-500">
          No hourly order data recorded yet.
        </div>
      </div>
    );
  }

  const width = 580;
  const height = 210;
  const pad = { top: 18, right: 16, bottom: 32, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const maxOrders = Math.max(1, ...bars.map((b) => b.orders));
  const step = plotW / bars.length;
  const barW = Math.max(10, Math.min(28, step * 0.65));

  const activeInfo = hoveredHour !== null ? bars.find((b) => b.hour === hoveredHour) : peakHour;

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <div>
          <h3 className="text-sm font-bold text-neutral-900">Hourly Order Rush Pattern</h3>
          <p className="text-xs text-neutral-500">Orders bucketed by hour of day (peak highlighted)</p>
        </div>
        {activeInfo && (
          <span className="text-xs font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
            {hoveredHour !== null ? 'Selected' : 'Peak'}: {activeInfo.label} • {activeInfo.orders} orders (₹
            {activeInfo.revenue.toFixed(0)})
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[420px] h-52 select-none">
          {[0, 0.5, 1].map((frac) => {
            const val = Math.round(maxOrders * frac);
            const yPos = pad.top + plotH - frac * plotH;
            return (
              <g key={frac}>
                <line
                  x1={pad.left}
                  y1={yPos}
                  x2={width - pad.right}
                  y2={yPos}
                  stroke="#e5e5e5"
                  strokeDasharray="3 3"
                />
                <text
                  x={pad.left - 6}
                  y={yPos + 4}
                  textAnchor="end"
                  className="fill-neutral-500 text-[10px] font-mono"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {bars.map((bar, idx) => {
            const x = pad.left + idx * step + (step - barW) / 2;
            const barH = (bar.orders / maxOrders) * plotH;
            const y = pad.top + plotH - barH;
            const isPeak = peakHour && bar.hour === peakHour.hour;
            const isHover = hoveredHour === bar.hour;
            return (
              <g
                key={bar.hour}
                onMouseEnter={() => setHoveredHour(bar.hour)}
                onMouseLeave={() => setHoveredHour(null)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={Math.max(pad.top, y)}
                  width={barW}
                  height={Math.max(2, barH)}
                  rx="4"
                  fill={isPeak ? '#059669' : isHover ? '#171717' : '#d4d4d4'}
                />
                <text
                  x={x + barW / 2}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[9px] font-mono ${
                    isPeak ? 'fill-emerald-700 font-bold' : 'fill-neutral-500'
                  }`}
                >
                  {bar.label.replace(' ', '')}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

/**
 * Clean SVG Donut chart for channel/payment proportions.
 */
export function DonutBreakdownChart({
  title,
  subtitle = '',
  segments = [],
  emptyMessage = 'No data available yet.',
  centerLabel = 'Total'
}) {
  const [activeIdx, setActiveIdx] = useState(null);
  const validSegments = segments.filter((s) => Number(s.value) > 0);
  const total = validSegments.reduce((s, item) => s + Number(item.value), 0);

  if (total <= 0) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 p-5">
        <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500 mt-0.5">{subtitle}</p>}
        <div className="mt-4 py-10 text-center bg-neutral-50 rounded-lg border border-dashed border-neutral-200 text-xs text-neutral-500">
          {emptyMessage}
        </div>
      </div>
    );
  }

  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const computedArcs = validSegments.reduce((acc, seg) => {
    const startOffset = acc.length > 0 ? acc[acc.length - 1].endOffset : 0;
    const share = seg.value / total;
    const length = share * circumference;
    acc.push({
      ...seg,
      share,
      dashArray: `${length} ${circumference - length}`,
      dashOffset: -startOffset,
      endOffset: startOffset + length
    });
    return acc;
  }, []);

  const focused = activeIdx !== null ? computedArcs[activeIdx] : null;

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-6">
        <div className="relative w-36 h-36 shrink-0">
          <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
            <circle cx="70" cy="70" r={radius} fill="none" stroke="#f5f5f5" strokeWidth="18" />
            {computedArcs.map((seg, idx) => (
              <circle
                key={seg.label}
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={activeIdx === idx ? 22 : 18}
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
            <span className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold truncate max-w-full">
              {focused ? focused.label : centerLabel}
            </span>
            <span className="text-xs font-bold font-mono text-neutral-900">
              {formatRupeeCompact(focused ? focused.value : total)}
            </span>
          </div>
        </div>

        <div className="flex-1 w-full space-y-2">
          {computedArcs.map((seg, idx) => (
            <div
              key={seg.label}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              className={`flex items-center justify-between text-xs p-2 rounded-lg border transition-colors ${
                activeIdx === idx
                  ? 'bg-neutral-50 border-neutral-300'
                  : 'border-transparent hover:bg-neutral-50'
              }`}
            >
              <span className="flex items-center gap-2 font-medium text-neutral-800">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                {seg.label}
              </span>
              <span className="font-mono font-semibold text-neutral-900">
                ₹{seg.value.toFixed(0)} ({Math.round(seg.share * 100)}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Ranked horizontal bar chart for dishes and category performance.
 */
export function HorizontalRankBarChart({
  title,
  subtitle = '',
  items = [],
  valueKey = 'revenue',
  labelKey = 'name',
  color = '#171717',
  formatValue = (v) => `₹${Number(v).toFixed(0)}`,
  emptyMessage = 'No data recorded yet.'
}) {
  if (items.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-neutral-200 p-5">
        <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500 mt-0.5">{subtitle}</p>}
        <div className="mt-4 py-10 text-center bg-neutral-50 rounded-lg border border-dashed border-neutral-200 text-xs text-neutral-500">
          {emptyMessage}
        </div>
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((it) => Number(it[valueKey]) || 0));

  return (
    <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-neutral-900">{title}</h3>
        {subtitle && <p className="text-xs text-neutral-500">{subtitle}</p>}
      </div>

      <div className="space-y-3">
        {items.slice(0, 8).map((item, idx) => {
          const val = Number(item[valueKey]) || 0;
          const pct = Math.max(2, Math.round((val / maxVal) * 100));
          return (
            <div key={item.id || item[labelKey] || idx} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-900 truncate pr-2">
                  {idx + 1}. {item[labelKey]}
                </span>
                <span className="font-mono font-bold text-neutral-700 shrink-0">
                  {formatValue(val, item)}
                </span>
              </div>
              <div className="h-2 bg-neutral-100 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${pct}%`, backgroundColor: color }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
