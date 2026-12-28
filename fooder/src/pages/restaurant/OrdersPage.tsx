import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Eye,
  History,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
  Wallet,
  XCircle
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';
import { DateRangePicker, type DateRangeValue } from '../../components/ui/DateRangePicker';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Select } from '../../components/ui/Select';
import { SummaryKpiCard, SummaryKpiSkeletonGrid } from '../../components/ui/SummaryKpiCard';
import { Tabs } from '../../components/ui/Tabs';
import { ORDER_STATUS_STYLE, RefundModal } from '../../components/orders/RefundModal';
import { CancelOrderModal } from '../../components/orders/CancelOrderModal';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst, formatInr } from '../../utils/format';
import { PrintPreviewModal, type PrintDocType } from '../../components/print/PrintTemplates';

const KOT_STATUS_STYLE: Record<string, string> = {
  new: 'bg-red-100 text-red-800',
  preparing: 'bg-amber-100 text-amber-800',
  ready: 'bg-emerald-100 text-emerald-800',
  completed: 'bg-blue-100 text-blue-800',
  cancelled: 'bg-slate-200 text-slate-600'
};

interface OrdersSummary {
  totalOrders: number;
  openOrders: number;
  billedOrders: number;
  partiallyPaidOrders: number;
  holdOrders: number;
  paidOrders: number;
  cancelledOrders: number;
  dineInOrders: number;
  takeawayOrders: number;
  deliveryOrders: number;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
}

function deriveOrdersSummary(rows: any[], raw?: Partial<OrdersSummary> | null): OrdersSummary {
  if (raw && typeof raw.totalOrders === 'number' && typeof raw.dineInOrders === 'number') {
    return {
      totalOrders: Number(raw.totalOrders || 0),
      openOrders: Number(raw.openOrders || 0),
      billedOrders: Number(raw.billedOrders || 0),
      partiallyPaidOrders: Number(raw.partiallyPaidOrders || 0),
      holdOrders: Number(raw.holdOrders || 0),
      paidOrders: Number(raw.paidOrders || 0),
      cancelledOrders: Number(raw.cancelledOrders || 0),
      dineInOrders: Number(raw.dineInOrders || 0),
      takeawayOrders: Number(raw.takeawayOrders || 0),
      deliveryOrders: Number(raw.deliveryOrders || 0),
      totalAmount: Number(raw.totalAmount || 0),
      paidAmount: Number(raw.paidAmount || 0),
      dueAmount: Number(raw.dueAmount || 0)
    };
  }
  return rows.reduce<OrdersSummary>(
    (acc, o) => {
      acc.totalOrders += 1;
      if (o.status !== 'paid' && o.status !== 'cancelled') acc.openOrders += 1;
      if (o.status === 'billed') acc.billedOrders += 1;
      if (o.status === 'partially_paid') acc.partiallyPaidOrders += 1;
      if (o.is_payment_held && o.status === 'billed' && Number(o.paid_amount || 0) <= 0.009 && Number(o.due_amount || 0) > 0) {
        acc.holdOrders += 1;
      }
      if (o.status === 'paid') acc.paidOrders += 1;
      if (o.status === 'cancelled') acc.cancelledOrders += 1;
      if (o.order_type === 'dine_in') acc.dineInOrders += 1;
      if (o.order_type === 'takeaway') acc.takeawayOrders += 1;
      if (o.order_type === 'delivery') acc.deliveryOrders += 1;
      if (o.status !== 'cancelled') {
        acc.totalAmount += Number(o.grand_total || 0);
        acc.paidAmount += Number(o.paid_amount || 0);
      }
      if (o.status !== 'paid' && o.status !== 'cancelled') {
        acc.dueAmount += Math.max(0, Number(o.due_amount || 0));
      }
      return acc;
    },
    {
      totalOrders: 0,
      openOrders: 0,
      billedOrders: 0,
      partiallyPaidOrders: 0,
      holdOrders: 0,
      paidOrders: 0,
      cancelledOrders: 0,
      dineInOrders: 0,
      takeawayOrders: 0,
      deliveryOrders: 0,
      totalAmount: 0,
      paidAmount: 0,
      dueAmount: 0
    }
  );
}

