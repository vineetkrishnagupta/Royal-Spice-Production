import React, { useMemo, useState } from 'react';
import { BarChart3, TrendingUp } from 'lucide-react';
import { formatInr } from '../../utils/format';

export interface SalesTrendPoint {
  bucket: string | number;
  orders: number;
  grossSales: number;
  netSales: number;
}

function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h < 12) return `${h} AM`;
  if (h === 12) return '12 PM';
  return `${h - 12} PM`;
}

function formatShortDateLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short'
  }).format(d);
}

function expandDailyBuckets(from: string, to: string, points: SalesTrendPoint[]) {
  const map = new Map<string, SalesTrendPoint>();
  for (const p of points) map.set(String(p.bucket), p);

  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return points.map((p) => ({
      label: formatShortDateLabel(String(p.bucket)),
      ...p
    }));
  }

  const daysDiff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (daysDiff > 45) {
    return points.map((p) => ({
      label: formatShortDateLabel(String(p.bucket)),
      ...p
    }));
  }

  const out: Array<SalesTrendPoint & { label: string }> = [];
  for (let i = 0; i <= daysDiff; i++) {
    const dt = new Date(start.getTime() + i * 86400000);
    const key = dt.toISOString().slice(0, 10);
    const match = map.get(key);
    out.push({
      bucket: key,
      label: formatShortDateLabel(key),
      orders: match?.orders || 0,
      grossSales: match?.grossSales || 0,
      netSales: match?.netSales || 0
    });
  }
  return out;
}

function expandHourlyBuckets(points: SalesTrendPoint[]) {
  const map = new Map<number, SalesTrendPoint>();
  let minHour = 9;
  let maxHour = 22;
  for (const p of points) {
    const h = Number(p.bucket);
    map.set(h, p);
    if (h < minHour) minHour = h;
    if (h > maxHour) maxHour = h;
  }

  const out: Array<SalesTrendPoint & { label: string }> = [];
  for (let h = minHour; h <= maxHour; h++) {
    const match = map.get(h);
    out.push({
      bucket: h,
      label: formatHourLabel(h),
      orders: match?.orders || 0,
      grossSales: match?.grossSales || 0,
      netSales: match?.netSales || 0
    });
  }
  return out;
}

