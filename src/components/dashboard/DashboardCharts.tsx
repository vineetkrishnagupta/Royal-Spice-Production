import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlignLeft,
  AreaChart,
  BarChart3,
  CircleDot,
  PieChart,
  SlidersHorizontal,
  TrendingUp
} from 'lucide-react';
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

export type ChartVisualType = 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'horizontal';

export interface ExplorerChartDatum {
  key: string;
  label: string;
  value: number;
  secondaryLabel?: string;
  color?: string;
}

export interface ChartMetricOption {
  id: string;
  label: string;
  valueType: 'currency' | 'number' | 'minutes';
}

export interface ChartDimensionOption {
  id: string;
  label: string;
  defaultType?: ChartVisualType;
  allowedTypes?: ChartVisualType[];
  metrics: ChartMetricOption[];
  getSeries: (metricId: string) => ExplorerChartDatum[];
}

const EXPLORER_PALETTE = [
  '#f97316',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#ec4899',
  '#14b8a6',
  '#6366f1',
  '#06b6d4',
  '#ef4444',
  '#84cc16',
  '#d946ef'
];

const CHART_TYPE_OPTIONS: Array<{ id: ChartVisualType; label: string; icon: React.ReactNode }> = [
  { id: 'bar', label: 'Bar', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { id: 'line', label: 'Line', icon: <TrendingUp className="w-3.5 h-3.5" /> },
  { id: 'area', label: 'Area', icon: <AreaChart className="w-3.5 h-3.5" /> },
  { id: 'pie', label: 'Pie', icon: <PieChart className="w-3.5 h-3.5" /> },
  { id: 'donut', label: 'Donut', icon: <CircleDot className="w-3.5 h-3.5" /> },
  { id: 'horizontal', label: 'Ranked', icon: <AlignLeft className="w-3.5 h-3.5" /> }
];

export function ReportChartExplorer({
  reportKey,
  title,
  dimensions,
  allowedChartTypes,
  emptyText = 'No chart data matches the selected filters.'
}: {
  reportKey: string;
  title: string;
  dimensions: ChartDimensionOption[];
  allowedChartTypes?: ChartVisualType[];
  emptyText?: string;
}) {
  const gradUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [dimId, setDimId] = useState<string>(() => dimensions[0]?.id || '');
  const [metricId, setMetricId] = useState<string>(() => dimensions[0]?.metrics[0]?.id || '');
  const [chartType, setChartType] = useState<ChartVisualType>(
    () => dimensions[0]?.defaultType || 'bar'
  );
  const [sortBy, setSortBy] = useState<'default' | 'desc' | 'asc'>('default');
  const [limitN, setLimitN] = useState<number>(12);
  const [hideZero, setHideZero] = useState<boolean>(true);
  const [showChartFilters, setShowChartFilters] = useState<boolean>(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  useEffect(() => {
    const firstDim = dimensions[0];
    setDimId(firstDim?.id || '');
    setMetricId(firstDim?.metrics[0]?.id || '');
    setChartType(firstDim?.defaultType || 'bar');
    setSortBy('default');
    setLimitN(12);
    setHideZero(true);
    setShowChartFilters(false);
    setHoveredIdx(null);
  }, [reportKey]);

  const activeDim = useMemo(
    () => dimensions.find((d) => d.id === dimId) || dimensions[0],
    [dimensions, dimId]
  );

  const visibleChartTypes = useMemo(() => {
    const allowed = activeDim?.allowedTypes || allowedChartTypes;
    if (!allowed || allowed.length === 0) return CHART_TYPE_OPTIONS;
    const filtered = CHART_TYPE_OPTIONS.filter((opt) => allowed.includes(opt.id));
    return filtered.length > 0 ? filtered : CHART_TYPE_OPTIONS;
  }, [activeDim, allowedChartTypes]);

  useEffect(() => {
    if (!visibleChartTypes.some((opt) => opt.id === chartType)) {
      const preferred = activeDim?.defaultType;
      const nextType =
        preferred && visibleChartTypes.some((opt) => opt.id === preferred)
          ? preferred
          : visibleChartTypes[0]?.id || 'bar';
      setChartType(nextType);
    }
  }, [visibleChartTypes, chartType, activeDim]);

  const activeMetric = useMemo(() => {
    if (!activeDim) return undefined;
    return activeDim.metrics.find((m) => m.id === metricId) || activeDim.metrics[0];
  }, [activeDim, metricId]);

  const rawSeries = useMemo(() => {
    if (!activeDim || !activeMetric) return [];
    return activeDim.getSeries(activeMetric.id).map((item, idx) => ({
      ...item,
      value: Number(item.value || 0),
      color: item.color || EXPLORER_PALETTE[idx % EXPLORER_PALETTE.length]
    }));
  }, [activeDim, activeMetric]);

  const data = useMemo(() => {
    let rows = rawSeries;
    if (hideZero || chartType === 'pie' || chartType === 'donut') {
      rows = rows.filter((r) => r.value > 0);
    }
    if (sortBy === 'desc') {
      rows = [...rows].sort((a, b) => b.value - a.value);
    } else if (sortBy === 'asc') {
      rows = [...rows].sort((a, b) => a.value - b.value);
    }
    if (limitN > 0) {
      rows = rows.slice(0, limitN);
    }
    return rows;
  }, [rawSeries, hideZero, chartType, sortBy, limitN]);

  useEffect(() => {
    setHoveredIdx(null);
  }, [chartType, dimId, metricId, sortBy, limitN, hideZero]);

  const valueType = activeMetric?.valueType || 'currency';
  const fmtVal = (v: number) => {
    if (valueType === 'currency') return formatInr(v);
    if (valueType === 'minutes') return `${Math.round(v * 10) / 10} min`;
    return String(Math.round(v * 100) / 100);
  };
  const fmtTick = (v: number) => {
    if (valueType === 'currency') {
      return `₹${v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v}`;
    }
    if (valueType === 'minutes') return `${v}m`;
    return String(v);
  };

  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0);
  const maxVal = Math.max(valueType === 'currency' ? 100 : 4, ...data.map((d) => Math.max(0, d.value)));
  const activePoint = hoveredIdx !== null && data[hoveredIdx] ? data[hoveredIdx] : null;

  const width = 680;
  const height = 250;
  const padL = 56;
  const padR = 18;
  const padT = 20;
  const padB = 40;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const slotW = data.length > 0 ? innerW / data.length : innerW;
  const barW = Math.max(10, Math.min(38, slotW * 0.6));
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
    data.length >= 2
      ? `${linePath} L ${xAt(data.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xAt(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : '';

  const circularSlices = useMemo(() => {
    if (total <= 0) return [];
    let cumAngle = -Math.PI / 2;
    const radius = 42;
    const circumference = 2 * Math.PI * radius;
    let cumFrac = 0;

    return data.map((d) => {
      const fraction = d.value / total;
      const angle = fraction * Math.PI * 2;
      const startAngle = cumAngle;
      const endAngle = cumAngle + angle;
      cumAngle = endAngle;

      const x1 = 60 + 48 * Math.cos(startAngle);
      const y1 = 60 + 48 * Math.sin(startAngle);
      const x2 = 60 + 48 * Math.cos(endAngle);
      const y2 = 60 + 48 * Math.sin(endAngle);
      const largeArcFlag = angle > Math.PI ? 1 : 0;
      const piePath = `M 60 60 L ${x1.toFixed(2)} ${y1.toFixed(2)} A 48 48 0 ${largeArcFlag} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;

      const strokeLength = fraction * circumference;
      const dashOffset = -cumFrac * circumference;
      cumFrac += fraction;

      return {
        ...d,
        pct: Math.round(fraction * 100),
        fraction,
        piePath,
        strokeLength,
        dashOffset,
        circumference
      };
    });
  }, [data, total]);

  const handleResetControls = () => {
    if (!activeDim) return;
    setSortBy('default');
    setLimitN(12);
    setHideZero(true);
    setMetricId(activeDim.metrics[0]?.id || '');
    setChartType(activeDim.defaultType || 'bar');
  };

  const activeChartFilterCount = [
    Boolean(dimensions.length > 1 && activeDim?.id !== dimensions[0]?.id),
    Boolean(activeDim && activeDim.metrics.length > 1 && activeMetric?.id !== activeDim.metrics[0]?.id),
    sortBy !== 'default',
    limitN !== 12,
    !hideZero
  ].filter(Boolean).length;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-slate-900">{title}</h3>
            {activeMetric && (
              <span className="px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 text-[10px] font-bold">
                {activeMetric.label}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {activePoint ? (
              <>
                <strong className="text-slate-900">{activePoint.label}</strong>: {fmtVal(activePoint.value)}
                {activePoint.secondaryLabel ? ` · ${activePoint.secondaryLabel}` : ''}
              </>
            ) : (
              `${data.length} data point(s) · Total ${fmtVal(total)}`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">
          <div
            role="group"
            aria-label="Chart Type"
            className="inline-flex flex-wrap items-center gap-0.5 p-1 rounded-xl bg-slate-100 border border-slate-200 max-w-full"
          >
            {visibleChartTypes.map((opt) => {
              const active = chartType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChartType(opt.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    active
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowChartFilters((v) => !v)}
            aria-expanded={showChartFilters}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${
              showChartFilters || activeChartFilterCount > 0
                ? 'border-orange-300 bg-orange-50 text-orange-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeChartFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-bold leading-none">
                {activeChartFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {showChartFilters && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs animate-ui-fade">
          <div className="flex flex-wrap items-center gap-2">
            {dimensions.length > 1 && (
              <select
                value={activeDim?.id || ''}
                onChange={(e) => {
                  const nextDim = dimensions.find((d) => d.id === e.target.value);
                  setDimId(e.target.value);
                  if (nextDim) {
                    if (!nextDim.metrics.some((m) => m.id === metricId)) {
                      setMetricId(nextDim.metrics[0]?.id || '');
                    }
                    setChartType(nextDim.defaultType || 'bar');
                  }
                }}
                aria-label="Chart Dimension"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {dimensions.map((d) => (
                  <option key={d.id} value={d.id}>
                    Group: {d.label}
                  </option>
                ))}
              </select>
            )}

            {activeDim && activeDim.metrics.length > 1 && (
              <select
                value={activeMetric?.id || ''}
                onChange={(e) => setMetricId(e.target.value)}
                aria-label="Chart Metric"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {activeDim.metrics.map((m) => (
                  <option key={m.id} value={m.id}>
                    Metric: {m.label}
                  </option>
                ))}
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'default' | 'desc' | 'asc')}
              aria-label="Chart Sort Order"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              <option value="default">Order: Default</option>
              <option value="desc">Sort: Highest First</option>
              <option value="asc">Sort: Lowest First</option>
            </select>

            <select
              value={limitN}
              onChange={(e) => setLimitN(Number(e.target.value))}
              aria-label="Max Chart Items"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              <option value={5}>Show: Top 5</option>
              <option value={8}>Show: Top 8</option>
              <option value={12}>Show: Top 12</option>
              <option value={25}>Show: Top 25</option>
              <option value={0}>Show: All ({rawSeries.length})</option>
            </select>

            <button
              type="button"
              onClick={() => setHideZero((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition ${
                hideZero
                  ? 'border-orange-300 bg-orange-50 text-orange-800'
                  : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {hideZero ? 'Zero Values: Hidden' : 'Zero Values: Shown'}
            </button>
          </div>

          {(sortBy !== 'default' || limitN !== 12 || !hideZero || chartType !== (activeDim?.defaultType || 'bar') || activeChartFilterCount > 0) && (
            <button
              type="button"
              onClick={handleResetControls}
              className="text-[11px] font-semibold text-orange-600 hover:underline"
            >
              Reset chart view
            </button>
          )}
        </div>
      )}

      {data.length === 0 ? (
        <div className="h-[240px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-center px-4 text-xs text-slate-400">
          {emptyText}
        </div>
      ) : chartType === 'horizontal' ? (
        <div className="space-y-2.5">
          {data.map((d, idx) => {
            const pct = maxVal > 0 ? Math.max(4, Math.round((Math.max(0, d.value) / maxVal) * 100)) : 0;
            const sharePct = total > 0 ? Math.round((Math.max(0, d.value) / total) * 100) : 0;
            return (
              <div
                key={d.key}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="rounded-xl bg-slate-50/60 px-3 py-2 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-orange-100 text-orange-800 text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-slate-800 truncate">{d.label}</span>
                    {d.secondaryLabel && (
                      <span className="text-[11px] text-slate-400 truncate hidden sm:inline">
                        ({d.secondaryLabel})
                      </span>
                    )}
                  </div>
                  <div className="tabular-nums shrink-0 text-right">
                    <strong className="text-slate-900">{fmtVal(d.value)}</strong>
                    <span className="text-slate-400 ml-1.5">· {sharePct}%</span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200/70 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: d.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : chartType === 'pie' || chartType === 'donut' ? (
        total <= 0 ? (
          <div className="h-[240px] rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-center px-4 text-xs text-slate-400">
            {emptyText}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center py-1">
            <div className="md:col-span-5 flex flex-col items-center justify-center">
              <div className="relative w-48 h-48">
                <svg viewBox="0 0 120 120" className="w-full h-full">
                  {chartType === 'pie' ? (
                    circularSlices.length === 1 || circularSlices[0]?.fraction >= 0.9999 ? (
                      <circle
                        cx="60"
                        cy="60"
                        r="48"
                        fill={circularSlices[0].color}
                        className="cursor-pointer transition-opacity"
                        onMouseEnter={() => setHoveredIdx(0)}
                        onMouseLeave={() => setHoveredIdx(null)}
                      />
                    ) : (
                      circularSlices.map((s, idx) => (
                        <path
                          key={s.key}
                          d={s.piePath}
                          fill={s.color}
                          stroke="var(--surface-card, #ffffff)"
                          strokeWidth="1.5"
                          fillOpacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.65}
                          className="cursor-pointer transition-all duration-150"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                        />
                      ))
                    )
                  ) : (
                    <g transform="rotate(-90 60 60)">
                      <circle
                        cx="60"
                        cy="60"
                        r="42"
                        fill="none"
                        stroke="#e2e8f0"
                        strokeWidth="15"
                        strokeOpacity="0.45"
                      />
                      {circularSlices.map((s, idx) => (
                        <circle
                          key={s.key}
                          cx="60"
                          cy="60"
                          r="42"
                          fill="none"
                          stroke={s.color}
                          strokeWidth={hoveredIdx === idx ? 18 : 15}
                          strokeDasharray={`${s.strokeLength} ${s.circumference}`}
                          strokeDashoffset={s.dashOffset}
                          className="cursor-pointer transition-all duration-200"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                        />
                      ))}
                    </g>
                  )}
                </svg>

                {chartType === 'donut' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pointer-events-none">
                    <span className="text-[10px] font-bold uppercase text-slate-400 truncate max-w-[90px]">
                      {activePoint ? activePoint.label : 'Total'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {fmtVal(activePoint ? activePoint.value : total)}
                    </span>
                    {activePoint && (
                      <span className="text-[10px] font-bold text-orange-600">
                        {Math.round((activePoint.value / total) * 100)}%
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-7 space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {circularSlices.map((s, idx) => (
                <div
                  key={s.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className={`rounded-xl border px-3 py-2 text-xs space-y-1 transition-colors cursor-default ${
                    hoveredIdx === idx
                      ? 'border-orange-300 bg-orange-50/40'
                      : 'border-slate-200/80 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="font-bold text-slate-800 truncate">{s.label}</span>
                      {s.secondaryLabel && (
                        <span className="text-slate-400 truncate hidden sm:inline">({s.secondaryLabel})</span>
                      )}
                    </div>
                    <div className="font-extrabold text-slate-900 tabular-nums shrink-0">
                      {fmtVal(s.value)} <span className="text-slate-400 font-semibold">· {s.pct}%</span>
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
        )
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[440px] h-auto select-none"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <defs>
              <linearGradient id={`expAreaGrad-${gradUid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgb(var(--accent-500))" stopOpacity="0.34" />
                <stop offset="100%" stopColor="rgb(var(--accent-500))" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padT + innerH - ratio * innerH;
              const v = Math.round(maxVal * ratio);
              return (
                <g key={ratio}>
                  <line
                    x1={padL}
                    x2={width - padR}
                    y1={y}
                    y2={y}
                    stroke="#cbd5e1"
                    strokeOpacity="0.5"
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  />
                  {(ratio === 0 || ratio === 0.5 || ratio === 1) && (
                    <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
                      {fmtTick(v)}
                    </text>
                  )}
                </g>
              );
            })}

            {chartType === 'bar' ? (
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
                      rx={5}
                      fill={data.length <= 12 && d.color ? d.color : 'rgb(var(--accent-500))'}
                      fillOpacity={d.value > 0 ? (isHovered ? 1 : 0.85) : 0.15}
                    />
                  </g>
                );
              })
            ) : (
              <>
                {chartType === 'area' && data.length === 1 && (
                  <rect
                    x={xAt(0) - 24}
                    y={yAt(data[0].value)}
                    width={48}
                    height={Math.max(4, padT + innerH - yAt(data[0].value))}
                    rx={6}
                    fill={`url(#expAreaGrad-${gradUid})`}
                  />
                )}
                {chartType === 'area' && areaPath && <path d={areaPath} fill={`url(#expAreaGrad-${gradUid})`} />}
                {data.length >= 2 && (
                  <path
                    d={linePath}
                    fill="none"
                    stroke="rgb(var(--accent-600))"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {hoveredIdx !== null && data[hoveredIdx] && (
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
                {data.map((d, idx) => {
                  const cx = xAt(idx);
                  const cy = yAt(d.value);
                  const isHovered = hoveredIdx === idx;
                  return (
                    <g key={d.key}>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHovered || data.length === 1 ? 6 : 3.8}
                        fill={isHovered ? '#ffffff' : 'rgb(var(--accent-600))'}
                        stroke="rgb(var(--accent-600))"
                        strokeWidth={isHovered ? 2.5 : 1.75}
                      />
                      <rect
                        x={cx - Math.max(12, slotW / 2)}
                        y={padT}
                        width={Math.max(24, slotW)}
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
            )}

            {data.map((d, idx) => {
              if (idx % labelStride !== 0 && idx !== data.length - 1) return null;
              const x =
                chartType === 'bar'
                  ? padL + idx * slotW + slotW / 2
                  : xAt(idx);
              const shortLabel = d.label.length > 12 ? `${d.label.slice(0, 11)}…` : d.label;
              return (
                <text key={`lbl-${d.key}`} x={x} y={height - 12} textAnchor="middle" className="fill-slate-500 text-[10px]">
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
