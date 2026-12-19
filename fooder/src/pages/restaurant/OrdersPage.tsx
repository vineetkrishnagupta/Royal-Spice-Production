import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Printer, RotateCcw, Eye, RefreshCw } from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { RowActionsMenu } from '../../components/ui/RowActionsMenu';
import { ORDER_STATUS_STYLE, RefundModal } from '../../components/orders/RefundModal';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst, formatInr } from '../../utils/format';
import { PrintPreviewModal } from '../../components/print/PrintTemplates';

export function OrdersPage() {
  const navigate = useNavigate();
  const { publicConfig, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [orders, setOrders] = useState<any[]>(() => api.peek<{ items: any[] }>('/orders?limit=100')?.items || []);
  const [loading, setLoading] = useState(() => !api.peek<{ items: any[] }>('/orders?limit=100'));
  const [billingBusyId, setBillingBusyId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [printInvoice, setPrintInvoice] = useState<any>(null);
  const [refundTarget, setRefundTarget] = useState<any>(null);

  const loadOrders = async (forceRefresh = false) => {
    const qs = new URLSearchParams({ limit: '100' });
    if (statusFilter) qs.set('status', statusFilter);
    if (typeFilter === 'hold') {
      qs.set('heldOnly', 'true');
    } else if (typeFilter) {
      qs.set('orderType', typeFilter);
    }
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
      const res = await api.get<{ items: any[] }>(key, forceRefresh ? { forceRefresh: true } : undefined);
      setOrders(res.items || []);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, [statusFilter, typeFilter]);

  const handleGenerateAndPrintBill = async (orderId: string) => {
    if (billingBusyId) return;
    setBillingBusyId(orderId);
    try {
      const inv = await api.post<any>(
        '/billing/invoices',
        { orderId, idempotencyKey: `inv-${orderId}` },
        { 'Idempotency-Key': `inv-${orderId}` }
      );
      setPrintInvoice(inv);
      loadOrders();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate bill', 'error');
    } finally {
      setBillingBusyId(null);
    }
  };

  const handleReprintBill = async (invoiceId: string) => {
    try {
      const inv = await api.post<any>(`/billing/invoices/${invoiceId}/reprint`);
      setPrintInvoice(inv);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint invoice', 'error');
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
    <AppLayout title="Orders & Invoices">
      <DataTable
        title="Orders & Billing History"
        subtitle="Click any column header to sort, or view full order details, reprint bills, and process refunds"
        loading={loading}
        rows={orders}
        rowKey={(o) => o.id}
        searchable
        searchPlaceholder="Search order #, table, customer, or mobile..."
        searchAccessor={(o) => `${o.order_number} ${o.table_number || ''} ${o.customer_name || ''} ${o.customer_phone || ''} ${o.status}`}
        initialSortKey="date"
        initialSortDir="desc"
        toolbarRight={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by order type"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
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
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Refresh orders"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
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
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${ORDER_STATUS_STYLE[o.status] || 'bg-slate-100 text-slate-800'}`}>
                {o.status?.replace('_', ' ')}
              </span>
            )
          },
          {
            key: 'total',
            header: 'Grand Total',
            align: 'right',
            sortValue: (o) => Number(o.grand_total),
            render: (o) => <span className="font-bold text-slate-900 tabular-nums">{formatInr(o.grand_total)}</span>
          },
          {
            key: 'due',
            header: 'Paid / Due',
            align: 'right',
            sortValue: (o) => Number(o.due_amount),
            render: (o) => (
              <div className="text-xs tabular-nums">
                <div className="text-emerald-700 font-semibold">Paid: {formatInr(o.paid_amount)}</div>
                {Number(o.due_amount) > 0 && <div className="text-red-600 font-semibold">Due: {formatInr(o.due_amount)}</div>}
              </div>
            )
          },
          {
            key: 'date',
            header: 'Time (IST)',
            sortValue: (o) => new Date(o.created_at).getTime(),
            render: (o) => <span className="text-xs text-slate-500 whitespace-nowrap">{formatDateTimeIst(o.created_at)}</span>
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
                    label: 'View Full Details',
                    icon: <Eye className="w-3.5 h-3.5" />,
                    onClick: () => navigate(`/app/orders/${o.id}`)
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

      <PrintPreviewModal
        isOpen={Boolean(printInvoice)}
        onClose={() => setPrintInvoice(null)}
        docType="invoice"
        data={printInvoice}
        defaultPaperWidth={publicConfig?.printing.defaultPaperWidth}
      />

      <RefundModal
        invoice={refundTarget}
        onClose={() => setRefundTarget(null)}
        onSuccess={loadOrders}
      />
    </AppLayout>
  );
}
