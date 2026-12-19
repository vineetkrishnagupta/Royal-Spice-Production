import type { PoolClient } from 'pg';
import { Decimal } from 'decimal.js';
import { calculateBillTotals, type DiscountType, type TaxMode } from '../../utils/money.js';

export async function recalculateAndSaveOrder(
  client: PoolClient,
  tenantId: string,
  orderId: string
) {
  const orderRes = await client.query<{
    id: string;
    discount_type: DiscountType;
    discount_value: string;
    tax_mode: TaxMode;
    paid_amount: string;
  }>(
    `SELECT id, discount_type, discount_value, tax_mode, paid_amount
     FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
    [orderId, tenantId]
  );
  const order = orderRes.rows[0];
  if (!order) throw new Error('Order not found during recalculation');

  const settingsRes = await client.query<{
    service_charge_enabled: boolean;
    service_charge_percent: string;
    enable_round_off: boolean;
  }>(
    `SELECT service_charge_enabled, service_charge_percent, enable_round_off
     FROM restaurant_settings WHERE tenant_id = $1`,
    [tenantId]
  );
  const settings = settingsRes.rows[0];

  const itemsRes = await client.query<{
    id: string;
    quantity: number;
    unit_price: string;
    modifiers_unit_total: string;
    discount_type: DiscountType;
    discount_value: string;
    tax_rate_percent: string;
    tax_inclusive: boolean;
  }>(
    `SELECT id, quantity, unit_price, modifiers_unit_total, discount_type, discount_value,
            tax_rate_percent, tax_inclusive
     FROM order_items
     WHERE order_id = $1 AND tenant_id = $2 AND prep_status <> 'cancelled'
     ORDER BY created_at ASC`,
    [orderId, tenantId]
  );

  const calc = calculateBillTotals({
    lines: itemsRes.rows.map((it) => ({
      id: it.id,
      quantity: it.quantity,
      unitPrice: it.unit_price,
      modifiersUnitTotal: it.modifiers_unit_total,
      discountType: it.discount_type,
      discountValue: it.discount_value,
      taxRatePercent: it.tax_rate_percent,
      taxInclusive: it.tax_inclusive
    })),
    billDiscountType: order.discount_type,
    billDiscountValue: order.discount_value,
    taxMode: order.tax_mode,
    serviceChargeEnabled: settings?.service_charge_enabled ?? false,
    serviceChargePercent: settings?.service_charge_percent ?? '0',
    enableRoundOff: settings?.enable_round_off ?? true
  });

  for (const line of calc.lines) {
    await client.query(
      `UPDATE order_items
       SET discount_amount = $1,
           taxable_amount = $2,
           cgst_amount = $3,
           sgst_amount = $4,
           igst_amount = $5,
           tax_amount = $6,
           line_total = $7
       WHERE id = $8 AND tenant_id = $9`,
      [
        line.totalDiscountAmount,
        line.taxableAmount,
        line.cgstAmount,
        line.sgstAmount,
        line.igstAmount,
        line.taxAmount,
        line.lineTotal,
        line.id,
        tenantId
      ]
    );
  }

  const paidDec = new Decimal(order.paid_amount || 0);
  const grandDec = new Decimal(calc.grandTotal);
  const dueDec = Decimal.max(new Decimal(0), grandDec.minus(paidDec));

  const updatedOrder = await client.query(
    `UPDATE orders
     SET subtotal = $1,
         item_discount_total = $2,
         bill_discount_total = $3,
         discount_amount = $4,
         taxable_amount = $5,
         cgst_amount = $6,
         sgst_amount = $7,
         igst_amount = $8,
         tax_amount = $9,
         service_charge_amount = $10,
         round_off = $11,
         grand_total = $12,
         due_amount = $13
     WHERE id = $14 AND tenant_id = $15
     RETURNING *`,
    [
      calc.subtotal,
      calc.itemDiscountTotal,
      calc.billDiscountTotal,
      calc.discountAmount,
      calc.taxableAmount,
      calc.cgstAmount,
      calc.sgstAmount,
      calc.igstAmount,
      calc.taxAmount,
      calc.serviceChargeAmount,
      calc.roundOff,
      calc.grandTotal,
      dueDec.toFixed(2),
      orderId,
      tenantId
    ]
  );

  return { order: updatedOrder.rows[0], calculation: calc };
}
