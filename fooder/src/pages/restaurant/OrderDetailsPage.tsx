import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChefHat,
  CreditCard,
  Edit2,
  FileText,
  History,
  MapPin,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShoppingBag,
  Ticket,
  User,
  Wallet,
  XCircle
} from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { OrderDetailsSkeleton } from '../../components/ui/StateViews';
import { Tabs } from '../../components/ui/Tabs';
import { Select } from '../../components/ui/Select';
import { ORDER_STATUS_STYLE, RefundModal } from '../../components/orders/RefundModal';
import { CancelOrderModal } from '../../components/orders/CancelOrderModal';
import { RecordPaymentModal } from '../../components/orders/RecordPaymentModal';
import { PrintPreviewModal, type PrintDocType } from '../../components/print/PrintTemplates';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { computeDisplayBillTotals, formatDateTimeIst, formatInr } from '../../utils/format';

const FOOD_TYPE_STYLE: Record<string, string> = {
  veg: 'border-emerald-600 text-emerald-600',
  non_veg: 'border-red-600 text-red-600',
  egg: 'border-amber-600 text-amber-600'
};

export function OrderDetailsPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { publicConfig, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const reqTab = searchParams.get('tab');
  const detailTab: 'overview' | 'kot' | 'billing' | 'customer' | 'activity' =
    reqTab === 'kot' || reqTab === 'billing' || reqTab === 'customer' || reqTab === 'activity'
      ? reqTab
      : 'overview';
  const setDetailTab = (next: 'overview' | 'kot' | 'billing' | 'customer' | 'activity') => {
    const p = new URLSearchParams(searchParams);
    if (next === 'overview') p.delete('tab');
    else p.set('tab', next);
    setSearchParams(p, { replace: true });
  };
  const [billingBusy, setBillingBusy] = useState(false);
  const [kotBusy, setKotBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refundTarget, setRefundTarget] = useState<any>(null);
  const [cancelOrderOpen, setCancelOrderOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<any>(null);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [customerBusy, setCustomerBusy] = useState(false);
  const [customerForm, setCustomerForm] = useState({
    customerName: '',
    customerPhone: '',
    customerGstin: '',
    deliveryAddress: '',
    orderNotes: '',
    taxMode: 'cgst_sgst' as 'cgst_sgst' | 'igst'
  });
  const [printState, setPrintState] = useState<{ open: boolean; docType: PrintDocType; data: any }>({
    open: false,
    docType: 'invoice',
    data: null
  });

  const canSendKot = hasPermission('kot:send', 'pos:create_order');
  const canGenerateBill = hasPermission('billing:generate_invoice');
  const canRecordPayment = hasPermission('billing:record_payment');
  const canReprintBill = hasPermission('billing:reprint_invoice', 'billing:view');
  const canReprintKot = hasPermission('kot:reprint', 'kot:send');
  const canRefund = hasPermission('billing:refund_void');
  const canUpdateOrder = hasPermission('pos:update_order');

  const syncCustomerForm = useCallback((ordData: any) => {
    setCustomerForm({
      customerName: ordData?.customer_name || '',
      customerPhone: ordData?.customer_phone || '',
      customerGstin: ordData?.customer_gstin || '',
      deliveryAddress: ordData?.delivery_address || '',
      orderNotes: ordData?.order_notes || '',
      taxMode: ordData?.tax_mode === 'igst' ? 'igst' : 'cgst_sgst'
    });
  }, []);

  const loadOrder = useCallback(async () => {
    if (!orderId) return;
    const key = `/orders/${orderId}`;
    const cached = api.peek<any>(key);
    if (cached) {
      setOrder(cached);
      syncCustomerForm(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await api.get<any>(key);
      setOrder(data);
      syncCustomerForm(data);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not load order details';
      if (!cached) setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [orderId, showToast, syncCustomerForm]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const handleSendKot = async () => {
    if (!order || kotBusy) return;
    setKotBusy(true);
    try {
      const tickets = await api.post<any[]>('/kot/send', { orderId: order.id });
      showToast(`Sent ${tickets.length} KOT ticket(s) to kitchen`, 'success');
      setDetailTab('kot');
      await loadOrder();
      if (tickets[0]) {
        setPrintState({ open: true, docType: 'kot', data: tickets[0] });
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to send KOT', 'error');
    } finally {
      setKotBusy(false);
    }
  };

  const handleOpenPayment = async (invoice?: any) => {
    if (!order || billingBusy) return;
    if (invoice) {
      setPaymentTarget({
        ...invoice,
        is_payment_held: invoice.is_payment_held ?? order.is_payment_held,
        payment_hold_note: invoice.payment_hold_note ?? order.payment_hold_note,
        payment_held_at: invoice.payment_held_at ?? order.payment_held_at,
        table_id: invoice.table_id ?? order.table_id,
        has_active_table: invoice.has_active_table ?? order.has_active_table
      });
      return;
    }
    setBillingBusy(true);
    try {
      const inv = await api.post<any>(
        '/billing/invoices',
        { orderId: order.id, idempotencyKey: `inv-${order.id}` },
        { 'Idempotency-Key': `inv-${order.id}` }
      );
      setDetailTab('billing');
      setPaymentTarget(inv);
      await loadOrder();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate bill for payment', 'error');
    } finally {
      setBillingBusy(false);
    }
  };

  const handleSaveCustomerDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || customerBusy) return;
    setCustomerBusy(true);
    try {
      const updated = await api.patch<any>(`/orders/${order.id}/details`, {
        customerName: customerForm.customerName.trim(),
        customerPhone: customerForm.customerPhone.trim(),
        customerGstin: customerForm.customerGstin.trim().toUpperCase(),
        deliveryAddress: customerForm.deliveryAddress.trim(),
        orderNotes: customerForm.orderNotes.trim(),
        taxMode: customerForm.taxMode
      });
      setOrder(updated);
      syncCustomerForm(updated);
      setEditingCustomer(false);
      showToast('Customer details & notes updated', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update customer details', 'error');
    } finally {
      setCustomerBusy(false);
    }
  };

  const handleGenerateAndPrintBill = async () => {
    if (!order || billingBusy) return;
    setBillingBusy(true);
    try {
      const inv = await api.post<any>(
        '/billing/invoices',
        { orderId: order.id, idempotencyKey: `inv-${order.id}` },
        { 'Idempotency-Key': `inv-${order.id}` }
      );
      setDetailTab('billing');
      setPrintState({ open: true, docType: 'invoice', data: inv });
      loadOrder();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to generate bill', 'error');
    } finally {
      setBillingBusy(false);
    }
  };

  const handleReprintBill = async (invoiceId: string) => {
    try {
      const inv = await api.post<any>(`/billing/invoices/${invoiceId}/reprint`);
      setPrintState({ open: true, docType: 'invoice', data: inv });
      loadOrder();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint invoice', 'error');
    }
  };

  const handleReprintKot = async (ticketId: string) => {
    try {
      const ticket = await api.post<any>(`/kot/${ticketId}/reprint`);
      setPrintState({ open: true, docType: 'kot', data: { ...ticket, isReprint: true } });
      loadOrder();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reprint KOT', 'error');
    }
  };

  const handleOpenRefund = async (invoiceId: string) => {
    try {
      const inv = await api.get<any>(`/billing/invoices/${invoiceId}`);
      setRefundTarget(inv);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not load invoice', 'error');
    }
  };

  const activeInvoice =
    (order?.invoices || []).find((inv: any) => inv.status !== 'void') || order?.invoices?.[0];
  const items = order?.items || [];
  const activeItemCount = items.filter((it: any) => it.prep_status !== 'cancelled').length;
  const activeUnits = items
    .filter((it: any) => it.prep_status !== 'cancelled')
    .reduce((sum: number, it: any) => sum + Number(it.quantity || 0), 0);
  const pendingKotUnits = items
    .filter((it: any) => it.prep_status !== 'cancelled')
    .reduce((sum: number, it: any) => sum + Math.max(0, Number(it.quantity || 0) - Number(it.kot_sent_qty || 0)), 0);
  const isOrderClosed = ['paid', 'cancelled'].includes(order?.status || '');
  const canCollectPayment =
    !isOrderClosed &&
    activeItemCount > 0 &&
    canRecordPayment &&
    (activeInvoice
      ? activeInvoice.status !== 'void' && Number(activeInvoice.due_amount) > 0.009
      : canGenerateBill);
  const kots = order?.kotTickets || [];
  const invoices = order?.invoices || [];
  const payments = order?.payments || [];
  const refunds = order?.refunds || [];
  const totalRefunded = refunds.reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);
  const refundableBalance = Math.max(0, Number(order?.paid_amount || 0) - totalRefunded);
  const isOrderHeld =
    Boolean(order?.is_payment_held) &&
    order?.status === 'billed' &&
    Number(order?.paid_amount || 0) <= 0.009 &&
    Number(order?.due_amount || 0) > 0;
  const canCancelOrder =
    Boolean(order && order.status !== 'cancelled') &&
    hasPermission('pos:cancel_order') &&
    (refundableBalance <= 0.009 || canRefund);
  const activityLogs = order?.activityLogs || [];

  return (
    <AppLayout title={order ? `Order ${order.order_number}` : 'Order Details'}>
      {loading ? (
        <OrderDetailsSkeleton />
      ) : error || !order ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-3 shadow-sm">
          <AlertCircle className="w-9 h-9 text-red-500 mx-auto" />
          <div className="text-base font-bold text-slate-900">Could not load order details</div>
          <p className="text-sm text-slate-500">{error || 'Order not found'}</p>
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={loadOrder}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
            <Link
              to="/app/orders"
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Orders & Bills
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5 text-sm">
          {/* Unified Command Header Card with Quick Summary Strip */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="p-3.5 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => navigate('/app/orders')}
                  className="mt-0.5 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-700 hover:bg-slate-100 shrink-0"
                  title="Back to Orders & Bills"
                  aria-label="Back to Orders & Bills"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline 2xl:hidden">Orders</span>
                  <span className="hidden 2xl:inline">Orders &amp; Bills</span>
                </button>

                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="text-base sm:text-xl font-extrabold text-slate-900">{order.order_number}</h2>
                    {order.order_serial_number !== undefined && order.order_serial_number !== null && (
                      <span
                        className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 font-mono text-[11px] sm:text-xs font-bold text-slate-700"
                        title="Lifetime running order serial (day-independent)"
                      >
                        <span className="hidden sm:inline">Serial </span>#{order.order_serial_number}
                      </span>
                    )}
                    <span
                      className={`px-2 sm:px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-bold capitalize ${
                        ORDER_STATUS_STYLE[order.status] || 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {order.status?.replace('_', ' ')}
                    </span>
                    {isOrderHeld && (
                      <span className="px-2 sm:px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] sm:text-xs font-bold uppercase">
                        On Hold
                      </span>
                    )}
                    {totalRefunded > 0 && (
                      <span className="px-2 sm:px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] sm:text-xs font-bold uppercase">
                        {refundableBalance <= 0.009 ? 'Refunded' : 'Partial Refund'}
                      </span>
                    )}
                    <span className="px-2 sm:px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] sm:text-xs font-bold uppercase text-slate-700">
                      {order.order_type?.replace('_', ' ')}
                      {order.table_number ? ` · ${order.table_number}` : ''}
                    </span>
                    {order.floor_section && (
                      <span className="hidden md:inline text-xs text-slate-500 font-medium">
                        {order.floor_section}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-500">
                    <span>
                      <span className="hidden sm:inline">Created: </span>
                      {formatDateTimeIst(order.created_at)}
                    </span>
                    {order.billed_at && (
                      <span className="hidden sm:inline">Billed: {formatDateTimeIst(order.billed_at)}</span>
                    )}
                    {order.closed_at && (
                      <span className="hidden md:inline">Closed: {formatDateTimeIst(order.closed_at)}</span>
                    )}
                    {order.branch_name && (
                      <span className="hidden lg:inline">Branch: {order.branch_name}</span>
                    )}
                    {order.created_by_name && (
                      <span className="hidden md:inline">By: {order.created_by_name}</span>
                    )}
                    {Number(order.guest_count) > 0 && order.order_type === 'dine_in' && (
                      <span>Guests: {order.guest_count}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailTab('customer')}
                      className="inline-flex items-center gap-1 text-slate-700 font-semibold hover:text-orange-600 transition-colors"
                    >
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>{order.customer_name || 'Walk-in Customer'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Action Cluster: Full labels on 2xl+, short on sm..2xl, icon-only on <sm */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={loadOrder}
                  title="Refresh order details"
                  aria-label="Refresh order details"
                  className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPrintState({ open: true, docType: 'token', data: order })}
                  title="Print Order Token"
                  aria-label="Print Order Token"
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Ticket className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Token</span>
                </button>
                {activeInvoice && canReprintBill ? (
                  <button
                    type="button"
                    onClick={() => handleReprintBill(activeInvoice.id)}
                    title="Print / Reprint Bill"
                    aria-label="Print / Reprint Bill"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 2xl:px-3.5 rounded-xl bg-orange-600 text-xs font-semibold text-white hover:bg-orange-700 shadow-sm"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline 2xl:hidden">Print</span>
                    <span className="hidden 2xl:inline">Print / Reprint Bill</span>
                  </button>
                ) : !activeInvoice && order.status !== 'cancelled' && activeItemCount > 0 && canGenerateBill ? (
                  <button
                    type="button"
                    disabled={billingBusy}
                    onClick={handleGenerateAndPrintBill}
                    title={billingBusy ? 'Generating Bill...' : 'Generate & Print Bill'}
                    aria-label={billingBusy ? 'Generating Bill...' : 'Generate & Print Bill'}
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 2xl:px-3.5 rounded-xl bg-orange-600 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline 2xl:hidden">
                      {billingBusy ? 'Billing...' : 'Print Bill'}
                    </span>
                    <span className="hidden 2xl:inline">
                      {billingBusy ? 'Generating Bill...' : 'Generate & Print Bill'}
                    </span>
                  </button>
                ) : null}
                {canCollectPayment && (
                  <button
                    type="button"
                    disabled={billingBusy}
                    onClick={() => handleOpenPayment(activeInvoice || undefined)}
                    title="Record Payment"
                    aria-label="Record Payment"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 2xl:px-3.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
                  >
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline 2xl:hidden">Pay</span>
                    <span className="hidden 2xl:inline">Record Payment</span>
                  </button>
                )}
                {activeInvoice && canRefund && !canCancelOrder && refundableBalance > 0.009 && (
                  <button
                    type="button"
                    onClick={() => handleOpenRefund(activeInvoice.id)}
                    title="Issue Refund"
                    aria-label="Issue Refund"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">Refund</span>
                  </button>
                )}
                {canCancelOrder && (
                  <button
                    type="button"
                    onClick={() => setCancelOrderOpen(true)}
                    title={refundableBalance > 0.009 ? 'Cancel & Refund' : 'Cancel Order'}
                    aria-label={refundableBalance > 0.009 ? 'Cancel & Refund' : 'Cancel Order'}
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 rounded-xl border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline 2xl:hidden">Cancel</span>
                    <span className="hidden 2xl:inline">
                      {refundableBalance > 0.009 ? 'Cancel & Refund' : 'Cancel Order'}
                    </span>
                  </button>
                )}
                {!['paid', 'cancelled'].includes(order.status) && hasPermission('pos:view') && (
                  <Link
                    to="/app/pos"
                    title="Open POS Terminal"
                    aria-label="Open POS Terminal"
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 2xl:px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
                  >
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline 2xl:hidden">POS</span>
                    <span className="hidden 2xl:inline">Open POS Terminal</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Compact Order Snapshot Strip — stays visible across every tab */}
            <div className="border-t border-slate-200 bg-slate-50/70 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-200 text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Grand Total</div>
                  <div className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                    {formatInr(order.grand_total)}
                  </div>
                </div>
                <span className="text-[11px] font-medium text-slate-500 text-right tabular-nums">
                  {activeUnits} {activeUnits === 1 ? 'unit' : 'units'} · {items.length} line{items.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Paid Amount</div>
                  <div className="text-sm font-extrabold text-emerald-700 tabular-nums mt-0.5">
                    {formatInr(order.paid_amount)}
                  </div>
                </div>
                <span className="text-[11px] font-medium text-slate-500 text-right">
                  {payments.length} payment{payments.length === 1 ? '' : 's'}
                  {refunds.length > 0 ? ` · ${refunds.length} refund` : ''}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Balance Due</div>
                  <div
                    className={`text-sm font-extrabold tabular-nums mt-0.5 ${
                      Number(order.due_amount) > 0.009 ? 'text-rose-700' : 'text-slate-700'
                    }`}
                  >
                    {formatInr(order.due_amount)}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-500 truncate max-w-[115px] text-right">
                  {activeInvoice ? activeInvoice.invoice_number : 'Unbilled'}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Kitchen & GST</div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5">
                    {kots.length} KOT{kots.length === 1 ? '' : 's'}{' '}
                    {pendingKotUnits > 0 ? (
                      <span className="text-orange-600 font-semibold">· {pendingKotUnits} pending</span>
                    ) : (
                      <span className="text-slate-500 font-medium">· Synced</span>
                    )}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold uppercase text-slate-600 shrink-0">
                  {order.tax_mode === 'igst' ? 'IGST' : 'CGST+SGST'}
                </span>
              </div>
            </div>
          </div>

          {/* TOP-LEVEL TAB BAR — governs the workspace directly below the header */}
          <Tabs
            size="sm"
            compactOnMobile
            value={detailTab}
            onChange={(nextTab) => {
              setDetailTab(nextTab);
              if (nextTab !== 'customer' && editingCustomer) {
                setEditingCustomer(false);
              }
            }}
            tabs={[
              {
                id: 'overview',
                label: 'Items & Bill',
                shortLabel: 'Items',
                count: items.length,
                icon: <Receipt className="w-4 h-4" />
              },
              {
                id: 'kot',
                label: 'Kitchen Tickets (KOT)',
                shortLabel: 'KOTs',
                count: kots.length,
                icon: <ChefHat className="w-4 h-4" />
              },
              {
                id: 'billing',
                label: 'Invoices, Payments & Refunds',
                shortLabel: 'Billing',
                count: invoices.length + payments.length + refunds.length,
                icon: <CreditCard className="w-4 h-4" />
              },
              {
                id: 'customer',
                label: 'Customer & Notes',
                shortLabel: 'Customer',
                icon: <User className="w-4 h-4" />
              },
              {
                id: 'activity',
                label: 'Activity Log',
                shortLabel: 'Activity',
                count: activityLogs.length,
                icon: <History className="w-4 h-4" />
              }
            ]}
            rightSlot={
              detailTab === 'overview' || detailTab === 'kot' ? (
                !isOrderClosed && pendingKotUnits > 0 && canSendKot ? (
                  <button
                    type="button"
                    disabled={kotBusy}
                    onClick={handleSendKot}
                    title={`Send KOT (${pendingKotUnits} pending)`}
                    aria-label={`Send KOT (${pendingKotUnits} pending)`}
                    className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50 shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline xl:hidden">
                      {kotBusy ? 'Sending...' : `Send KOT (${pendingKotUnits})`}
                    </span>
                    <span className="hidden xl:inline">
                      {kotBusy ? 'Sending...' : `Send KOT (${pendingKotUnits} pending)`}
                    </span>
                  </button>
                ) : null
              ) : detailTab === 'billing' ? (
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {!activeInvoice && !isOrderClosed && activeItemCount > 0 && canGenerateBill && (
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={handleGenerateAndPrintBill}
                      title="Generate & Print Bill"
                      aria-label="Generate & Print Bill"
                      className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 text-xs font-semibold hover:bg-orange-100 disabled:opacity-50"
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline xl:hidden">
                        {billingBusy ? 'Billing...' : 'Print Bill'}
                      </span>
                      <span className="hidden xl:inline">
                        {billingBusy ? 'Generating...' : 'Generate & Print Bill'}
                      </span>
                    </button>
                  )}
                  {canCollectPayment && (
                    <button
                      type="button"
                      disabled={billingBusy}
                      onClick={() => handleOpenPayment(activeInvoice || undefined)}
                      title="Record Payment"
                      aria-label="Record Payment"
                      className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
                    >
                      <Wallet className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline xl:hidden">Pay</span>
                      <span className="hidden xl:inline">Record Payment</span>
                    </button>
                  )}
                </div>
              ) : detailTab === 'customer' && !isOrderClosed && canUpdateOrder ? (
                <button
                  type="button"
                  onClick={() => {
                    syncCustomerForm(order);
                    setEditingCustomer((prev) => !prev);
                  }}
                  title={editingCustomer ? 'Cancel Edit' : 'Edit Customer & Notes'}
                  aria-label={editingCustomer ? 'Cancel Edit' : 'Edit Customer & Notes'}
                  className="inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-2 xl:px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-sm"
                >
                  <Edit2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline xl:hidden">
                    {editingCustomer ? 'Cancel' : 'Edit'}
                  </span>
                  <span className="hidden xl:inline">
                    {editingCustomer ? 'Cancel Edit' : 'Edit Customer & Notes'}
                  </span>
                </button>
              ) : null
            }
          />

          {/* ACTIVE TAB PANEL CONTENT */}
          {detailTab === 'overview' ? (
            /* Balanced 2-Column Workspace: Ordered Items + Bill Summary */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT COLUMN: Ordered Items Table */}
            <div className="lg:col-span-8 min-w-0">
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-sm text-slate-900">
                    Ordered Items ({items.length})
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500">
                      Total Units:{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {items
                          .filter((it: any) => it.prep_status !== 'cancelled')
                          .reduce((sum: number, it: any) => sum + Number(it.quantity || 0), 0)}
                      </strong>
                    </span>
                    {!isOrderClosed && pendingKotUnits > 0 && canSendKot && (
                      <button
                        type="button"
                        disabled={kotBusy}
                        onClick={handleSendKot}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 hover:bg-orange-100 font-semibold disabled:opacity-50"
                      >
                        <Send className="w-3 h-3" />
                        {kotBusy ? 'Sending...' : `Send KOT (${pendingKotUnits})`}
                      </button>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Item & Add-ons</th>
                        <th className="px-4 py-2.5 font-semibold">Kitchen / KOT</th>
                        <th className="px-4 py-2.5 font-semibold text-center">Qty</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Unit ₹</th>
                        <th className="px-4 py-2.5 font-semibold text-right">GST</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                            No items recorded on this order.
                          </td>
                        </tr>
                      ) : (
                        items.map((it: any) => {
                          const isCancelled = it.prep_status === 'cancelled';
                          const unitMods = Number(it.modifiers_unit_total || 0);
                          return (
                            <tr key={it.id} className={isCancelled ? 'bg-rose-50 opacity-65' : ''}>
                              <td className="px-4 py-3 align-top">
                                <div className="flex items-start gap-2">
                                  {it.food_type_snapshot && (
                                    <span
                                      className={`w-3.5 h-3.5 mt-0.5 border-2 rounded-sm shrink-0 flex items-center justify-center ${
                                        FOOD_TYPE_STYLE[it.food_type_snapshot] || 'border-slate-400 text-slate-400'
                                      }`}
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                    </span>
                                  )}
                                  <div>
                                    <div className={`font-bold text-sm text-slate-900 ${isCancelled ? 'line-through' : ''}`}>
                                      {it.item_name_snapshot}
                                      {it.variant_name_snapshot ? ` (${it.variant_name_snapshot})` : ''}
                                    </div>
                                    {it.sku_snapshot && (
                                      <div className="text-[11px] font-mono text-slate-400">SKU: {it.sku_snapshot}</div>
                                    )}
                                    {it.modifiers?.length > 0 && (
                                      <div className="flex flex-wrap gap-1 mt-1">
                                        {it.modifiers.map((m: any) => (
                                          <span
                                            key={m.id}
                                            className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium"
                                          >
                                            + {m.option_name}
                                            {Number(m.price_delta) > 0 ? ` (${formatInr(m.price_delta)})` : ''}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    {it.item_notes && (
                                      <div className="text-[11px] text-orange-700 italic mt-1">Note: {it.item_notes}</div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <div className="text-slate-800 font-medium">
                                  {it.kitchen_station_snapshot || 'Main Kitchen'}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                      isCancelled
                                        ? 'bg-red-100 text-red-700'
                                        : it.prep_status === 'ready' || it.prep_status === 'served'
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {it.prep_status}
                                  </span>
                                  <span className="text-[11px] text-slate-500 tabular-nums">
                                    KOT {it.kot_sent_qty}/{it.quantity}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-center font-bold text-sm text-slate-900 tabular-nums align-top">
                                {it.quantity}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums align-top">
                                <div className="text-slate-800 font-medium">{formatInr(it.unit_price)}</div>
                                {unitMods > 0 && (
                                  <div className="text-[11px] text-slate-500">+{formatInr(unitMods)} add-ons</div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums align-top">
                                <div className="text-slate-800">{formatInr(it.tax_amount)}</div>
                                <div className="text-[11px] text-slate-400">
                                  {Number(it.tax_rate_percent || 0)}% ({it.tax_inclusive ? 'Incl.' : 'Excl.'})
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-extrabold text-sm text-slate-900 tabular-nums align-top">
                                {formatInr(it.line_total)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            {/* RIGHT COLUMN: Bill & Tax Breakdown */}
            <div className="lg:col-span-4 min-w-0 lg:sticky lg:top-4">
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 font-bold text-sm text-slate-900">
                  Bill & Tax Breakdown
                </div>
                <div className="p-4 sm:p-5 space-y-2.5 text-xs text-slate-600 tabular-nums">
                  {(() => {
                    const totals = computeDisplayBillTotals(order);
                    return (
                      <>
                        {totals.discountAmount > 0 && (
                          <>
                            <div className="flex justify-between">
                              <span>Subtotal</span>
                              <span className="font-medium text-slate-800">{formatInr(totals.subtotal)}</span>
                            </div>
                            <div className="flex justify-between text-emerald-700 font-semibold">
                              <span>
                                Discount
                                {order.discount_type === 'percent'
                                  ? ` (${Number(order.discount_value)}%)`
                                  : order.discount_type === 'fixed'
                                  ? ' (Fixed)'
                                  : ''}
                              </span>
                              <span>-{formatInr(totals.discountAmount)}</span>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between font-semibold text-slate-800">
                          <span>Item Total</span>
                          <span>{formatInr(totals.itemTotal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Taxable Amount</span>
                          <span>{formatInr(totals.taxableAmount)}</span>
                        </div>
                      </>
                    );
                  })()}
                  {order.tax_mode === 'igst' ? (
                    <div className="flex justify-between">
                      <span>IGST</span>
                      <span>{formatInr(order.igst_amount)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span>CGST</span>
                        <span>{formatInr(order.cgst_amount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST</span>
                        <span>{formatInr(order.sgst_amount)}</span>
                      </div>
                    </>
                  )}
                  {Number(order.service_charge_amount) > 0 && (
                    <div className="flex justify-between">
                      <span>Service Charge</span>
                      <span>{formatInr(order.service_charge_amount)}</span>
                    </div>
                  )}
                  {Number(order.packaging_charge_amount) > 0 && (
                    <div className="flex justify-between">
                      <span>Packaging Charge</span>
                      <span>{formatInr(order.packaging_charge_amount)}</span>
                    </div>
                  )}
                  {Number(order.delivery_charge_amount) > 0 && (
                    <div className="flex justify-between">
                      <span>Delivery Charge</span>
                      <span>{formatInr(order.delivery_charge_amount)}</span>
                    </div>
                  )}
                  {Number(order.round_off) !== 0 && (
                    <div className="flex justify-between">
                      <span>Round Off</span>
                      <span>
                        {Number(order.round_off) > 0 ? '+' : ''}
                        {formatInr(order.round_off)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2.5 border-t border-slate-200">
                    <span>Grand Total</span>
                    <span>{formatInr(order.grand_total)}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                      <div className="text-[10px] font-bold uppercase text-emerald-700">Paid</div>
                      <div className="text-sm font-extrabold text-emerald-800 mt-0.5 tabular-nums">
                        {formatInr(order.paid_amount)}
                      </div>
                    </div>
                    <div
                      className={`rounded-xl border p-2.5 ${
                        Number(order.due_amount) > 0
                          ? 'border-rose-200 bg-rose-50'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div
                        className={`text-[10px] font-bold uppercase ${
                          Number(order.due_amount) > 0 ? 'text-rose-700' : 'text-slate-500'
                        }`}
                      >
                        Balance Due
                      </div>
                      <div
                        className={`text-sm font-extrabold mt-0.5 tabular-nums ${
                          Number(order.due_amount) > 0 ? 'text-rose-800' : 'text-slate-700'
                        }`}
                      >
                        {formatInr(order.due_amount)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
              {detailTab === 'kot' ? (
                kots.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <div className="w-11 h-11 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
                      <ChefHat className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-sm">No Kitchen Tickets Sent Yet</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {pendingKotUnits > 0
                          ? `${pendingKotUnits} item unit(s) are pending and ready to be sent to the kitchen.`
                          : 'No pending items left to send to kitchen.'}
                      </p>
                    </div>
                    {!isOrderClosed && pendingKotUnits > 0 && canSendKot && (
                      <button
                        type="button"
                        disabled={kotBusy}
                        onClick={handleSendKot}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {kotBusy ? 'Sending...' : `Send KOT to Kitchen (${pendingKotUnits} pending)`}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 p-4 sm:p-5">
                    {kots.map((kt: any) => {
                      const statusBorder =
                        kt.status === 'new'
                          ? 'border-red-400'
                          : kt.status === 'preparing'
                          ? 'border-amber-400'
                          : kt.status === 'ready'
                          ? 'border-emerald-400'
                          : 'border-slate-300';
                      const statusBadge =
                        kt.status === 'new'
                          ? 'bg-red-100 text-red-800'
                          : kt.status === 'preparing'
                          ? 'bg-amber-100 text-amber-800'
                          : kt.status === 'ready'
                          ? 'bg-emerald-100 text-emerald-800'
                          : kt.status === 'cancelled'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-blue-100 text-blue-800';
                      const kotItems = kt.items || [];

                      return (
                        <div
                          key={kt.id}
                          className={`rounded-2xl border-2 bg-white p-3.5 sm:p-4 shadow-sm flex flex-col justify-between min-w-0 ${statusBorder}`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-extrabold text-base text-slate-900 truncate">
                                    {kt.kot_number}
                                  </span>
                                  {kt.kot_serial_number !== undefined && kt.kot_serial_number !== null && (
                                    <span
                                      className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono font-bold text-slate-600 shrink-0"
                                      title="Lifetime running KOT serial"
                                    >
                                      #{kt.kot_serial_number}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-semibold text-slate-600 uppercase truncate">
                                  {order.order_number}
                                  {order.order_serial_number !== undefined && order.order_serial_number !== null
                                    ? ` (#${order.order_serial_number})`
                                    : ''}{' '}
                                  · {String(order.order_type || '').replace('_', ' ')}
                                  {order.table_number ? ` · Table ${order.table_number}` : ''}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                                  {kt.station_name} · {formatDateTimeIst(kt.created_at)}
                                </div>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase shrink-0 ${statusBadge}`}
                              >
                                {kt.status}
                              </span>
                            </div>

                            <div className="py-3 space-y-2.5">
                              {kotItems.map((ki: any) => {
                                const isCancelled = ki.status === 'cancelled';
                                return (
                                  <div
                                    key={ki.id}
                                    className="flex items-start justify-between gap-2 text-sm"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                          className={`font-bold break-words ${
                                            isCancelled
                                              ? 'line-through decoration-2 decoration-red-500 text-red-700/90'
                                              : 'text-slate-900'
                                          }`}
                                        >
                                          {ki.item_name}
                                          {ki.variant_name ? ` (${ki.variant_name})` : ''}
                                        </span>
                                        {isCancelled && (
                                          <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold uppercase tracking-wide shrink-0">
                                            Cancelled
                                          </span>
                                        )}
                                      </div>
                                      {ki.modifiers_summary && (
                                        <div
                                          className={`text-xs ${
                                            isCancelled ? 'line-through text-red-400' : 'text-slate-500'
                                          }`}
                                        >
                                          + {ki.modifiers_summary}
                                        </div>
                                      )}
                                      {ki.item_notes && (
                                        <div
                                          className={`text-xs font-semibold ${
                                            isCancelled ? 'line-through text-red-400' : 'text-red-700'
                                          }`}
                                        >
                                          Note: {ki.item_notes}
                                        </div>
                                      )}
                                      {isCancelled && ki.cancellation_reason && (
                                        <div className="text-[11px] font-semibold text-red-700 mt-0.5 break-words">
                                          Reason: {ki.cancellation_reason}
                                        </div>
                                      )}
                                    </div>
                                    <span
                                      className={`text-base font-extrabold px-2.5 py-0.5 rounded-lg shrink-0 tabular-nums ${
                                        isCancelled
                                          ? 'bg-red-100 text-red-600 line-through decoration-2'
                                          : 'bg-slate-100 text-slate-900'
                                      }`}
                                    >
                                      x{ki.quantity}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>

                            {kt.notes && (
                              <div className="mb-3 p-2 rounded-lg bg-amber-50 text-xs font-semibold text-amber-900 break-words">
                                Note: {kt.notes}
                              </div>
                            )}
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-slate-500">
                              {kotItems.length} item{kotItems.length === 1 ? '' : 's'}
                              {Number(kt.reprint_count) > 0 ? ` · Reprinted ${kt.reprint_count}x` : ''}
                            </span>
                            {canReprintKot && (
                              <button
                                type="button"
                                onClick={() => handleReprintKot(kt.id)}
                                title="Reprint KOT"
                                aria-label="Reprint KOT"
                                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold active:scale-[0.98] transition-all shrink-0"
                              >
                                <Printer className="w-3.5 h-3.5 shrink-0" />
                                <span>Reprint KOT</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : detailTab === 'billing' ? (
                invoices.length === 0 && payments.length === 0 && refunds.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 text-sm">No Invoice or Payment Recorded Yet</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Generate a customer tax invoice or collect payment directly from here.
                      </p>
                    </div>
                    {!isOrderClosed && activeItemCount > 0 && (
                      <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                        {canGenerateBill && (
                          <button
                            type="button"
                            disabled={billingBusy}
                            onClick={handleGenerateAndPrintBill}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 text-xs font-semibold disabled:opacity-50"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            {billingBusy ? 'Generating...' : 'Generate & Print Bill'}
                          </button>
                        )}
                        {canCollectPayment && (
                          <button
                            type="button"
                            disabled={billingBusy}
                            onClick={() => handleOpenPayment()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold disabled:opacity-50"
                          >
                            <Wallet className="w-3.5 h-3.5" />
                            {billingBusy ? 'Generating...' : 'Bill & Record Payment'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 text-xs">
                    {/* Invoices Panel */}
                    <div className="xl:col-span-6 divide-y divide-slate-100">
                      <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 font-bold text-slate-700 flex items-center justify-between">
                        <span>Invoices ({invoices.length})</span>
                      </div>
                      {invoices.length === 0 ? (
                        <div className="p-5 text-slate-400">No invoice generated yet.</div>
                      ) : (
                        invoices.map((inv: any) => {
                          const invRefundable = Math.max(
                            0,
                            Number(inv.paid_amount || 0) - Number(inv.refunded_total || 0)
                          );
                          return (
                            <div
                              key={inv.id}
                              className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <FileText className="w-4 h-4 text-slate-500" />
                                  <span className="font-bold text-sm text-slate-900">{inv.invoice_number}</span>
                                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold uppercase">
                                    {inv.status}
                                  </span>
                                  {Number(inv.reprint_count) > 0 && (
                                    <span className="text-[11px] text-slate-500">
                                      Reprinted {inv.reprint_count}x
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Issued: {formatDateTimeIst(inv.issued_at || inv.created_at)}
                                  {inv.cashier_name_snapshot ? ` · Cashier: ${inv.cashier_name_snapshot}` : ''}
                                  {Number(inv.due_amount) > 0.009 ? ` · Due: ${formatInr(inv.due_amount)}` : ''}
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-sm text-slate-900 tabular-nums">
                                  {formatInr(inv.grand_total)}
                                </span>
                                {canRecordPayment && inv.status !== 'void' && Number(inv.due_amount) > 0.009 && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPayment(inv)}
                                    title="Record Payment"
                                    aria-label="Record Payment"
                                    className="inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-semibold"
                                  >
                                    <Wallet className="w-3.5 h-3.5 shrink-0" />
                                    <span className="hidden sm:inline">Pay</span>
                                  </button>
                                )}
                                {canReprintBill && inv.status !== 'void' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReprintBill(inv.id)}
                                    title="Print / Reprint Bill"
                                    aria-label="Print / Reprint Bill"
                                    className="inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-orange-50 text-orange-700 hover:bg-orange-100 text-[11px] font-semibold"
                                  >
                                    <Printer className="w-3.5 h-3.5 shrink-0" />
                                    <span className="hidden sm:inline">Bill</span>
                                  </button>
                                )}
                                {inv.status !== 'void' &&
                                  invRefundable > 0 &&
                                  (canCancelOrder || canRefund) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      canCancelOrder ? setCancelOrderOpen(true) : handleOpenRefund(inv.id)
                                    }
                                    title={canCancelOrder ? 'Cancel & Refund' : 'Issue Refund'}
                                    aria-label={canCancelOrder ? 'Cancel & Refund' : 'Issue Refund'}
                                    className="inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                    <span className="hidden sm:inline">
                                      {canCancelOrder ? 'Cancel & Refund' : 'Refund'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Payments & Refunds Panel */}
                    <div className="xl:col-span-6 divide-y divide-slate-100">
                      <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 font-bold text-slate-700 flex items-center justify-between">
                        <span>Payments & Refunds ({payments.length + refunds.length})</span>
                      </div>
                      {payments.length === 0 && refunds.length === 0 ? (
                        <div className="p-5 text-slate-400">No payments or refunds recorded yet.</div>
                      ) : (
                        <>
                          {payments.map((p: any) => (
                            <div
                              key={p.id}
                              className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                                    {p.payment_method}
                                  </span>
                                  <span className="font-semibold text-slate-800">Payment ({p.status})</span>
                                  {p.reference_number && (
                                    <span className="font-mono text-[11px] text-slate-500">
                                      Ref: {p.reference_number}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {formatDateTimeIst(p.paid_at)}
                                  {p.received_by_name ? ` · By ${p.received_by_name}` : ''}
                                </div>
                              </div>
                              <div className="font-bold text-sm text-emerald-700 tabular-nums">
                                +{formatInr(p.amount)}
                              </div>
                            </div>
                          ))}
                          {refunds.map((rf: any) => (
                            <div
                              key={rf.id}
                              className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 bg-rose-50"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold uppercase">
                                    Refund · {rf.refund_method}
                                  </span>
                                  <span className="font-semibold text-red-800">{rf.invoice_number}</span>
                                </div>
                                <div className="text-[11px] text-red-700 mt-0.5">
                                  Reason: {rf.reason} · {formatDateTimeIst(rf.refunded_at)}
                                  {rf.processed_by_name ? ` · By ${rf.processed_by_name}` : ''}
                                </div>
                              </div>
                              <div className="font-bold text-sm text-red-700 tabular-nums">
                                -{formatInr(rf.amount)}
                              </div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )
              ) : detailTab === 'activity' ? (
                activityLogs.length === 0 ? (
                  <div className="p-8 text-center space-y-2">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                      <History className="w-5 h-5" />
                    </div>
                    <div className="font-bold text-slate-900 text-sm">No Activity Recorded Yet</div>
                    <p className="text-xs text-slate-500">
                      Order edits, KOT kitchen updates, reprints, payments, and refunds appear here automatically.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 sm:p-5 space-y-3 text-xs">
                    {activityLogs.map((log: any, idx: number) => {
                      const actionStr = String(log.action || '');
                      const badgeColor = actionStr.includes('CANCEL') || actionStr.includes('VOID') || actionStr.includes('REFUND')
                        ? 'bg-red-100 text-red-800'
                        : actionStr.includes('KOT')
                        ? 'bg-amber-100 text-amber-800'
                        : actionStr.includes('PAYMENT') || actionStr.includes('INVOICE')
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-700';
                      const meta = log.metadata && typeof log.metadata === 'object' ? log.metadata : {};
                      return (
                        <div
                          key={log.id}
                          className="relative pl-6 pb-3 border-l-2 border-slate-200 last:border-l-transparent last:pb-0"
                        >
                          <span className="w-2.5 h-2.5 rounded-full bg-orange-600 ring-4 ring-white absolute -left-[6px] top-1" />
                          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${badgeColor}`}>
                                  {actionStr.replace(/_/g, ' ')}
                                </span>
                                {meta.kotNumber && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] font-bold text-slate-700">
                                    {meta.kotNumber}
                                  </span>
                                )}
                                {meta.invoiceNumber && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] font-bold text-slate-700">
                                    {meta.invoiceNumber}
                                  </span>
                                )}
                                <span className="text-[11px] font-semibold text-slate-600">
                                  By {log.actor_name || log.actor_username || 'System'}
                                </span>
                              </div>
                              <div className="text-sm font-medium text-slate-900 break-words">
                                {log.summary}
                              </div>
                              {Array.isArray(meta.items) && meta.items.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {meta.items.map((itemText: string, iIdx: number) => (
                                    <span
                                      key={`${log.id}-item-${iIdx}`}
                                      className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] text-slate-600"
                                    >
                                      {itemText}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                              #{activityLogs.length - idx} · {formatDateTimeIst(log.created_at)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : editingCustomer ? (
                <form onSubmit={handleSaveCustomerDetails} className="p-5 sm:p-6 space-y-4 text-xs">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Name</label>
                        <input
                          type="text"
                          maxLength={120}
                          placeholder="Walk-in Customer"
                          value={customerForm.customerName}
                          onChange={(e) => setCustomerForm((f) => ({ ...f, customerName: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Phone / Mobile</label>
                          <input
                            type="text"
                            maxLength={25}
                            placeholder="e.g. 9876543210"
                            value={customerForm.customerPhone}
                            onChange={(e) => setCustomerForm((f) => ({ ...f, customerPhone: e.target.value }))}
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Customer GSTIN</label>
                          <input
                            type="text"
                            maxLength={20}
                            placeholder="Optional GSTIN"
                            value={customerForm.customerGstin}
                            onChange={(e) => setCustomerForm((f) => ({ ...f, customerGstin: e.target.value }))}
                            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-mono uppercase"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery Address</label>
                        <textarea
                          rows={2}
                          maxLength={500}
                          placeholder="Optional delivery address"
                          value={customerForm.deliveryAddress}
                          onChange={(e) => setCustomerForm((f) => ({ ...f, deliveryAddress: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Tax Mode</label>
                        <Select
                          value={customerForm.taxMode}
                          onChange={(val) =>
                            setCustomerForm((f) => ({ ...f, taxMode: val as 'cgst_sgst' | 'igst' }))
                          }
                          ariaLabel="Tax Mode"
                          options={[
                            { value: 'cgst_sgst', label: 'CGST + SGST (Intra-State)' },
                            { value: 'igst', label: 'IGST (Inter-State)' }
                          ]}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Order Notes</label>
                        <textarea
                          rows={5}
                          maxLength={500}
                          placeholder="Kitchen or billing instructions..."
                          value={customerForm.orderNotes}
                          onChange={(e) => setCustomerForm((f) => ({ ...f, orderNotes: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        syncCustomerForm(order);
                        setEditingCustomer(false);
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={customerBusy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" /> {customerBusy ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 sm:p-5 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Customer Profile
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <div className="text-[11px] text-slate-400">Name</div>
                        <div className="font-bold text-slate-900 text-sm mt-0.5">
                          {order.customer_name || 'Walk-in Customer'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">Phone / Mobile</div>
                        <div className="font-medium text-slate-800 mt-0.5">
                          {order.customer_phone || 'Not provided'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">Customer GSTIN</div>
                        <div className="font-mono text-slate-700 mt-0.5">
                          {order.customer_gstin || 'Not provided'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">Delivery Address</div>
                        <div className="text-slate-700 mt-0.5 flex items-start gap-1">
                          {order.delivery_address ? (
                            <>
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                              <span>{order.delivery_address}</span>
                            </>
                          ) : (
                            <span className="text-slate-400">Not applicable</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Order Notes & Tax Info
                    </div>
                    <div className="space-y-2.5">
                      <div>
                        <div className="text-[11px] text-slate-400">Order Instructions</div>
                        <div className="text-slate-700 mt-0.5">
                          {order.order_notes || 'No order instructions'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">GST Tax Mode</div>
                        <div className="font-semibold text-slate-800 mt-0.5">
                          {order.tax_mode === 'igst' ? 'IGST (Inter-State)' : 'CGST + SGST (Intra-State)'}
                        </div>
                      </div>
                      {order.discount_reason && (
                        <div>
                          <div className="text-[11px] text-slate-400">Discount Reason</div>
                          <div className="text-emerald-700 font-semibold mt-0.5">{order.discount_reason}</div>
                        </div>
                      )}
                      {order.status === 'cancelled' && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-rose-700">
                          <strong>Cancelled:</strong> {order.cancellation_reason || 'No reason provided'}
                          {order.cancelled_by_name ? ` (by ${order.cancelled_by_name})` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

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
        onSuccess={loadOrder}
      />

      <CancelOrderModal
        order={cancelOrderOpen && order ? { ...order, refunded_total: totalRefunded } : null}
        onClose={() => setCancelOrderOpen(false)}
        onSuccess={loadOrder}
      />

      <RecordPaymentModal
        invoice={paymentTarget}
        allowHold={
          !order?.is_payment_held &&
          order?.status !== 'partially_paid' &&
          Number(order?.paid_amount || 0) <= 0.009
        }
        hasActiveTable={Boolean(order?.has_active_table)}
        enableSplitPayments={publicConfig?.features.enableSplitPayments !== false}
        onClose={() => setPaymentTarget(null)}
        onPreviewBill={(inv) => setPrintState({ open: true, docType: 'invoice', data: inv })}
        onSuccess={(settledInv, shouldPrint = true) => {
          if (shouldPrint) {
            setPrintState({ open: true, docType: 'invoice', data: settledInv });
          }
          loadOrder();
        }}
      />
    </AppLayout>
  );
}
