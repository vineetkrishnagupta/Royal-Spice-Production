import { Decimal } from 'decimal.js';
import type { PoolClient } from 'pg';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { recalculateAndSaveOrder } from '../orders/orders.recalc.js';
import { sendPendingKotForOrder } from '../kot/kot.service.js';
import { normalizePosSettings } from '../restaurant/posSettings.js';

export async function fetchHydratedInvoice(
  client: PoolClient,
  tenantId: string,
  invoiceId: string
) {
  const invRes = await client.query(
    `SELECT i.*, o.order_number, o.service_charge_amount,
            COALESCE(NULLIF(i.packaging_charge_amount, 0), o.packaging_charge_amount, 0) AS packaging_charge_amount,
            COALESCE(NULLIF(i.delivery_charge_amount, 0), o.delivery_charge_amount, 0) AS delivery_charge_amount,
            o.delivery_address, o.order_notes, o.discount_reason,
            o.is_payment_held, o.payment_hold_note, o.payment_held_at, o.table_id,
            o.status AS order_status,
            rs.upi_id AS live_upi_id,
            rs.upi_payee_name AS live_upi_payee_name,
            rs.show_upi_qr_on_bill AS live_show_upi_qr_on_bill,
            EXISTS (
              SELECT 1 FROM dining_tables dt
              WHERE dt.active_order_id = o.id AND dt.tenant_id = o.tenant_id
            ) AS has_active_table,
            (SELECT COALESCE(SUM(r.amount), 0) FROM refunds r WHERE r.invoice_id = i.id) AS refunded_total
     FROM invoices i
     JOIN orders o ON o.id = i.order_id
     LEFT JOIN restaurant_settings rs ON rs.tenant_id = i.tenant_id
     WHERE i.id = $1 AND i.tenant_id = $2`,
    [invoiceId, tenantId]
  );
  const invoice = invRes.rows[0];
  if (!invoice) throw new NotFoundError('Invoice not found');

  const itemsRes = await client.query(
    `SELECT * FROM invoice_items WHERE invoice_id = $1 AND tenant_id = $2 ORDER BY created_at ASC`,
    [invoiceId, tenantId]
  );
  const paymentsRes = await client.query(
    `SELECT p.*, u.full_name AS received_by_name
     FROM payments p
     LEFT JOIN app_users u ON u.id = p.received_by_user_id
     WHERE p.invoice_id = $1 AND p.tenant_id = $2
     ORDER BY p.paid_at ASC`,
    [invoiceId, tenantId]
  );
  const refundsRes = await client.query(
    `SELECT r.*, u.full_name AS processed_by_name
     FROM refunds r
     LEFT JOIN app_users u ON u.id = r.processed_by_user_id
     WHERE r.invoice_id = $1 AND r.tenant_id = $2
     ORDER BY r.refunded_at ASC`,
    [invoiceId, tenantId]
  );

  return {
    ...invoice,
    items: itemsRes.rows,
    payments: paymentsRes.rows,
    refunds: refundsRes.rows
  };
}

