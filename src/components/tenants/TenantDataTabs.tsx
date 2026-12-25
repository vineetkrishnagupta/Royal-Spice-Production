import React, { useCallback, useEffect, useState } from 'react';
import {
  ChefHat,
  CreditCard,
  Eye,
  Grid2x2,
  KeyRound,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Unlock,
  UserCheck,
  UserX,
  UtensilsCrossed
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { TableSkeleton } from '../ui/StateViews';
import { useToast } from '../ui/ToastContext';
import { api, ApiError, resolveAssetUrl } from '../../services/api';
import { formatDateTimeIst, formatInr } from '../../utils/format';

function orderStatusBadgeClass(status: string): string {
  switch (status) {
    case 'paid':
      return 'bg-emerald-100 text-emerald-800';
    case 'partially_paid':
    case 'billed':
      return 'bg-blue-100 text-blue-800';
    case 'cancelled':
      return 'bg-red-100 text-red-800';
    case 'preparing':
    case 'ready':
    case 'placed':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-slate-200 text-slate-700';
  }
}

export function TenantOrdersTab({ tenantId }: { tenantId: string }) {
  const { showToast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderDetail, setOrderDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadOrders = useCallback(
    async (forceRefresh = false) => {
      const qs = new URLSearchParams({ page: String(page), limit: '25' });
      if (statusFilter) qs.set('status', statusFilter);
      if (typeFilter) qs.set('orderType', typeFilter);
      if (debouncedSearch) qs.set('search', debouncedSearch);
      const url = `/super-admin/tenants/${tenantId}/orders?${qs.toString()}`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setOrders(cached.items || []);
        setTotal(Number(cached.total || 0));
        setSummary(cached.summary || null);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setOrders(res.items || []);
        setTotal(Number(res.total || 0));
        setSummary(res.summary || null);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load orders', 'error');
      } finally {
        setLoading(false);
      }
    },
    [tenantId, page, statusFilter, typeFilter, debouncedSearch, showToast]
  );

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const openOrderDetail = async (orderId: string) => {
    setSelectedOrderId(orderId);
    setOrderDetail(null);
    setDetailLoading(true);
    try {
      const res = await api.get<any>(`/super-admin/tenants/${tenantId}/orders/${orderId}`);
      setOrderDetail(res);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load order breakdown', 'error');
      setSelectedOrderId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Matching Orders</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">{summary.totalOrders}</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {summary.paidOrders} Paid · {summary.openOrders} Open · {summary.cancelledOrders} Cancelled
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Gross Order Value</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatInr(summary.totalSales)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Excludes cancelled bills</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Collected Amount</div>
            <div className="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {formatInr(summary.totalPaid)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Recorded across payments</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Open / Held Due</div>
            <div className="text-xl font-extrabold text-amber-700 mt-1 tabular-nums">
              {formatInr(summary.totalDue)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">{summary.heldOrders} on Hold Payment</div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, customer, phone, or table..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              size="sm"
              value={typeFilter}
              onChange={(val) => {
                setTypeFilter(val);
                setPage(1);
              }}
              ariaLabel="Filter by order type"
              className="w-36"
              options={[
                { value: '', label: 'All Order Types' },
                { value: 'dine_in', label: 'Dine-In' },
                { value: 'takeaway', label: 'Takeaway' },
                { value: 'delivery', label: 'Delivery' }
              ]}
            />
            <Select
              size="sm"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              ariaLabel="Filter by order status"
              className="w-40"
              options={[
                { value: '', label: 'All Statuses' },
                { value: 'open', label: 'All Open' },
                { value: 'held', label: 'Payment Held' },
                { value: 'draft', label: 'Draft' },
                { value: 'placed', label: 'Placed / Active KOT' },
                { value: 'billed', label: 'Billed' },
                { value: 'partially_paid', label: 'Partially Paid' },
                { value: 'paid', label: 'Paid' },
                { value: 'cancelled', label: 'Cancelled' },
                { value: 'refunded', label: 'Refunded' }
              ]}
            />
            <button
              type="button"
              onClick={() => loadOrders(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <TableSkeleton columns={6} rows={6} />
        ) : orders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No orders found for this restaurant matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Order / Invoice</th>
                  <th className="px-4 py-2.5 font-semibold">Type & Table</th>
                  <th className="px-4 py-2.5 font-semibold">Customer</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Items & Total</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Created</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => openOrderDetail(o.id)}
                        className="font-bold text-slate-900 hover:text-orange-600 text-left"
                      >
                        {o.order_number}
                      </button>
                      <div className="text-[11px] text-slate-400">
                        {o.invoice_number ? `Inv: ${o.invoice_number}` : o.branch_name}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <div className="font-semibold capitalize">{(o.order_type || '').replace('_', '-')}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.table_number ? `Table ${o.table_number}` : 'Counter / Dispatch'}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <div className="font-medium">{o.customer_name || 'Walk-in Customer'}</div>
                      {o.customer_phone && <div className="text-[11px] text-slate-400">{o.customer_phone}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <div className="font-bold text-slate-900">{formatInr(o.grand_total)}</div>
                      <div className="text-[11px] text-slate-500">
                        {o.item_count} item(s)
                        {Number(o.due_amount || 0) > 0 && o.status !== 'cancelled'
                          ? ` · Due ${formatInr(o.due_amount)}`
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${orderStatusBadgeClass(
                          o.status
                        )}`}
                      >
                        {o.status.replace('_', ' ')}
                      </span>
                      {o.is_payment_held && Number(o.due_amount || 0) > 0 && (
                        <div className="text-[10px] font-semibold text-amber-700 mt-0.5">On Hold</div>
                      )}
                      {Number(o.refunded_total || 0) > 0 && (
                        <div className="text-[10px] font-semibold text-rose-700 mt-0.5">
                          {Number(o.paid_amount || 0) > 0 &&
                          Number(o.refunded_total || 0) >= Number(o.paid_amount || 0) - 0.009
                            ? 'Refunded'
                            : 'Partial Refund'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                      <div>{formatDateTimeIst(o.created_at)}</div>
                      {o.created_by_name && <div className="text-[11px] text-slate-400">{o.created_by_name}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openOrderDetail(o.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 25 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Page {page} of {totalPages} · {total} orders
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full Order Inspection Modal */}
      <Modal
        isOpen={Boolean(selectedOrderId)}
        onClose={() => {
          setSelectedOrderId(null);
          setOrderDetail(null);
        }}
        title={
          orderDetail
            ? `Order ${orderDetail.order_number} · ${(orderDetail.order_type || '').replace('_', '-')}${
                orderDetail.table_number ? ` · Table ${orderDetail.table_number}` : ''
              }`
            : 'Order Breakdown'
        }
        size="xl"
      >
        {detailLoading || !orderDetail ? (
          <TableSkeleton columns={4} rows={4} />
        ) : (
          <div className="space-y-4 text-xs">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Status</div>
                <div className="font-bold text-slate-900 mt-0.5 uppercase">
                  {orderDetail.status.replace('_', ' ')}
                </div>
                <div className="text-[11px] text-slate-500">
                  By {orderDetail.created_by_name || 'System'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Customer</div>
                <div className="font-bold text-slate-900 mt-0.5 truncate">
                  {orderDetail.customer_name || 'Walk-in Customer'}
                </div>
                <div className="text-[11px] text-slate-500">{orderDetail.customer_phone || '—'}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Grand Total</div>
                <div className="font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  {formatInr(orderDetail.grand_total)}
                </div>
                <div className="text-[11px] text-slate-500">
                  Tax: {formatInr(orderDetail.tax_amount)} · Disc: {formatInr(orderDetail.discount_amount)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Paid / Due</div>
                <div className="font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                  {formatInr(orderDetail.paid_amount)} paid
                </div>
                <div className="text-[11px] text-amber-700 font-semibold">
                  Due: {formatInr(orderDetail.due_amount)}
                </div>
              </div>
            </div>

            {orderDetail.cancellation_reason && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-red-800">
                <strong>Cancelled:</strong> {orderDetail.cancellation_reason}
                {orderDetail.cancelled_by_name ? ` (by ${orderDetail.cancelled_by_name})` : ''}
              </div>
            )}

            {/* Order Items */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex items-center gap-2">
                <UtensilsCrossed className="w-3.5 h-3.5 text-orange-600" /> Order Items (
                {(orderDetail.items || []).length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Menu Item</th>
                      <th className="px-3 py-2 font-semibold text-right">Qty</th>
                      <th className="px-3 py-2 font-semibold text-right">Rate</th>
                      <th className="px-3 py-2 font-semibold">Prep / KOT</th>
                      <th className="px-3 py-2 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(orderDetail.items || []).map((it: any) => (
                      <tr key={it.id} className={it.prep_status === 'cancelled' ? 'opacity-55' : ''}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">
                            {it.item_name_snapshot}
                            {it.variant_name_snapshot ? ` (${it.variant_name_snapshot})` : ''}
                          </div>
                          {Array.isArray(it.modifiers) && it.modifiers.length > 0 && (
                            <div className="text-[11px] text-slate-500">
                              + {it.modifiers.map((m: any) => m.option_name).join(', ')}
                            </div>
                          )}
                          {it.item_notes && (
                            <div className="text-[11px] text-amber-700">Note: {it.item_notes}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{it.quantity}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatInr(Number(it.unit_price) + Number(it.modifiers_unit_total || 0))}
                        </td>
                        <td className="px-3 py-2 capitalize">
                          <span>{it.prep_status}</span>
                          <span className="text-slate-400"> · {it.kitchen_station_snapshot}</span>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">
                          {formatInr(it.line_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* KOT Tickets & Invoices/Payments */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex items-center gap-1.5">
                  <ChefHat className="w-3.5 h-3.5 text-amber-600" /> Kitchen KOTs (
                  {(orderDetail.kotTickets || []).length})
                </div>
                <div className="divide-y divide-slate-100">
                  {(orderDetail.kotTickets || []).length === 0 ? (
                    <div className="p-3 text-slate-400">No KOT tickets fired.</div>
                  ) : (
                    orderDetail.kotTickets.map((k: any) => (
                      <div key={k.id} className="p-3 space-y-1">
                        <div className="flex items-center justify-between font-bold text-slate-800">
                          <span>
                            {k.kot_number} · {k.station_name}
                          </span>
                          <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-slate-100">
                            {k.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {(k.items || []).map((ki: any) => `${ki.quantity}× ${ki.item_name}`).join(', ')}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-emerald-600" /> Invoices & Payments
                </div>
                <div className="divide-y divide-slate-100">
                  {(orderDetail.invoices || []).map((inv: any) => (
                    <div key={inv.id} className="p-3 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{inv.invoice_number}</div>
                        <div className="text-[11px] text-slate-400">{formatDateTimeIst(inv.issued_at)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold">{formatInr(inv.grand_total)}</div>
                        <div className="text-[10px] uppercase font-semibold text-slate-500">{inv.status}</div>
                      </div>
                    </div>
                  ))}
                  {(orderDetail.payments || []).map((p: any) => (
                    <div key={p.id} className="p-3 flex items-center justify-between bg-slate-50/40">
                      <div>
                        <span className="uppercase font-bold text-slate-800">{p.payment_method}</span>
                        {p.reference_number && (
                          <span className="ml-1 text-slate-500">({p.reference_number})</span>
                        )}
                        <div className="text-[11px] text-slate-400">{formatDateTimeIst(p.paid_at)}</div>
                      </div>
                      <span className="font-bold text-emerald-700 tabular-nums">+{formatInr(p.amount)}</span>
                    </div>
                  ))}
                  {(orderDetail.invoices || []).length === 0 && (orderDetail.payments || []).length === 0 && (
                    <div className="p-3 text-slate-400">No invoices or payments recorded yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function TenantStaffTab({
  tenantId,
  onChanged
}: {
  tenantId: string;
  onChanged?: () => void;
}) {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<any>(null);
  const [tempPwInput, setTempPwInput] = useState('');
  const [resetResult, setResetResult] = useState<{
    username: string;
    fullName: string;
    temporaryPassword: string;
  } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadStaff = useCallback(
    async (forceRefresh = false) => {
      const qs = new URLSearchParams();
      if (debouncedSearch) qs.set('search', debouncedSearch);
      const url = `/super-admin/tenants/${tenantId}/staff${qs.toString() ? `?${qs.toString()}` : ''}`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setData(res);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load staff', 'error');
      } finally {
        setLoading(false);
      }
    },
    [tenantId, debouncedSearch, showToast]
  );

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleToggleActive = async (u: any) => {
    setBusyId(u.id);
    try {
      await api.patch(`/super-admin/tenants/${tenantId}/staff/${u.id}`, { isActive: !u.is_active });
      showToast(`${u.full_name} marked ${!u.is_active ? 'Active' : 'Inactive'}`, 'success');
      await loadStaff(true);
      onChanged?.();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update staff status', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnlock = async (u: any) => {
    setBusyId(u.id);
    try {
      await api.patch(`/super-admin/tenants/${tenantId}/staff/${u.id}`, { unlock: true });
      showToast(`Unlocked login for @${u.username}`, 'success');
      await loadStaff(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to unlock user', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setBusyId(resetTarget.id);
    try {
      const res = await api.post<any>(
        `/super-admin/tenants/${tenantId}/staff/${resetTarget.id}/reset-password`,
        tempPwInput.trim() ? { temporaryPassword: tempPwInput.trim() } : {}
      );
      setResetTarget(null);
      setTempPwInput('');
      setResetResult(res);
      showToast(`Password reset for @${res.username}`, 'success');
      await loadStaff(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Password reset failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const users = data?.items || [];
  const roles = data?.roles || [];
  const summary = data?.summary;

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Total Staff & Owner</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">{summary.total}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Active Accounts</div>
            <div className="text-xl font-extrabold text-emerald-700 mt-1">{summary.active}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Inactive</div>
            <div className="text-xl font-extrabold text-slate-700 mt-1">{summary.inactive}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Locked Accounts</div>
            <div className="text-xl font-extrabold text-red-700 mt-1">{summary.locked}</div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff name, username, phone, email..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => loadStaff(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        {loading ? (
          <TableSkeleton columns={5} rows={5} />
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No staff users found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Name & Username</th>
                  <th className="px-4 py-2.5 font-semibold">Contact</th>
                  <th className="px-4 py-2.5 font-semibold">Roles & Branch</th>
                  <th className="px-4 py-2.5 font-semibold">Status & Security</th>
                  <th className="px-4 py-2.5 font-semibold">Last Login</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u: any) => {
                  const locked = Boolean(u.locked_until && new Date(u.locked_until).getTime() > Date.now());
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{u.full_name}</span>
                          {u.is_owner && (
                            <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                              Owner
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">@{u.username}</div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div>{u.mobile || '—'}</div>
                        <div className="text-[11px] text-slate-400">{u.email || '—'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {(u.roles || []).map((r: any) => (
                            <span
                              key={r.id}
                              className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[11px]"
                            >
                              {r.name}
                            </span>
                          ))}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{u.branch_name || 'All Branches'}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              u.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {u.is_active ? 'Active' : 'Inactive'}
                          </span>
                          {locked && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-red-100 text-red-800">
                              Locked ({u.failed_login_attempts})
                            </span>
                          )}
                          {u.must_change_password && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              Temp PW
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {formatDateTimeIst(u.last_login_at)}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                        {locked && (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => handleUnlock(u)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 text-amber-900 font-semibold hover:bg-amber-200"
                          >
                            <Unlock className="w-3 h-3" /> Unlock
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => {
                            setTempPwInput('');
                            setResetTarget(u);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-orange-50 text-orange-700 font-semibold hover:bg-orange-100"
                        >
                          <KeyRound className="w-3 h-3" /> Reset PW
                        </button>
                        {!u.is_owner && (
                          <button
                            type="button"
                            disabled={busyId === u.id}
                            onClick={() => handleToggleActive(u)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold ${
                              u.is_active
                                ? 'bg-red-50 text-red-700 hover:bg-red-100'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {u.is_active ? (
                              <>
                                <UserX className="w-3 h-3" /> Disable
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3 h-3" /> Enable
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Roles & Permissions */}
      {roles.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-orange-600" /> Configured Staff Roles & Discount Limits ({roles.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {roles.map((r: any) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900">{r.name}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-500">({r.slug})</span>
                  </div>
                  <span className="text-[11px] font-semibold text-orange-700">
                    Max Disc: {Number(r.max_discount_percent || 0)}%
                    {r.max_discount_amount !== null ? ` / ₹${r.max_discount_amount}` : ''}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(r.permissions || []).map((p: string) => (
                    <span
                      key={p}
                      className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px] text-slate-600"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Reset Staff Password Modal */}
      <Modal
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Password — ${resetTarget?.full_name || ''}`}
        size="sm"
      >
        <form onSubmit={handleResetStaffPassword} className="space-y-4 text-sm">
          <p className="text-xs text-slate-500">
            Resets password for <strong>@{resetTarget?.username}</strong>, unlocks failed attempts, and revokes active sessions.
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Temporary Password (leave blank to auto-generate)
            </label>
            <input
              type="text"
              minLength={8}
              value={tempPwInput}
              onChange={(e) => setTempPwInput(e.target.value)}
              placeholder="Auto-generated if blank"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(busyId)}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              Reset Password
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(resetResult)}
        onClose={() => setResetResult(null)}
        title="Staff Temporary Password Generated"
        size="sm"
      >
        {resetResult && (
          <div className="space-y-3 text-sm">
            <p className="text-xs text-slate-600">
              Share this temporary password with <strong>{resetResult.fullName}</strong> (@{resetResult.username}):
            </p>
            <div className="p-3 rounded-xl bg-slate-900 text-orange-300 font-mono text-center font-bold select-all">
              {resetResult.temporaryPassword}
            </div>
            <button
              type="button"
              onClick={() => setResetResult(null)}
              className="w-full py-2 rounded-xl bg-slate-100 text-xs font-semibold text-slate-800"
            >
              Done
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function TenantCustomersTab({ tenantId }: { tenantId: string }) {
  const { showToast } = useToast();
  const [customers, setCustomers] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerDetail, setCustomerDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadCustomers = useCallback(
    async (forceRefresh = false) => {
      const qs = new URLSearchParams({ page: String(page), limit: '50', status: statusFilter });
      if (debouncedSearch) qs.set('search', debouncedSearch);
      const url = `/super-admin/tenants/${tenantId}/customers?${qs.toString()}`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setCustomers(cached.items || []);
        setTotal(Number(cached.total || 0));
        setSummary(cached.summary || null);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setCustomers(res.items || []);
        setTotal(Number(res.total || 0));
        setSummary(res.summary || null);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load customers', 'error');
      } finally {
        setLoading(false);
      }
    },
    [tenantId, page, statusFilter, debouncedSearch, showToast]
  );

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openCustomerHistory = async (customerId: string) => {
    setSelectedCustomerId(customerId);
    setCustomerDetail(null);
    setDetailLoading(true);
    try {
      const res = await api.get<any>(`/super-admin/tenants/${tenantId}/customers/${customerId}`);
      setCustomerDetail(res);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load customer history', 'error');
      setSelectedCustomerId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 50));

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">CRM Customers</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">{summary.totalCustomers}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Active Profiles</div>
            <div className="text-xl font-extrabold text-emerald-700 mt-1">{summary.activeCustomers}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Repeat Guests (2+)</div>
            <div className="text-xl font-extrabold text-blue-700 mt-1">{summary.repeatCustomers}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Linked Revenue</div>
            <div className="text-xl font-extrabold text-orange-600 mt-1 tabular-nums">
              {formatInr(summary.totalRevenue)}
            </div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, GSTIN, or tags..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <Select
              size="sm"
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
              ariaLabel="Filter by customer status"
              className="w-32"
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' }
              ]}
            />
            <button
              type="button"
              onClick={() => loadCustomers(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <TableSkeleton columns={5} rows={6} />
        ) : customers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No CRM customer records found for this restaurant.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Customer</th>
                  <th className="px-4 py-2.5 font-semibold">Contact & GSTIN</th>
                  <th className="px-4 py-2.5 font-semibold">Tags & Address</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Orders & Spend</th>
                  <th className="px-4 py-2.5 font-semibold">Last Order</th>
                  <th className="px-4 py-2.5 font-semibold text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-slate-900">{c.name}</div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          c.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {c.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <div className="font-mono font-semibold">{c.phone}</div>
                      <div className="text-[11px] text-slate-400">
                        {c.email || '—'}
                        {c.gstin ? ` · GSTIN ${c.gstin}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 max-w-xs">
                      {c.tags && (
                        <div className="font-semibold text-orange-700 text-[11px] truncate">{c.tags}</div>
                      )}
                      <div className="text-[11px] text-slate-500 truncate">{c.address || '—'}</div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <div className="font-bold text-slate-900">{formatInr(c.total_spent)}</div>
                      <div className="text-[11px] text-slate-500">{c.total_orders} order(s)</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                      {formatDateTimeIst(c.last_order_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openCustomerHistory(c.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="w-3.5 h-3.5" /> History
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 50 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Page {page} of {totalPages} · {total} customers
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-300 bg-white font-semibold disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Customer Detail & Orders Modal */}
      <Modal
        isOpen={Boolean(selectedCustomerId)}
        onClose={() => {
          setSelectedCustomerId(null);
          setCustomerDetail(null);
        }}
        title={
          customerDetail?.customer
            ? `${customerDetail.customer.name} (${customerDetail.customer.phone})`
            : 'Customer Profile'
        }
        size="lg"
      >
        {detailLoading || !customerDetail ? (
          <TableSkeleton columns={4} rows={4} />
        ) : (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <span className="text-slate-400">Phone:</span>{' '}
                <strong className="text-slate-900">{customerDetail.customer.phone}</strong>
              </div>
              <div>
                <span className="text-slate-400">Email:</span>{' '}
                <span className="text-slate-800">{customerDetail.customer.email || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400">GSTIN:</span>{' '}
                <span className="font-mono text-slate-800">{customerDetail.customer.gstin || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400">Tags:</span>{' '}
                <span className="text-orange-700 font-semibold">{customerDetail.customer.tags || '—'}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-400">Address:</span>{' '}
                <span className="text-slate-800">{customerDetail.customer.address || '—'}</span>
              </div>
              {customerDetail.customer.notes && (
                <div className="sm:col-span-2">
                  <span className="text-slate-400">Notes:</span>{' '}
                  <span className="text-slate-700">{customerDetail.customer.notes}</span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-700">
                Recent Linked Orders ({(customerDetail.orders || []).length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Order #</th>
                      <th className="px-3 py-2 font-semibold">Type / Table</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 font-semibold text-right">Amount</th>
                      <th className="px-3 py-2 font-semibold">Time (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(customerDetail.orders || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-5 text-center text-slate-400">
                          No orders linked to this customer yet.
                        </td>
                      </tr>
                    ) : (
                      customerDetail.orders.map((ord: any) => (
                        <tr key={ord.id}>
                          <td className="px-3 py-2 font-bold text-slate-900">{ord.order_number}</td>
                          <td className="px-3 py-2 capitalize">
                            {(ord.order_type || '').replace('_', '-')}
                            {ord.table_number ? ` · T${ord.table_number}` : ''}
                          </td>
                          <td className="px-3 py-2 uppercase font-semibold">{ord.status.replace('_', ' ')}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">
                            {formatInr(ord.grand_total)}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{formatDateTimeIst(ord.created_at)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function TenantMenuTab({ tenantId }: { tenantId: string }) {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');

  const loadMenu = useCallback(
    async (forceRefresh = false) => {
      const url = `/super-admin/tenants/${tenantId}/menu`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setData(res);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load restaurant menu', 'error');
      } finally {
        setLoading(false);
      }
    },
    [tenantId, showToast]
  );

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const categories = data?.categories || [];
  const allItems = data?.items || [];
  const modifiers = data?.modifiers || [];
  const summary = data?.summary;

  const q = search.trim().toLowerCase();
  const filteredItems = allItems.filter((it: any) => {
    if (catFilter && it.category_id !== catFilter) return false;
    if (q) {
      const hay = `${it.name} ${it.sku || ''} ${it.category_name || ''} ${it.kitchen_station || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Categories</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">{summary.categories}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Total Items</div>
            <div className="text-xl font-extrabold text-slate-900 mt-1">{summary.items}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">In Stock & Active</div>
            <div className="text-xl font-extrabold text-emerald-700 mt-1">{summary.availableItems}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-bold uppercase text-slate-400">Modifier Groups</div>
            <div className="text-xl font-extrabold text-orange-600 mt-1">{summary.modifiers}</div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, SKU, category, or station..."
                className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs sm:text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => loadMenu(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>

          {categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCatFilter('')}
                className={`px-3 py-1 rounded-xl text-xs font-semibold border transition ${
                  catFilter === ''
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                All ({allItems.length})
              </button>
              {categories.map((c: any) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold border transition ${
                    catFilter === c.id
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {c.name} ({c.item_count}){!c.is_active ? ' · Off' : ''}
                </button>
              ))}
            </div>
          )}
        </div>

        {loading ? (
          <TableSkeleton columns={5} rows={6} />
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No menu items found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Menu Item</th>
                  <th className="px-4 py-2.5 font-semibold">Category & Station</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Price & Tax</th>
                  <th className="px-4 py-2.5 font-semibold">Variants</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((it: any) => {
                  const dotColor =
                    it.food_type === 'non_veg'
                      ? 'border-red-600 text-red-600'
                      : it.food_type === 'egg'
                      ? 'border-amber-600 text-amber-600'
                      : 'border-emerald-600 text-emerald-600';
                  return (
                    <tr key={it.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          {it.image_url && (
                            <img
                              src={resolveAssetUrl(it.image_url)}
                              alt={it.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <div>
                            <div className="flex items-center gap-1.5 font-bold text-slate-900">
                              <span
                                className={`w-3.5 h-3.5 border rounded-sm inline-flex items-center justify-center text-[8px] ${dotColor}`}
                              >
                                ●
                              </span>
                              <span>{it.name}</span>
                            </div>
                            {it.sku && <div className="font-mono text-[11px] text-slate-400">SKU: {it.sku}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        <div className="font-semibold text-slate-800">{it.category_name || '—'}</div>
                        <div className="text-[11px] text-slate-400">{it.kitchen_station}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        <div className="font-bold text-slate-900">{formatInr(it.base_price)}</div>
                        <div className="text-[11px] text-slate-400">
                          {it.tax_rate_name ? `${it.tax_rate_name} (${it.tax_rate_percent}%)` : 'No tax'}{' '}
                          {it.tax_inclusive ? '· Incl' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {Array.isArray(it.variants) && it.variants.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {it.variants.map((v: any) => (
                              <span
                                key={v.id}
                                className="px-1.5 py-0.5 rounded bg-slate-100 text-[11px] text-slate-700"
                              >
                                {v.name}: {formatInr(v.price)}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            !it.is_active
                              ? 'bg-slate-200 text-slate-700'
                              : it.is_available
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {!it.is_active ? 'Inactive' : it.is_available ? 'Available' : 'Out of Stock'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modifiers.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="font-bold text-sm text-slate-900 mb-3">Modifier Groups ({modifiers.length})</h3>
          <div className="flex flex-wrap gap-2">
            {modifiers.map((m: any) => (
              <div
                key={m.id}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs"
              >
                <span className="font-bold text-slate-900">{m.name}</span>
                <span className="ml-2 text-slate-500 capitalize">
                  ({m.selection_type} · {m.option_count} options{m.is_required ? ' · Required' : ''})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function TenantOperationsTab({ tenantId }: { tenantId: string }) {
  const { showToast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadOps = useCallback(
    async (forceRefresh = false) => {
      const url = `/super-admin/tenants/${tenantId}/operations`;
      const cached = !forceRefresh ? api.peek<any>(url) : null;
      if (cached) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        const res = await api.get<any>(url, forceRefresh ? { forceRefresh: true } : undefined);
        setData(res);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Failed to load floor & printer setup', 'error');
      } finally {
        setLoading(false);
      }
    },
    [tenantId, showToast]
  );

  useEffect(() => {
    loadOps();
  }, [loadOps]);

  if (loading || !data) {
    return <TableSkeleton columns={4} rows={5} />;
  }

  const tables = data.tables || [];
  const printers = data.printers || [];
  const taxRates = data.taxRates || [];
  const settings = data.settings;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => loadOps(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Refresh Setup
        </button>
      </div>

      {/* Floor Tables */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Grid2x2 className="w-4 h-4 text-orange-600" /> Floor Tables ({tables.length})
          </h3>
          <span className="text-xs text-slate-500">
            {tables.filter((t: any) => t.status === 'available').length} Free ·{' '}
            {tables.filter((t: any) => t.status === 'occupied').length} Occupied
          </span>
        </div>

        {tables.length === 0 ? (
          <div className="text-xs text-slate-400 py-3">No dining tables configured yet.</div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {tables.map((tb: any) => (
              <div
                key={tb.id}
                className={`rounded-xl border p-3 text-xs ${
                  tb.status === 'occupied'
                    ? 'border-red-200 bg-red-50/50'
                    : tb.status === 'reserved'
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-emerald-200 bg-emerald-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-extrabold text-slate-900">{tb.table_number}</span>
                  <span className="text-[10px] font-bold uppercase text-slate-600">{tb.status}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                  {tb.floor_section} · {tb.capacity} seats
                </div>
                {tb.active_order_number && (
                  <div className="mt-1.5 pt-1 border-t border-slate-200 font-semibold text-red-700 text-[11px]">
                    {tb.active_order_number} · {formatInr(tb.active_order_total)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Printers & GST / POS Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 font-bold text-xs text-slate-700 flex items-center gap-2">
            <Printer className="w-4 h-4 text-blue-600" /> Configured Printers ({printers.length})
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {printers.length === 0 ? (
              <div className="p-4 text-slate-400">No printers configured.</div>
            ) : (
              printers.map((p: any) => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">
                      {p.name}
                      {p.is_default && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 text-[10px] font-bold">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {p.printer_type.toUpperCase()} · {p.paper_width}
                      {p.station_name ? ` · Station: ${p.station_name}` : ''}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      p.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {p.is_active ? 'Active' : 'Disabled'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3 text-xs">
          <div className="font-bold text-sm text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-2">
            <CreditCard className="w-4 h-4 text-orange-600" /> Billing, GST & POS Configuration
          </div>
          {settings ? (
            <div className="grid grid-cols-2 gap-2 text-slate-600">
              <div>
                <span className="text-slate-400">GST Mode:</span>{' '}
                <strong className="uppercase text-slate-900">{settings.gst_mode}</strong>
              </div>
              <div>
                <span className="text-slate-400">Paper Size:</span>{' '}
                <strong className="text-slate-900">{settings.print_paper_width || '80mm'}</strong>
              </div>
              <div>
                <span className="text-slate-400">Order / KOT / Inv:</span>{' '}
                <strong className="font-mono text-slate-900">
                  {settings.order_prefix} / {settings.kot_prefix} / {settings.invoice_prefix}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Service Charge:</span>{' '}
                <strong className="text-slate-900">
                  {settings.service_charge_enabled ? `${settings.service_charge_percent}%` : 'Disabled'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Partial / Split Pay:</span>{' '}
                <strong className="text-slate-900">
                  {settings.allow_partial_payments ? 'Partial' : 'Full Only'} ·{' '}
                  {settings.allow_split_payments ? 'Split On' : 'Split Off'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">UI Theme:</span>{' '}
                <strong className="capitalize text-slate-900">
                  {settings.ui_theme_mode} · {settings.ui_theme_accent}
                </strong>
              </div>
            </div>
          ) : (
            <div className="text-slate-400">Settings not initialized.</div>
          )}

          {taxRates.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <div className="font-semibold text-slate-700 mb-1.5">Tax Slabs ({taxRates.length})</div>
              <div className="flex flex-wrap gap-1.5">
                {taxRates.map((tr: any) => (
                  <span
                    key={tr.id}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold"
                  >
                    {tr.name} ({tr.rate_percent}%)
                    {tr.is_default ? ' · Default' : ''}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