export function SalesTrendChart({
  points,
  granularity,
  from,
  to
}: {
  points: SalesTrendPoint[];
  granularity: 'hour' | 'day';
  from: string;
  to: string;
}) {
  const [chartMode, setChartMode] = useState<'area' | 'bar'>('area');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    return granularity === 'hour' ? expandHourlyBuckets(points) : expandDailyBuckets(from, to, points);
  }, [points, granularity, from, to]);

  const maxSales = Math.max(100, ...series.map((s) => s.grossSales));
  const totalSalesInSeries = series.reduce((s, x) => s + x.grossSales, 0);
  const peakPoint = series.reduce(
    (best, cur) => (cur.grossSales > best.grossSales ? cur : best),
    series[0] || { label: '—', grossSales: 0, netSales: 0, orders: 0 }
  );

  const width = 640;
  const height = 220;
  const padL = 54;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const xAt = (idx: number) => {
    if (series.length <= 1) return padL + innerW / 2;
    return padL + (idx / (series.length - 1)) * innerW;
  };
  const yAt = (val: number) => padT + innerH - (val / maxSales) * innerH;

  const linePath = series
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(p.grossSales).toFixed(1)}`)
    .join(' ');
  const areaPath =
    series.length > 0
      ? `${linePath} L ${xAt(series.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  const activePoint = hoveredIdx !== null && series[hoveredIdx] ? series[hoveredIdx] : null;
  const labelStride = Math.max(1, Math.ceil(series.length / 8));
  const barSlotW = series.length > 0 ? innerW / series.length : innerW;
  const barW = Math.max(6, Math.min(28, barSlotW * 0.62));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="font-bold text-slate-900">
            {granularity === 'hour' ? 'Hourly Sales Trend (IST)' : 'Daily Sales Trend (IST)'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {activePoint ? (
              <>
                <strong className="text-slate-800">{activePoint.label}</strong>:{' '}
                <strong className="text-orange-700">{formatInr(activePoint.grossSales)}</strong> gross ·{' '}
                {formatInr(activePoint.netSales)} net · {activePoint.orders} order(s)
              </>
            ) : totalSalesInSeries > 0 ? (
              <>
                Peak {granularity === 'hour' ? 'hour' : 'day'}:{' '}
                <strong className="text-slate-800">{peakPoint.label}</strong> ({formatInr(peakPoint.grossSales)} ·{' '}
                {peakPoint.orders} orders)
              </>
            ) : (
              'Hover or tap any point to inspect sales and order volume'
            )}
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200">
          <button
            type="button"
            onClick={() => setChartMode('area')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
              chartMode === 'area' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Area
          </button>
          <button
            type="button"
            onClick={() => setChartMode('bar')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
              chartMode === 'bar' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Bars
          </button>
        </div>
      </div>

      {totalSalesInSeries === 0 ? (
        <div className="h-[220px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center text-center px-4 text-xs text-slate-400">
          <TrendingUp className="w-6 h-6 text-slate-300 mb-1.5" />
          No non-cancelled sales recorded in this date range yet.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[440px] h-auto select-none"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="posSalesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--accent-500))" stopOpacity="0.32" />
                <stop offset="100%" stopColor="rgb(var(--accent-500))" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines & Y axis labels */}
            {[0, 0.5, 1].map((ratio) => {
              const y = padT + innerH - ratio * innerH;
              const val = Math.round(maxSales * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    stroke="#cbd5e1"
                    strokeOpacity="0.55"
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] tabular-nums"
                  >
                    ₹{val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : val}
                  </text>
                </g>
              );
            })}

            {chartMode === 'area' ? (
              <>
                {areaPath && <path d={areaPath} fill="url(#posSalesAreaGrad)" />}
                {linePath && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="rgb(var(--accent-600))"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {hoveredIdx !== null && series[hoveredIdx] && (
                  <line
                    x1={xAt(hoveredIdx)}
                    x2={xAt(hoveredIdx)}
                    y1={padT}
                    y2={padT + innerH}
                    stroke="rgb(var(--accent-500))"
                    strokeDasharray="3 3"
                    strokeOpacity="0.6"
                  />
                )}
                {series.map((p, idx) => {
                  const cx = xAt(idx);
                  const cy = yAt(p.grossSales);
                  const isHovered = hoveredIdx === idx;
                  return (
                    <g key={String(p.bucket)}>
                      {(p.grossSales > 0 || isHovered) && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isHovered ? 5.5 : 3.2}
                          fill={isHovered ? '#ffffff' : 'rgb(var(--accent-600))'}
                          stroke="rgb(var(--accent-600))"
                          strokeWidth={isHovered ? 2.5 : 1.5}
                        />
                      )}
                      {/* Invisible wider hover/tap column */}
                      <rect
                        x={cx - Math.max(10, barSlotW / 2)}
                        y={padT}
                        width={Math.max(20, barSlotW)}
                        height={innerH}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => setHoveredIdx(idx)}
                      />
                    </g>
                  );
                })}
              </>
            ) : (
              series.map((p, idx) => {
                const cx = padL + idx * barSlotW + barSlotW / 2;
                const y = yAt(p.grossSales);
                const barH = Math.max(p.grossSales > 0 ? 4 : 0, padT + innerH - y);
                const isHovered = hoveredIdx === idx;
                return (
                  <g
                    key={String(p.bucket)}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                  >
                    <rect
                      x={cx - barW / 2}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={isHovered ? 'rgb(var(--accent-700))' : 'rgb(var(--accent-500))'}
                      fillOpacity={p.grossSales > 0 ? (isHovered ? 1 : 0.86) : 0.15}
                    />
                  </g>
                );
              })
            )}

            {/* X-axis labels */}
            {series.map((p, idx) => {
              if (idx % labelStride !== 0 && idx !== series.length - 1) return null;
              const x =
                chartMode === 'bar'
                  ? padL + idx * barSlotW + barSlotW / 2
                  : xAt(idx);
              return (
                <text
                  key={`lbl-${String(p.bucket)}`}
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px]"
                >
                  {p.label}
                </text>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  sublabel?: string;
  color: string;
}

export function DonutBreakdownChart({
  title,
  subtitle,
  emptyText,
  segments,
  valueFormatter = formatInr
}: {
  title: string;
  subtitle?: string;
  emptyText: string;
  segments: DonutSegment[];
  valueFormatter?: (v: number) => string;
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  const radius = 42;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const slices = segments
    .filter((s) => s.value > 0)
    .map((s) => {
      const fraction = total > 0 ? s.value / total : 0;
      const strokeLength = fraction * circumference;
      const dashOffset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        ...s,
        pct: Math.round(fraction * 100),
        strokeLength,
        dashOffset
      };
    });

  const activeSlice = hoveredKey ? slices.find((s) => s.key === hoveredKey) : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col">
      <div className="mb-3">
        <h3 className="font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {total <= 0 || slices.length === 0 ? (
        <div className="flex-1 min-h-[190px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-center px-4 text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between gap-4">
          <div className="relative w-32 h-32 mx-auto shrink-0">
            <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
              <circle
                cx="55"
                cy="55"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="14"
                strokeOpacity="0.45"
              />
              {slices.map((s) => (
                <circle
                  key={s.key}
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={hoveredKey === s.key ? 17 : 14}
                  strokeDasharray={`${s.strokeLength} ${circumference}`}
                  strokeDashoffset={s.dashOffset}
                  className="transition-all duration-200 cursor-pointer"
                  onMouseEnter={() => setHoveredKey(s.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2 pointer-events-none">
              <span className="text-[10px] font-bold uppercase text-slate-400 truncate max-w-[82px]">
                {activeSlice ? activeSlice.label : 'Total'}
              </span>
              <span className="text-xs font-extrabold text-slate-900 tabular-nums">
                {valueFormatter(activeSlice ? activeSlice.value : total)}
              </span>
              {activeSlice && (
                <span className="text-[10px] font-bold text-orange-600">{activeSlice.pct}%</span>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {slices.map((s) => (
              <div
                key={s.key}
                onMouseEnter={() => setHoveredKey(s.key)}
                onMouseLeave={() => setHoveredKey(null)}
                className="rounded-xl bg-slate-50/70 px-3 py-2 text-xs space-y-1 cursor-default"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                    <span className="font-bold text-slate-800 truncate">{s.label}</span>
                    {s.sublabel && <span className="text-slate-400 truncate">({s.sublabel})</span>}
                  </div>
                  <div className="font-extrabold text-slate-900 tabular-nums shrink-0">
                    {valueFormatter(s.value)} <span className="text-slate-400 font-semibold">· {s.pct}%</span>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200/70 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function RankedBarListCard({
  title,
  subtitle,
  emptyText,
  rows,
  accentColor = 'bg-orange-600',
  valueFormatter = formatInr
}: {
  title: string;
  subtitle?: string;
  emptyText: string;
  rows: Array<{ key: string; label: string; amount: number; countLabel: string }>;
  accentColor?: string;
  valueFormatter?: (v: number) => string;
}) {
  const maxAmount = Math.max(1, ...rows.map((r) => r.amount));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col">
      <div className="mb-3">
        <h3 className="font-bold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {rows.length === 0 ? (
        <div className="flex-1 min-h-[190px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-center px-4 text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((r, idx) => {
            const pct = Math.max(4, Math.round((r.amount / maxAmount) * 100));
            return (
              <div key={r.key} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-800 truncate">{r.label}</span>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="font-bold text-slate-900">{valueFormatter(r.amount)}</span>
                    {r.countLabel && <span className="text-slate-400 ml-1.5">({r.countLabel})</span>}
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${accentColor} transition-all duration-300`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ReportBarChartCard({
  title,
  subtitle,
  emptyText,
  data,
  valueType = 'currency',
  defaultMode = 'bar'
}: {
  title: string;
  subtitle?: string;
  emptyText: string;
  data: Array<{ key: string; label: string; value: number; secondaryLabel?: string }>;
  valueType?: 'currency' | 'number';
  defaultMode?: 'bar' | 'area';
}) {
  const [chartMode, setChartMode] = useState<'bar' | 'area'>(defaultMode);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const total = data.reduce((sum, d) => sum + Number(d.value || 0), 0);
  const maxVal = Math.max(valueType === 'currency' ? 100 : 5, ...data.map((d) => Number(d.value || 0)));
  const active = hoveredIdx !== null && data[hoveredIdx] ? data[hoveredIdx] : null;
  const fmtVal = (v: number) => (valueType === 'currency' ? formatInr(v) : String(Math.round(v)));

  const width = 640;
  const height = 220;
  const padL = 54;
  const padR = 16;
  const padT = 18;
  const padB = 36;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const slotW = data.length > 0 ? innerW / data.length : innerW;
  const barW = Math.max(8, Math.min(34, slotW * 0.62));
  const labelStride = Math.max(1, Math.ceil(data.length / 8));

  const xAt = (idx: number) => {
    if (data.length <= 1) return padL + innerW / 2;
    return padL + (idx / (data.length - 1)) * innerW;
  };
  const yAt = (val: number) => padT + innerH - (Math.max(0, val) / maxVal) * innerH;

  const linePath = data
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xAt(idx).toFixed(1)} ${yAt(p.value).toFixed(1)}`)
    .join(' ');
  const areaPath =
    data.length > 0
      ? `${linePath} L ${xAt(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h3 className="font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {active ? (
              <>
                <strong className="text-slate-900">{active.label}</strong>: {fmtVal(active.value)}
                {active.secondaryLabel ? ` · ${active.secondaryLabel}` : ''}
              </>
            ) : (
              subtitle || 'Hover or tap bars to inspect exact figures'
            )}
          </p>
        </div>

        {data.length >= 2 && (
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200 shrink-0">
            <button
              type="button"
              onClick={() => setChartMode('bar')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition ${
                chartMode === 'bar' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3 h-3" /> Bars
            </button>
            <button
              type="button"
              onClick={() => setChartMode('area')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold transition ${
                chartMode === 'area' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3 h-3" /> Trend
            </button>
          </div>
        )}
      </div>

      {data.length === 0 || total <= 0 ? (
        <div className="h-[210px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-center px-4 text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[420px] h-auto select-none"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id="reportAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--accent-500))" stopOpacity="0.3" />
                <stop offset="100%" stopColor="rgb(var(--accent-500))" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((ratio) => {
              const y = padT + innerH - ratio * innerH;
              const v = Math.round(maxVal * ratio);
              const tickLabel =
                valueType === 'currency'
                  ? `₹${v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v}`
                  : String(v);
              return (
                <g key={ratio}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    stroke="#cbd5e1"
                    strokeOpacity="0.55"
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  />
                  <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
                    {tickLabel}
                  </text>
                </g>
              );
            })}

            {chartMode === 'area' && data.length >= 2 ? (
              <>
                <path d={areaPath} fill="url(#reportAreaGrad)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="rgb(var(--accent-600))"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {data.map((d, idx) => {
                  const cx = xAt(idx);
                  const cy = yAt(d.value);
                  const isHovered = hoveredIdx === idx;
                  return (
                    <g key={d.key}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 5.5 : 3.2}
                        fill={isHovered ? '#ffffff' : 'rgb(var(--accent-600))'}
                        stroke="rgb(var(--accent-600))"
                        strokeWidth={isHovered ? 2.5 : 1.5}
                      />
                      <rect
                        x={cx - Math.max(10, slotW / 2)}
                        y={padT}
                        width={Math.max(20, slotW)}
                        height={innerH}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onClick={() => setHoveredIdx(idx)}
                      />
                    </g>
                  );
                })}
              </>
            ) : (
              data.map((d, idx) => {
                const cx = padL + idx * slotW + slotW / 2;
                const y = yAt(d.value);
                const barH = Math.max(d.value > 0 ? 4 : 0, padT + innerH - y);
                const isHovered = hoveredIdx === idx;
                return (
                  <g
                    key={d.key}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                  >
                    <rect
                      x={cx - barW / 2}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={4}
                      fill={isHovered ? 'rgb(var(--accent-700))' : 'rgb(var(--accent-500))'}
                      fillOpacity={d.value > 0 ? (isHovered ? 1 : 0.88) : 0.15}
                    />
                  </g>
                );
              })
            )}

            {data.map((d, idx) => {
              if (idx % labelStride !== 0 && idx !== data.length - 1) return null;
              const x =
                chartMode === 'area' && data.length >= 2
                  ? xAt(idx)
                  : padL + idx * slotW + slotW / 2;
              const shortLabel = d.label.length > 12 ? `${d.label.slice(0, 11)}…` : d.label;
              return (
                <text key={`lbl-${d.key}`} x={x} y={height - 10} textAnchor="middle" className="fill-slate-500 text-[10px]">
                  {shortLabel}
                </text>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
