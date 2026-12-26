import type { PoolClient } from 'pg';
import { Decimal } from 'decimal.js';
import { calculateBillTotals, type DiscountType, type OrderType, type TaxMode } from '../../utils/money.js';
import { normalizeBillingSettings } from '../restaurant/billingSettings.js';

export async function recalculateAndSaveOrder(
  client: PoolClient,
  tenantId: string,
  orderId: string
) {
  const orderRes = await client.query<{
    id: string;
    order_type: OrderType;
    discount_type: DiscountType;
    discount_value: string;
    tax_mode: TaxMode;
    paid_amount: string;
    service_charge_override: boolean | null;
    service_charge_percent_override: string | null;
    packaging_charge_override: string | null;
    delivery_charge_override: string | null;
  }>(
    `SELECT id, order_type, discount_type, discount_value, tax_mode, paid_amount,
            service_charge_override, service_charge_percent_override,
            packaging_charge_override, delivery_charge_override
     FROM orders WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
    [orderId, tenantId]
  );
  const order = orderRes.rows[0];
  if (!order) throw new Error('Order not found during recalculation');

  const settingsRes = await client.query<Record<string, unknown>>(
    `SELECT * FROM restaurant_settings WHERE tenant_id = $1`,
    [tenantId]
  );
  const billing = normalizeBillingSettings(settingsRes.rows[0]);

  const itemsRes = await client.query<{
    id: string;
    quantity: number;
    unit_price: string;
    modifiers_unit_total: string;
    discount_type: DiscountType;
    discount_value: string;
    tax_rate_percent: string;
    tax_inclusive: boolean;
    menu_tax_inclusive: boolean | null;
  }>(
    `SELECT oi.id, oi.quantity, oi.unit_price, oi.modifiers_unit_total,
            oi.discount_type, oi.discount_value, oi.tax_rate_percent, oi.tax_inclusive,
            m.tax_inclusive AS menu_tax_inclusive
     FROM order_items oi
     LEFT JOIN menu_items m ON m.id = oi.menu_item_id
     WHERE oi.order_id = $1 AND oi.tenant_id = $2 AND oi.prep_status <> 'cancelled'
     ORDER BY oi.created_at ASC`,
    [orderId, tenantId]
  );

  const effectiveItemTaxInclusive = (it: (typeof itemsRes.rows)[number]) => {
    if (billing.gstPricingMode === 'included') return true;
    if (billing.gstPricingMode === 'excluded') return false;
    return it.menu_tax_inclusive ?? it.tax_inclusive;
  };

  const calc = calculateBillTotals({
    orderType: order.order_type,
    gstPricingMode: billing.gstPricingMode,
    lines: itemsRes.rows.map((it) => ({
      id: it.id,
      quantity: it.quantity,
      unitPrice: it.unit_price,
      modifiersUnitTotal: it.modifiers_unit_total,
      discountType: it.discount_type,
      discountValue: it.discount_value,
      taxRatePercent: it.tax_rate_percent,
      taxInclusive: effectiveItemTaxInclusive(it)
    })),
    billDiscountType: order.discount_type,
    billDiscountValue: order.discount_value,
    taxMode: order.tax_mode,
    serviceChargeEnabled: billing.serviceChargeEnabled,
    serviceChargePercent: billing.serviceChargePercent,
    serviceChargeDineInOnly: billing.serviceChargeDineInOnly,
    serviceChargeOverride: order.service_charge_override,
    serviceChargePercentOverride: order.service_charge_percent_override,
    packagingChargeEnabled: billing.packagingChargeEnabled,
    packagingChargeType: billing.packagingChargeType,
    packagingChargeValue: billing.packagingChargeValue,
    packagingChargeApplyTo: billing.packagingChargeApplyTo,
    packagingChargeOverride: order.packaging_charge_override,
    deliveryChargeEnabled: billing.deliveryChargeEnabled,
    deliveryChargeType: billing.deliveryChargeType,
    deliveryChargeValue: billing.deliveryChargeValue,
    deliveryFreeAbove: billing.deliveryChargeFreeAbove,
    deliveryChargeOverride: order.delivery_charge_override,
    enableRoundOff: billing.enableRoundOff
  });

  const itemInclusiveById = new Map<string, boolean>(
    itemsRes.rows.map((it) => [it.id, effectiveItemTaxInclusive(it)])
  );

  for (const line of calc.lines) {
    await client.query(
      `UPDATE order_items
       SET discount_amount = $1,
           taxable_amount = $2,
           cgst_amount = $3,
           sgst_amount = $4,
           igst_amount = $5,
           tax_amount = $6,
           line_total = $7,
           tax_inclusive = $8
       WHERE id = $9 AND tenant_id = $10`,
      [
        line.totalDiscountAmount,
        line.taxableAmount,
        line.cgstAmount,
        line.sgstAmount,
        line.igstAmount,
        line.taxAmount,
        line.lineTotal,
        itemInclusiveById.get(line.id) ?? false,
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
         packaging_charge_amount = $11,
         delivery_charge_amount = $12,
         round_off = $13,
         grand_total = $14,
         due_amount = $15
     WHERE id = $16 AND tenant_id = $17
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
      calc.packagingChargeAmount,
      calc.deliveryChargeAmount,
      calc.roundOff,
      calc.grandTotal,
      dueDec.toFixed(2),
      orderId,
      tenantId
    ]
  );

  return { order: updatedOrder.rows[0], calculation: calc };
}
