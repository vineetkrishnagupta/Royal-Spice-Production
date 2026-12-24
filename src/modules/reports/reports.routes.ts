import { Router, type Request, type Response } from 'express';
import { authenticate, requirePermission, requireTenantUser, withReqTenant } from '../../middleware/auth.js';
import { buildCsv } from '../../utils/csv.js';
import { parsePagination } from '../../utils/pagination.js';

export const reportsRouter = Router();
reportsRouter.use(authenticate, requireTenantUser);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseDateRange(query: Record<string, unknown>) {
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

interface ParsedFilters {
  from: string;
  to: string;
  orderType?: 'dine_in' | 'takeaway' | 'delivery';
  orderStatus?: 'paid' | 'open' | 'cancelled' | 'partially_paid' | 'billed';
  paymentMethod?: 'cash' | 'upi' | 'card' | 'other';
  categoryId?: string;
  foodType?: 'veg' | 'non_veg' | 'egg';
  staffId?: string;
  stationName?: string;
  floorSection?: string;
  taxMode?: 'cgst_sgst' | 'igst';
  discountType?: 'percent' | 'fixed' | 'none';
  kotStatus?: 'new' | 'preparing' | 'ready' | 'completed' | 'cancelled';
  action?: string;
  search?: string;
  limit: number;
}

function parseReportFilters(query: Record<string, unknown>, defaultLimit = 500): ParsedFilters {
  const { from, to } = parseDateRange(query);
  const { limit } = parsePagination({ limit: query.limit ?? defaultLimit }, defaultLimit);

  const rawOrderType = String(query.orderType || '');
  const orderType =
    rawOrderType === 'dine_in' || rawOrderType === 'takeaway' || rawOrderType === 'delivery'
      ? rawOrderType
      : undefined;

  const rawStatus = String(query.orderStatus || '');
  const orderStatus =
    rawStatus === 'paid' ||
    rawStatus === 'open' ||
    rawStatus === 'cancelled' ||
    rawStatus === 'partially_paid' ||
    rawStatus === 'billed'
      ? rawStatus
      : undefined;

  const rawPay = String(query.paymentMethod || '');
  const paymentMethod =
    rawPay === 'cash' || rawPay === 'upi' || rawPay === 'card' || rawPay === 'other'
      ? rawPay
      : undefined;

  const rawCat = String(query.categoryId || '').trim();
  const categoryId = UUID_RE.test(rawCat) ? rawCat : undefined;

  const rawFood = String(query.foodType || '');
  const foodType =
    rawFood === 'veg' || rawFood === 'non_veg' || rawFood === 'egg' ? rawFood : undefined;

  const rawStaff = String(query.staffId || '').trim();
  const staffId = UUID_RE.test(rawStaff) ? rawStaff : undefined;

  const rawStation = String(query.stationName || '').trim();
  const stationName = rawStation && rawStation !== 'all' ? rawStation.slice(0, 80) : undefined;

  const rawFloor = String(query.floorSection || '').trim();
  const floorSection = rawFloor && rawFloor !== 'all' ? rawFloor.slice(0, 80) : undefined;

  const rawTax = String(query.taxMode || '');
  const taxMode = rawTax === 'cgst_sgst' || rawTax === 'igst' ? rawTax : undefined;

  const rawDisc = String(query.discountType || '');
  const discountType =
    rawDisc === 'percent' || rawDisc === 'fixed' || rawDisc === 'none' ? rawDisc : undefined;

  const rawKotStatus = String(query.kotStatus || '');
  const kotStatus =
    rawKotStatus === 'new' ||
    rawKotStatus === 'preparing' ||
    rawKotStatus === 'ready' ||
    rawKotStatus === 'completed' ||
    rawKotStatus === 'cancelled'
      ? rawKotStatus
      : undefined;

  const rawAction = String(query.action || '').trim();
  const action = rawAction && rawAction !== 'all' ? rawAction.slice(0, 80) : undefined;

  const rawSearch = String(query.search || '').trim();
  const search = rawSearch ? rawSearch.slice(0, 100) : undefined;

  return {
    from,
    to,
    orderType,
    orderStatus,
    paymentMethod,
    categoryId,
    foodType,
    staffId,
    stationName,
    floorSection,
    taxMode,
    discountType,
    kotStatus,
    action,
    search,
    limit
  };
}

class WhereBuilder {
  public params: unknown[];
  public clauses: string[];

  constructor(initialParams: unknown[], initialClauses: string[]) {
    this.params = [...initialParams];
    this.clauses = [...initialClauses];
  }

  add(condBuilder: (paramIdx: number) => string, value: unknown) {
    this.params.push(value);
    this.clauses.push(condBuilder(this.params.length));
  }

  addRaw(clause: string) {
    this.clauses.push(clause);
  }

  sql(): string {
    return this.clauses.join(' AND ');
  }
}

function appendOrderFilters(wb: WhereBuilder, f: ParsedFilters, orderAlias = 'o', tableAlias = 'dt') {
  if (f.orderType) wb.add((i) => `${orderAlias}.order_type = $${i}`, f.orderType);
  if (f.orderStatus === 'paid') {
    wb.addRaw(`${orderAlias}.status = 'paid'`);
  } else if (f.orderStatus === 'open') {
    wb.addRaw(`${orderAlias}.status NOT IN ('paid', 'cancelled')`);
  } else if (f.orderStatus === 'cancelled') {
    wb.addRaw(`${orderAlias}.status = 'cancelled'`);
  } else if (f.orderStatus === 'partially_paid' || f.orderStatus === 'billed') {
    wb.add((i) => `${orderAlias}.status = $${i}`, f.orderStatus);
  }
  if (f.staffId) wb.add((i) => `${orderAlias}.created_by_user_id = $${i}`, f.staffId);
  if (f.floorSection) wb.add((i) => `${tableAlias}.floor_section = $${i}`, f.floorSection);
  if (f.taxMode) wb.add((i) => `${orderAlias}.tax_mode = $${i}`, f.taxMode);
  if (f.paymentMethod) {
    wb.add(
      (i) =>
        `EXISTS (SELECT 1 FROM payments pm WHERE pm.order_id = ${orderAlias}.id AND pm.tenant_id = ${orderAlias}.tenant_id AND pm.status = 'completed' AND pm.payment_method = $${i})`,
      f.paymentMethod
    );
  }
  if (f.search) {
    wb.add(
      (i) =>
        `(${orderAlias}.order_number ILIKE $${i} OR COALESCE(${orderAlias}.customer_name, '') ILIKE $${i} OR COALESCE(${orderAlias}.customer_phone, '') ILIKE $${i})`,
      `%${f.search}%`
    );
  }
}

function canExportCsv(req: Request): boolean {
  return (
    req.auth!.permissions.includes('reports:export') ||
    req.auth!.roles.some((r) => r.slug === 'owner')
  );
}

function sendCsv(
  req: Request,
  res: Response,
  filename: string,
  headers: string[],
  rows: unknown[][]
): boolean {
  if (!canExportCsv(req)) {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Missing reports:export permission' }
    });
    return true;
  }
  const csv = buildCsv(headers, rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
  return true;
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
          COALESCE(SUM(packaging_charge_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS packaging_charge_total,
          COALESCE(SUM(delivery_charge_amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS delivery_charge_total,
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
          packagingChargeTotal: Number(kpi.packaging_charge_total || 0),
          deliveryChargeTotal: Number(kpi.delivery_charge_total || 0),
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

reportsRouter.get('/filter-options', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, async (client) => {
      const [categories, staff, stations, floorSections, auditActions] = await Promise.all([
        client.query<{ id: string; name: string }>(
          `SELECT id, name FROM categories WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY sort_order ASC, name ASC`,
          [req.auth!.tenantId]
        ),
        client.query<{ id: string; full_name: string; username: string }>(
          `SELECT id, full_name, username FROM app_users WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY full_name ASC`,
          [req.auth!.tenantId]
        ),
        client.query<{ name: string }>(
          `SELECT DISTINCT name FROM (
             SELECT name FROM kitchen_stations WHERE tenant_id = $1 AND is_active = TRUE
             UNION
             SELECT kitchen_station AS name FROM menu_items WHERE tenant_id = $1 AND kitchen_station IS NOT NULL
             UNION
             SELECT station_name AS name FROM kot_tickets WHERE tenant_id = $1 AND station_name IS NOT NULL
           ) s ORDER BY name ASC`,
          [req.auth!.tenantId]
        ),
        client.query<{ name: string }>(
          `SELECT DISTINCT floor_section AS name FROM dining_tables WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY floor_section ASC`,
          [req.auth!.tenantId]
        ),
        client.query<{ action: string }>(
          `SELECT DISTINCT action FROM audit_logs WHERE tenant_id = $1 ORDER BY action ASC LIMIT 120`,
          [req.auth!.tenantId]
        )
      ]);
      return {
        categories: categories.rows,
        staff: staff.rows,
        stations: stations.rows.map((s) => s.name),
        floorSections: floorSections.rows.map((f) => f.name),
        auditActions: auditActions.rows.map((a) => a.action)
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/sales', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>);
    const groupBy = ['hour', 'day', 'week', 'month'].includes(String(req.query.groupBy))
      ? String(req.query.groupBy)
      : 'day';
    const isCsv = req.query.export === 'csv';

    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [`o.tenant_id = $1`, `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`]
    );
    appendOrderFilters(wb, f);

    const periodFormat =
      groupBy === 'hour'
        ? `to_char(date_trunc('hour', o.created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD HH24:00')`
        : groupBy === 'month'
        ? `to_char(date_trunc('month', o.created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM')`
        : `to_char(date_trunc($${wb.params.length + 1}, o.created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD')`;

    const queryParams =
      groupBy === 'hour' || groupBy === 'month' ? wb.params : [...wb.params, groupBy];

    const data = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT ${periodFormat} AS period,
                COUNT(*) FILTER (WHERE o.status <> 'cancelled')::int AS orders,
                COUNT(*) FILTER (WHERE o.status = 'cancelled')::int AS cancelled_orders,
                COALESCE(SUM(o.guest_count) FILTER (WHERE o.status <> 'cancelled'), 0)::int AS guests,
                COALESCE(SUM(o.subtotal) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS subtotal,
                COALESCE(SUM(o.discount_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS discount,
                COALESCE(SUM(o.taxable_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(o.tax_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS tax_amount,
                COALESCE(SUM(o.service_charge_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS service_charge,
                COALESCE(SUM(o.grand_total) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS gross_sales,
                COALESCE(SUM(o.paid_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS paid_amount,
                COALESCE(SUM(o.due_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS due_amount
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${wb.sql()}
         GROUP BY 1
         ORDER BY 1 ASC
         LIMIT 500`,
        queryParams
      );

      const channelRes = await client.query(
        `SELECT o.order_type,
                COUNT(*)::int AS orders,
                COALESCE(SUM(o.grand_total), 0)::numeric(12,2) AS gross_sales
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${wb.sql()} AND o.status <> 'cancelled'
         GROUP BY o.order_type
         ORDER BY gross_sales DESC`,
        wb.params
      );

      const rows = r.rows.map((row) => {
        const ordCount = Number(row.orders || 0);
        const gross = Number(row.gross_sales || 0);
        return {
          ...row,
          avg_order_value: ordCount > 0 ? Number((gross / ordCount).toFixed(2)) : 0
        };
      });

      const summary = rows.reduce(
        (acc, row) => {
          acc.orders += Number(row.orders || 0);
          acc.cancelledOrders += Number(row.cancelled_orders || 0);
          acc.guests += Number(row.guests || 0);
          acc.subtotal += Number(row.subtotal || 0);
          acc.discount += Number(row.discount || 0);
          acc.taxable += Number(row.taxable_amount || 0);
          acc.taxAmount += Number(row.tax_amount || 0);
          acc.grossSales += Number(row.gross_sales || 0);
          acc.paidTotal += Number(row.paid_amount || 0);
          acc.dueTotal += Number(row.due_amount || 0);
          return acc;
        },
        {
          orders: 0,
          cancelledOrders: 0,
          guests: 0,
          subtotal: 0,
          discount: 0,
          taxable: 0,
          taxAmount: 0,
          grossSales: 0,
          paidTotal: 0,
          dueTotal: 0
        }
      );

      return {
        rows,
        channelBreakdown: channelRes.rows,
        summary: {
          ...summary,
          avgOrderValue: summary.orders > 0 ? Number((summary.grossSales / summary.orders).toFixed(2)) : 0
        }
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `sales-${f.from}-to-${f.to}.csv`,
        ['Period', 'Orders', 'Cancelled', 'Guests', 'Subtotal', 'Discount', 'Taxable', 'GST', 'Service Charge', 'Gross Sales', 'Paid', 'Due'],
        data.rows.map((r) => [
          r.period,
          r.orders,
          r.cancelled_orders,
          r.guests,
          r.subtotal,
          r.discount,
          r.taxable_amount,
          r.tax_amount,
          r.service_charge,
          r.gross_sales,
          r.paid_amount,
          r.due_amount
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/hourly', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `o.tenant_id = $1`,
        `o.status <> 'cancelled'`,
        `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    appendOrderFilters(wb, f);

    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT EXTRACT(HOUR FROM o.created_at AT TIME ZONE 'Asia/Kolkata')::int AS hour,
                COUNT(*)::int AS orders,
                COALESCE(SUM(o.guest_count), 0)::int AS guests,
                COALESCE(SUM(o.discount_amount), 0)::numeric(12,2) AS discount,
                COALESCE(SUM(o.taxable_amount), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(o.tax_amount), 0)::numeric(12,2) AS tax_amount,
                COALESCE(SUM(o.grand_total), 0)::numeric(12,2) AS gross_sales
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${wb.sql()}
         GROUP BY 1
         ORDER BY 1 ASC`,
        wb.params
      );
      return r.rows.map((row) => {
        const h = Number(row.hour);
        const h12 = (hh: number) => `${hh % 12 === 0 ? 12 : hh % 12} ${hh < 12 ? 'AM' : 'PM'}`;
        const ord = Number(row.orders || 0);
        const gross = Number(row.gross_sales || 0);
        return {
          ...row,
          hour_label: `${h12(h)} – ${h12((h + 1) % 24)}`,
          avg_order_value: ord > 0 ? Number((gross / ord).toFixed(2)) : 0
        };
      });
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `hourly-rush-${f.from}-to-${f.to}.csv`,
        ['Hour Slot', 'Orders', 'Guests', 'Taxable', 'GST', 'Gross Sales', 'Avg Order Value'],
        rows.map((r) => [r.hour_label, r.orders, r.guests, r.taxable_amount, r.tax_amount, r.gross_sales, r.avg_order_value])
      );
      return;
    }

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/orders', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [`o.tenant_id = $1`, `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`]
    );
    appendOrderFilters(wb, f);

    const data = await withReqTenant(req, async (client) => {
      const listRes = await client.query(
        `SELECT o.id, o.order_number, o.daily_order_number, o.order_serial_number, o.order_type, o.status, o.tax_mode,
                dt.table_number, dt.floor_section, o.customer_name, o.customer_phone,
                COALESCE(u.full_name, 'Staff') AS cashier_name,
                o.guest_count, o.subtotal, o.discount_amount, o.taxable_amount,
                o.tax_amount, o.service_charge_amount, o.packaging_charge_amount, o.delivery_charge_amount,
                o.grand_total, o.paid_amount, o.due_amount,
                o.created_at,
                COALESCE((
                  SELECT string_agg(DISTINCT UPPER(pm.payment_method), ', ')
                  FROM payments pm WHERE pm.order_id = o.id AND pm.status = 'completed'
                ), '—') AS payment_methods
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         LEFT JOIN app_users u ON u.id = o.created_by_user_id
         WHERE ${wb.sql()}
         ORDER BY o.created_at DESC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );

      const channelRes = await client.query(
        `SELECT o.order_type,
                COUNT(*) FILTER (WHERE o.status <> 'cancelled')::int AS orders,
                COALESCE(SUM(o.grand_total) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS gross_sales,
                COALESCE(SUM(o.paid_amount) FILTER (WHERE o.status <> 'cancelled'), 0)::numeric(12,2) AS paid_amount
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${wb.sql()}
         GROUP BY o.order_type
         ORDER BY gross_sales DESC`,
        wb.params
      );

      const statusRes = await client.query(
        `SELECT o.status,
                COUNT(*)::int AS count,
                COALESCE(SUM(o.grand_total), 0)::numeric(12,2) AS total
         FROM orders o
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE ${wb.sql()}
         GROUP BY o.status
         ORDER BY count DESC`,
        wb.params
      );

      const paySql = f.paymentMethod
        ? `${wb.sql()} AND p.payment_method = $${wb.params.length + 1}`
        : wb.sql();
      const payParams = f.paymentMethod ? [...wb.params, f.paymentMethod] : wb.params;

      const paymentRes = await client.query(
        `SELECT p.payment_method,
                COUNT(DISTINCT o.id)::int AS orders,
                COUNT(p.id)::int AS transactions,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS total_amount
         FROM payments p
         JOIN orders o ON o.id = p.order_id AND o.tenant_id = p.tenant_id
         LEFT JOIN dining_tables dt ON dt.id = o.table_id
         WHERE p.status = 'completed'
           AND o.status <> 'cancelled'
           AND ${paySql}
         GROUP BY p.payment_method
         ORDER BY total_amount DESC`,
        payParams
      );

      return {
        rows: listRes.rows,
        channelBreakdown: channelRes.rows,
        statusBreakdown: statusRes.rows,
        paymentBreakdown: paymentRes.rows
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `orders-channels-${f.from}-to-${f.to}.csv`,
        ['Order #', 'Channel', 'Status', 'Table', 'Section', 'Customer', 'Mobile', 'Staff', 'Payments', 'Discount', 'GST', 'Grand Total', 'Paid', 'Due', 'Created At'],
        data.rows.map((r) => [
          r.order_number,
          r.order_type,
          r.status,
          r.table_number || '',
          r.floor_section || '',
          r.customer_name || 'Walk-in',
          r.customer_phone || '',
          r.cashier_name,
          r.payment_methods,
          r.discount_amount,
          r.tax_amount,
          r.grand_total,
          r.paid_amount,
          r.due_amount,
          r.created_at
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/items', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `oi.tenant_id = $1`,
        `o.status <> 'cancelled'`,
        `oi.prep_status <> 'cancelled'`,
        `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wb.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.categoryId) wb.add((i) => `m.category_id = $${i}`, f.categoryId);
    if (f.foodType) wb.add((i) => `oi.food_type_snapshot = $${i}`, f.foodType);
    if (f.stationName) wb.add((i) => `oi.kitchen_station_snapshot = $${i}`, f.stationName);
    if (f.staffId) wb.add((i) => `o.created_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wb.add(
        (i) =>
          `(oi.item_name_snapshot ILIKE $${i} OR COALESCE(c.name, '') ILIKE $${i} OR COALESCE(oi.sku_snapshot, '') ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const itemsRes = await client.query(
        `SELECT oi.item_name_snapshot AS item_name,
                COALESCE(c.name, 'Uncategorized') AS category_name,
                oi.food_type_snapshot AS food_type,
                oi.kitchen_station_snapshot AS kitchen_station,
                SUM(oi.quantity)::int AS quantity,
                COALESCE(SUM(oi.discount_amount), 0)::numeric(12,2) AS discount,
                COALESCE(SUM(oi.taxable_amount), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(oi.tax_amount), 0)::numeric(12,2) AS tax_amount,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = m.category_id
         WHERE ${wb.sql()}
         GROUP BY oi.item_name_snapshot, c.name, oi.food_type_snapshot, oi.kitchen_station_snapshot
         ORDER BY total_sales DESC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );

      const catRes = await client.query(
        `SELECT COALESCE(c.name, 'Uncategorized') AS category_name,
                SUM(oi.quantity)::int AS quantity,
                COALESCE(SUM(oi.taxable_amount), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = m.category_id
         WHERE ${wb.sql()}
         GROUP BY c.name
         ORDER BY total_sales DESC`,
        wb.params
      );

      const dietRes = await client.query(
        `SELECT oi.food_type_snapshot AS food_type,
                SUM(oi.quantity)::int AS quantity,
                COALESCE(SUM(oi.line_total), 0)::numeric(12,2) AS total_sales
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         LEFT JOIN categories c ON c.id = m.category_id
         WHERE ${wb.sql()}
         GROUP BY oi.food_type_snapshot
         ORDER BY total_sales DESC`,
        wb.params
      );

      return { items: itemsRes.rows, categories: catRes.rows, foodTypeBreakdown: dietRes.rows };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `item-sales-${f.from}-to-${f.to}.csv`,
        ['Item', 'Category', 'Diet', 'Station', 'Quantity', 'Discount', 'Taxable', 'GST', 'Total Sales'],
        data.items.map((r) => [
          r.item_name,
          r.category_name,
          r.food_type,
          r.kitchen_station,
          r.quantity,
          r.discount,
          r.taxable_amount,
          r.tax_amount,
          r.total_sales
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/payments', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `p.tenant_id = $1`,
        `p.status = 'completed'`,
        `(p.paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.paymentMethod) wb.add((i) => `p.payment_method = $${i}`, f.paymentMethod);
    if (f.orderType) wb.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.staffId) wb.add((i) => `p.received_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wb.add(
        (i) =>
          `(i.invoice_number ILIKE $${i} OR o.order_number ILIKE $${i} OR COALESCE(p.reference_number, '') ILIKE $${i} OR COALESCE(o.customer_name, '') ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const methodsRes = await client.query(
        `SELECT p.payment_method,
                COUNT(*)::int AS transactions,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS total_amount
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN invoices i ON i.id = p.invoice_id
         WHERE ${wb.sql()}
         GROUP BY p.payment_method
         ORDER BY total_amount DESC`,
        wb.params
      );

      const txRes = await client.query(
        `SELECT p.id, p.payment_method, p.amount, p.reference_number, p.paid_at,
                i.invoice_number, o.order_number, o.order_type, o.customer_name,
                COALESCE(u.full_name, 'Staff') AS received_by
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN invoices i ON i.id = p.invoice_id
         LEFT JOIN app_users u ON u.id = p.received_by_user_id
         WHERE ${wb.sql()}
         ORDER BY p.paid_at DESC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );

      const dailyRes = await client.query(
        `SELECT to_char((p.paid_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS bucket,
                COUNT(*)::int AS orders,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS gross_sales,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS net_sales
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN invoices i ON i.id = p.invoice_id
         WHERE ${wb.sql()}
         GROUP BY 1
         ORDER BY 1 ASC`,
        wb.params
      );

      return {
        methods: methodsRes.rows,
        transactions: txRes.rows,
        dailyTrend: dailyRes.rows
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `payments-${f.from}-to-${f.to}.csv`,
        ['Paid At', 'Invoice #', 'Order #', 'Channel', 'Method', 'Amount', 'Reference', 'Customer', 'Cashier'],
        data.transactions.map((r) => [
          r.paid_at,
          r.invoice_number,
          r.order_number,
          r.order_type,
          r.payment_method,
          r.amount,
          r.reference_number || '',
          r.customer_name || 'Walk-in',
          r.received_by
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/taxes', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `ii.tenant_id = $1`,
        `i.status <> 'void'`,
        `(i.issued_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wb.add((idx) => `i.order_type = $${idx}`, f.orderType);
    if (f.taxMode) wb.add((idx) => `i.tax_mode = $${idx}`, f.taxMode);
    if (f.staffId) wb.add((idx) => `i.cashier_user_id = $${idx}`, f.staffId);
    if (f.categoryId) wb.add((idx) => `m.category_id = $${idx}`, f.categoryId);
    if (f.foodType) wb.add((idx) => `oi.food_type_snapshot = $${idx}`, f.foodType);
    if (f.search) {
      wb.add(
        (idx) => `(ii.item_name_snapshot ILIKE $${idx} OR i.invoice_number ILIKE $${idx})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const slabsRes = await client.query(
        `SELECT ii.tax_rate_percent,
                COUNT(DISTINCT ii.invoice_id)::int AS invoice_count,
                SUM(ii.quantity)::int AS items_count,
                COALESCE(SUM(ii.taxable_amount), 0)::numeric(12,2) AS taxable_amount,
                COALESCE(SUM(ii.cgst_amount), 0)::numeric(12,2) AS cgst_amount,
                COALESCE(SUM(ii.sgst_amount), 0)::numeric(12,2) AS sgst_amount,
                COALESCE(SUM(ii.igst_amount), 0)::numeric(12,2) AS igst_amount,
                COALESCE(SUM(ii.tax_amount), 0)::numeric(12,2) AS total_tax
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         LEFT JOIN order_items oi ON oi.id = ii.order_item_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         WHERE ${wb.sql()}
         GROUP BY ii.tax_rate_percent
         ORDER BY ii.tax_rate_percent ASC`,
        wb.params
      );

      const modeRes = await client.query(
        `SELECT i.tax_mode,
                COUNT(DISTINCT i.id)::int AS invoices,
                COALESCE(SUM(ii.tax_amount), 0)::numeric(12,2) AS total_tax
         FROM invoice_items ii
         JOIN invoices i ON i.id = ii.invoice_id
         LEFT JOIN order_items oi ON oi.id = ii.order_item_id
         LEFT JOIN menu_items m ON m.id = oi.menu_item_id
         WHERE ${wb.sql()}
         GROUP BY i.tax_mode
         ORDER BY total_tax DESC`,
        wb.params
      );

      return { slabs: slabsRes.rows, taxModeBreakdown: modeRes.rows };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `gst-summary-${f.from}-to-${f.to}.csv`,
        ['GST %', 'Invoices', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
        data.slabs.map((r) => [
          r.tax_rate_percent,
          r.invoice_count,
          r.items_count,
          r.taxable_amount,
          r.cgst_amount,
          r.sgst_amount,
          r.igst_amount,
          r.total_tax
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/discounts', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `o.tenant_id = $1`,
        `o.status <> 'cancelled'`,
        `o.discount_amount > 0`,
        `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wb.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.discountType) wb.add((i) => `o.discount_type = $${i}`, f.discountType);
    if (f.staffId) wb.add((i) => `o.created_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wb.add(
        (i) =>
          `(o.order_number ILIKE $${i} OR COALESCE(o.discount_reason, '') ILIKE $${i} OR COALESCE(o.customer_name, '') ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT o.id, o.order_number, o.order_serial_number, o.order_type, o.customer_name,
                o.discount_type, o.discount_value, o.discount_reason,
                o.item_discount_total, o.bill_discount_total, o.discount_amount, o.grand_total,
                COALESCE(u.full_name, 'Staff') AS staff_name, o.created_at
         FROM orders o
         LEFT JOIN app_users u ON u.id = o.created_by_user_id
         WHERE ${wb.sql()}
         ORDER BY o.created_at DESC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );

      const byTypeRes = await client.query(
        `SELECT o.discount_type,
                COUNT(*)::int AS orders,
                COALESCE(SUM(o.discount_amount), 0)::numeric(12,2) AS total_discount
         FROM orders o
         WHERE ${wb.sql()}
         GROUP BY o.discount_type
         ORDER BY total_discount DESC`,
        wb.params
      );

      return { rows: r.rows, byType: byTypeRes.rows };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `discounts-${f.from}-to-${f.to}.csv`,
        ['Order #', 'Channel', 'Customer', 'Staff', 'Bill Disc Type', 'Disc Value', 'Reason', 'Item Disc', 'Bill Disc', 'Total Disc', 'Grand Total', 'Date'],
        data.rows.map((r) => [
          r.order_number,
          r.order_type,
          r.customer_name || 'Walk-in',
          r.staff_name,
          r.discount_type,
          r.discount_value,
          r.discount_reason || '',
          r.item_discount_total,
          r.bill_discount_total,
          r.discount_amount,
          r.grand_total,
          r.created_at
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/cancellations', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wbOrd = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `o.tenant_id = $1`,
        `o.status = 'cancelled'`,
        `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wbOrd.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.staffId) wbOrd.add((i) => `o.cancelled_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wbOrd.add(
        (i) => `(o.order_number ILIKE $${i} OR COALESCE(o.cancellation_reason, '') ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const wbRef = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `r.tenant_id = $1`,
        `(r.refunded_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.paymentMethod) wbRef.add((i) => `r.refund_method = $${i}`, f.paymentMethod);
    if (f.staffId) wbRef.add((i) => `r.processed_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wbRef.add((i) => `(i.invoice_number ILIKE $${i} OR r.reason ILIKE $${i})`, `%${f.search}%`);
    }

    const data = await withReqTenant(req, async (client) => {
      const [cancelledOrders, refunds, voidedItems, refundByMethod] = await Promise.all([
        client.query(
          `SELECT o.id, o.order_number, o.order_serial_number, o.order_type, o.grand_total, o.cancellation_reason,
                  o.created_at, COALESCE(u.full_name, 'Staff') AS cancelled_by
           FROM orders o
           LEFT JOIN app_users u ON u.id = o.cancelled_by_user_id
           WHERE ${wbOrd.sql()}
           ORDER BY o.created_at DESC
           LIMIT $${wbOrd.params.length + 1}`,
          [...wbOrd.params, f.limit]
        ),
        client.query(
          `SELECT r.*, i.invoice_number, o.order_number, COALESCE(u.full_name, 'Staff') AS processed_by
           FROM refunds r
           JOIN invoices i ON i.id = r.invoice_id
           JOIN orders o ON o.id = i.order_id
           LEFT JOIN app_users u ON u.id = r.processed_by_user_id
           WHERE ${wbRef.sql()}
           ORDER BY r.refunded_at DESC
           LIMIT $${wbRef.params.length + 1}`,
          [...wbRef.params, f.limit]
        ),
        client.query(
          `SELECT oi.id, o.order_number, oi.item_name_snapshot AS item_name, oi.quantity,
                  oi.line_total, oi.item_notes, oi.updated_at
           FROM order_items oi
           JOIN orders o ON o.id = oi.order_id
           WHERE oi.tenant_id = $1 AND oi.prep_status = 'cancelled' AND o.status <> 'cancelled'
             AND (oi.updated_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
           ORDER BY oi.updated_at DESC
           LIMIT 200`,
          [req.auth!.tenantId, f.from, f.to]
        ),
        client.query(
          `SELECT r.refund_method, COUNT(*)::int AS count, COALESCE(SUM(r.amount), 0)::numeric(12,2) AS total
           FROM refunds r
           JOIN invoices i ON i.id = r.invoice_id
           WHERE ${wbRef.sql()}
           GROUP BY r.refund_method
           ORDER BY total DESC`,
          wbRef.params
        )
      ]);

      return {
        cancelledOrders: cancelledOrders.rows,
        refunds: refunds.rows,
        voidedItems: voidedItems.rows,
        refundByMethod: refundByMethod.rows
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `cancellations-refunds-${f.from}-to-${f.to}.csv`,
        ['Category', 'Reference #', 'Channel / Method', 'Reason', 'Staff', 'Amount', 'Timestamp'],
        [
          ...data.cancelledOrders.map((o) => [
            'Cancelled Order',
            o.order_number,
            o.order_type,
            o.cancellation_reason || '',
            o.cancelled_by,
            o.grand_total,
            o.created_at
          ]),
          ...data.refunds.map((rf) => [
            'Refund Issued',
            `${rf.invoice_number} (${rf.order_number})`,
            rf.refund_method,
            rf.reason,
            rf.processed_by,
            rf.amount,
            rf.refunded_at
          ])
        ]
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/cashiers', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `p.tenant_id = $1`,
        `p.status = 'completed'`,
        `(p.paid_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wb.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.paymentMethod) wb.add((i) => `p.payment_method = $${i}`, f.paymentMethod);
    if (f.staffId) wb.add((i) => `p.received_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wb.add((i) => `(COALESCE(u.full_name, 'Unknown') ILIKE $${i} OR COALESCE(u.username, '') ILIKE $${i})`, `%${f.search}%`);
    }

    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT COALESCE(u.id::text, 'unknown') AS staff_id,
                COALESCE(u.full_name, 'Unknown') AS cashier_name,
                COUNT(DISTINCT p.invoice_id)::int AS invoice_count,
                COUNT(DISTINCT p.order_id)::int AS order_count,
                COUNT(p.id)::int AS payment_count,
                COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method = 'cash'), 0)::numeric(12,2) AS cash_collected,
                COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method = 'upi'), 0)::numeric(12,2) AS upi_collected,
                COALESCE(SUM(p.amount) FILTER (WHERE p.payment_method = 'card'), 0)::numeric(12,2) AS card_collected,
                COALESCE(SUM(p.amount), 0)::numeric(12,2) AS total_collected
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         LEFT JOIN app_users u ON u.id = p.received_by_user_id
         WHERE ${wb.sql()}
         GROUP BY u.id, u.full_name
         ORDER BY total_collected DESC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );
      return r.rows.map((row) => {
        const invCnt = Number(row.invoice_count || 0);
        const tot = Number(row.total_collected || 0);
        return {
          ...row,
          avg_ticket: invCnt > 0 ? Number((tot / invCnt).toFixed(2)) : 0
        };
      });
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `cashiers-${f.from}-to-${f.to}.csv`,
        ['Cashier', 'Orders', 'Invoices', 'Payments', 'Cash', 'UPI', 'Card', 'Avg Ticket', 'Total Collected'],
        rows.map((r) => [
          r.cashier_name,
          r.order_count,
          r.invoice_count,
          r.payment_count,
          r.cash_collected,
          r.upi_collected,
          r.card_collected,
          r.avg_ticket,
          r.total_collected
        ])
      );
      return;
    }

    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/kitchen', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `kt.tenant_id = $1`,
        `(kt.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wb.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.stationName) wb.add((i) => `kt.station_name = $${i}`, f.stationName);
    if (f.kotStatus) wb.add((i) => `kt.status = $${i}`, f.kotStatus);
    if (f.staffId) wb.add((i) => `kt.created_by_user_id = $${i}`, f.staffId);
    if (f.search) {
      wb.add(
        (i) => `(kt.kot_number ILIKE $${i} OR o.order_number ILIKE $${i} OR kt.station_name ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const [stationsRes, statusRes, ticketsRes] = await Promise.all([
        client.query(
          `SELECT kt.station_name,
                  COUNT(*)::int AS total_kots,
                  COUNT(*) FILTER (WHERE kt.status IN ('new', 'preparing'))::int AS active_kots,
                  COUNT(*) FILTER (WHERE kt.status IN ('ready', 'completed'))::int AS completed_kots,
                  COUNT(*) FILTER (WHERE kt.status = 'cancelled')::int AS cancelled_kots,
                  COALESCE(SUM(ki_cnt.items_qty), 0)::int AS items_count,
                  COALESCE(ROUND(AVG(
                    CASE WHEN kt.status IN ('ready', 'completed')
                    THEN GREATEST(0, EXTRACT(EPOCH FROM (kt.updated_at - kt.created_at)) / 60.0)
                    END
                  )::numeric, 1), 0)::float8 AS avg_prep_minutes
           FROM kot_tickets kt
           JOIN orders o ON o.id = kt.order_id
           LEFT JOIN (
             SELECT kot_ticket_id, SUM(quantity)::int AS items_qty
             FROM kot_items WHERE status <> 'cancelled' GROUP BY kot_ticket_id
           ) ki_cnt ON ki_cnt.kot_ticket_id = kt.id
           WHERE ${wb.sql()}
           GROUP BY kt.station_name
           ORDER BY total_kots DESC`,
          wb.params
        ),
        client.query(
          `SELECT kt.status, COUNT(*)::int AS count
           FROM kot_tickets kt
           JOIN orders o ON o.id = kt.order_id
           WHERE ${wb.sql()}
           GROUP BY kt.status
           ORDER BY count DESC`,
          wb.params
        ),
        client.query(
          `SELECT kt.id, kt.kot_number, kt.daily_kot_number, kt.kot_serial_number, kt.station_name, kt.status, kt.print_count, kt.created_at,
                  o.order_number, o.order_serial_number, o.order_type, dt.table_number,
                  COALESCE(u.full_name, 'Staff') AS created_by,
                  ROUND(GREATEST(0, EXTRACT(EPOCH FROM (kt.updated_at - kt.created_at)) / 60.0)::numeric, 1)::float8 AS elapsed_minutes,
                  COALESCE((SELECT SUM(ki.quantity)::int FROM kot_items ki WHERE ki.kot_ticket_id = kt.id AND ki.status <> 'cancelled'), 0) AS items_count
           FROM kot_tickets kt
           JOIN orders o ON o.id = kt.order_id
           LEFT JOIN dining_tables dt ON dt.id = o.table_id
           LEFT JOIN app_users u ON u.id = kt.created_by_user_id
           WHERE ${wb.sql()}
           ORDER BY kt.created_at DESC
           LIMIT $${wb.params.length + 1}`,
          [...wb.params, f.limit]
        )
      ]);

      return {
        stations: stationsRes.rows,
        statusBreakdown: statusRes.rows,
        tickets: ticketsRes.rows
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `kitchen-kots-${f.from}-to-${f.to}.csv`,
        ['KOT #', 'Order #', 'Channel', 'Table', 'Station', 'Status', 'Items Qty', 'Prep/Elapsed (m)', 'Prints', 'Staff', 'Created At'],
        data.tickets.map((t) => [
          t.kot_number,
          t.order_number,
          t.order_type,
          t.table_number || '',
          t.station_name,
          t.status,
          t.items_count,
          t.elapsed_minutes,
          t.print_count,
          t.created_by,
          t.created_at
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/tables', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [`dt.tenant_id = $1`, `dt.archived_at IS NULL`]
    );
    if (f.floorSection) wb.add((i) => `dt.floor_section = $${i}`, f.floorSection);
    if (f.search) {
      wb.add(
        (i) => `(dt.table_number ILIKE $${i} OR dt.floor_section ILIKE $${i} OR COALESCE(dt.display_name, '') ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const orderJoinCond = f.orderStatus === 'paid' ? `AND o.status = 'paid'` : `AND o.status <> 'cancelled'`;

    const data = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT dt.id, dt.table_number, dt.display_name, dt.floor_section, dt.capacity, dt.status AS current_status,
                COUNT(o.id)::int AS orders_count,
                COALESCE(SUM(o.guest_count), 0)::int AS guests_count,
                COALESCE(SUM(o.grand_total), 0)::numeric(12,2) AS gross_sales,
                COALESCE(SUM(o.paid_amount), 0)::numeric(12,2) AS paid_amount,
                COALESCE(SUM(o.due_amount), 0)::numeric(12,2) AS due_amount
         FROM dining_tables dt
         LEFT JOIN orders o
           ON o.table_id = dt.id
          AND o.tenant_id = dt.tenant_id
          ${orderJoinCond}
          AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         WHERE ${wb.sql()}
         GROUP BY dt.id, dt.table_number, dt.display_name, dt.floor_section, dt.capacity, dt.status
         ORDER BY gross_sales DESC, orders_count DESC, dt.table_number ASC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );

      const floorRes = await client.query(
        `SELECT dt.floor_section,
                COUNT(DISTINCT dt.id)::int AS table_count,
                COUNT(o.id)::int AS orders_count,
                COALESCE(SUM(o.grand_total), 0)::numeric(12,2) AS gross_sales
         FROM dining_tables dt
         LEFT JOIN orders o
           ON o.table_id = dt.id
          AND o.tenant_id = dt.tenant_id
          ${orderJoinCond}
          AND (o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
         WHERE ${wb.sql()}
         GROUP BY dt.floor_section
         ORDER BY gross_sales DESC`,
        wb.params
      );

      return {
        rows: r.rows.map((row) => {
          const ord = Number(row.orders_count || 0);
          const sales = Number(row.gross_sales || 0);
          return {
            ...row,
            avg_bill: ord > 0 ? Number((sales / ord).toFixed(2)) : 0
          };
        }),
        floorSummary: floorRes.rows
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `tables-turnover-${f.from}-to-${f.to}.csv`,
        ['Table', 'Section', 'Seats', 'Status', 'Orders', 'Guests', 'Avg Bill', 'Gross Sales', 'Paid', 'Due'],
        data.rows.map((r) => [
          r.table_number,
          r.floor_section,
          r.capacity,
          r.current_status,
          r.orders_count,
          r.guests_count,
          r.avg_bill,
          r.gross_sales,
          r.paid_amount,
          r.due_amount
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/customers', requirePermission('reports:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const wb = new WhereBuilder(
      [req.auth!.tenantId, f.from, f.to],
      [
        `o.tenant_id = $1`,
        `o.status <> 'cancelled'`,
        `(o.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date`
      ]
    );
    if (f.orderType) wb.add((i) => `o.order_type = $${i}`, f.orderType);
    if (f.search) {
      wb.add(
        (i) =>
          `(COALESCE(c.name, o.customer_name, 'Walk-in Guest') ILIKE $${i} OR COALESCE(c.phone, o.customer_phone, '') ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT COALESCE(c.id::text, NULLIF(TRIM(o.customer_phone), ''), 'walkin:' || COALESCE(NULLIF(TRIM(o.customer_name), ''), 'Walk-in Guest')) AS customer_key,
                COALESCE(c.name, NULLIF(TRIM(o.customer_name), ''), 'Walk-in Guest') AS customer_name,
                COALESCE(c.phone, NULLIF(TRIM(o.customer_phone), ''), '—') AS customer_phone,
                (c.id IS NOT NULL) AS is_crm,
                COUNT(o.id)::int AS orders_count,
                COALESCE(SUM(o.grand_total), 0)::numeric(12,2) AS total_spent,
                COALESCE(SUM(o.paid_amount), 0)::numeric(12,2) AS paid_amount,
                COALESCE(SUM(o.due_amount), 0)::numeric(12,2) AS due_amount,
                MAX(o.created_at) AS last_order_at
         FROM orders o
         LEFT JOIN customers c ON c.id = o.customer_id
         WHERE ${wb.sql()}
         GROUP BY 1, 2, 3, 4
         ORDER BY total_spent DESC, orders_count DESC
         LIMIT $${wb.params.length + 1}`,
        [...wb.params, f.limit]
      );

      const rows = r.rows.map((row) => {
        const cnt = Number(row.orders_count || 0);
        const spent = Number(row.total_spent || 0);
        return {
          ...row,
          avg_order_value: cnt > 0 ? Number((spent / cnt).toFixed(2)) : 0
        };
      });

      const repeatRevenue = rows.filter((x) => Number(x.orders_count) > 1).reduce((s, x) => s + Number(x.total_spent), 0);
      const singleRevenue = rows.filter((x) => Number(x.orders_count) === 1).reduce((s, x) => s + Number(x.total_spent), 0);

      return {
        rows,
        customerSplit: [
          { label: 'Repeat Guests (2+ orders)', value: repeatRevenue, count: rows.filter((x) => Number(x.orders_count) > 1).length },
          { label: 'Single Visit / Walk-in', value: singleRevenue, count: rows.filter((x) => Number(x.orders_count) === 1).length }
        ]
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `customers-spend-${f.from}-to-${f.to}.csv`,
        ['Customer', 'Phone', 'Type', 'Orders', 'Avg Order', 'Total Spent', 'Paid', 'Due', 'Last Visit'],
        data.rows.map((r) => [
          r.customer_name,
          r.customer_phone,
          r.is_crm ? 'CRM Saved' : 'Guest',
          r.orders_count,
          r.avg_order_value,
          r.total_spent,
          r.paid_amount,
          r.due_amount,
          r.last_order_at
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/audit-logs', requirePermission('audit:view'), async (req, res, next) => {
  try {
    const f = parseReportFilters(req.query as Record<string, unknown>, 500);
    const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, 500);
    const isCsv = req.query.export === 'csv';
    const hasDateFilter = Boolean(req.query.from && req.query.to);

    const wb = new WhereBuilder([req.auth!.tenantId], [`tenant_id = $1`]);
    if (hasDateFilter) {
      wb.add((i) => `(created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${i}::date`, f.from);
      wb.add((i) => `(created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${i}::date`, f.to);
    }
    if (f.staffId) wb.add((i) => `actor_user_id = $${i}`, f.staffId);
    if (f.action) wb.add((i) => `action ILIKE $${i}`, `${f.action}%`);
    if (f.search) {
      wb.add(
        (i) => `(COALESCE(actor_username, '') ILIKE $${i} OR action ILIKE $${i} OR summary ILIKE $${i} OR entity_type ILIKE $${i})`,
        `%${f.search}%`
      );
    }

    const data = await withReqTenant(req, async (client) => {
      const [cnt, rows, actionsRes] = await Promise.all([
        client.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM audit_logs WHERE ${wb.sql()}`, wb.params),
        client.query(
          `SELECT * FROM audit_logs WHERE ${wb.sql()} ORDER BY created_at DESC LIMIT $${wb.params.length + 1} OFFSET $${wb.params.length + 2}`,
          [...wb.params, limit, offset]
        ),
        client.query(
          `SELECT action, COUNT(*)::int AS count FROM audit_logs WHERE ${wb.sql()} GROUP BY action ORDER BY count DESC LIMIT 12`,
          wb.params
        )
      ]);
      return {
        items: rows.rows,
        total: Number(cnt.rows[0].cnt),
        page,
        limit,
        actionBreakdown: actionsRes.rows
      };
    });

    if (isCsv) {
      sendCsv(
        req,
        res,
        `audit-logs-${f.from}-to-${f.to}.csv`,
        ['Time (IST)', 'Actor', 'Action', 'Entity Type', 'Summary', 'IP'],
        data.items.map((r) => [
          r.created_at,
          r.actor_username || 'system',
          r.action,
          r.entity_type,
          r.summary,
          r.ip_address || ''
        ])
      );
      return;
    }

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