export function OrdersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { publicConfig, hasPermission } = useAuth();
  const { showToast } = useToast();

  const activeTab = searchParams.get('tab') === 'kots' ? 'kots' : 'orders';
  const setActiveTab = (next: 'orders' | 'kots') => {
    const p = new URLSearchParams(searchParams);
    if (next === 'orders') p.delete('tab');
    else p.set('tab', 'kots');
    setSearchParams(p, { replace: true });
  };

  // Orders & Bills state
  const initialOrdersPeek = api.peek<{ items: any[]; summary?: Partial<OrdersSummary> }>('/orders?limit=500');
  const [orders, setOrders] = useState<any[]>(() => initialOrdersPeek?.items || []);
  const [ordersSummary, setOrdersSummary] = useState<OrdersSummary>(() =>
    deriveOrdersSummary(initialOrdersPeek?.items || [], initialOrdersPeek?.summary)
  );
  const [loading, setLoading] = useState(() => !initialOrdersPeek);
  const [billingBusyId, setBillingBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [ordersDateRange, setOrdersDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [refreshing, setRefreshing] = useState(false);

  // KOTs History state
  const [kots, setKots] = useState<any[]>(
    () => api.peek<any[]>('/kot?activeOnly=false&limit=500') || []
  );
  const [kotsLoading, setKotsLoading] = useState(
    () => !api.peek<any[]>('/kot?activeOnly=false&limit=500')
  );
  const [kotsRefreshing, setKotsRefreshing] = useState(false);
  const [kotStatusFilter, setKotStatusFilter] = useState('');
  const [kotTypeFilter, setKotTypeFilter] = useState('');
  const [kotStationFilter, setKotStationFilter] = useState('');
  const [configuredStations, setConfiguredStations] = useState<string[]>(() => {
    const cached =
      api.peek<any[]>('/menu/kitchen-stations?activeOnly=true') ||
      api.peek<any[]>('/menu/kitchen-stations') ||
      [];
    return cached
      .filter((st) => st && st.name && st.is_active !== false)
      .map((st) => String(st.name));
  });
  const [kotsDateRange, setKotsDateRange] = useState<DateRangeValue>({ from: '', to: '' });

  const [printState, setPrintState] = useState<{ open: boolean; docType: PrintDocType; data: any }>({
    open: false,
    docType: 'invoice',
    data: null
  });
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<any>(null);
  const [deleteDraftTarget, setDeleteDraftTarget] = useState<any>(null);
  const [deletingDraft, setDeletingDraft] = useState(false);

  const loadOrders = useCallback(
    async (forceRefresh = false) => {
      const qs = new URLSearchParams({ limit: '500' });
      if (statusFilter === 'hold') {
        qs.set('heldOnly', 'true');
      } else if (statusFilter) {
        qs.set('status', statusFilter);
      }
      if (typeFilter) {
        qs.set('orderType', typeFilter);
      }
      if (ordersDateRange.from) qs.set('from', ordersDateRange.from);
      if (ordersDateRange.to) qs.set('to', ordersDateRange.to);

      const key = `/orders?${qs.toString()}`;
      const cached = !forceRefresh
        ? api.peek<{ items: any[]; summary?: Partial<OrdersSummary> }>(key)
        : null;
      if (cached) {
        const rows = cached.items || [];
        setOrders(rows);
        setOrdersSummary(deriveOrdersSummary(rows, cached.summary));
        setLoading(false);
      } else if (!forceRefresh) {
        setLoading(true);
      }
      if (forceRefresh) setRefreshing(true);
      try {
        const res = await api.get<{ items: any[]; summary?: Partial<OrdersSummary> }>(
          key,
          forceRefresh ? { forceRefresh: true } : undefined
        );
        const rows = res.items || [];
        setOrders(rows);
        setOrdersSummary(deriveOrdersSummary(rows, res.summary));
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load orders', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter, typeFilter, ordersDateRange.from, ordersDateRange.to, showToast]
  );

  const loadKotsHistory = useCallback(
    async (forceRefresh = false) => {
      const qs = new URLSearchParams({ activeOnly: 'false', limit: '500' });
      if (kotStatusFilter) qs.set('status', kotStatusFilter);
      if (kotTypeFilter) qs.set('orderType', kotTypeFilter);
      if (kotStationFilter) qs.set('station', kotStationFilter);
      if (kotsDateRange.from) qs.set('from', kotsDateRange.from);
      if (kotsDateRange.to) qs.set('to', kotsDateRange.to);

      const key = `/kot?${qs.toString()}`;
      const cached = !forceRefresh ? api.peek<any[]>(key) : null;
      if (cached) {
        setKots(cached);
        setKotsLoading(false);
      } else if (!forceRefresh) {
        setKotsLoading(true);
      }
      if (forceRefresh) setKotsRefreshing(true);
      try {
        const res = await api.get<any[]>(key, forceRefresh ? { forceRefresh: true } : undefined);
        setKots(res || []);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load KOT history', 'error');
      } finally {
        setKotsLoading(false);
        setKotsRefreshing(false);
      }
    },
    [kotStatusFilter, kotTypeFilter, kotStationFilter, kotsDateRange.from, kotsDateRange.to, showToast]
  );

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    loadKotsHistory();
  }, [loadKotsHistory]);

  useEffect(() => {
    api
      .get<any[]>('/menu/kitchen-stations?activeOnly=true', { staleTimeMs: 30_000 })
      .then((rows) => {
        if (Array.isArray(rows)) {
          setConfiguredStations(
            rows
              .filter((st) => st && st.name && st.is_active !== false)
              .map((st) => String(st.name))
          );
        }
      })
      .catch(() => undefined);
  }, []);

  const kotStations = useMemo(
    () =>
      Array.from(
        new Set([...configuredStations, ...kots.map((k) => k.station_name).filter(Boolean)])
      ).sort((a, b) => a.localeCompare(b)),
    [configuredStations, kots]
  );

  const kotSummary = useMemo(() => {
    let dineIn = 0;
    let takeaway = 0;
    let delivery = 0;
    let newCount = 0;
    let preparingCount = 0;
    let readyCount = 0;
    let completedCount = 0;
    let cancelledCount = 0;
    let totalItemQty = 0;
    let reprintCount = 0;
    const orderIds = new Set<string>();
    const stationNames = new Set<string>();

    for (const kt of kots) {
      if (kt.order_type === 'dine_in') dineIn += 1;
      else if (kt.order_type === 'takeaway') takeaway += 1;
      else if (kt.order_type === 'delivery') delivery += 1;

      if (kt.status === 'new') newCount += 1;
      else if (kt.status === 'preparing') preparingCount += 1;
      else if (kt.status === 'ready') readyCount += 1;
      else if (kt.status === 'completed') completedCount += 1;
      else if (kt.status === 'cancelled') cancelledCount += 1;

      if (kt.order_id) orderIds.add(kt.order_id);
      if (kt.station_name) stationNames.add(kt.station_name);
      reprintCount += Math.max(0, Number(kt.print_count || 1) - 1);

      for (const it of kt.items || []) {
        totalItemQty += Number(it.quantity || 0);
      }
    }

    return {
      totalKots: kots.length,
      dineIn,
      takeaway,
      delivery,
      newCount,
      preparingCount,
      readyCount,
      activeCount: newCount + preparingCount + readyCount,
      completedCount,
      cancelledCount,
      totalItemQty,
      reprintCount,
      stationCount: stationNames.size,
      uniqueOrderCount: orderIds.size
    };
  }, [kots]);

  const handleGenerateAndPrintBill = async (orderId: string) => {
    if (billingBusyId) return;
    setBillingBusyId(orderId);
    try {
      const inv = await api.post<any>(
        '/billing/invoices',
        { orderId, idempotencyKey: `inv-${orderId}` },
        { 'Idempotency-Key': `inv-${orderId}` }
      );
      setPrintState({ open: true, docType: 'invoice', data: inv });
      loadOrders(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate bill', 'error');
    } finally {
      setBillingBusyId(null);
    }
  };

  const handleReprintBill = async (invoiceId: string) => {
    try {
      const inv = await api.post<any>(`/billing/invoices/${invoiceId}/reprint`);
      setPrintState({ open: true, docType: 'invoice', data: inv });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint invoice', 'error');
    }
  };

  const handleReprintKot = async (ticketId: string) => {
    try {
      const ticket = await api.post<any>(`/kot/${ticketId}/reprint`);
      setPrintState({ open: true, docType: 'kot', data: ticket });
      loadKotsHistory(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint KOT', 'error');
    }
  };

  const openRefund = async (invoiceId: string) => {
    try {
      const inv = await api.get<any>(`/billing/invoices/${invoiceId}`);
      setRefundTarget(inv);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not load invoice', 'error');
    }
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deleteDraftTarget || deletingDraft) return;
    setDeletingDraft(true);
    try {
      await api.delete(`/orders/${deleteDraftTarget.id}`);
      showToast(`Deleted draft ${deleteDraftTarget.order_number}`, 'success');
      setDeleteDraftTarget(null);
      loadOrders(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete draft', 'error');
    } finally {
      setDeletingDraft(false);
    }
  };

  return (
    <AppLayout title="Orders & Bills">
      <div className="space-y-4 sm:space-y-5">
        <PageHeader
          title={
            activeTab === 'kots'
              ? 'Kitchen Ticket (KOT) History'
              : 'Orders & Billing History'
          }
          subtitle={
            activeTab === 'kots'
              ? 'Complete historical log of all KOTs fired across orders (active, completed, and cancelled)'
              : 'Inspect full order details & activity timeline, filter by date range, reprint bills, and issue refunds'
          }
          actions={
            <button
              type="button"
              disabled={activeTab === 'kots' ? kotsRefreshing : refreshing}
              onClick={() => (activeTab === 'kots' ? loadKotsHistory(true) : loadOrders(true))}
              className="inline-flex items-center gap-1.5 p-2 sm:px-3.5 sm:py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 shadow-2xs transition-colors"
              title={activeTab === 'kots' ? 'Refresh KOT history' : 'Refresh orders'}
              aria-label={activeTab === 'kots' ? 'Refresh KOT history' : 'Refresh orders'}
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 text-slate-500 ${
                  (activeTab === 'kots' ? kotsRefreshing : refreshing) ? 'animate-spin' : ''
                }`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          }
        />

        <Tabs
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            {
              id: 'orders',
              label: 'Orders & Bills',
              shortLabel: 'Orders',
              count: ordersSummary.totalOrders || orders.length,
              icon: <Receipt className="w-4 h-4" />
            },
            {
              id: 'kots',
              label: 'KOTs History',
              shortLabel: 'KOTs',
              count: kots.length,
              icon: <ChefHat className="w-4 h-4" />
            }
          ]}
        />

        {activeTab === 'orders' ? (
          <div className="space-y-4">
            {loading && orders.length === 0 ? (
              <SummaryKpiSkeletonGrid />
            ) : (
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                <SummaryKpiCard
                  label="Total Orders"
                  value={ordersSummary.totalOrders}
                  subtext={`Dine-In ${ordersSummary.dineInOrders} · Takeaway ${ordersSummary.takeawayOrders} · Delivery ${ordersSummary.deliveryOrders}`}
                  icon={<ShoppingBag className="w-4 h-4 text-orange-600" />}
                />
                <SummaryKpiCard
                  label="Open & Active"
                  value={ordersSummary.openOrders}
                  subtext={`Billed ${ordersSummary.billedOrders} · Hold ${ordersSummary.holdOrders} · Cancelled ${ordersSummary.cancelledOrders}`}
                  icon={<Clock className="w-4 h-4 text-amber-600" />}
                />
                <SummaryKpiCard
                  label="Collected Revenue"
                  value={formatInr(ordersSummary.paidAmount)}
                  subtext={`Paid: ${ordersSummary.paidOrders} · Partial: ${ordersSummary.partiallyPaidOrders}`}
                  icon={<Wallet className="w-4 h-4 text-emerald-600" />}
                />
                <SummaryKpiCard
                  label="Billed Total & Due"
                  value={formatInr(ordersSummary.totalAmount)}
                  subtext={`Pending due: ${formatInr(ordersSummary.dueAmount)}`}
                  icon={<Receipt className="w-4 h-4 text-blue-600" />}
                />
              </div>
            )}

            <DataTable
            loading={loading}
            rows={orders}
            rowKey={(o) => o.id}
            searchable
            searchPlaceholder="Search order #, serial #0, table, customer, or mobile..."
            searchAccessor={(o) =>
              `${o.order_number} ${o.order_serial_number !== undefined && o.order_serial_number !== null ? `#${o.order_serial_number} ${o.order_serial_number}` : ''} ${o.table_number || ''} ${o.customer_name || ''} ${o.customer_phone || ''} ${o.status}`
            }
            initialSortKey="date"
            initialSortDir="desc"
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  value={ordersDateRange}
                  onChange={setOrdersDateRange}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter orders by date range"
                />
                <Select
                  size="sm"
                  value={typeFilter}
                  onChange={(val) => setTypeFilter(val)}
                  ariaLabel="Filter by order type"
                  className="w-32 sm:w-36"
                  options={[
                    { value: '', label: 'All Types' },
                    { value: 'dine_in', label: 'Dine-In' },
                    { value: 'takeaway', label: 'Takeaway' },
                    { value: 'delivery', label: 'Delivery' }
                  ]}
                />
                <Select
                  size="sm"
                  value={statusFilter}
                  onChange={(val) => setStatusFilter(val)}
                  ariaLabel="Filter by order status"
                  className="w-36 sm:w-40"
                  options={[
                    { value: '', label: 'All Statuses' },
                    { value: 'open', label: 'Open / Unsettled' },
                    { value: 'placed', label: 'Placed' },
                    { value: 'preparing', label: 'Preparing' },
                    { value: 'ready', label: 'Ready' },
                    { value: 'billed', label: 'Billed' },
                    { value: 'hold', label: 'On Hold' },
                    { value: 'partially_paid', label: 'Partially Paid' },
                    { value: 'paid', label: 'Paid' },
                    { value: 'cancelled', label: 'Cancelled' },
                    { value: 'refunded', label: 'Refunded' }
                  ]}
                />
              </div>
            }
            columns={[
              {
                key: 'order',
                header: 'Order #',
                sortValue: (o) => o.order_number,
                render: (o) => (
                  <button
                    type="button"
                    onClick={() => navigate(`/app/orders/${o.id}`)}
                    className="text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                        {o.order_number}
                      </span>
                      {o.order_serial_number !== undefined && o.order_serial_number !== null && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-semibold text-slate-600"
                          title="Lifetime running order serial (day-independent)"
                        >
                          #{o.order_serial_number}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 uppercase">
                      {o.order_type?.replace('_', ' ')} {o.table_number ? `· Table ${o.table_number}` : ''}
                    </div>
                  </button>
                )
              },
              {
                key: 'customer',
                header: 'Customer',
                sortValue: (o) => o.customer_name || o.customer_phone || 'Walk-in',
                render: (o) => (
                  <div>
                    <div className="font-medium text-slate-800">{o.customer_name || 'Walk-in'}</div>
                    {o.customer_phone && <div className="text-xs text-slate-400">{o.customer_phone}</div>}
                  </div>
                )
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (o) => o.status,
                render: (o) => {
                  const isHeld =
                    Boolean(o.is_payment_held) &&
                    o.status === 'billed' &&
                    Number(o.paid_amount || 0) <= 0.009 &&
                    Number(o.due_amount || 0) > 0;
                  const refundedAmt = Number(o.refunded_total || 0);
                  const paidAmt = Number(o.paid_amount || 0);
                  const isFullRefund = refundedAmt > 0 && paidAmt > 0 && refundedAmt >= paidAmt - 0.009;
                  return (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          ORDER_STATUS_STYLE[o.status] || 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {o.status?.replace('_', ' ')}
                      </span>
                      {isHeld && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                          On Hold
                        </span>
                      )}
                      {refundedAmt > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                          {isFullRefund ? 'Refunded' : 'Partial Refund'}
                        </span>
                      )}
                    </div>
                  );
                }
              },
              {
                key: 'total',
                header: 'Grand Total',
                align: 'right',
                sortValue: (o) => Number(o.grand_total),
                render: (o) => (
                  <span className="font-bold text-slate-900 tabular-nums">{formatInr(o.grand_total)}</span>
                )
              },
              {
                key: 'due',
                header: 'Paid / Due',
                align: 'right',
                sortValue: (o) => Number(o.due_amount),
                render: (o) => (
                  <div className="text-xs tabular-nums">
                    <div className="text-emerald-700 font-semibold">Paid: {formatInr(o.paid_amount)}</div>
                    {Number(o.due_amount) > 0 && (
                      <div className="text-red-600 font-semibold">Due: {formatInr(o.due_amount)}</div>
                    )}
                    {Number(o.refunded_total || 0) > 0 && (
                      <div className="text-rose-700 font-semibold">
                        Refunded: {formatInr(o.refunded_total)}
                      </div>
                    )}
                  </div>
                )
              },
              {
                key: 'date',
                header: 'Time (IST)',
                sortValue: (o) => new Date(o.created_at).getTime(),
                render: (o) => (
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTimeIst(o.created_at)}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (o) => (
                  <RowActionsMenu
                    label={`Actions for ${o.order_number}`}
                    items={[
                      {
                        key: 'view',
                        label: 'View Order & Activity',
                        icon: <Eye className="w-3.5 h-3.5" />,
                        onClick: () => navigate(`/app/orders/${o.id}`)
                      },
                      {
                        key: 'activity',
                        label: 'Full Activity Timeline',
                        icon: <History className="w-3.5 h-3.5" />,
                        onClick: () => navigate(`/app/orders/${o.id}?tab=activity`)
                      },
                      {
                        key: 'reprint-bill',
                        label: 'Print / Reprint Bill',
                        icon: <Printer className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        hidden: !(o.active_invoice_id && hasPermission('billing:reprint_invoice', 'billing:view')),
                        onClick: () => handleReprintBill(o.active_invoice_id)
                      },
                      {
                        key: 'generate-bill',
                        label: billingBusyId === o.id ? 'Generating Bill...' : 'Generate & Print Bill',
                        icon: <Printer className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        disabled: billingBusyId === o.id,
                        hidden: !(
                          !o.active_invoice_id &&
                          o.status !== 'cancelled' &&
                          Number(o.item_count || 0) > 0 &&
                          hasPermission('billing:generate_invoice')
                        ),
                        onClick: () => handleGenerateAndPrintBill(o.id)
                      },
                      {
                        key: 'refund',
                        label: 'Issue Refund',
                        icon: <RotateCcw className="w-3.5 h-3.5" />,
                        variant: 'danger',
                        dividerBefore: true,
                        hidden: !(
                          o.active_invoice_id &&
                          hasPermission('billing:refund_void') &&
                          !(o.status !== 'cancelled' && o.status !== 'draft' && hasPermission('pos:cancel_order')) &&
                          Number(o.paid_amount || 0) - Number(o.refunded_total || 0) > 0.009
                        ),
                        onClick: () => openRefund(o.active_invoice_id)
                      },
                      {
                        key: 'cancel',
                        label:
                          Number(o.paid_amount || 0) - Number(o.refunded_total || 0) > 0.009
                            ? 'Cancel & Refund'
                            : 'Cancel Order',
                        icon: <XCircle className="w-3.5 h-3.5" />,
                        variant: 'danger',
                        dividerBefore: true,
                        hidden: !(
                          o.status !== 'cancelled' &&
                          o.status !== 'draft' &&
                          hasPermission('pos:cancel_order') &&
                          (Number(o.paid_amount || 0) - Number(o.refunded_total || 0) <= 0.009 ||
                            hasPermission('billing:refund_void'))
                        ),
                        onClick: () => setCancelOrderTarget(o)
                      },
                      {
                        key: 'delete-draft',
                        label: 'Delete Draft',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        variant: 'danger',
                        dividerBefore: true,
                        hidden: !(
                          o.status === 'draft' &&
                          !o.active_invoice_id &&
                          Number(o.paid_amount || 0) === 0 &&
                          hasPermission('pos:update_order', 'pos:cancel_order')
                        ),
                        onClick: () => setDeleteDraftTarget(o)
                      }
                    ]}
                  />
                )
              }
            ]}
          />
          </div>
        ) : (
          <div className="space-y-4">
            {kotsLoading && kots.length === 0 ? (
              <SummaryKpiSkeletonGrid />
            ) : (
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                <SummaryKpiCard
                  label="Total KOT Tickets"
                  value={kotSummary.totalKots}
                  subtext={`Dine-In ${kotSummary.dineIn} · Takeaway ${kotSummary.takeaway} · Delivery ${kotSummary.delivery}`}
                  icon={<ChefHat className="w-4 h-4 text-orange-600" />}
                />
                <SummaryKpiCard
                  label="Active Kitchen Queue"
                  value={kotSummary.activeCount}
                  subtext={`New ${kotSummary.newCount} · Preparing ${kotSummary.preparingCount} · Ready ${kotSummary.readyCount}`}
                  icon={<Clock className="w-4 h-4 text-amber-600" />}
                />
                <SummaryKpiCard
                  label="Completed Tickets"
                  value={kotSummary.completedCount}
                  subtext={`Cancelled: ${kotSummary.cancelledCount} · Stations: ${kotSummary.stationCount}`}
                  icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                />
                <SummaryKpiCard
                  label="Total Dish Qty Fired"
                  value={kotSummary.totalItemQty}
                  subtext={`Orders: ${kotSummary.uniqueOrderCount} · Reprints: ${kotSummary.reprintCount}`}
                  icon={<UtensilsCrossed className="w-4 h-4 text-blue-600" />}
                />
              </div>
            )}

            <DataTable
            loading={kotsLoading}
            rows={kots}
            rowKey={(kt) => kt.id}
            searchable
            searchPlaceholder="Search KOT #, serial #0, order #, table, station, or item..."
            searchAccessor={(kt) =>
              `${kt.kot_number} ${kt.kot_serial_number !== undefined && kt.kot_serial_number !== null ? `#${kt.kot_serial_number} ${kt.kot_serial_number}` : ''} ${kt.order_number || ''} ${kt.order_serial_number !== undefined && kt.order_serial_number !== null ? `#${kt.order_serial_number}` : ''} ${kt.table_number || ''} ${kt.station_name || ''} ${(kt.items || [])
                .map((i: any) => i.item_name)
                .join(' ')}`
            }
            initialSortKey="date"
            initialSortDir="desc"
            toolbarRight={
              <div className="flex flex-wrap items-center gap-2">
                <DateRangePicker
                  value={kotsDateRange}
                  onChange={setKotsDateRange}
                  allowAllTime
                  align="right"
                  size="sm"
                  ariaLabel="Filter KOT history by date range"
                />
                {kotStations.length > 0 && (
                  <Select
                    size="sm"
                    value={kotStationFilter}
                    onChange={(val) => setKotStationFilter(val)}
                    ariaLabel="Filter KOT by station"
                    className="w-36"
                    options={[
                      { value: '', label: 'All Stations' },
                      ...kotStations.map((st) => ({ value: st, label: st }))
                    ]}
                  />
                )}
                <Select
                  size="sm"
                  value={kotTypeFilter}
                  onChange={(val) => setKotTypeFilter(val)}
                  ariaLabel="Filter KOT by order type"
                  className="w-32"
                  options={[
                    { value: '', label: 'All Types' },
                    { value: 'dine_in', label: 'Dine-In' },
                    { value: 'takeaway', label: 'Takeaway' },
                    { value: 'delivery', label: 'Delivery' }
                  ]}
                />
                <Select
                  size="sm"
                  value={kotStatusFilter}
                  onChange={(val) => setKotStatusFilter(val)}
                  ariaLabel="Filter KOT by stage"
                  className="w-32 sm:w-36"
                  options={[
                    { value: '', label: 'All KOT Stages' },
                    { value: 'new', label: 'New' },
                    { value: 'preparing', label: 'Preparing' },
                    { value: 'ready', label: 'Ready' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'cancelled', label: 'Cancelled' }
                  ]}
                />
              </div>
            }
            columns={[
              {
                key: 'kot',
                header: 'KOT # & Station',
                sortValue: (kt) => kt.kot_number,
                render: (kt) => (
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900">{kt.kot_number}</span>
                      {kt.kot_serial_number !== undefined && kt.kot_serial_number !== null && (
                        <span
                          className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-semibold text-slate-600"
                          title="Lifetime running KOT serial (day-independent)"
                        >
                          #{kt.kot_serial_number}
                        </span>
                      )}
                      {Number(kt.print_count || 1) > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600">
                          Printed {kt.print_count}x
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">{kt.station_name}</div>
                  </div>
                )
              },
              {
                key: 'order',
                header: 'Order & Table',
                sortValue: (kt) => kt.order_number,
                render: (kt) => (
                  <button
                    type="button"
                    onClick={() => navigate(`/app/orders/${kt.order_id}`)}
                    className="text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                        {kt.order_number}
                      </span>
                      {kt.order_serial_number !== undefined && kt.order_serial_number !== null && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-semibold text-slate-600">
                          #{kt.order_serial_number}
                        </span>
                      )}
                      {kt.order_status && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                            ORDER_STATUS_STYLE[kt.order_status] || 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {String(kt.order_status).replace('_', ' ')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 uppercase">
                      {kt.order_type?.replace('_', ' ')}
                      {kt.table_number ? ` · Table ${kt.table_number}` : ''}
                    </div>
                  </button>
                )
              },
              {
                key: 'items',
                header: 'Items',
                render: (kt) => (
                  <div className="flex flex-wrap gap-1 max-w-sm">
                    {(kt.items || []).map((it: any) => {
                      const isCancelled = it.status === 'cancelled';
                      return (
                        <span
                          key={it.id}
                          title={
                            isCancelled && it.cancellation_reason
                              ? `Cancelled: ${it.cancellation_reason}`
                              : isCancelled
                              ? 'Cancelled'
                              : undefined
                          }
                          className={`inline-flex flex-wrap items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border ${
                            isCancelled
                              ? 'bg-red-50 border-red-200 text-red-700'
                              : 'bg-slate-100 border-transparent text-slate-800'
                          }`}
                        >
                          <strong
                            className={
                              isCancelled ? 'text-red-500 line-through' : 'text-orange-700'
                            }
                          >
                            {it.quantity}×
                          </strong>
                          <span className={isCancelled ? 'line-through decoration-red-500' : ''}>
                            {it.item_name}
                            {it.variant_name ? ` (${it.variant_name})` : ''}
                          </span>
                          {isCancelled && (
                            <span className="px-1 rounded bg-red-600 text-white text-[9px] font-bold uppercase">
                              Cancelled
                            </span>
                          )}
                          {isCancelled && it.cancellation_reason && (
                            <span className="text-[10px] font-semibold text-red-700">
                              ({it.cancellation_reason})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )
              },
              {
                key: 'status',
                header: 'KOT Stage',
                sortValue: (kt) => kt.status,
                render: (kt) => (
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                      KOT_STATUS_STYLE[kt.status] || 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {kt.status}
                  </span>
                )
              },
              {
                key: 'date',
                header: 'Fired At (IST)',
                sortValue: (kt) => new Date(kt.created_at).getTime(),
                render: (kt) => (
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTimeIst(kt.created_at)}
                  </span>
                )
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (kt) => (
                  <RowActionsMenu
                    label={`Actions for ${kt.kot_number}`}
                    items={[
                      {
                        key: 'view-order',
                        label: 'View Order & Activity',
                        icon: <Eye className="w-3.5 h-3.5" />,
                        onClick: () => navigate(`/app/orders/${kt.order_id}`)
                      },
                      {
                        key: 'reprint-kot',
                        label: 'Print / Reprint KOT',
                        icon: <Printer className="w-3.5 h-3.5" />,
                        variant: 'primary',
                        hidden: !hasPermission('kot:reprint', 'kot:send'),
                        onClick: () => handleReprintKot(kt.id)
                      }
                    ]}
                  />
                )
              }
            ]}
          />
          </div>
        )}
      </div>

      <PrintPreviewModal
        isOpen={printState.open}
        onClose={() => setPrintState({ open: false, docType: 'invoice', data: null })}
        docType={printState.docType}
        data={printState.data}
        defaultPaperWidth={publicConfig?.printing.defaultPaperWidth}
      />

      <RefundModal
        invoice={refundTarget}
        onClose={() => setRefundTarget(null)}
        onSuccess={() => loadOrders(true)}
      />

      <CancelOrderModal
        order={cancelOrderTarget}
        onClose={() => setCancelOrderTarget(null)}
        onSuccess={() => loadOrders(true)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteDraftTarget)}
        onClose={() => !deletingDraft && setDeleteDraftTarget(null)}
        onConfirm={handleConfirmDeleteDraft}
        loading={deletingDraft}
        title="Delete Unsent Draft Order"
        confirmLabel="Yes, Delete Draft"
        description={
          deleteDraftTarget ? (
            <>
              Are you sure you want to delete draft order <strong>{deleteDraftTarget.order_number}</strong>?
            </>
          ) : null
        }
      />
    </AppLayout>
  );
}
