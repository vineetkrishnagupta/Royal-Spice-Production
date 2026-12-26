import { Decimal } from 'decimal.js';

Decimal.set({
  precision: 20,
  rounding: Decimal.ROUND_HALF_UP
});

export type DiscountType = 'none' | 'percent' | 'fixed';
export type TaxMode = 'cgst_sgst' | 'igst';
export type GstPricingMode = 'included' | 'excluded' | 'product_wise';
export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type ChargeType = 'flat' | 'percent';

export interface BillableLineInput {
  id: string;
  quantity: number;
  unitPrice: number | string;
  modifiersUnitTotal: number | string;
  discountType: DiscountType;
  discountValue: number | string;
  taxRatePercent: number | string;
  taxInclusive: boolean;
}

export interface CalculatedLineResult {
  id: string;
  quantity: number;
  unitPriceWithModifiers: string;
  grossAmount: string;
  itemDiscountAmount: string;
  billDiscountAllocated: string;
  totalDiscountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  lineTotal: string;
}

export interface BillCalculationInput {
  lines: BillableLineInput[];
  orderType?: OrderType;
  gstPricingMode?: GstPricingMode;
  billDiscountType: DiscountType;
  billDiscountValue: number | string;
  taxMode: TaxMode;
  serviceChargeEnabled: boolean;
  serviceChargePercent: number | string;
  serviceChargeDineInOnly?: boolean;
  serviceChargeOverride?: boolean | null;
  serviceChargePercentOverride?: number | string | null;
  packagingChargeEnabled?: boolean;
  packagingChargeType?: ChargeType;
  packagingChargeValue?: number | string;
  packagingChargeApplyTo?: 'takeaway_delivery' | 'all';
  packagingChargeOverride?: number | string | null;
  deliveryChargeEnabled?: boolean;
  deliveryChargeType?: ChargeType;
  deliveryChargeValue?: number | string;
  deliveryFreeAbove?: number | string | null;
  deliveryChargeOverride?: number | string | null;
  enableRoundOff: boolean;
}

export interface BillCalculationResult {
  lines: CalculatedLineResult[];
  subtotal: string;
  itemDiscountTotal: string;
  billDiscountTotal: string;
  discountAmount: string;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  serviceChargeAmount: string;
  packagingChargeAmount: string;
  deliveryChargeAmount: string;
  roundOff: string;
  grandTotal: string;
}

const ZERO = new Decimal(0);
const HUNDRED = new Decimal(100);

