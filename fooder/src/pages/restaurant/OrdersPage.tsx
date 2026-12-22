import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChefHat, Eye, History, Printer, Receipt, RefreshCw, RotateCcw } from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { DateRangePicker, type DateRangeValue } from '../../components/ui/DateRangePicker';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { Tabs } from '../../components/ui/Tabs';
import { ORDER_STATUS_STYLE, RefundModal } from '../../components/orders/RefundModal';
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
  const [orders, setOrders] = useState<any[]>(() => api.peek<{ items: any[] }>('/orders?limit=100')?.items || []);
  const [loading, setLoading] = useState(() => !api.peek<{ items: any[] }>('/orders?limit=100'));
  const [billingBusyId, setBillingBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [ordersDateRange, setOrdersDateRange] = useState<DateRangeValue>({ from: '', to: '' });
  const [refreshing, setRefreshing] = useState(false);

  // KOTs History state
  const [kots, setKots] = useState<any[]>(
    () => api.peek<any[]>('/kot?activeOnly=false&limit=200') || []
  );
  const [kotsLoading, setKotsLoading] = useState(
    () => !api.peek<any[]>('/kot?activeOnly=false&limit=200')
  );
  const [kotsRefreshing, setKotsRefreshing] = useState(false);
  const [kotStatusFilter, setKotStatusFilter] = useState('');
  const [kotTypeFilter, setKotTypeFilter] = useState('');
  const [kotStationFilter, setKotStationFilter] = useState('');
  const [kotsDateRange, setKotsDateRange] = useState<DateRangeValue>({ from: '', to: '' });

  const [printState, setPrintState] = useState<{ open: boolean; docType: PrintDocType; data: any }>({
    open: false,
    docType: 'invoice',
    data: null
  });
  const [refundTarget, setRefundTarget] = useState<any>(null);

  const loadOrders = useCallback(
    async (forceRefresh = false) => {
      const qs = new URLSearchParams({ limit: '100' });
      if (statusFilter) qs.set('status', statusFilter);
      if (typeFilter === 'hold') {
        qs.set('heldOnly', 'true');
      } else if (typeFilter) {
        qs.set('orderType', typeFilter);
      }
      if (ordersDateRange.from) qs.set('from', ordersDateRange.from);
      if (ordersDateRange.to) qs.set('to', ordersDateRange.to);

      const key = `/orders?${qs.toString()}`;
      const cached = !forceRefresh ? api.peek<{ items: any[] }>(key) : null;
      if (cached) {
        setOrders(cached.items || []);
        setLoading(false);
      } else if (!forceRefresh) {
        setLoading(true);
      }
      if (forceRefresh) setRefreshing(true);
      try {
        const res = await api.get<{ items: any[] }>(
          key,
          forceRefresh ? { forceRefresh: true } : undefined
        );
        setOrders(res.items || []);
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
      const qs = new URLSearchParams({ activeOnly: 'false', limit: '200' });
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

  const kotStations = useMemo(
    () => Array.from(new Set(kots.map((k) => k.station_name).filter(Boolean))).sort(),
    [kots]
  );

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

  return (
    <AppLayout title="Orders, Bills & KOTs">
      <div className="space-y-4">
        <Tabs
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            {
              id: 'orders',
              label: 'Orders & Bills',
              count: orders.length,
              icon: <Receipt className="w-4 h-4" />
            },
            {
              id: 'kots',
              label: 'KOTs History',
              count: kots.length,
              icon: <ChefHat className="w-4 h-4" />
            }
          ]}
        />

        {activeTab === 'orders' ? (
          <DataTable
            title="Orders & Billing History"
            subtitle="Inspect full order details & activity timeline, filter by date range, reprint bills, and issue refunds"
            loading={loading}
            rows={orders}
            rowKey={(o) => o.id}
            searchable
            searchPlaceholder="Search order #, table, customer, or mobile..."
            searchAccessor={(o) =>
              `${o.order_number} ${o.table_number || ''} ${o.customer_name || ''} ${o.customer_phone || ''} ${o.status}`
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
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="Filter by order type"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Types</option>
                  <option value="dine_in">Dine-In</option>
                  <option value="takeaway">Takeaway</option>
                  <option value="delivery">Delivery</option>
                  <option value="hold">Hold Bills Only</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by order status"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Statuses</option>
                  <option value="draft">Draft</option>
                  <option value="placed">Placed</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="billed">Billed</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => loadOrders(true)}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  title="Refresh orders"
                  aria-label="Refresh orders"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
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
                    <div className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                      {o.order_number}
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
                render: (o) => (
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                      ORDER_STATUS_STYLE[o.status] || 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    {o.status?.replace('_', ' ')}
                  </span>
                )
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
                          Number(o.paid_amount) > 0
                        ),
                        onClick: () => openRefund(o.active_invoice_id)
                      }
                    ]}
                  />
                )
              }
            ]}
          />
        ) : (
          <DataTable
            title="Kitchen Ticket (KOT) History"
            subtitle="Complete historical log of all KOTs fired across orders (active, completed, and cancelled)"
            loading={kotsLoading}
            rows={kots}
            rowKey={(kt) => kt.id}
            searchable
            searchPlaceholder="Search KOT #, order #, table, station, or dish..."
            searchAccessor={(kt) =>
              `${kt.kot_number} ${kt.order_number || ''} ${kt.table_number || ''} ${kt.station_name || ''} ${(kt.items || [])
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
                  <select
                    value={kotStationFilter}
                    onChange={(e) => setKotStationFilter(e.target.value)}
                    aria-label="Filter KOT by station"
                    className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                  >
                    <option value="">All Stations</option>
                    {kotStations.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={kotTypeFilter}
                  onChange={(e) => setKotTypeFilter(e.target.value)}
                  aria-label="Filter KOT by order type"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All Types</option>
                  <option value="dine_in">Dine-In</option>
                  <option value="takeaway">Takeaway</option>
                  <option value="delivery">Delivery</option>
                </select>
                <select
                  value={kotStatusFilter}
                  onChange={(e) => setKotStatusFilter(e.target.value)}
                  aria-label="Filter KOT by stage"
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm"
                >
                  <option value="">All KOT Stages</option>
                  <option value="new">New</option>
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <button
                  type="button"
                  disabled={kotsRefreshing}
                  onClick={() => loadKotsHistory(true)}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  title="Refresh KOT history"
                  aria-label="Refresh KOT history"
                >
                  <RefreshCw className={`w-4 h-4 ${kotsRefreshing ? 'animate-spin' : ''}`} />
                </button>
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
                header: 'Dishes',
                render: (kt) => (
                  <div className="flex flex-wrap gap-1 max-w-sm">
                    {(kt.items || []).map((it: any) => (
                      <span
                        key={it.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-medium"
                      >
                        <strong className="text-orange-700">{it.quantity}×</strong>
                        <span>
                          {it.item_name}
                          {it.variant_name ? ` (${it.variant_name})` : ''}
                        </span>
                      </span>
                    ))}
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
    </AppLayout>
  );
}