export async function generateOrGetOrderInvoice(
  client: PoolClient,
  opts: {
    tenantId: string;
    orderId: string;
    userId: string;
    username: string;
    fullName: string;
    idempKey?: string | null;
    autoSendPendingKot?: boolean;
    ipAddress?: string;
  }
) {
  if (opts.idempKey) {
    const existingByKey = await client.query<{ id: string }>(
      `SELECT id FROM invoices WHERE tenant_id = $1 AND idempotency_key = $2 AND status <> 'void'`,
      [opts.tenantId, opts.idempKey]
    );
    if (existingByKey.rows[0]) {
      const hydrated = await fetchHydratedInvoice(
        client,
        opts.tenantId,
        existingByKey.rows[0].id
      );
      return { ...hydrated, generatedKotTickets: [] };
    }
  }

  const ordRes = await client.query<{
    id: string;
    branch_id: string;
    order_number: string;
    order_type: string;
    status: string;
    table_id: string | null;
    customer_name: string | null;
    customer_phone: string | null;
    customer_gstin: string | null;
    tax_mode: 'cgst_sgst' | 'igst';
  }>(
    `SELECT id, branch_id, order_number, order_type, status, table_id,
            customer_name, customer_phone, customer_gstin, tax_mode
     FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
    [opts.orderId, opts.tenantId]
  );
  const ord = ordRes.rows[0];
  if (!ord) throw new NotFoundError('Order not found');
  if (ord.status === 'cancelled') {
    throw new ConflictError('Cannot generate an invoice for a cancelled order');
  }

  let generatedKotTickets: any[] = [];
  if (opts.autoSendPendingKot && !['paid', 'cancelled'].includes(ord.status)) {
    generatedKotTickets = await sendPendingKotForOrder(client, {
      tenantId: opts.tenantId,
      orderId: ord.id,
      actorUserId: opts.userId,
      actorUsername: opts.username,
      ipAddress: opts.ipAddress
    });
  }

  const existingInv = await client.query<{ id: string }>(
    `SELECT id FROM invoices WHERE order_id = $1 AND tenant_id = $2 AND status <> 'void' LIMIT 1`,
    [ord.id, opts.tenantId]
  );
  if (existingInv.rows[0]) {
    const hydrated = await fetchHydratedInvoice(client, opts.tenantId, existingInv.rows[0].id);
    return { ...hydrated, generatedKotTickets };
  }

  const { order: recalcOrder, calculation } = await recalculateAndSaveOrder(
    client,
    opts.tenantId,
    ord.id
  );

  if (calculation.lines.length === 0) {
    throw new BadRequestError('Cannot generate an invoice for an order with no items');
  }

  const tenantRes = await client.query(
    `SELECT name, display_name FROM tenants WHERE id = $1`,
    [opts.tenantId]
  );
  const settingsRes = await client.query(
    `SELECT * FROM restaurant_settings WHERE tenant_id = $1 FOR UPDATE`,
    [opts.tenantId]
  );
  const settings = settingsRes.rows[0];
  const invSeq = settings.next_invoice_seq;
  const invoiceNumber = `${settings.invoice_prefix}-${String(invSeq).padStart(5, '0')}`;
  await client.query(
    `UPDATE restaurant_settings SET next_invoice_seq = next_invoice_seq + 1 WHERE tenant_id = $1`,
    [opts.tenantId]
  );

  let tableNumberSnap: string | null = null;
  if (ord.table_id) {
    const tbl = await client.query<{ table_number: string }>(
      `SELECT table_number FROM dining_tables WHERE id = $1`,
      [ord.table_id]
    );
    tableNumberSnap = tbl.rows[0]?.table_number ?? null;
  }

  const restaurantSnapshot = {
    name: tenantRes.rows[0].name,
    displayName: tenantRes.rows[0].display_name,
    address: settings.address,
    city: settings.city,
    state: settings.state,
    pinCode: settings.pin_code,
    phone: settings.phone,
    email: settings.email,
    gstin: settings.gstin,
    fssaiNumber: settings.fssai_number,
    receiptHeader: settings.receipt_header,
    receiptFooter: settings.receipt_footer,
    serviceChargeLabel: settings.service_charge_label,
    packagingChargeLabel: settings.packaging_charge_label || 'Packaging Charge',
    deliveryChargeLabel: settings.delivery_charge_label || 'Delivery Charge',
    logoUrl: settings.show_logo_on_receipt ? settings.logo_url : null,
    paperWidth: settings.print_paper_width,
    showReprintWatermark: settings.show_reprint_watermark,
    upiId: settings.upi_id || null,
    upiPayeeName: settings.upi_payee_name || null,
    showUpiQrOnBill: Boolean(settings.show_upi_qr_on_bill)
  };

  const invInsert = await client.query<{ id: string }>(
    `INSERT INTO invoices (
      tenant_id, branch_id, order_id, invoice_number, idempotency_key, status,
      customer_name, customer_phone, customer_gstin, order_type, table_number_snapshot,
      cashier_user_id, cashier_name_snapshot, restaurant_snapshot, tax_mode,
      subtotal, item_discount_total, bill_discount_total, taxable_amount,
      cgst_amount, sgst_amount, igst_amount, total_tax_amount,
      service_charge_amount, packaging_charge_amount, delivery_charge_amount,
      round_off, grand_total, paid_amount, due_amount
    ) VALUES (
      $1, $2, $3, $4, $5, 'issued',
      $6, $7, $8, $9, $10,
      $11, $12, $13::jsonb, $14,
      $15, $16, $17, $18,
      $19, $20, $21, $22,
      $23, $24, $25, $26, $27, 0, $27
    ) RETURNING id`,
    [
      opts.tenantId,
      ord.branch_id,
      ord.id,
      invoiceNumber,
      opts.idempKey ?? null,
      ord.customer_name,
      ord.customer_phone,
      ord.customer_gstin,
      ord.order_type,
      tableNumberSnap,
      opts.userId,
      opts.fullName,
      JSON.stringify(restaurantSnapshot),
      ord.tax_mode,
      recalcOrder.subtotal,
      recalcOrder.item_discount_total,
      recalcOrder.bill_discount_total,
      recalcOrder.taxable_amount,
      recalcOrder.cgst_amount,
      recalcOrder.sgst_amount,
      recalcOrder.igst_amount,
      recalcOrder.tax_amount,
      recalcOrder.service_charge_amount,
      recalcOrder.packaging_charge_amount ?? 0,
      recalcOrder.delivery_charge_amount ?? 0,
      recalcOrder.round_off,
      recalcOrder.grand_total
    ]
  );
  const invoiceId = invInsert.rows[0].id;

  const orderItemsRes = await client.query<{
    id: string;
    item_name_snapshot: string;
    variant_name_snapshot: string | null;
    quantity: number;
    unit_price: string;
    modifiers_unit_total: string;
    discount_amount: string;
    tax_rate_percent: string;
    tax_inclusive: boolean;
    taxable_amount: string;
    cgst_amount: string;
    sgst_amount: string;
    igst_amount: string;
    tax_amount: string;
    line_total: string;
    modifiers_summary: string | null;
  }>(
    `SELECT oi.*,
            (SELECT string_agg(oim.option_name_snapshot, ', ')
             FROM order_item_modifiers oim WHERE oim.order_item_id = oi.id) AS modifiers_summary
     FROM order_items oi
     WHERE oi.order_id = $1 AND oi.tenant_id = $2 AND oi.prep_status <> 'cancelled'`,
    [ord.id, opts.tenantId]
  );

  for (const oi of orderItemsRes.rows) {
    const combinedUnit = new Decimal(oi.unit_price).plus(oi.modifiers_unit_total || 0).toFixed(2);
    await client.query(
      `INSERT INTO invoice_items (
        tenant_id, invoice_id, order_item_id, item_name_snapshot, variant_name_snapshot,
        modifiers_summary, quantity, unit_price, discount_amount, tax_rate_percent,
        tax_inclusive, taxable_amount, cgst_amount, sgst_amount, igst_amount, tax_amount, line_total
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        opts.tenantId,
        invoiceId,
        oi.id,
        oi.item_name_snapshot,
        oi.variant_name_snapshot,
        oi.modifiers_summary ?? null,
        oi.quantity,
        combinedUnit,
        oi.discount_amount,
        oi.tax_rate_percent,
        oi.tax_inclusive,
        oi.taxable_amount,
        oi.cgst_amount,
        oi.sgst_amount,
        oi.igst_amount,
        oi.tax_amount,
        oi.line_total
      ]
    );
  }

  await client.query(
    `UPDATE orders SET status = 'billed', billed_at = NOW(), updated_by_user_id = $1
     WHERE id = $2 AND tenant_id = $3 AND status NOT IN ('partially_paid', 'paid')`,
    [opts.userId, ord.id, opts.tenantId]
  );

  await writeAuditLog(client, {
    tenantId: opts.tenantId,
    actorUserId: opts.userId,
    actorUsername: opts.username,
    actorScope: 'tenant_user',
    action: 'INVOICE_GENERATED',
    entityType: 'invoice',
    entityId: invoiceId,
    summary: `Generated invoice ${invoiceNumber} (₹${recalcOrder.grand_total}) for order ${ord.order_number}`,
    metadata: { orderId: ord.id, invoiceNumber },
    ipAddress: opts.ipAddress
  });

  const hydrated = await fetchHydratedInvoice(client, opts.tenantId, invoiceId);
  return { ...hydrated, generatedKotTickets };
}