export function toMoneyDecimal(val: number | string | Decimal): Decimal {
  return new Decimal(val).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function formatMoney(val: Decimal): string {
  return val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

function calcDiscount(baseAmount: Decimal, type: DiscountType, value: Decimal): Decimal {
  if (baseAmount.lte(ZERO) || type === 'none' || value.lte(ZERO)) return ZERO;
  if (type === 'percent') {
    const clampedPct = Decimal.min(HUNDRED, Decimal.max(ZERO, value));
    return baseAmount.mul(clampedPct).div(HUNDRED).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }
  return Decimal.min(baseAmount, value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP));
}

/**
 * Decimal-safe Indian GST & Billing calculation engine.
 * - Handles item-level & bill-level discounts (percent or fixed)
 * - Pro-rates bill-level discount across items so tax slabs remain consistent
 * - Supports both tax-inclusive and tax-exclusive item pricing
 * - Splits tax into CGST + SGST (intra-state) or IGST (inter-state)
 * - Keeps Service Charge separate from GST
 * - Computes optional nearest-rupee round-off
 */
export function calculateBillTotals(input: BillCalculationInput): BillCalculationResult {
  const preBillLines = input.lines.map((line) => {
    const qty = new Decimal(line.quantity);
    const unitBase = new Decimal(line.unitPrice);
    const modsUnit = new Decimal(line.modifiersUnitTotal || 0);
    const unitCombined = unitBase.plus(modsUnit).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const gross = unitCombined.mul(qty).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const itemDisc = calcDiscount(gross, line.discountType, new Decimal(line.discountValue || 0));
    const afterItemDisc = gross.minus(itemDisc);
    return {
      raw: line,
      unitCombined,
      gross,
      itemDisc,
      afterItemDisc
    };
  });

  const subtotal = preBillLines.reduce((acc, l) => acc.plus(l.gross), ZERO);
  const itemDiscountTotal = preBillLines.reduce((acc, l) => acc.plus(l.itemDisc), ZERO);
  const afterItemDiscTotal = subtotal.minus(itemDiscountTotal);

  const billDiscountTotal = calcDiscount(
    afterItemDiscTotal,
    input.billDiscountType,
    new Decimal(input.billDiscountValue || 0)
  );

  // Allocate bill-level discount proportionally across lines; adjust last positive line for paise rounding
  const billAllocations: Decimal[] = preBillLines.map(() => ZERO);
  if (billDiscountTotal.gt(ZERO) && afterItemDiscTotal.gt(ZERO)) {
    let allocatedSoFar = ZERO;
    let lastPositiveIdx = -1;
    preBillLines.forEach((l, idx) => {
      if (l.afterItemDisc.gt(ZERO)) lastPositiveIdx = idx;
    });

    preBillLines.forEach((l, idx) => {
      if (l.afterItemDisc.lte(ZERO)) {
        billAllocations[idx] = ZERO;
        return;
      }
      if (idx === lastPositiveIdx) {
        billAllocations[idx] = Decimal.min(l.afterItemDisc, billDiscountTotal.minus(allocatedSoFar));
      } else {
        const share = billDiscountTotal
          .mul(l.afterItemDisc)
          .div(afterItemDiscTotal)
          .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        const clamped = Decimal.min(l.afterItemDisc, share);
        billAllocations[idx] = clamped;
        allocatedSoFar = allocatedSoFar.plus(clamped);
      }
    });
  }

  let totalTaxable = ZERO;
  let totalCgst = ZERO;
  let totalSgst = ZERO;
  let totalIgst = ZERO;
  let totalTax = ZERO;
  let totalNetBeforeService = ZERO;

  const calculatedLines: CalculatedLineResult[] = preBillLines.map((l, idx) => {
    const billDiscAlloc = billAllocations[idx];
    const totalLineDisc = l.itemDisc.plus(billDiscAlloc);
    const netAmount = Decimal.max(ZERO, l.afterItemDisc.minus(billDiscAlloc));
    const rate = new Decimal(l.raw.taxRatePercent || 0);

    let taxable: Decimal;
    let taxAmt: Decimal;
    const effectiveTaxInclusive =
      input.gstPricingMode === 'included'
        ? true
        : input.gstPricingMode === 'excluded'
        ? false
        : Boolean(l.raw.taxInclusive);

    if (rate.lte(ZERO)) {
      taxable = netAmount;
      taxAmt = ZERO;
    } else if (effectiveTaxInclusive) {
      const divisor = new Decimal(1).plus(rate.div(HUNDRED));
      taxable = netAmount.div(divisor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      taxAmt = netAmount.minus(taxable);
    } else {
      taxable = netAmount;
      taxAmt = taxable.mul(rate).div(HUNDRED).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }

    let cgst = ZERO;
    let sgst = ZERO;
    let igst = ZERO;

    if (input.taxMode === 'igst') {
      igst = taxAmt;
    } else {
      cgst = taxAmt.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      sgst = taxAmt.minus(cgst);
    }

    const lineTotal = taxable.plus(taxAmt);

    totalTaxable = totalTaxable.plus(taxable);
    totalCgst = totalCgst.plus(cgst);
    totalSgst = totalSgst.plus(sgst);
    totalIgst = totalIgst.plus(igst);
    totalTax = totalTax.plus(taxAmt);
    totalNetBeforeService = totalNetBeforeService.plus(lineTotal);

    return {
      id: l.raw.id,
      quantity: l.raw.quantity,
      unitPriceWithModifiers: formatMoney(l.unitCombined),
      grossAmount: formatMoney(l.gross),
      itemDiscountAmount: formatMoney(l.itemDisc),
      billDiscountAllocated: formatMoney(billDiscAlloc),
      totalDiscountAmount: formatMoney(totalLineDisc),
      taxableAmount: formatMoney(taxable),
      cgstAmount: formatMoney(cgst),
      sgstAmount: formatMoney(sgst),
      igstAmount: formatMoney(igst),
      taxAmount: formatMoney(taxAmt),
      lineTotal: formatMoney(lineTotal)
    };
  });

  const effectiveOrderType: OrderType = input.orderType || 'dine_in';
  const postDiscountBase = Decimal.max(ZERO, afterItemDiscTotal.minus(billDiscountTotal));
  const hasOrderItems = subtotal.gt(ZERO);

  // 1. Service Charge
  const hasSvcPercentOverride =
    input.serviceChargePercentOverride !== undefined &&
    input.serviceChargePercentOverride !== null &&
    input.serviceChargePercentOverride !== '';
  const servicePct = hasSvcPercentOverride
    ? Decimal.max(ZERO, new Decimal(input.serviceChargePercentOverride!))
    : new Decimal(input.serviceChargePercent || 0);
  const serviceChargeAllowed = hasSvcPercentOverride
    ? servicePct.gt(ZERO)
    : input.serviceChargeOverride === true
    ? true
    : input.serviceChargeOverride === false
    ? false
    : Boolean(input.serviceChargeEnabled) &&
      (!input.serviceChargeDineInOnly || effectiveOrderType === 'dine_in');
  const serviceChargeAmount =
    hasOrderItems && serviceChargeAllowed && servicePct.gt(ZERO) && postDiscountBase.gt(ZERO)
      ? postDiscountBase.mul(servicePct).div(HUNDRED).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : ZERO;

  // 2. Packaging Charge
  let packagingChargeAmount = ZERO;
  if (hasOrderItems) {
    if (input.packagingChargeOverride !== undefined && input.packagingChargeOverride !== null) {
      packagingChargeAmount = Decimal.max(ZERO, new Decimal(input.packagingChargeOverride)).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP
      );
    } else if (input.packagingChargeEnabled) {
      const pkgApplies =
        input.packagingChargeApplyTo === 'all' ||
        effectiveOrderType === 'takeaway' ||
        effectiveOrderType === 'delivery';
      const pkgVal = new Decimal(input.packagingChargeValue || 0);
      if (pkgApplies && pkgVal.gt(ZERO)) {
        packagingChargeAmount =
          input.packagingChargeType === 'percent'
            ? postDiscountBase.mul(pkgVal).div(HUNDRED).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            : pkgVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      }
    }
  }

  // 3. Delivery Charge
  let deliveryChargeAmount = ZERO;
  if (hasOrderItems) {
    if (input.deliveryChargeOverride !== undefined && input.deliveryChargeOverride !== null) {
      deliveryChargeAmount = Decimal.max(ZERO, new Decimal(input.deliveryChargeOverride)).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_UP
      );
    } else if (input.deliveryChargeEnabled && effectiveOrderType === 'delivery') {
      const freeThreshold =
        input.deliveryFreeAbove !== undefined && input.deliveryFreeAbove !== null && input.deliveryFreeAbove !== ''
          ? new Decimal(input.deliveryFreeAbove)
          : null;
      const isFreeDelivery = freeThreshold !== null && freeThreshold.gt(ZERO) && postDiscountBase.gte(freeThreshold);
      const delVal = new Decimal(input.deliveryChargeValue || 0);
      if (!isFreeDelivery && delVal.gt(ZERO)) {
        deliveryChargeAmount =
          input.deliveryChargeType === 'percent'
            ? postDiscountBase.mul(delVal).div(HUNDRED).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
            : delVal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      }
    }
  }

  const rawGrandTotal = totalNetBeforeService
    .plus(serviceChargeAmount)
    .plus(packagingChargeAmount)
    .plus(deliveryChargeAmount);
  const finalGrandTotal = input.enableRoundOff
    ? rawGrandTotal.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    : rawGrandTotal;
  const roundOff = finalGrandTotal.minus(rawGrandTotal);

  return {
    lines: calculatedLines,
    subtotal: formatMoney(subtotal),
    itemDiscountTotal: formatMoney(itemDiscountTotal),
    billDiscountTotal: formatMoney(billDiscountTotal),
    discountAmount: formatMoney(itemDiscountTotal.plus(billDiscountTotal)),
    taxableAmount: formatMoney(totalTaxable),
    cgstAmount: formatMoney(totalCgst),
    sgstAmount: formatMoney(totalSgst),
    igstAmount: formatMoney(totalIgst),
    taxAmount: formatMoney(totalTax),
    serviceChargeAmount: formatMoney(serviceChargeAmount),
    packagingChargeAmount: formatMoney(packagingChargeAmount),
    deliveryChargeAmount: formatMoney(deliveryChargeAmount),
    roundOff: formatMoney(roundOff),
    grandTotal: formatMoney(finalGrandTotal)
  };
}
