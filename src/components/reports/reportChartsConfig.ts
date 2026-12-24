import type { ChartDimensionOption } from '../dashboard/DashboardCharts';
import { formatInr } from '../../utils/format';

export const CHANNEL_COLOR: Record<string, string> = {
  dine_in: '#10b981',
  takeaway: '#3b82f6',
  delivery: '#f97316'
};

export const CHANNEL_LABEL: Record<string, string> = {
  dine_in: 'Dine-In',
  takeaway: 'Takeaway',
  delivery: 'Delivery'
};

export const PAYMENT_COLOR: Record<string, string> = {
  upi: '#10b981',
  cash: '#3b82f6',
  card: '#8b5cf6',
  other: '#f59e0b'
};

export const STATUS_COLOR: Record<string, string> = {
  paid: '#10b981',
  billed: '#3b82f6',
  partially_paid: '#f59e0b',
  placed: '#6366f1',
  preparing: '#f97316',
  ready: '#14b8a6',
  served: '#0ea5e9',
  draft: '#94a3b8',
  cancelled: '#ef4444'
};

export const KOT_STATUS_COLOR: Record<string, string> = {
  new: '#ef4444',
  preparing: '#f59e0b',
  ready: '#10b981',
  completed: '#3b82f6',
  cancelled: '#64748b'
};

export const DIET_COLOR: Record<string, string> = {
  veg: '#16a34a',
  non_veg: '#dc2626',
  egg: '#f59e0b'
};

export const PALETTE_COLORS = ['#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6'];