export async function applyInvoicePayment(
  client: PoolClient,
  opts: {
    tenantId: string;
    invoiceId: string;
    userId: string;
    username: string;
    payments: Array<{
      paymentMethod: 'cash' | 'upi' | 'card' | 'other';
      amount: number | string;
      referenceNumber?: string | null;
      notes?: string | null;
    }>;
    baseIdempKey?: string | null;
    holdRemaining?: boolean;
    holdNote?: string | null;
    releaseTable?: boolean;
    ipAddress?: string;
    auditSummarySuffix?: string;
  }
) {
  const invRes = await client.query<{
    id: string;
    branch_id: string;
    order_id: string;
    invoice_number: string;
    status: string;
    grand_total: string;
    paid_amount: string;
    due_amount: string;
  }>(
    `SELECT id, branch_id, order_id, invoice_number, status, grand_total, paid_amount, due_amount
     FROM invoices WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
    [opts.invoiceId, opts.tenantId]
  );
  const inv = invRes.rows[0];
  if (!inv) throw new NotFoundError('Invoice not found');
  const currentDue = new Decimal(inv.due_amount);
  if (inv.status === 'void' || inv.status === 'paid') {
    throw new ConflictError(`Invoice is already ${inv.status}`);
  }
  if (inv.status === 'refunded' && currentDue.lte(new Decimal('0.01'))) {
    throw new ConflictError('Invoice is already refunded');
  }

  const settingsRes = await client.query<{
    pos_settings: unknown;
    allow_partial_payments: boolean;
  }>(
    `SELECT pos_settings, allow_partial_payments FROM restaurant_settings WHERE tenant_id = $1`,
    [opts.tenantId]
  );
  const settings = settingsRes.rows[0];
  const posSettings = normalizePosSettings(settings?.pos_settings);

  if (opts.payments.length > 1 && !posSettings.enableSplitPayments) {
    throw new ForbiddenError('Split payments are disabled in POS settings');
  }

  let totalBatch = new Decimal(0);
  for (const p of opts.payments) {
    totalBatch = totalBatch.plus(new Decimal(p.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
  }

  if (totalBatch.gt(currentDue.plus(new Decimal('0.01')))) {
    throw new BadRequestError(
      `Payment total (₹${totalBatch.toFixed(2)}) exceeds due balance (₹${currentDue.toFixed(2)})`
    );
  }

  const nextPaid = new Decimal(inv.paid_amount).plus(totalBatch);
  const nextDue = Decimal.max(new Decimal(0), new Decimal(inv.grand_total).minus(nextPaid));
  const isFullyPaid = nextDue.lte(new Decimal('0.01'));

  if (!isFullyPaid && !settings?.allow_partial_payments) {
    throw new ForbiddenError('Partial payments are disabled; full invoice settlement is required');
  }

  for (let idx = 0; idx < opts.payments.length; idx++) {
    const p = opts.payments[idx];
    const amt = new Decimal(p.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    const itemIdemp = opts.baseIdempKey ? `${opts.baseIdempKey}:${idx}` : null;
    await client.query(
      `INSERT INTO payments (
        tenant_id, branch_id, invoice_id, order_id, idempotency_key,
        payment_method, amount, reference_number, status, notes, received_by_user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'completed', $9, $10)`,
      [
        opts.tenantId,
        inv.branch_id,
        inv.id,
        inv.order_id,
        itemIdemp,
        p.paymentMethod,
        amt,
        p.referenceNumber ?? null,
        p.notes ?? null,
        opts.userId
      ]
    );
  }

  const nextStatus = isFullyPaid ? 'paid' : 'partially_paid';
  const effectiveDue = isFullyPaid ? '0.00' : nextDue.toFixed(2);

  await client.query(
    `UPDATE invoices SET paid_amount = $1, due_amount = $2, status = $3 WHERE id = $4 AND tenant_id = $5`,
    [nextPaid.toFixed(2), effectiveDue, nextStatus, inv.id, opts.tenantId]
  );

  const holdRequested = !isFullyPaid && Boolean(opts.holdRemaining);
  const holdNoteVal = opts.holdNote?.trim() || null;

  await client.query(
    `UPDATE orders
     SET paid_amount = $1,
         due_amount = $2,
         status = $3,
         closed_at = CASE WHEN $4 THEN NOW() ELSE closed_at END,
         is_payment_held = CASE WHEN $4 THEN FALSE WHEN $7 THEN TRUE ELSE FALSE END,
         payment_hold_note = CASE WHEN $4 THEN NULL::text WHEN $7 THEN COALESCE($8::text, payment_hold_note) ELSE NULL::text END,
         payment_held_at = CASE WHEN $4 THEN NULL::timestamptz WHEN $7 THEN NOW() ELSE NULL::timestamptz END,
         payment_held_by_user_id = CASE WHEN $4 THEN NULL::uuid WHEN $7 THEN $9::uuid ELSE NULL::uuid END
     WHERE id = $5 AND tenant_id = $6`,
    [
      nextPaid.toFixed(2),
      effectiveDue,
      nextStatus,
      isFullyPaid,
      inv.order_id,
      opts.tenantId,
      holdRequested,
      holdNoteVal,
      opts.userId
    ]
  );

  if (isFullyPaid) {
    await client.query(
      `UPDATE kot_tickets SET status = 'completed' WHERE order_id = $1 AND tenant_id = $2 AND status <> 'cancelled'`,
      [inv.order_id, opts.tenantId]
    );
    await client.query(
      `UPDATE dining_tables SET status = 'available', active_order_id = NULL
       WHERE active_order_id = $1 AND tenant_id = $2`,
      [inv.order_id, opts.tenantId]
    );
  } else if (holdRequested && opts.releaseTable) {
    const releasedTbl = await client.query<{ id: string; table_number: string }>(
      `UPDATE dining_tables
       SET status = 'available', active_order_id = NULL
       WHERE active_order_id = $1 AND tenant_id = $2
       RETURNING id, table_number`,
      [inv.order_id, opts.tenantId]
    );
    if (releasedTbl.rows[0]) {
      await writeAuditLog(client, {
        tenantId: opts.tenantId,
        actorUserId: opts.userId,
        actorUsername: opts.username,
        actorScope: 'tenant_user',
        action: 'TABLE_RELEASED_ON_HOLD',
        entityType: 'dining_table',
        entityId: releasedTbl.rows[0].id,
        summary: `Released Table ${releasedTbl.rows[0].table_number} while holding remaining ₹${effectiveDue} on ${inv.invoice_number}`,
        ipAddress: opts.ipAddress
      });
    }
  }

  await writeAuditLog(client, {
    tenantId: opts.tenantId,
    actorUserId: opts.userId,
    actorUsername: opts.username,
    actorScope: 'tenant_user',
    action: 'PAYMENT_RECORDED',
    entityType: 'invoice',
    entityId: inv.id,
    summary: `Recorded payment of ₹${totalBatch.toFixed(2)} on invoice ${inv.invoice_number} (${nextStatus})${
      opts.auditSummarySuffix ? ` — ${opts.auditSummarySuffix}` : ''
    }`,
    metadata: {
      orderId: inv.order_id,
      invoiceNumber: inv.invoice_number,
      methods: opts.payments.map((p) => `${p.paymentMethod}:${p.amount}`)
    },
    ipAddress: opts.ipAddress
  });

  return {
    invoice: await fetchHydratedInvoice(client, opts.tenantId, inv.id),
    paidBatch: totalBatch.toFixed(2),
    nextDue: effectiveDue,
    nextStatus,
    isFullyPaid
  };
}
