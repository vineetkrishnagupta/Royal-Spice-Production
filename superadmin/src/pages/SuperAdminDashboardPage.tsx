import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  IndianRupee,
  Lock,
  MapPin,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
  Users
} from 'lucide-react';
import { SuperAdminLayout } from '../components/ui/SuperAdminLayout';
import { DashboardSkeleton } from '../components/ui/StateViews';
import { useToast } from '../components/ui/ToastContext';
import { api, ApiError } from '../services/api';
import { formatDateIst, formatDateTimeIst, formatInr } from '../utils/format';

function buildLast14DaysIst(rawPoints: Array<{ day_key: string; signups: number }>) {
  const map = new Map<string, number>();
  for (const p of rawPoints || []) {
    map.set(p.day_key, Number(p.signups || 0));
  }
  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
  const out: Array<{ key: string; label: string; value: number }> = [];
  for (let i = 13; i >= 0; i--) {
    const dt = new Date(nowIst.getTime() - i * 86400000);
    const key = dt.toISOString().slice(0, 10);
    const label = new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC'
    }).format(dt);
    out.push({ key, label, value: map.get(key) || 0 });
  }
  return out;
}

function buildLast6MonthsSeries(
  rawPoints: Array<{ monthKey: string; label: string; revenueInr: number; paymentCount: number }>
) {
  const map = new Map<string, { revenueInr: number; paymentCount: number }>();
  for (const p of rawPoints || []) {
    map.set(p.monthKey, {
      revenueInr: Number(p.revenueInr || 0),
      paymentCount: Number(p.paymentCount || 0)
    });
  }
  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
  const out: Array<{ key: string; label: string; value: number; count: number }> = [];
  for (let i = 5; i >= 0; i--) {
    const dt = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth() - i, 1));
    const key = dt.toISOString().slice(0, 7);
    const label = new Intl.DateTimeFormat('en-IN', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC'
    }).format(dt);
    const hit = map.get(key);
    out.push({
      key,
      label,
      value: hit?.revenueInr || 0,
      count: hit?.paymentCount || 0
    });
  }
  return out;
}

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / 86400000);
}

interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

