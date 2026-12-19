import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AppLayout } from '../../components/ui/AppLayout';
import { DataTable } from '../../components/ui/DataTable';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/ToastContext';
import { useAuth } from '../../app/AuthContext';
import { api, ApiError } from '../../services/api';
import { formatDateTimeIst, formatInr, todayDateInputIst } from '../../utils/format';

type ReportTab = 'sales' | 'items' | 'payments' | 'taxes' | 'discounts' | 'cancellations' | 'cashiers' | 'audit';

export function ReportsPage() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canExport = hasPermission('reports:export');
  const today = todayDateInputIst();

  const [tab, setTab] = useState<ReportTab>('sales');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [extraData, setExtraData] = useState<any>(null);

  const getReportKey = () => {
    const qs = `from=${from}&to=${to}`;
    if (tab === 'sales') return `/reports/sales?${qs}&groupBy=${groupBy}`;
    if (tab === 'items') return `/reports/items?${qs}`;
    if (tab === 'payments') return `/reports/payments?${qs}`;
    if (tab === 'taxes') return `/reports/taxes?${qs}`;
    if (tab === 'discounts') return `/reports/discounts?${qs}`;
    if (tab === 'cancellations') return `/reports/cancellations?${qs}`;
    if (tab === 'cashiers') return `/reports/cashiers?${qs}`;
    return '/reports/audit-logs?limit=50';
  };

  const applyReportPayload = (payload: any) => {
    if (tab === 'items') {
      setRows(payload?.items || []);
      setExtraData(payload?.categories || []);
    } else if (tab === 'cancellations') {
      setRows(payload?.cancelledOrders || []);
      setExtraData(payload?.refunds || []);
    } else if (tab === 'audit') {
      setRows(payload?.items || []);
    } else {
      setRows(Array.isArray(payload) ? payload : []);
    }
  };

  const loadReport = async () => {
    const key = getReportKey();
    const cached = api.peek<any>(key);
    if (cached) {
      applyReportPayload(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const payload = await api.get<any>(key);
      applyReportPayload(payload);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load report', 'error');
      if (!cached) setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [tab, from, to, groupBy]);

  const handleExportCsv = async () => {
    if (!['sales', 'items', 'payments', 'taxes'].includes(tab)) return;
    try {
      const path = `/reports/${tab}?from=${from}&to=${to}${tab === 'sales' ? `&groupBy=${groupBy}` : ''}&export=csv`;
      await api.downloadCsv(path, `${tab}-${from}-to-${to}.csv`);
      showToast('CSV downloaded', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'CSV export failed', 'error');
    }
  };

  return (
    <AppLayout title="Business Reports">
      <div className="space-y-5">
        {/* Tabs */}
        <Tabs
          size="sm"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'sales', label: 'Sales Summary' },
            { id: 'items', label: 'Item & Category' },
            { id: 'payments', label: 'Payments' },
            { id: 'taxes', label: 'GST Summary' },
            { id: 'discounts', label: 'Discounts' },
            { id: 'cancellations', label: 'Cancellations & Refunds' },
            { id: 'cashiers', label: 'Cashiers' },
            ...(hasPermission('audit:view') ? [{ id: 'audit' as ReportTab, label: 'Audit Logs' }] : [])
          ]}
        />

        {/* Date Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 px-3.5 sm:px-4 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {tab !== 'audit' && (
              <>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="flex-1 sm:flex-initial min-w-[130px] rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="flex-1 sm:flex-initial min-w-[130px] rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                />
              </>
            )}
            {tab === 'sales' && (
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as any)}
                className="flex-1 sm:flex-initial rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
              >
                <option value="day">By Day</option>
                <option value="week">By Week</option>
                <option value="month">By Month</option>
              </select>
            )}
          </div>
          {canExport && ['sales', 'items', 'payments', 'taxes'].includes(tab) && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
        </div>

        {/* Tables */}
        {tab === 'sales' && (
          <DataTable
            title="Sales Summary"
            loading={loading}
            rows={rows}
            rowKey={(r) => r.period}
            columns={[
              { key: 'period', header: 'Period', sortValue: (r) => r.period, render: (r) => <strong>{r.period}</strong> },
              { key: 'orders', header: 'Orders', align: 'right', sortValue: (r) => Number(r.orders), render: (r) => r.orders },
              { key: 'cancelled', header: 'Cancelled', align: 'right', sortValue: (r) => Number(r.cancelled_orders), render: (r) => r.cancelled_orders },
              { key: 'subtotal', header: 'Subtotal', align: 'right', sortValue: (r) => Number(r.subtotal), render: (r) => formatInr(r.subtotal) },
              { key: 'disc', header: 'Discounts', align: 'right', sortValue: (r) => Number(r.discount), render: (r) => formatInr(r.discount) },
              { key: 'taxable', header: 'Taxable', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
              { key: 'tax', header: 'GST', align: 'right', sortValue: (r) => Number(r.tax_amount), render: (r) => formatInr(r.tax_amount) },
              { key: 'gross', header: 'Gross Sales', align: 'right', sortValue: (r) => Number(r.gross_sales), render: (r) => <strong className="text-slate-900">{formatInr(r.gross_sales)}</strong> }
            ]}
          />
        )}

        {tab === 'items' && (
          <div className="space-y-6">
            <DataTable
              title="Item-Wise Sales"
              loading={loading}
              rows={rows}
              rowKey={(r) => `${r.item_name}-${r.category_name}`}
              searchable
              searchPlaceholder="Search item or category..."
              searchAccessor={(r) => `${r.item_name} ${r.category_name}`}
              columns={[
                { key: 'item', header: 'Menu Item', sortValue: (r) => r.item_name, render: (r) => <strong>{r.item_name}</strong> },
                { key: 'cat', header: 'Category', sortValue: (r) => r.category_name, render: (r) => r.category_name },
                { key: 'qty', header: 'Qty Sold', align: 'right', sortValue: (r) => Number(r.quantity), render: (r) => r.quantity },
                { key: 'taxable', header: 'Taxable', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
                { key: 'tax', header: 'GST', align: 'right', sortValue: (r) => Number(r.tax_amount), render: (r) => formatInr(r.tax_amount) },
                { key: 'total', header: 'Total Sales', align: 'right', sortValue: (r) => Number(r.total_sales), render: (r) => <strong>{formatInr(r.total_sales)}</strong> }
              ]}
            />
            {Array.isArray(extraData) && extraData.length > 0 && (
              <DataTable
                title="Category-Wise Summary"
                rows={extraData}
                rowKey={(r) => r.category_name}
                columns={[
                  { key: 'cat', header: 'Category', sortValue: (r) => r.category_name, render: (r) => <strong>{r.category_name}</strong> },
                  { key: 'qty', header: 'Items Sold', align: 'right', sortValue: (r) => Number(r.quantity), render: (r) => r.quantity },
                  { key: 'total', header: 'Total Sales', align: 'right', sortValue: (r) => Number(r.total_sales), render: (r) => <strong>{formatInr(r.total_sales)}</strong> }
                ]}
              />
            )}
          </div>
        )}

        {tab === 'payments' && (
          <DataTable
            title="Payment Method Summary"
            loading={loading}
            rows={rows}
            rowKey={(r) => r.payment_method}
            columns={[
              { key: 'method', header: 'Payment Method', sortValue: (r) => r.payment_method, render: (r) => <span className="uppercase font-bold">{r.payment_method}</span> },
              { key: 'tx', header: 'Transactions', align: 'right', sortValue: (r) => Number(r.transactions), render: (r) => r.transactions },
              { key: 'amt', header: 'Total Collected', align: 'right', sortValue: (r) => Number(r.total_amount), render: (r) => <strong>{formatInr(r.total_amount)}</strong> }
            ]}
          />
        )}

        {tab === 'taxes' && (
          <DataTable
            title="GST Tax Breakup by Slab"
            loading={loading}
            rows={rows}
            rowKey={(r) => String(r.tax_rate_percent)}
            columns={[
              { key: 'slab', header: 'GST Slab %', sortValue: (r) => Number(r.tax_rate_percent), render: (r) => <strong>{r.tax_rate_percent}%</strong> },
              { key: 'taxable', header: 'Taxable Value', align: 'right', sortValue: (r) => Number(r.taxable_amount), render: (r) => formatInr(r.taxable_amount) },
              { key: 'cgst', header: 'CGST', align: 'right', sortValue: (r) => Number(r.cgst_amount), render: (r) => formatInr(r.cgst_amount) },
              { key: 'sgst', header: 'SGST', align: 'right', sortValue: (r) => Number(r.sgst_amount), render: (r) => formatInr(r.sgst_amount) },
              { key: 'igst', header: 'IGST', align: 'right', sortValue: (r) => Number(r.igst_amount), render: (r) => formatInr(r.igst_amount) },
              { key: 'total', header: 'Total GST', align: 'right', sortValue: (r) => Number(r.total_tax), render: (r) => <strong>{formatInr(r.total_tax)}</strong> }
            ]}
          />
        )}

        {tab === 'discounts' && (
          <DataTable
            title="Discount Report"
            loading={loading}
            rows={rows}
            rowKey={(r) => r.order_number}
            searchable
            searchPlaceholder="Search order # or reason..."
            columns={[
              { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => <strong>{r.order_number}</strong> },
              { key: 'type', header: 'Bill Disc Type', render: (r) => `${r.discount_type} (${r.discount_value})` },
              { key: 'reason', header: 'Reason', render: (r) => r.discount_reason || '—' },
              { key: 'amt', header: 'Total Discount', align: 'right', sortValue: (r) => Number(r.discount_amount), render: (r) => <strong className="text-emerald-700">{formatInr(r.discount_amount)}</strong> },
              { key: 'grand', header: 'Grand Total', align: 'right', sortValue: (r) => Number(r.grand_total), render: (r) => formatInr(r.grand_total) }
            ]}
          />
        )}

        {tab === 'cancellations' && (
          <div className="space-y-6">
            <DataTable
              title="Cancelled Orders"
              loading={loading}
              rows={rows}
              rowKey={(r) => r.order_number}
              columns={[
                { key: 'ord', header: 'Order #', sortValue: (r) => r.order_number, render: (r) => <strong>{r.order_number}</strong> },
                { key: 'type', header: 'Type', render: (r) => <span className="uppercase text-xs">{r.order_type}</span> },
                { key: 'reason', header: 'Reason', render: (r) => r.cancellation_reason || '—' },
                { key: 'by', header: 'Cancelled By', render: (r) => r.cancelled_by || '—' },
                { key: 'amt', header: 'Amount', align: 'right', sortValue: (r) => Number(r.grand_total), render: (r) => formatInr(r.grand_total) }
              ]}
            />
            {Array.isArray(extraData) && (
              <DataTable
                title="Issued Refunds"
                rows={extraData}
                rowKey={(r) => r.id}
                columns={[
                  { key: 'inv', header: 'Invoice #', render: (r) => <strong>{r.invoice_number}</strong> },
                  { key: 'method', header: 'Method', render: (r) => <span className="uppercase text-xs">{r.refund_method}</span> },
                  { key: 'reason', header: 'Reason', render: (r) => r.reason },
                  { key: 'by', header: 'Processed By', render: (r) => r.processed_by || '—' },
                  { key: 'amt', header: 'Refund Amount', align: 'right', sortValue: (r) => Number(r.amount), render: (r) => <strong className="text-red-600">{formatInr(r.amount)}</strong> }
                ]}
              />
            )}
          </div>
        )}

        {tab === 'cashiers' && (
          <DataTable
            title="Cashier-Wise Collection"
            loading={loading}
            rows={rows}
            rowKey={(r) => r.cashier_name}
            columns={[
              { key: 'name', header: 'Cashier', sortValue: (r) => r.cashier_name, render: (r) => <strong>{r.cashier_name}</strong> },
              { key: 'inv', header: 'Invoices Settled', align: 'right', sortValue: (r) => Number(r.invoice_count), render: (r) => r.invoice_count },
              { key: 'pay', header: 'Payments Recorded', align: 'right', sortValue: (r) => Number(r.payment_count), render: (r) => r.payment_count },
              { key: 'total', header: 'Total Collected', align: 'right', sortValue: (r) => Number(r.total_collected), render: (r) => <strong>{formatInr(r.total_collected)}</strong> }
            ]}
          />
        )}

        {tab === 'audit' && (
          <DataTable
            title="Tenant Audit Logs"
            loading={loading}
            rows={rows}
            rowKey={(r) => r.id}
            searchable
            searchPlaceholder="Search action, user, or summary..."
            searchAccessor={(r) => `${r.actor_username || ''} ${r.action} ${r.summary}`}
            columns={[
              { key: 'time', header: 'Time (IST)', sortValue: (r) => new Date(r.created_at).getTime(), render: (r) => <span className="text-xs whitespace-nowrap">{formatDateTimeIst(r.created_at)}</span> },
              { key: 'actor', header: 'User', sortValue: (r) => r.actor_username || 'system', render: (r) => <span className="text-xs font-semibold">{r.actor_username || 'system'}</span> },
              { key: 'action', header: 'Action', sortValue: (r) => r.action, render: (r) => <span className="text-xs font-mono text-orange-700">{r.action}</span> },
              { key: 'summary', header: 'Summary', render: (r) => <span className="text-xs">{r.summary}</span> }
            ]}
          />
        )}
      </div>
    </AppLayout>
  );
}