export function buildReportChartDimensions(
  tab: string,
  opts: {
    groupBy: string;
    salesRows: any[];
    salesChannels: any[];
    hourlyRows: any[];
    orderRows: any[];
    orderChannels: any[];
    orderStatuses: any[];
    orderPayments: any[];
    itemRows: any[];
    categoryRows: any[];
    dietRows: any[];
    paymentMethods: any[];
    paymentTrendRows: any[];
    taxSlabs: any[];
    taxModes: any[];
    discountRows: any[];
    discountByType: any[];
    cancelledOrderRows: any[];
    refundByMethod: any[];
    voidedItemRows: any[];
    cashierRows: any[];
    kitchenStations: any[];
    kitchenStatus: any[];
    tableRows: any[];
    floorSummary: any[];
    customerRows: any[];
    customerSplit: any[];
    auditBreakdown: any[];
    auditRows: any[];
  }
): { explorerTitle: string; dimensions: ChartDimensionOption[] } {
  switch (tab) {
    case 'sales':
      return {
        explorerTitle: `Sales Performance (${opts.groupBy.toUpperCase()})`,
        dimensions: [
          {
            id: 'period',
            label: 'Time Period',
            defaultType: 'area',
            allowedTypes: ['bar', 'line', 'area', 'horizontal'],
            metrics: [
              { id: 'gross_sales', label: 'Gross Sales (₹)', valueType: 'currency' },
              { id: 'taxable_amount', label: 'Net Taxable (₹)', valueType: 'currency' },
              { id: 'tax_amount', label: 'GST Tax (₹)', valueType: 'currency' },
              { id: 'discount', label: 'Discounts (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Orders Count', valueType: 'number' },
              { id: 'guests', label: 'Guests Served', valueType: 'number' },
              { id: 'avg_order_value', label: 'Average Bill (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.salesRows.map((r) => ({
                key: String(r.period),
                label: String(r.period),
                value: Number(r[metricId] || 0),
                secondaryLabel: `${r.orders || 0} orders · Avg ${formatInr(r.avg_order_value || 0)}`
              }))
          },
          {
            id: 'channel',
            label: 'Order Channel',
            defaultType: 'bar',
            allowedTypes: ['bar', 'line', 'area', 'horizontal'],
            metrics: [
              { id: 'gross_sales', label: 'Channel Revenue (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Orders Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.salesChannels.map((c) => ({
                key: String(c.order_type),
                label: CHANNEL_LABEL[c.order_type] || String(c.order_type),
                value: Number(c[metricId] || 0),
                secondaryLabel: `${c.orders || 0} orders`,
                color: CHANNEL_COLOR[c.order_type]
              }))
          }
        ]
      };

    case 'hourly':
      return {
        explorerTitle: 'Hourly Traffic & Revenue (IST)',
        dimensions: [
          {
            id: 'hour',
            label: 'Hour Slot (IST)',
            defaultType: 'line',
            metrics: [
              { id: 'gross_sales', label: 'Gross Sales (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Orders Count', valueType: 'number' },
              { id: 'guests', label: 'Guests Served', valueType: 'number' },
              { id: 'tax_amount', label: 'GST Tax (₹)', valueType: 'currency' },
              { id: 'avg_order_value', label: 'Average Ticket (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.hourlyRows.map((r) => ({
                key: String(r.hour),
                label: `${Number(r.hour) % 12 || 12}${Number(r.hour) < 12 ? 'a' : 'p'}`,
                value: Number(r[metricId] || 0),
                secondaryLabel: `${r.hour_label} · ${r.orders || 0} orders`
              }))
          }
        ]
      };

    case 'orders':
      return {
        explorerTitle: 'Orders & Channel Analytics',
        dimensions: [
          {
            id: 'channel',
            label: 'Order Channel',
            defaultType: 'pie',
            metrics: [
              { id: 'gross_sales', label: 'Channel Sales (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Orders Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.orderChannels.map((c) => ({
                key: String(c.order_type),
                label: CHANNEL_LABEL[c.order_type] || String(c.order_type),
                value: Number(c[metricId] || 0),
                secondaryLabel: `${c.orders || 0} orders`,
                color: CHANNEL_COLOR[c.order_type]
              }))
          },
          {
            id: 'payment_method',
            label: 'Payment Method',
            defaultType: 'donut',
            metrics: [
              { id: 'total_amount', label: 'Collected Amount (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Orders Count', valueType: 'number' },
              { id: 'transactions', label: 'Transactions Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.orderPayments.map((pm) => ({
                key: String(pm.payment_method),
                label: String(pm.payment_method).toUpperCase(),
                value: Number(pm[metricId] || 0),
                secondaryLabel: `${pm.orders || 0} orders · ${pm.transactions || 0} tx`,
                color: PAYMENT_COLOR[pm.payment_method]
              }))
          },
          {
            id: 'status',
            label: 'Order Status',
            defaultType: 'bar',
            metrics: [
              { id: 'total', label: 'Status Value (₹)', valueType: 'currency' },
              { id: 'count', label: 'Orders Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.orderStatuses.map((s) => ({
                key: String(s.status),
                label: String(s.status).replace('_', ' ').toUpperCase(),
                value: Number(s[metricId] || 0),
                secondaryLabel: `${s.count || 0} orders`,
                color: STATUS_COLOR[s.status]
              }))
          },
          {
            id: 'order',
            label: 'Individual Orders',
            defaultType: 'horizontal',
            metrics: [
              { id: 'grand_total', label: 'Order Total (₹)', valueType: 'currency' },
              { id: 'due_amount', label: 'Balance Due (₹)', valueType: 'currency' },
              { id: 'discount_amount', label: 'Discount (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.orderRows.map((o) => ({
                key: String(o.id),
                label: String(o.order_number),
                value: Number(o[metricId] || 0),
                secondaryLabel: `${CHANNEL_LABEL[o.order_type] || o.order_type} · ${o.customer_name || 'Walk-in Customer'}`
              }))
          }
        ]
      };

    case 'items':
      return {
        explorerTitle: 'Menu Items & Category Analytics',
        dimensions: [
          {
            id: 'item',
            label: 'Menu Items',
            defaultType: 'horizontal',
            metrics: [
              { id: 'total_sales', label: 'Total Sales (₹)', valueType: 'currency' },
              { id: 'quantity', label: 'Quantity Sold', valueType: 'number' },
              { id: 'taxable_amount', label: 'Net Taxable (₹)', valueType: 'currency' },
              { id: 'tax_amount', label: 'GST Tax (₹)', valueType: 'currency' },
              { id: 'discount', label: 'Discounts (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.itemRows.map((r, idx) => ({
                key: `${r.item_name}-${idx}`,
                label: String(r.item_name),
                value: Number(r[metricId] || 0),
                secondaryLabel: `${r.category_name} · ${r.quantity} qty`
              }))
          },
          {
            id: 'category',
            label: 'Categories',
            defaultType: 'donut',
            metrics: [
              { id: 'total_sales', label: 'Category Sales (₹)', valueType: 'currency' },
              { id: 'quantity', label: 'Quantity Sold', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.categoryRows.map((c) => ({
                key: String(c.category_name),
                label: String(c.category_name),
                value: Number(c[metricId] || 0),
                secondaryLabel: `${c.quantity || 0} qty`
              }))
          },
          {
            id: 'diet',
            label: 'Diet Mix',
            defaultType: 'pie',
            metrics: [
              { id: 'total_sales', label: 'Revenue (₹)', valueType: 'currency' },
              { id: 'quantity', label: 'Quantity Sold', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.dietRows.map((d) => ({
                key: String(d.food_type),
                label: String(d.food_type).replace('_', '-').toUpperCase(),
                value: Number(d[metricId] || 0),
                secondaryLabel: `${d.quantity || 0} qty`,
                color: DIET_COLOR[d.food_type]
              }))
          }
        ]
      };

    case 'payments':
      return {
        explorerTitle: 'Payments & Collection Analytics',
        dimensions: [
          {
            id: 'method',
            label: 'Payment Method',
            defaultType: 'donut',
            allowedTypes: ['bar', 'pie', 'donut', 'horizontal'],
            metrics: [
              { id: 'total_amount', label: 'Total Collected (₹)', valueType: 'currency' },
              { id: 'transactions', label: 'Transactions Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.paymentMethods.map((m) => ({
                key: String(m.payment_method),
                label: String(m.payment_method).toUpperCase(),
                value: Number(m[metricId] || 0),
                secondaryLabel: `${m.transactions || 0} tx`,
                color: PAYMENT_COLOR[m.payment_method]
              }))
          },
          {
            id: 'trend',
            label: 'Daily Collections',
            defaultType: 'bar',
            allowedTypes: ['bar', 'pie', 'donut', 'horizontal'],
            metrics: [
              { id: 'gross_sales', label: 'Collected Amount (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Transactions Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.paymentTrendRows.map((d) => ({
                key: String(d.bucket),
                label: String(d.bucket),
                value: Number(d[metricId] || 0),
                secondaryLabel: `${d.orders || 0} transactions`
              }))
          }
        ]
      };

    case 'taxes':
      return {
        explorerTitle: 'GST Liability & Slab Analytics',
        dimensions: [
          {
            id: 'slab',
            label: 'GST Slab %',
            defaultType: 'donut',
            allowedTypes: ['donut', 'horizontal'],
            metrics: [
              { id: 'total_tax', label: 'Total GST (₹)', valueType: 'currency' },
              { id: 'taxable_amount', label: 'Taxable Value (₹)', valueType: 'currency' },
              { id: 'cgst_amount', label: 'CGST (₹)', valueType: 'currency' },
              { id: 'sgst_amount', label: 'SGST (₹)', valueType: 'currency' },
              { id: 'igst_amount', label: 'IGST (₹)', valueType: 'currency' },
              { id: 'invoice_count', label: 'Invoices Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.taxSlabs.map((r) => ({
                key: String(r.tax_rate_percent),
                label: `${r.tax_rate_percent}% GST`,
                value: Number(r[metricId] || 0),
                secondaryLabel: `Taxable ${formatInr(r.taxable_amount || 0)}`
              }))
          },
          {
            id: 'mode',
            label: 'Tax Mode',
            defaultType: 'donut',
            allowedTypes: ['donut', 'horizontal'],
            metrics: [
              { id: 'total_tax', label: 'Total GST (₹)', valueType: 'currency' },
              { id: 'invoices', label: 'Invoices Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.taxModes.map((m, idx) => ({
                key: String(m.tax_mode),
                label: m.tax_mode === 'igst' ? 'IGST (Inter-State)' : 'CGST + SGST',
                value: Number(m[metricId] || 0),
                secondaryLabel: `${m.invoices || 0} invoices`,
                color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
              }))
          }
        ]
      };

    case 'discounts':
      return {
        explorerTitle: 'Discounts Breakdown',
        dimensions: [
          {
            id: 'order',
            label: 'Discounted Orders',
            defaultType: 'horizontal',
            metrics: [
              { id: 'discount_amount', label: 'Discount Value (₹)', valueType: 'currency' },
              { id: 'grand_total', label: 'Final Bill Total (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.discountRows.map((r) => ({
                key: String(r.order_number),
                label: String(r.order_number),
                value: Number(r[metricId] || 0),
                secondaryLabel: r.discount_reason || r.staff_name || ''
              }))
          },
          {
            id: 'type',
            label: 'Discount Type',
            defaultType: 'pie',
            metrics: [
              { id: 'total_discount', label: 'Discount Value (₹)', valueType: 'currency' },
              { id: 'orders', label: 'Orders Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.discountByType.map((d, idx) => ({
                key: String(d.discount_type),
                label:
                  d.discount_type === 'percent'
                    ? 'PERCENT (%)'
                    : d.discount_type === 'fixed'
                    ? 'FLAT FIXED (₹)'
                    : 'ITEM LEVEL',
                value: Number(d[metricId] || 0),
                secondaryLabel: `${d.orders || 0} orders`,
                color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
              }))
          }
        ]
      };

    case 'cancellations':
      return {
        explorerTitle: 'Cancellations, Refunds & Voids',
        dimensions: [
          {
            id: 'cancelled',
            label: 'Cancelled Orders',
            defaultType: 'bar',
            metrics: [{ id: 'grand_total', label: 'Cancelled Value (₹)', valueType: 'currency' }],
            getSeries: () =>
              opts.cancelledOrderRows.map((o) => ({
                key: String(o.order_number),
                label: String(o.order_number),
                value: Number(o.grand_total || 0),
                secondaryLabel: o.cancellation_reason || o.cancelled_by || ''
              }))
          },
          {
            id: 'refund_method',
            label: 'Refunds by Method',
            defaultType: 'pie',
            metrics: [
              { id: 'total', label: 'Refund Amount (₹)', valueType: 'currency' },
              { id: 'count', label: 'Refund Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.refundByMethod.map((r) => ({
                key: String(r.refund_method),
                label: String(r.refund_method).toUpperCase(),
                value: Number(r[metricId] || 0),
                secondaryLabel: `${r.count || 0} refund(s)`,
                color: PAYMENT_COLOR[r.refund_method] || '#ef4444'
              }))
          },
          {
            id: 'voided',
            label: 'Voided Kitchen Items',
            defaultType: 'horizontal',
            metrics: [
              { id: 'line_total', label: 'Voided Value (₹)', valueType: 'currency' },
              { id: 'quantity', label: 'Voided Qty', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.voidedItemRows.map((v) => ({
                key: String(v.id),
                label: String(v.item_name),
                value: Number(v[metricId] || 0),
                secondaryLabel: `${v.order_number}`
              }))
          }
        ]
      };

    case 'cashiers':
      return {
        explorerTitle: 'Staff Collection Performance',
        dimensions: [
          {
            id: 'staff',
            label: 'Staff Members',
            defaultType: 'horizontal',
            metrics: [
              { id: 'total_collected', label: 'Total Collected (₹)', valueType: 'currency' },
              { id: 'upi_collected', label: 'UPI Collected (₹)', valueType: 'currency' },
              { id: 'cash_collected', label: 'Cash Collected (₹)', valueType: 'currency' },
              { id: 'card_collected', label: 'Card Collected (₹)', valueType: 'currency' },
              { id: 'invoice_count', label: 'Invoices Settled', valueType: 'number' },
              { id: 'payment_count', label: 'Payments Count', valueType: 'number' },
              { id: 'avg_ticket', label: 'Average Ticket (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.cashierRows.map((c) => ({
                key: String(c.staff_id || c.cashier_name),
                label: String(c.cashier_name),
                value: Number(c[metricId] || 0),
                secondaryLabel: `${c.invoice_count || 0} invoices · Avg ${formatInr(c.avg_ticket || 0)}`
              }))
          }
        ]
      };

    case 'kitchen':
      return {
        explorerTitle: 'Kitchen Station & KOT Analytics',
        dimensions: [
          {
            id: 'station',
            label: 'Kitchen Stations',
            defaultType: 'donut',
            allowedTypes: ['pie', 'donut', 'horizontal'],
            metrics: [
              { id: 'total_kots', label: 'Total KOTs', valueType: 'number' },
              { id: 'items_count', label: 'Items Fired', valueType: 'number' },
              { id: 'completed_kots', label: 'Ready / Done KOTs', valueType: 'number' },
              { id: 'active_kots', label: 'Active Queue', valueType: 'number' },
              { id: 'avg_prep_minutes', label: 'Avg Prep Time (min)', valueType: 'minutes' }
            ],
            getSeries: (metricId) =>
              opts.kitchenStations.map((st) => ({
                key: String(st.station_name),
                label: String(st.station_name),
                value: Number(st[metricId] || 0),
                secondaryLabel: `${st.items_count || 0} items · Avg ${st.avg_prep_minutes}m`
              }))
          },
          {
            id: 'stage',
            label: 'KOT Stage',
            defaultType: 'donut',
            allowedTypes: ['pie', 'donut', 'horizontal'],
            metrics: [{ id: 'count', label: 'KOT Tickets', valueType: 'number' }],
            getSeries: () =>
              opts.kitchenStatus.map((s) => ({
                key: String(s.status),
                label: String(s.status).toUpperCase(),
                value: Number(s.count || 0),
                color: KOT_STATUS_COLOR[s.status]
              }))
          }
        ]
      };

    case 'tables':
      return {
        explorerTitle: 'Dining Table & Floor Analytics',
        dimensions: [
          {
            id: 'table',
            label: 'Dining Tables',
            defaultType: 'horizontal',
            allowedTypes: ['bar', 'pie', 'donut', 'horizontal'],
            metrics: [
              { id: 'gross_sales', label: 'Table Revenue (₹)', valueType: 'currency' },
              { id: 'orders_count', label: 'Orders Count', valueType: 'number' },
              { id: 'guests_count', label: 'Guests Seated', valueType: 'number' },
              { id: 'avg_bill', label: 'Average Bill (₹)', valueType: 'currency' },
              { id: 'due_amount', label: 'Balance Due (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.tableRows.map((t) => ({
                key: String(t.id),
                label: `Tbl ${t.table_number}`,
                value: Number(t[metricId] || 0),
                secondaryLabel: `${t.floor_section} · ${t.orders_count || 0} orders`
              }))
          },
          {
            id: 'section',
            label: 'Floor Sections',
            defaultType: 'pie',
            allowedTypes: ['bar', 'pie', 'donut', 'horizontal'],
            metrics: [
              { id: 'gross_sales', label: 'Section Sales (₹)', valueType: 'currency' },
              { id: 'orders_count', label: 'Orders Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.floorSummary.map((fl, idx) => ({
                key: String(fl.floor_section),
                label: String(fl.floor_section),
                value: Number(fl[metricId] || 0),
                secondaryLabel: `${fl.orders_count || 0} orders`,
                color: PALETTE_COLORS[idx % PALETTE_COLORS.length]
              }))
          }
        ]
      };

    case 'customers':
      return {
        explorerTitle: 'Customer Spend & Retention',
        dimensions: [
          {
            id: 'customer',
            label: 'Customers',
            defaultType: 'horizontal',
            allowedTypes: ['horizontal'],
            metrics: [
              { id: 'total_spent', label: 'Total Spend (₹)', valueType: 'currency' },
              { id: 'orders_count', label: 'Orders Count', valueType: 'number' },
              { id: 'avg_order_value', label: 'Average Order (₹)', valueType: 'currency' },
              { id: 'due_amount', label: 'Balance Due (₹)', valueType: 'currency' }
            ],
            getSeries: (metricId) =>
              opts.customerRows.map((c) => ({
                key: String(c.customer_key),
                label:
                  c.customer_phone && c.customer_phone !== '—'
                    ? `${c.customer_name} (${c.customer_phone})`
                    : String(c.customer_name),
                value: Number(c[metricId] || 0),
                secondaryLabel: `${c.orders_count || 0} ord`
              }))
          },
          {
            id: 'retention',
            label: 'Repeat vs Single Visit',
            defaultType: 'horizontal',
            allowedTypes: ['horizontal'],
            metrics: [
              { id: 'value', label: 'Total Spend (₹)', valueType: 'currency' },
              { id: 'count', label: 'Customers Count', valueType: 'number' }
            ],
            getSeries: (metricId) =>
              opts.customerSplit.map((cs, idx) => ({
                key: String(cs.label),
                label: String(cs.label),
                value: Number(cs[metricId] || 0),
                secondaryLabel: `${cs.count || 0} customers`,
                color: idx === 0 ? '#10b981' : '#3b82f6'
              }))
          }
        ]
      };

    default: {
      const actorCounts = new Map<string, number>();
      for (const a of opts.auditRows) {
        const actor = String(a.actor_username || 'system');
        actorCounts.set(actor, (actorCounts.get(actor) || 0) + 1);
      }
      return {
        explorerTitle: 'Audit Activity Analytics',
        dimensions: [
          {
            id: 'action',
            label: 'Action Type',
            defaultType: 'horizontal',
            metrics: [{ id: 'count', label: 'Events Count', valueType: 'number' }],
            getSeries: () =>
              opts.auditBreakdown.map((ab) => ({
                key: String(ab.action),
                label: String(ab.action),
                value: Number(ab.count || 0)
              }))
          },
          {
            id: 'actor',
            label: 'Staff Actor',
            defaultType: 'pie',
            metrics: [{ id: 'count', label: 'Events Count', valueType: 'number' }],
            getSeries: () =>
              Array.from(actorCounts.entries()).map(([actor, count]) => ({
                key: actor,
                label: `@${actor}`,
                value: count
              }))
          }
        ]
      };
    }
  }
}