function SubscriptionDonut({ slices, total }: { slices: DonutSlice[]; total: number }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const nonZero = slices.filter((s) => s.value > 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = nonZero.map((slice) => {
    const pct = total > 0 ? slice.value / total : 0;
    const length = pct * circumference;
    const dashOffset = -offset;
    offset += length;
    return { ...slice, pct: Math.round(pct * 100), length, dashOffset };
  });

  const activeSlice = segments.find((s) => s.label === hovered) || null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h2 className="font-bold text-slate-900">Subscription Health Split</h2>
          <p className="text-xs text-slate-500 mt-0.5">Live plan standing across active restaurants</p>
        </div>
        <Link to="/plans" className="text-xs font-semibold text-orange-600 hover:underline shrink-0">
          Manage Plans
        </Link>
      </div>

      {total === 0 ? (
        <div className="h-44 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-xs text-slate-400">
          No active tenant subscriptions yet.
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-5 my-auto">
          <div className="relative w-36 h-36 shrink-0">
            <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90">
              <circle
                cx="75"
                cy="75"
                r={radius}
                fill="transparent"
                stroke="#e2e8f0"
                strokeOpacity="0.45"
                strokeWidth="16"
              />
              {segments.map((seg) => (
                <circle
                  key={seg.label}
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth={hovered === seg.label ? '19' : '16'}
                  strokeDasharray={`${seg.length} ${circumference}`}
                  strokeDashoffset={seg.dashOffset}
                  className="transition-all cursor-pointer"
                  onMouseEnter={() => setHovered(seg.label)}
                  onMouseLeave={() => setHovered(null)}
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {activeSlice ? activeSlice.label : 'Total Plans'}
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                {activeSlice ? activeSlice.value : total}
              </div>
              {activeSlice && (
                <div className="text-[11px] font-semibold text-orange-600">{activeSlice.pct}%</div>
              )}
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {slices.map((s) => {
              const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
              return (
                <div
                  key={s.label}
                  onMouseEnter={() => setHovered(s.label)}
                  onMouseLeave={() => setHovered(null)}
                  className="flex items-center justify-between gap-2 text-xs rounded-lg px-2 py-1 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="font-semibold text-slate-700 truncate">{s.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="font-bold text-slate-900">{s.value}</span>
                    <span className="text-[11px] text-slate-400 w-9 text-right">{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function SuperAdminDashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(() => api.peek<any>('/super-admin/dashboard'));
  const [loading, setLoading] = useState(() => !api.peek<any>('/super-admin/dashboard'));
  const [refreshing, setRefreshing] = useState(false);
  const [trendMode, setTrendMode] = useState<'signups' | 'revenue'>('signups');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

  const loadDashboard = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const res = await api.get<any>(
          '/super-admin/dashboard',
          manual ? { forceRefresh: true } : undefined
        );
        setData(res);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load dashboard', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const signupSeries = useMemo(() => buildLast14DaysIst(data?.dailySignups || []), [data?.dailySignups]);
  const revenueSeries = useMemo(
    () => buildLast6MonthsSeries(data?.revenue?.monthlyRevenueTrend || []),
    [data?.revenue?.monthlyRevenueTrend]
  );

  const chartPoints =
    trendMode === 'signups'
      ? signupSeries.map((d) => ({ key: d.key, label: d.label, value: d.value, meta: `${d.value} signup(s)` }))
      : revenueSeries.map((m) => ({
          key: m.key,
          label: m.label,
          value: m.value,
          meta: `${formatInr(m.value)} · ${m.count} payment(s)`
        }));

  const maxChartVal = Math.max(trendMode === 'signups' ? 4 : 100, ...chartPoints.map((p) => p.value));
  const totalChartSum = chartPoints.reduce((s, p) => s + p.value, 0);
  const hoveredChartPoint =
    hoveredBarIdx !== null && chartPoints[hoveredBarIdx] ? chartPoints[hoveredBarIdx] : null;

  const totalPlanTenants = (data?.planDistribution || []).reduce(
    (sum: number, p: any) => sum + Number(p.tenant_count || 0),
    0
  );
  const totalSubs =
    (data?.subscriptions?.trial || 0) +
    (data?.subscriptions?.active || 0) +
    (data?.subscriptions?.gracePeriod || 0) +
    (data?.subscriptions?.expired || 0) +
    (data?.subscriptions?.suspended || 0) +
    (data?.subscriptions?.cancelled || 0);

  const totalBizTenants = (data?.businessTypes || []).reduce(
    (sum: number, b: any) => sum + Number(b.count || 0),
    0
  );
  const totalCityTenants = (data?.topCities || []).reduce(
    (sum: number, c: any) => sum + Number(c.count || 0),
    0
  );
  const onboardingTotal =
    (data?.tenants?.onboardingCompleted || 0) + (data?.tenants?.onboardingPending || 0);
  const onboardingPct =
    onboardingTotal > 0
      ? Math.round(((data?.tenants?.onboardingCompleted || 0) / onboardingTotal) * 100)
      : 0;

  return (
    <SuperAdminLayout title="Dashboard">
      {loading || !data ? (
        <DashboardSkeleton />
      ) : (
        <div className="space-y-5">
          {/* Quick Header Action Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                <Activity className="w-3.5 h-3.5" /> Multi-Tenant Platform Live
              </span>
              <span>
                <strong>{data.tenants.total}</strong> Active-pool Restaurants ·{' '}
                <strong>{data.infrastructure?.activeBranches ?? 0}</strong> Branches ·{' '}
                <strong>{data.infrastructure?.activeUsers ?? 0}</strong> Users
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/tenants"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 transition"
              >
                <Building2 className="w-3.5 h-3.5" /> All Restaurants
              </Link>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Audit Trail
              </Link>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => loadDashboard(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Row 1: Primary Platform KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link
              to="/tenants"
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-orange-300 transition block"
            >
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Total Restaurants</span>
                <Building2 className="w-5 h-5 text-orange-600" />
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                  {data.tenants.total}
                </span>
                {(data.tenants.newLast7d || 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                    +{data.tenants.newLast7d} / 7d
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                {data.tenants.active} Active · {data.tenants.suspended} Suspended · {data.tenants.archived || 0} Archived
              </div>
            </Link>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Active & Trial Plans</span>
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
                  {data.subscriptions.active + data.subscriptions.trial}
                </span>
                {(data.subscriptions.expiringSoon7d || 0) > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold">
                    {data.subscriptions.expiringSoon7d} expiring ≤7d
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                {data.subscriptions.trial} Trial · {data.subscriptions.active} Paid Active
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Grace / Expired</span>
                <PauseCircle className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
                {data.subscriptions.gracePeriod + data.subscriptions.expired}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                {data.subscriptions.gracePeriod} Grace · {data.subscriptions.expired} Expired
                {(data.subscriptions.suspended || 0) > 0 ? ` · ${data.subscriptions.suspended} Halted` : ''}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
                <span>Subscription Revenue</span>
                <IndianRupee className="w-5 h-5 text-blue-600" />
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2 tabular-nums">
                {formatInr(data.revenue.totalSubscriptionRevenueInr)}
              </div>
              <div className="text-xs text-slate-500 mt-1.5">
                This month: <strong>{formatInr(data.revenue.paidThisMonthInr || 0)}</strong> ({data.revenue.subscriptionPaymentsCount} paid
                {(data.revenue.pendingCount || 0) > 0 ? ` · ${data.revenue.pendingCount} pending` : ''})
              </div>
            </div>
          </div>

          {/* Row 2: Platform Footprint, Onboarding & Security Health */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
                <span>Onboarding Completion</span>
                <Sparkles className="w-4 h-4 text-orange-600" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-extrabold text-slate-900 tabular-nums">{onboardingPct}%</span>
                <span className="text-[11px] text-slate-500">
                  {data.tenants.onboardingCompleted || 0} done · {data.tenants.onboardingPending || 0} pending
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${onboardingPct}%` }}
                />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
                <span>Platform Footprint</span>
                <Store className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                {data.infrastructure?.activeBranches ?? 0}{' '}
                <span className="text-xs font-semibold text-slate-500">Branches</span>
              </div>
              <div className="text-xs text-slate-500">
                {data.infrastructure?.activeUsers ?? 0} active staff/owner accounts
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
                <span>Auth & Account Security</span>
                <Lock
                  className={`w-4 h-4 ${
                    (data.infrastructure?.lockedUsers || 0) > 0 ? 'text-red-600' : 'text-emerald-600'
                  }`}
                />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                {data.infrastructure?.activeLogins24h ?? 0}{' '}
                <span className="text-xs font-semibold text-slate-500">logins / 24h</span>
              </div>
              <div className="text-xs text-slate-500">
                <span
                  className={
                    (data.infrastructure?.lockedUsers || 0) > 0 ? 'text-red-700 font-semibold' : ''
                  }
                >
                  {data.infrastructure?.lockedUsers ?? 0} locked
                </span>{' '}
                · {data.infrastructure?.pendingResetTokens ?? 0} active reset tokens
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-slate-500">
                <span>Signup Velocity</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                {data.tenants.newLast30d || 0}{' '}
                <span className="text-xs font-semibold text-slate-500">last 30 days</span>
              </div>
              <div className="text-xs text-slate-500">
                {data.tenants.newLast7d || 0} in last 7 days · Avg{' '}
                {data.tenants.total > 0
                  ? ((data.infrastructure?.activeUsers || 0) / data.tenants.total).toFixed(1)
                  : '0'}{' '}
                users/tenant
              </div>
            </div>
          </div>

          {/* Row 3: Growth & Revenue Chart + Subscription Health Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                <div>
                  <h2 className="font-bold text-slate-900">
                    {trendMode === 'signups'
                      ? 'Restaurant Signups (Last 14 Days · IST)'
                      : 'Monthly Subscription Revenue (Last 6 Months · IST)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {hoveredChartPoint ? (
                      <>
                        <strong className="text-slate-900">{hoveredChartPoint.label}:</strong>{' '}
                        <span className="text-orange-700 font-semibold">{hoveredChartPoint.meta}</span>
                      </>
                    ) : trendMode === 'signups' ? (
                      `${totalChartSum} registration(s) in the last 14 days`
                    ) : (
                      `${formatInr(totalChartSum)} collected across last 6 months`
                    )}
                  </p>
                </div>

                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setTrendMode('signups');
                      setHoveredBarIdx(null);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      trendMode === 'signups'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" /> Signups (14d)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrendMode('revenue');
                      setHoveredBarIdx(null);
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      trendMode === 'revenue'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" /> Revenue (6m)
                  </button>
                </div>
              </div>

              {totalChartSum === 0 ? (
                <div className="h-44 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex flex-col items-center justify-center text-xs text-slate-400">
                  <BarChart3 className="w-6 h-6 text-slate-300 mb-1.5" />
                  {trendMode === 'signups'
                    ? 'No restaurant registrations in the last 14 days.'
                    : 'No paid subscription transactions recorded in the last 6 months yet.'}
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 600 190"
                    className="w-full min-w-[420px] h-auto select-none"
                    onMouseLeave={() => setHoveredBarIdx(null)}
                  >
                    {[0, 0.5, 1].map((ratio) => {
                      const y = 18 + (1 - ratio) * 132;
                      const val = Math.round(maxChartVal * ratio);
                      const label =
                        trendMode === 'revenue'
                          ? `₹${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}`
                          : String(val);
                      return (
                        <g key={ratio}>
                          <line
                            x1={46}
                            x2={586}
                            y1={y}
                            y2={y}
                            stroke="#cbd5e1"
                            strokeOpacity="0.45"
                            strokeDasharray={ratio === 0 ? undefined : '4 4'}
                          />
                          <text
                            x={40}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-slate-400 text-[10px] tabular-nums"
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}

                    {chartPoints.map((pt, idx) => {
                      const slotW = (586 - 46) / chartPoints.length;
                      const barW = Math.max(10, Math.min(36, slotW * 0.58));
                      const barH = pt.value > 0 ? Math.max(4, (pt.value / maxChartVal) * 132) : 0;
                      const x = 46 + idx * slotW + (slotW - barW) / 2;
                      const y = 150 - barH;
                      const active = hoveredBarIdx === idx;
                      const showLabel =
                        chartPoints.length <= 7 || idx % 2 === 0 || idx === chartPoints.length - 1;

                      return (
                        <g
                          key={pt.key}
                          onMouseEnter={() => setHoveredBarIdx(idx)}
                          className="cursor-pointer"
                        >
                          <rect
                            x={46 + idx * slotW}
                            y={14}
                            width={slotW}
                            height={150}
                            fill="transparent"
                          />
                          <rect
                            x={x}
                            y={barH > 0 ? y : 148}
                            width={barW}
                            height={barH > 0 ? barH : 2}
                            rx={4}
                            fill={
                              barH === 0
                                ? '#cbd5e1'
                                : trendMode === 'revenue'
                                ? active
                                  ? '#1d4ed8'
                                  : '#3b82f6'
                                : active
                                ? '#c2410c'
                                : '#ea580c'
                            }
                            fillOpacity={barH === 0 ? 0.35 : 0.92}
                          />
                          {showLabel && (
                            <text
                              x={x + barW / 2}
                              y={170}
                              textAnchor="middle"
                              className="fill-slate-500 text-[10px]"
                            >
                              {pt.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              <SubscriptionDonut
                total={totalSubs}
                slices={[
                  { label: 'Free Trial', value: data.subscriptions.trial || 0, color: '#3b82f6' },
                  { label: 'Paid Active', value: data.subscriptions.active || 0, color: '#10b981' },
                  { label: 'Grace Period', value: data.subscriptions.gracePeriod || 0, color: '#f59e0b' },
                  { label: 'Expired', value: data.subscriptions.expired || 0, color: '#ef4444' },
                  {
                    label: 'Halted / Cancelled',
                    value: (data.subscriptions.suspended || 0) + (data.subscriptions.cancelled || 0),
                    color: '#64748b'
                  }
                ]}
              />
            </div>
          </div>

          {/* Row 4: Subscription Plan Breakdown + Business Types + Top Cities & Payment Channels */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900">Tenants by Subscription Plan</h2>
                <Link to="/plans" className="text-xs font-semibold text-orange-600 hover:underline">
                  Edit Plans
                </Link>
              </div>
              <div className="space-y-3">
                {data.planDistribution.map((p: any) => {
                  const pct =
                    totalPlanTenants > 0 ? Math.round((Number(p.tenant_count || 0) / totalPlanTenants) * 100) : 0;
                  return (
                    <div
                      key={p.code}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-bold text-slate-900">{p.name}</span>
                          <span className="ml-2 text-[11px] text-slate-500">
                            {formatInr(p.price_inr || 0)} / {p.billing_cycle}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-lg font-extrabold text-orange-600 tabular-nums">
                            {p.tenant_count}
                          </span>
                          <span className="ml-1 text-[11px] text-slate-500">({pct}%)</span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-orange-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 gap-2">
                        <span>
                          {p.active_count || 0} Active · {p.trial_count || 0} Trial · {p.at_risk_count || 0} At-risk
                        </span>
                        <span className="font-semibold text-slate-700 tabular-nums">
                          Rev: {formatInr(p.revenue_inr || 0)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
              <h2 className="font-bold text-slate-900">Business Formats</h2>
              {(data.businessTypes || []).length === 0 ? (
                <div className="text-xs text-slate-400">No tenants registered yet.</div>
              ) : (
                <div className="space-y-3">
                  {data.businessTypes.map((bt: any) => {
                    const pct =
                      totalBizTenants > 0 ? Math.round((Number(bt.count) / totalBizTenants) * 100) : 0;
                    return (
                      <div key={bt.business_type} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 capitalize">
                            {(bt.business_type || 'restaurant').replace('_', ' ')}
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {bt.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-bold text-slate-700">Payment Channels</div>
                {(data.revenue?.byMethod || []).length === 0 ? (
                  <div className="text-xs text-slate-400">No subscription payments recorded yet.</div>
                ) : (
                  <div className="space-y-1.5">
                    {data.revenue.byMethod.map((m: any) => (
                      <div key={m.payment_method} className="flex items-center justify-between text-xs">
                        <span className="uppercase font-semibold text-slate-600">
                          {m.payment_method.replace('_', ' ')} ({m.count})
                        </span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatInr(m.total_inr)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-orange-600" /> Top Cities & Regions
                </h2>
                <span className="text-[11px] text-slate-500">Active footprint</span>
              </div>
              {(data.topCities || []).length === 0 ? (
                <div className="text-xs text-slate-400">No city distribution data yet.</div>
              ) : (
                <div className="space-y-2.5">
                  {data.topCities.map((c: any) => {
                    const pct =
                      totalCityTenants > 0 ? Math.round((Number(c.count) / totalCityTenants) * 100) : 0;
                    return (
                      <div key={`${c.city}-${c.state || ''}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800 truncate">
                            {c.city}
                            {c.state ? <span className="text-slate-400 font-normal">, {c.state}</span> : ''}
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums shrink-0">
                            {c.count} <span className="text-slate-400 font-normal">({pct}%)</span>
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Row 5: Expiring / Attention Subscriptions + Recently Registered Restaurants */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Attention Needed */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <h2 className="font-bold text-sm text-slate-900">
                    Renewals & Expired Subscriptions
                  </h2>
                </div>
                <Link to="/tenants" className="text-xs font-semibold text-orange-600 hover:underline">
                  View All
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {(data.expiringTenants || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    No expiring or overdue subscriptions in the next 14 days.
                  </div>
                ) : (
                  data.expiringTenants.map((item: any) => {
                    const left = daysUntil(item.expires_at);
                    const overdue = left !== null && left <= 0;
                    return (
                      <Link
                        key={item.id}
                        to={`/tenants/${item.id}?tab=billing`}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                              {item.display_name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-600">
                              {item.plan_name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.owner_name || 'Owner'} {item.owner_mobile ? `· ${item.owner_mobile}` : ''}
                            {item.city ? ` · ${item.city}` : ''}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              item.subscription_status === 'expired' || overdue
                                ? 'bg-red-100 text-red-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {item.subscription_status === 'expired' || overdue
                              ? 'Expired'
                              : `${left}d left`}
                          </span>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {formatDateIst(item.expires_at)}
                          </div>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>

            {/* Recent Signups */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-orange-600" />
                  <h2 className="font-bold text-sm text-slate-900">Recently Registered Restaurants</h2>
                </div>
                <Link
                  to="/tenants"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
                >
                  All Tenants <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {(data.recentTenants || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No restaurants registered yet.</div>
                ) : (
                  data.recentTenants.map((rt: any) => (
                    <Link
                      key={rt.id}
                      to={`/tenants/${rt.id}`}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                            {rt.display_name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              rt.onboarding_completed
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {rt.onboarding_completed ? 'Onboarded' : 'Setup Pending'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          <span className="font-mono text-orange-700">{rt.slug}</span>
                          {rt.city ? ` · ${rt.city}` : ''} · {rt.user_count} users · {rt.branch_count} branches
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {rt.plan_name || 'Trial'}
                        </span>
                        <div className="text-[11px] text-slate-400">{formatDateIst(rt.created_at)}</div>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Row 6: Recent Subscription Payments & Platform Security Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  <h2 className="font-bold text-sm text-slate-900">Recent Subscription Payments</h2>
                </div>
                <Link to="/tenants" className="text-xs font-semibold text-orange-600 hover:underline">
                  Tenants
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Restaurant</th>
                      <th className="px-4 py-2.5 font-semibold">Plan / Method</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.recentPayments || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                          No subscription payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.recentPayments.map((p: any) => (
                        <tr key={p.id}>
                          <td className="px-4 py-2.5">
                            <Link
                              to={`/tenants/${p.tenant_id}?tab=billing`}
                              className="font-semibold text-slate-900 hover:text-orange-600"
                            >
                              {p.tenant_name}
                            </Link>
                            <div className="text-[11px] text-slate-400">{formatDateTimeIst(p.paid_at)}</div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            <div className="font-medium text-slate-800">{p.plan_name}</div>
                            <div className="text-[11px] uppercase text-slate-400">{p.payment_method}</div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums text-slate-900">
                            {formatInr(p.amount_inr)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                p.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <h2 className="font-bold text-sm text-slate-900">Recent Platform & Security Events</h2>
                </div>
                <Link to="/settings" className="text-xs font-semibold text-orange-600 hover:underline">
                  Full Audit Log
                </Link>
              </div>
              <div className="divide-y divide-slate-100">
                {(data.recentAuditLogs || []).length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">No audit events recorded yet.</div>
                ) : (
                  data.recentAuditLogs.map((log: any) => (
                    <div key={log.id} className="px-5 py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 font-mono text-[10px] font-semibold">
                            {log.action}
                          </span>
                          {log.tenant_id ? (
                            <Link
                              to={`/tenants/${log.tenant_id}?tab=audit`}
                              className="font-semibold text-slate-800 hover:text-orange-600 truncate"
                            >
                              {log.tenant_name || 'Tenant'}
                            </Link>
                          ) : (
                            <span className="font-semibold text-slate-600">Platform</span>
                          )}
                        </div>
                        <div className="text-slate-600 truncate mt-0.5">{log.summary || '—'}</div>
                      </div>
                      <div className="text-right shrink-0 text-[11px] text-slate-400 whitespace-nowrap">
                        <div>{log.actor_username || log.actor_scope}</div>
                        <div>{formatDateTimeIst(log.created_at)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 text-slate-200 p-5 text-xs">
            <strong>Platform Oversight & Tenant Isolation Active:</strong> Super Admin can inspect each restaurant&apos;s orders, invoices, staff, customers, menu catalog, and floor setup from <strong>Restaurants → View Details</strong>, while tenant-to-tenant POS isolation remains strictly enforced and every administrative action is audit-logged.
          </div>
        </div>
      )}
    </SuperAdminLayout>
  );
}
