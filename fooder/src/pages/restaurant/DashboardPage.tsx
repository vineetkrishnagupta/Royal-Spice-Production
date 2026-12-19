import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChefHat,
  CreditCard,
  Grid2x2,
  IndianRupee,
  Percent,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Copy,
  Users,
  UtensilsCrossed,
  Wallet
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import {
  DonutBreakdownChart,
  RankedBarListCard,
  SalesTrendChart
} from '../../components/dashboard/DashboardCharts';
import { ORDER_STATUS_STYLE } from '../../components/orders/RefundModal';
import { DashboardSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst, formatInr, todayDateInputIst } from '../../utils/format';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

const ORDER_TYPE_COLOR: Record<string, string> = {
  dine_in: '#10b981',
  takeaway: '#3b82f6',
  delivery: '#f97316'
};

const ORDER_TYPE_LABEL: Record<string, string> = {
  dine_in: 'Dine-In',
  takeaway: 'Takeaway',
  delivery: 'Delivery'
};

const PAYMENT_COLOR: Record<string, string> = {
  upi: '#10b981',
  cash: '#3b82f6',
  card: '#8b5cf6',
  other: '#f59e0b'
};

export function DashboardPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const today = todayDateInputIst();

  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<any>(() => api.peek<any>(`/reports/dashboard?from=${today}&to=${today}`));
  const [loading, setLoading] = useState(() => !api.peek<any>(`/reports/dashboard?from=${today}&to=${today}`));
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(
    async (isManualRefresh = false) => {
      const key = `/reports/dashboard?from=${from}&to=${to}`;
      const cached = !isManualRefresh ? api.peek<any>(key) : null;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await api.get<any>(key, isManualRefresh ? { forceRefresh: true } : undefined);
        setData(res);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load dashboard', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [from, to, showToast]
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const yesterday = shiftIsoDate(today, -1);
  const last7From = shiftIsoDate(today, -6);
  const last30From = shiftIsoDate(today, -29);
  const monthStart = `${today.slice(0, 7)}-01`;

  const applyPreset = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
  };

  const presets = [
    { label: 'Today', f: today, t: today },
    { label: 'Yesterday', f: yesterday, t: yesterday },
    { label: '7 Days', f: last7From, t: today },
    { label: '30 Days', f: last30From, t: today },
    { label: 'This Month', f: monthStart, t: today }
  ];

  const summary = data?.summary;
  const live = data?.liveStatus;

  const grossSales = Number(summary?.grossSales || 0);
  const paidTotal = Number(summary?.paidTotal || 0);
  const collectionPct = grossSales > 0 ? Math.min(100, Math.round((paidTotal / grossSales) * 100)) : 0;

  const cgst = Number(summary?.cgstTotal || 0);
  const sgst = Number(summary?.sgstTotal || 0);
  const igst = Number(summary?.igstTotal || 0);
  const totalTax = Number(summary?.totalTax || 0);
  const cgstShare = totalTax > 0 ? Math.round((cgst / totalTax) * 100) : 0;
  const sgstShare = totalTax > 0 ? Math.round((sgst / totalTax) * 100) : 0;
  const igstShare = totalTax > 0 ? Math.max(0, 100 - cgstShare - sgstShare) : 0;

  return (
    <AppLayout title="Restaurant Dashboard">
      <div className="space-y-5">
        {/* Date Filter & Quick Presets Toolbar */}
        <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {presets.map((p) => {
              const active = from === p.f && to === p.t;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyPreset(p.f, p.t)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    active
                      ? 'bg-orange-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <span className="text-xs font-semibold text-slate-500 hidden sm:inline">IST Range:</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="flex-1 sm:flex-initial min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm"
            />
            <span className="text-slate-400 text-xs">to</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="flex-1 sm:flex-initial min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:text-sm"
            />
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadDashboard(true)}
              title="Refresh dashboard metrics"
              className="p-2 rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {loading || !data ? (
          <DashboardSkeleton />
        ) : (
          <>
            {/* Live Operational Status Strip (Right Now) */}
            {live && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <Link
                  to={hasPermission('pos:view') ? '/app/pos' : '/app/tables'}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 hover:border-orange-400 transition shadow-sm flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Live Floor Tables</div>
                    <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                      {live.tables?.occupied || 0} / {live.tables?.total || 0}{' '}
                      <span className="text-xs font-semibold text-slate-500">occupied</span>
                    </div>
                    <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                      {live.tables?.available || 0} Free
                      {Number(live.tables?.reserved || 0) > 0 ? ` · ${live.tables.reserved} Reserved` : ''}
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                    <Grid2x2 className="w-5 h-5" />
                  </span>
                </Link>

                <Link
                  to={hasPermission('kot:view') ? '/app/kitchen' : '/app/orders'}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 hover:border-orange-400 transition shadow-sm flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Kitchen Queue</div>
                    <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                      {(live.kitchen?.new_kots || 0) + (live.kitchen?.preparing_kots || 0)}{' '}
                      <span className="text-xs font-semibold text-slate-500">active KOTs</span>
                    </div>
                    <div className="text-[11px] text-amber-700 font-semibold mt-0.5">
                      {live.kitchen?.new_kots || 0} New · {live.kitchen?.preparing_kots || 0} Prep · {live.kitchen?.ready_kots || 0} Ready
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                    <ChefHat className="w-5 h-5" />
                  </span>
                </Link>

                <Link
                  to="/app/orders"
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 hover:border-orange-400 transition shadow-sm flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Active Open Orders</div>
                    <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                      {live.openOrders?.count || 0}{' '}
                      <span className="text-xs font-semibold text-slate-500">open</span>
                    </div>
                    <div className="text-[11px] text-rose-700 font-semibold mt-0.5 tabular-nums">
                      Due: {formatInr(live.openOrders?.dueAmount || 0)}
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                    <Wallet className="w-5 h-5" />
                  </span>
                </Link>

                <Link
                  to="/app/menu"
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 hover:border-orange-400 transition shadow-sm flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Menu Availability</div>
                    <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 tabular-nums">
                      {Math.max(0, (live.menu?.total_items || 0) - (live.menu?.out_of_stock || 0))} / {live.menu?.total_items || 0}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {live.menu?.total_categories || 0} Categories · {live.menu?.out_of_stock || 0} Out of stock
                    </div>
                  </div>
                  <span className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                    <UtensilsCrossed className="w-5 h-5" />
                  </span>
                </Link>
              </div>
            )}

            {/* 6 Financial & Order KPIs for Selected Date Range */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                  <span>Gross Sales</span>
                  <IndianRupee className="w-4 h-4 text-orange-600" />
                </div>
                <div className="text-xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
                  {formatInr(summary.grossSales)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Net Excl. Tax: {formatInr(summary.netSales)}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                  <span>Collected</span>
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="text-xl font-extrabold text-emerald-700 mt-1.5 tabular-nums">
                  {formatInr(summary.paidTotal)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {collectionPct}% of billed · {summary.paidOrdersCount || 0} paid
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                  <span>Pending Due</span>
                  <Wallet className="w-4 h-4 text-rose-500" />
                </div>
                <div
                  className={`text-xl font-extrabold mt-1.5 tabular-nums ${
                    Number(summary.dueTotal) > 0 ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  {formatInr(summary.dueTotal)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {summary.unpaidOrdersCount || 0} unpaid order(s)
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                  <span>Total Orders</span>
                  <ShoppingBag className="w-4 h-4 text-blue-600" />
                </div>
                <div className="text-xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
                  {summary.totalOrders}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  AOV: {formatInr(summary.averageOrderValue)} · {summary.totalItemsSold || 0} items
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                  <span>GST Tax</span>
                  <Percent className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="text-xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
                  {formatInr(summary.totalTax)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  Svc Charge: {formatInr(summary.serviceChargeTotal)}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                  <span>Discounts & Loss</span>
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                </div>
                <div className="text-xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
                  {formatInr(summary.discountTotal)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {summary.cancelledOrders} cancelled · Refunds: {formatInr(summary.refundTotal || 0)}
                </div>
              </div>
            </div>

            {/* Live Operational Insights & One-Click Shift Digest */}
            {(() => {
              const payments = data.paymentSummary || [];
              const topPayment = payments[0];
              const cancelRate =
                summary.ordersCount > 0
                  ? Math.round((Number(summary.cancelledOrders || 0) / Number(summary.ordersCount)) * 100)
                  : 0;
              const openDueAmt = Number(live?.openOrders?.dueAmount || 0);
              const copyDigest = async () => {
                const lines = [
                  `Shift Summary (${data.range.from} to ${data.range.to})`,
                  `Gross Sales: ${formatInr(summary.grossSales)} | Net: ${formatInr(summary.netSales)}`,
                  `Collected: ${formatInr(summary.paidTotal)} (${collectionPct}%) | Orders: ${summary.ordersCount}`,
                  `GST Total: ${formatInr(totalTax)} (CGST ${formatInr(cgst)} + SGST ${formatInr(sgst)} + IGST ${formatInr(igst)})`,
                  `Open Due Balance: ${formatInr(openDueAmt)} | Cancelled: ${summary.cancelledOrders} (${cancelRate}%)`
                ];
                if (topPayment) {
                  lines.push(`Top Payment Mode: ${String(topPayment.payment_method).toUpperCase()} (${formatInr(topPayment.total)})`);
                }
                try {
                  await navigator.clipboard.writeText(lines.join('\n'));
                  showToast('Shift summary copied to clipboard', 'success');
                } catch {
                  showToast('Clipboard permission unavailable in browser', 'warning');
                }
              };

              return (
                <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 min-w-0">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                      <Sparkles className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                      Live Pulse:
                    </span>
                    <span>
                      Collection <strong className="text-emerald-700 tabular-nums">{collectionPct}%</strong>
                    </span>
                    {topPayment && (
                      <span>
                        Top channel{' '}
                        <strong className="text-slate-900 uppercase">
                          {topPayment.payment_method}
                        </strong>{' '}
                        ({formatInr(topPayment.total)})
                      </span>
                    )}
                    {openDueAmt > 0 && (
                      <Link
                        to={hasPermission('pos:view') ? '/app/pos' : '/app/orders'}
                        className="text-rose-700 font-semibold hover:underline"
                      >
                        {formatInr(openDueAmt)} pending collection →
                      </Link>
                    )}
                    {cancelRate > 5 && (
                      <span className="text-amber-700 font-semibold">
                        Cancellation rate {cancelRate}%
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={copyDigest}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition active:scale-[0.98] shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Shift Digest</span>
                  </button>
                </div>
              );
            })()}

            {/* Row 1 Charts: Hourly / Daily Sales Trend + Order Channel Donut */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 min-w-0">
                <SalesTrendChart
                  points={data.salesTrend || []}
                  granularity={data.trendGranularity || 'hour'}
                  from={data.range.from}
                  to={data.range.to}
                />
              </div>

              <div className="lg:col-span-4 min-w-0">
                <DonutBreakdownChart
                  title="Order Channels"
                  subtitle="Sales share by service mode"
                  emptyText="No orders in selected date range."
                  segments={(data.orderTypeBreakdown || []).map((ot: any) => ({
                    key: ot.orderType,
                    label: ORDER_TYPE_LABEL[ot.orderType] || ot.orderType,
                    value: Number(ot.grossSales || 0),
                    sublabel: `${ot.orders} orders`,
                    color: ORDER_TYPE_COLOR[ot.orderType] || '#64748b'
                  }))}
                />
              </div>
            </div>

            {/* Row 2 Charts: Payment Methods Donut + Category Sales Bars + Tax & Cashier Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 min-w-0">
                <DonutBreakdownChart
                  title="Payment Methods"
                  subtitle="Completed collections by mode"
                  emptyText="No completed payments recorded in this date range."
                  segments={(data.paymentSummary || []).map((p: any) => ({
                    key: p.payment_method,
                    label: String(p.payment_method).toUpperCase(),
                    value: Number(p.total || 0),
                    sublabel: `${p.count} tx`,
                    color: PAYMENT_COLOR[p.payment_method] || '#64748b'
                  }))}
                />
              </div>

              <div className="lg:col-span-4 min-w-0">
                <RankedBarListCard
                  title="Category-wise Sales"
                  subtitle="Top categories by revenue"
                  emptyText="No category sales in selected date range."
                  accentColor="bg-emerald-500"
                  rows={(data.categorySales || []).map((c: any) => ({
                    key: c.categoryName,
                    label: c.categoryName,
                    amount: Number(c.totalSales || 0),
                    countLabel: `${c.quantitySold} sold`
                  }))}
                />
              </div>

              <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div>
                    <h3 className="font-bold text-slate-900">GST Breakup & Deductions</h3>
                    <p className="text-xs text-slate-500 mt-0.5">CGST / SGST / IGST composition</p>
                  </div>

                  {totalTax > 0 ? (
                    <div className="space-y-2">
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                        {cgstShare > 0 && (
                          <div className="bg-blue-500 h-full" style={{ width: `${cgstShare}%` }} title={`CGST ${cgstShare}%`} />
                        )}
                        {sgstShare > 0 && (
                          <div className="bg-emerald-500 h-full" style={{ width: `${sgstShare}%` }} title={`SGST ${sgstShare}%`} />
                        )}
                        {igstShare > 0 && (
                          <div className="bg-orange-500 h-full" style={{ width: `${igstShare}%` }} title={`IGST ${igstShare}%`} />
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                        <div className="rounded-xl bg-slate-50/70 p-2 border border-slate-200">
                          <div className="text-[10px] font-bold text-blue-600 uppercase">CGST</div>
                          <div className="font-extrabold text-slate-900">{formatInr(cgst)}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50/70 p-2 border border-slate-200">
                          <div className="text-[10px] font-bold text-emerald-600 uppercase">SGST</div>
                          <div className="font-extrabold text-slate-900">{formatInr(sgst)}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50/70 p-2 border border-slate-200">
                          <div className="text-[10px] font-bold text-orange-600 uppercase">IGST</div>
                          <div className="font-extrabold text-slate-900">{formatInr(igst)}</div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-50/60 border border-slate-200 p-3 text-xs text-slate-400">
                      No tax collected in selected range.
                    </div>
                  )}
                </div>

                {/* Staff / Cashier Collection Leaderboard */}
                <div className="space-y-2 pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-orange-600" /> Staff Collections
                    </span>
                    {hasPermission('reports:view') && (
                      <Link to="/app/reports" className="text-orange-600 hover:underline font-semibold">
                        All Reports →
                      </Link>
                    )}
                  </div>
                  {(data.cashierSummary || []).length === 0 ? (
                    <div className="text-xs text-slate-400">No payments collected in this range.</div>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {data.cashierSummary.map((cs: any) => (
                        <div
                          key={cs.cashierName}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/70 px-2.5 py-1.5"
                        >
                          <span className="font-semibold text-slate-700 truncate">
                            {cs.cashierName}{' '}
                            <span className="text-slate-400 font-normal">({cs.paymentCount} tx)</span>
                          </span>
                          <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                            {formatInr(cs.totalCollected)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Row 3: Top-Selling Items Bar Chart + Order Pipeline & Recent Orders */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 min-w-0">
                <RankedBarListCard
                  title="Top-Selling Dishes"
                  subtitle="Best performers ranked by revenue & quantity"
                  emptyText="No items sold in this date range."
                  accentColor="bg-orange-600"
                  rows={(data.topItems || []).map((it: any) => ({
                    key: it.name,
                    label: it.name,
                    amount: Number(it.total_sales || 0),
                    countLabel: `${it.quantity_sold} sold`
                  }))}
                />
              </div>

              <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-900">Orders Pipeline & Recent Tickets</h3>
                    <p className="text-xs text-slate-500">Order statuses & latest orders in selected range</p>
                  </div>
                  <Link
                    to="/app/orders"
                    className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:underline"
                  >
                    View All Orders <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {/* Status Distribution Pills */}
                {(data.orderStatusBreakdown || []).length > 0 && (
                  <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 bg-slate-50/60 flex flex-wrap gap-2 text-xs">
                    {data.orderStatusBreakdown.map((st: any) => (
                      <span
                        key={st.status}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold capitalize ${
                          ORDER_STATUS_STYLE[st.status] || 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        <span>{st.status?.replace('_', ' ')}</span>
                        <span className="font-extrabold tabular-nums">({st.count})</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex-1 divide-y divide-slate-100 text-xs overflow-x-auto">
                  {(data.recentOrders || []).length === 0 ? (
                    <div className="p-8 text-center text-slate-400">
                      No orders created in this date range.
                    </div>
                  ) : (
                    data.recentOrders.map((ord: any) => (
                      <Link
                        key={ord.id}
                        to={`/app/orders/${ord.id}`}
                        className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">{ord.order_number}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                ORDER_STATUS_STYLE[ord.status] || 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {ord.status?.replace('_', ' ')}
                            </span>
                            <span className="text-[11px] font-semibold uppercase text-slate-500">
                              {ord.order_type?.replace('_', ' ')}
                              {ord.table_number ? ` · Table ${ord.table_number}` : ''}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {ord.customer_name || 'Walk-in'} · {formatDateTimeIst(ord.created_at)}
                          </div>
                        </div>

                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-extrabold text-sm text-slate-900">
                            {formatInr(ord.grand_total)}
                          </div>
                          <div className="text-[11px]">
                            {Number(ord.due_amount) > 0 ? (
                              <span className="text-rose-600 font-semibold">
                                Due {formatInr(ord.due_amount)}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">Settled</span>
                            )}
                          </div>
                        </div>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
