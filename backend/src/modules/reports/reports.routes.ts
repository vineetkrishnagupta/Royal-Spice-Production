import { Router } from 'express';
import { authenticate, requirePermission, requireTenantUser, withReqTenant } from '../../middleware/auth.js';
import { buildCsv } from '../../utils/csv.js';
import { parsePagination } from '../../utils/pagination.js';

export const reportsRouter = Router();
reportsRouter.use(authenticate, requireTenantUser);

function parseDateRange(query: Record<string, unknown>) {
  // Default to today in Asia/Kolkata
  const nowIst = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  const from = typeof query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.from) ? query.from : nowIst;
  const to = typeof query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.to) ? query.to : nowIst;
  return { from, to };
}

const IST_DATE_FILTER = `(created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`;

reportsRouter.get('/dashboard', requirePermission('dashboard:view', 'reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const isSingleDay = from === to;

    const data = await withReqTenant(req, async (client) => {
      const kpiRes = await client.query(
        `SELECT
          COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS total_orders,
          COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_orders,
          COUNT(*) FILTER (WHERE status = 'paid')::int AS paid_orders_count,
          COUNT(*) FILTER (WHERE status NOT IN ('paid', 'cancelled'))::int AS unpaid_orders_count,
          COALESCE(SUM(grand_total) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS gross_sales,
          COALESCE(SUM(taxable_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS net_sales,
          COALESCE(SUM(tax_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS total_tax,
          COALESCE(SUM(cgst_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS cgst_total,
          COALESCE(SUM(sgst_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS sgst_total,
          COALESCE(SUM(igst_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS igst_total,
          COALESCE(SUM(discount_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS discount_total,
          COALESCE(SUM(service_charge_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS service_charge_total,
          COALESCE(SUM(paid_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS paid_total,
          COALESCE(SUM(due_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS due_total
         FROM orders
         WHERE tenant_id = $1 AND ${IST_DATE_FILTER}`,
        [req.auth!.tenantId, from, to]
      );

      const refundRes = await client.query<{ refund_total: string; refund_count: number }>(
        `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS refund_total,
                COUNT(*)::int AS refund_count
         FROM refunds
         WHERE tenant_id = $1
           AND (refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`,
        [req.auth!.tenantId, from, to]
      );

      const itemsCountRes = await client.query<{ items_sold: number }>(
        `SELECT COALESCE(SUM(oi.quantity), 0)::int AS items_sold
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.tenant_id = $1 AND o.status <> 'cancelled' AND oi.prep_status <> 'cancelled'
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`,
        [req.auth!.tenantId, from, to]
      );

      const kpi = kpiRes.rows[0];
      const totalOrders = Number(kpi.total_orders);
      const grossSales = Number(kpi.gross_sales);
      const averageOrderValue = totalOrders > 0 ? Number((grossSales / totalOrders).toFixed(2)) : 0;

      const payRes = await client.query(
        `SELECT payment_method, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::numeric(12,2) AS total
         FROM payments
         WHERE tenant_id = $1 AND status = 'completed'
           AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY payment_method
         ORDER BY total DESC`,
        [req.auth!.tenantId, from, to]
      );

      const topItemsRes = await client.query(
        `SELECT oi.item_name_snapshot AS name,
                SUM(oi.quantity)::int AS quantity_sold,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE oi.tenant_id = $1 AND o.status <> 'cancelled' AND oi.prep_status <> 'cancelled'
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY oi.item_name_snapshot
         ORDER BY quantity_sold DESC, total_sales DESC
         LIMIT 8`,
        [req.auth!.tenantId, from, to]
      );

      const categoryRes = await client.query(
        `SELECT COALESCE(c.name, 'Uncategorized') AS category_name,
                SUM(oi.quantity)::int AS quantity_sold,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = m.category_id
         WHERE oi.tenant_id = $1 AND o.status <> 'cancelled' AND oi.prep_status <> 'cancelled'
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY c.name
         ORDER BY total_sales DESC
         LIMIT 8`,
        [req.auth!.tenantId, from, to]
      );

      const trendRes = isSingleDay
        ? await client.query(
            `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Kolkata')::int AS bucket,
                    COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS orders,
                    COALESCE(SUM(grand_total) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS gross_sales,
                    COALESCE(SUM(taxable_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS net_sales
             FROM orders
             WHERE tenant_id = $1 AND ${IST_DATE_FILTER}
             GROUP BY 1
             ORDER BY 1 ASC`,
            [req.auth!.tenantId, from, to]
          )
        : await client.query(
            `SELECT to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS bucket,
                    COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS orders,
                    COALESCE(SUM(grand_total) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS gross_sales,
                    COALESCE(SUM(taxable_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS net_sales
             FROM orders
             WHERE tenant_id = $1 AND ${IST_DATE_FILTER}
             GROUP BY 1
             ORDER BY 1 ASC`,
            [req.auth!.tenantId, from, to]
          );

      const orderTypeRes = await client.query(
        `SELECT order_type,
                COUNT(*)::int AS orders,
                COALESCE(SUM(grand_total), 0)::numeric(12,2) AS gross_sales
         FROM orders
         WHERE tenant_id = $1 AND status <> 'cancelled' AND ${IST_DATE_FILTER}
         GROUP BY order_type
         ORDER BY gross_sales DESC`,
        [req.auth!.tenantId, from, to]
      );

      const orderStatusRes = await client.query(
        `SELECT status,
                COUNT(*)::int AS count,
                COALESCE(SUM(grand_total), 0)::numeric(12,2) AS total
         FROM orders
         WHERE tenant_id = $1 AND ${IST_DATE_FILTER}
         GROUP BY status
         ORDER BY count DESC`,
        [req.auth!.tenantId, from, to]
      );

      const cashierRes = await client.query(
        `SELECT COALESCE(u.full_name, 'Staff') AS cashier_name,
                COUNT(p.id)::int AS payment_count,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS total_collected
         FROM payments p
         LEFT JOIN app_users u ON u.id = p.received_by_user_id
         WHERE p.tenant_id = $1 AND p.status = 'completed'
           AND (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY u.full_name
         ORDER BY total_collected DESC
         LIMIT 6`,
        [req.auth!.tenantId, from, to]
      );

      const recentOrdersRes = await client.query(
        `SELECT o.id, o.order_number, o.order_type, o.status, o.customer_name,
                o.grand_total, o.paid_amount, o.due_amount, o.created_at,
                dt.table_number
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE o.tenant_id = $1 AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         ORDER BY o.created_at DESC
         LIMIT 8`,
        [req.auth!.tenantId, from, to]
      );

      // Live current floor, kitchen & menu operational snapshot
      const tablesSnapRes = await client.query<{
        total: number;
        available: number;
        occupied: number;
        reserved: number;
        cleaning: number;
      }>(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE active_order_id IS NULL AND status = 'available')::int AS available,
                COUNT(*) FILTER (WHERE active_order_id IS NOT NULL OR status = 'occupied')::int AS occupied,
                COUNT(*) FILTER (WHERE active_order_id IS NULL AND status = 'reserved')::int AS reserved,
                COUNT(*) FILTER (WHERE active_order_id IS NULL AND status = 'cleaning')::int AS cleaning
         FROM dining_tables
         WHERE tenant_id = $1 AND archived_at IS NULL`,
        [req.auth!.tenantId]
      );
      const openOrdSnapRes = await client.query<{ count: number; due_amount: string }>(
        `SELECT COUNT(*)::int AS count,
                COALESCE(SUM(due_amount), 0)::numeric(12,2) AS due_amount
         FROM orders
         WHERE tenant_id = $1 AND status NOT IN ('paid', 'cancelled')`,
        [req.auth!.tenantId]
      );
      const kotSnapRes = await client.query<{ new_kots: number; preparing_kots: number; ready_kots: number }>(
        `SELECT COUNT(*) FILTER (WHERE status = 'new')::int AS new_kots,
                COUNT(*) FILTER (WHERE status = 'preparing')::int AS preparing_kots,
                COUNT(*) FILTER (WHERE status = 'ready')::int AS ready_kots
         FROM kot_tickets
         WHERE tenant_id = $1 AND status IN ('new', 'preparing', 'ready')`,
        [req.auth!.tenantId]
      );
      const menuSnapRes = await client.query<{ total_items: number; out_of_stock: number; total_categories: number }>(
        `SELECT COUNT(*)::int AS total_items,
                COUNT(*) FILTER (WHERE is_available = FALSE OR is_active = FALSE)::int AS out_of_stock,
                (SELECT COUNT(*)::int FROM categories WHERE tenant_id = $1 AND archived_at IS NULL) AS total_categories
         FROM menu_items
         WHERE tenant_id = $1 AND archived_at IS NULL`,
        [req.auth!.tenantId]
      );

      return {
        range: { from, to },
        trendGranularity: isSingleDay ? 'hour' : 'day',
        summary: {
          grossSales: Number(kpi.gross_sales),
          netSales: Number(kpi.net_sales),
          totalTax: Number(kpi.total_tax),
          cgstTotal: Number(kpi.cgst_total),
          sgstTotal: Number(kpi.sgst_total),
          igstTotal: Number(kpi.igst_total),
          discountTotal: Number(kpi.discount_total),
          serviceChargeTotal: Number(kpi.service_charge_total),
          paidTotal: Number(kpi.paid_total),
          dueTotal: Number(kpi.due_total),
          refundTotal: Number(refundRes.rows[0]?.refund_total || 0),
          refundCount: Number(refundRes.rows[0]?.refund_count || 0),
          totalOrders,
          cancelledOrders: Number(kpi.cancelled_orders),
          paidOrdersCount: Number(kpi.paid_orders_count),
          unpaidOrdersCount: Number(kpi.unpaid_orders_count),
          totalItemsSold: Number(itemsCountRes.rows[0]?.items_sold || 0),
          averageOrderValue
        },
        salesTrend: trendRes.rows.map((r) => ({
          bucket: r.bucket,
          orders: Number(r.orders),
          grossSales: Number(r.gross_sales),
          netSales: Number(r.net_sales)
        })),
        orderTypeBreakdown: orderTypeRes.rows.map((r) => ({
          orderType: r.order_type,
          orders: Number(r.orders),
          grossSales: Number(r.gross_sales)
        })),
        orderStatusBreakdown: orderStatusRes.rows.map((r) => ({
          status: r.status,
          count: Number(r.count),
          total: Number(r.total)
        })),
        paymentSummary: payRes.rows,
        categorySales: categoryRes.rows.map((r) => ({
          categoryName: r.category_name,
          quantitySold: Number(r.quantity_sold),
          totalSales: Number(r.total_sales)
        })),
        topItems: topItemsRes.rows,
        cashierSummary: cashierRes.rows.map((r) => ({
          cashierName: r.cashier_name,
          paymentCount: Number(r.payment_count),
          totalCollected: Number(r.total_collected)
        })),
        recentOrders: recentOrdersRes.rows,
        liveStatus: {
          tables: tablesSnapRes.rows[0],
          openOrders: {
            count: Number(openOrdSnapRes.rows[0]?.count || 0),
            dueAmount: Number(openOrdSnapRes.rows[0]?.due_amount || 0)
          },
          kitchen: kotSnapRes.rows[0],
          menu: menuSnapRes.rows[0]
        }
      };
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/sales', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const groupBy = ['day', 'week', 'month'].includes(String(req.query.groupBy))
      ? String(req.query.groupBy)
      : 'day';
    const isCsv = req.query.export === 'csv';

    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT to_char(date_trunc($4, created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD') AS period,
                COUNT(*) FILTER (WHERE status <> 'cancelled')::int AS orders,
                COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_orders,
                COALESCE(SUM(subtotal) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS subtotal,
                COALESCE(SUM(discount_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS discount,
                COALESCE(SUM(taxable_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(tax_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS tax_amount,
                COALESCE(SUM(service_charge_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS service_charge,
                COALESCE(SUM(grand_total) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS gross_sales
         FROM orders
         WHERE tenant_id = $1 AND ${IST_DATE_FILTER}
         GROUP BY 1
         ORDER BY 1 ASC`,
        [req.auth!.tenantId, from, to, groupBy]
      );
      return r.rows;
    });

    if (isCsv) {
      if (!req.auth!.permissions.includes('reports:export') && !req.auth!.roles.some((r) => r.slug === 'owner')) {
        res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Missing reports:export permission' } });
        return;
      }
      const csv = buildCsv(
        ['Period', 'Orders', 'Cancelled', 'Subtotal', 'Discount', 'Taxable', 'GST', 'Service Charge', 'Gross Sales'],
        rows.map((r) => [
          r.period,
          r.orders,
          r.cancelled_orders,
          r.subtotal,
          r.discount,
          r.taxable_amount,
          r.tax_amount,
          r.service_charge,
          r.gross_sales
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="sales-${from}-to-${to}.csv"`);
      res.send(csv);
      return;
    }

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/items', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const isCsv = req.query.export === 'csv';

    const data = await withReqTenant(req, async (client) => {
      const itemsRes = await client.query(
        `SELECT oi.item_name_snapshot AS item_name,
                COALESCE(c.name, 'Uncategorized') AS category_name,
                SUM(oi.quantity)::int AS quantity,
                COALESCE(SUM(oi.discount_amount), 0)::numeric(12,2) AS discount,
                COALESCE(SUM(oi.taxable_amount), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(oi.tax_amount), 0)::numeric(12,2) AS tax_amount,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = m.category_id
         WHERE oi.tenant_id = $1 AND o.status <> 'cancelled' AND oi.prep_status <> 'cancelled'
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY oi.item_name_snapshot, c.name
         ORDER BY total_sales DESC`,
        [req.auth!.tenantId, from, to]
      );

      const catRes = await client.query(
        `SELECT COALESCE(c.name, 'Uncategorized') AS category_name,
                SUM(oi.quantity)::int AS quantity,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = m.category_id
         WHERE oi.tenant_id = $1 AND o.status <> 'cancelled' AND oi.prep_status <> 'cancelled'
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY c.name
         ORDER BY total_sales DESC`,
        [req.auth!.tenantId, from, to]
      );

      return { items: itemsRes.rows, categories: catRes.rows };
    });

    if (isCsv) {
      const csv = buildCsv(
        ['Item', 'Category', 'Quantity', 'Discount', 'Taxable', 'GST', 'Total Sales'],
        data.items.map((r) => [
          r.item_name,
          r.category_name,
          r.quantity,
          r.discount,
          r.taxable_amount,
          r.tax_amount,
          r.total_sales
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="item-sales-${from}-to-${to}.csv"`);
      res.send(csv);
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/payments', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const isCsv = req.query.export === 'csv';
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT payment_method,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(amount), 0)::numeric(12,2) AS total_amount
         FROM payments
         WHERE tenant_id = $1 AND status = 'completed'
           AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY payment_method
         ORDER BY total_amount DESC`,
        [req.auth!.tenantId, from, to]
      );
      return r.rows;
    });

    if (isCsv) {
      const csv = buildCsv(['Method', 'Transactions', 'Total INR'], rows.map((r) => [r.payment_method, r.transactions, r.total_amount]));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="payments-${from}-to-${to}.csv"`);
      res.send(csv);
      return;
    }

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/taxes', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const isCsv = req.query.export === 'csv';
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT ii.tax_rate_percent,
                COALESCE(SUM(ii.taxable_amount), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(ii.cgst_amount), 0)::numeric(12,2) AS cgst_amount,
                COALESCE(SUM(ii.sgst_amount), 0)::numeric(12,2) AS sgst_amount,
                COALESCE(SUM(ii.igst_amount), 0)::numeric(12,2) AS igst_amount,
                COALESCE(SUM(ii.tax_amount), 0)::numeric(12,2) AS total_tax
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         WHERE ii.tenant_id = $1 AND i.status <> 'void'
           AND (i.issued_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY ii.tax_rate_percent
         ORDER BY ii.tax_rate_percent ASC`,
        [req.auth!.tenantId, from, to]
      );
      return r.rows;
    });

    if (isCsv) {
      const csv = buildCsv(
        ['GST %', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
        rows.map((r) => [r.tax_rate_percent, r.taxable_amount, r.cgst_amount, r.sgst_amount, r.igst_amount, r.total_tax])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="gst-summary-${from}-to-${to}.csv"`);
      res.send(csv);
      return;
    }

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/discounts', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT o.order_number, o.discount_type, o.discount_value, o.discount_reason,
                o.item_discount_total, o.bill_discount_total, o.discount_amount, o.grand_total, o.created_at
         FROM orders o
         WHERE o.tenant_id = $1 AND o.status <> 'cancelled' AND o.discount_amount > 0
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         ORDER BY o.created_at DESC`,
        [req.auth!.tenantId, from, to]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/cancellations', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const data = await withReqTenant(req, async (client) => {
      const cancelledOrders = await client.query(
        `SELECT o.order_number, o.order_type, o.grand_total, o.cancellation_reason, o.created_at, u.full_name AS cancelled_by
         FROM orders o
         LEFT JOIN app_users u ON u.id = o.cancelled_by_user_id
         WHERE o.tenant_id = $1 AND o.status = 'cancelled'
           AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         ORDER BY o.created_at DESC`,
        [req.auth!.tenantId, from, to]
      );
      const refunds = await client.query(
        `SELECT r.*, i.invoice_number, u.full_name AS processed_by
         FROM refunds r
         JOIN invoices i ON i.id = r.invoice_id
         LEFT JOIN app_users u ON u.id = r.processed_by_user_id
         WHERE r.tenant_id = $1
           AND (r.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         ORDER BY r.refunded_at DESC`,
        [req.auth!.tenantId, from, to]
      );
      return {
        cancelledOrders: cancelledOrders.rows,
        refunds: refunds.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/cashiers', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const { from, to } = parseDateRange(req.query as Record<string, unknown>);
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT COALESCE(u.full_name, 'Unknown') AS cashier_name,
                COUNT(DISTINCT p.invoice_id)::int AS invoice_count,
                COUNT(p.id)::int AS payment_count,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS total_collected
         FROM payments p
         LEFT JOIN app_users u ON u.id = p.received_by_user_id
         WHERE p.tenant_id = $1 AND p.status = 'completed'
           AND (p.paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         GROUP BY u.full_name
         ORDER BY total_collected DESC`,
        [req.auth!.tenantId, from, to]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/audit-logs', requirePermission('audit:view'), async (req, res, next) => {
  try {
    const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, 30);
    const data = await withReqTenant(req, async (client) => {
      const cnt = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM audit_logs WHERE tenant_id = $1`,
        [req.auth!.tenantId]
      );
      const rows = await client.query(
        `SELECT * FROM audit_logs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [req.auth!.tenantId, limit, offset]
      );
      return { items: rows.rows, total: Number(cnt.rows[0].cnt), page, limit };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
