import { describe, expect, it } from 'vitest';
import { calculateBillTotals } from '../utils/money.js';

describe('Decimal-Safe Indian GST & Billing Engine', () => {
  it('calculates tax-exclusive CGST + SGST accurately with odd paise split', () => {
    const res = calculateBillTotals({
      lines: [
        {
          id: 'item-1',
          quantity: 1,
          unitPrice: '101.00',
          modifiersUnitTotal: '0.00',
          discountType: 'none',
          discountValue: '0',
          taxRatePercent: '5.00',
          taxInclusive: false
        }
      ],
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: false,
      serviceChargePercent: '0',
      enableRoundOff: false
    });

    // 5% of 101.00 = 5.05 -> CGST 2.53, SGST 2.52 (sum = 5.05)
    expect(res.subtotal).toBe('101.00');
    expect(res.taxableAmount).toBe('101.00');
    expect(res.taxAmount).toBe('5.05');
    expect(res.cgstAmount).toBe('2.53');
    expect(res.sgstAmount).toBe('2.52');
    expect(res.igstAmount).toBe('0.00');
    expect(res.grandTotal).toBe('106.05');
  });

  it('back-calculates tax-inclusive menu prices accurately', () => {
    const res = calculateBillTotals({
      lines: [
        {
          id: 'item-1',
          quantity: 2,
          unitPrice: '105.00',
          modifiersUnitTotal: '0',
          discountType: 'none',
          discountValue: '0',
          taxRatePercent: '5.00',
          taxInclusive: true
        }
      ],
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: false,
      serviceChargePercent: '0',
      enableRoundOff: true
    });

    expect(res.subtotal).toBe('210.00');
    expect(res.taxableAmount).toBe('200.00');
    expect(res.taxAmount).toBe('10.00');
    expect(res.cgstAmount).toBe('5.00');
    expect(res.sgstAmount).toBe('5.00');
    expect(res.grandTotal).toBe('210.00');
  });

  it('supports IGST, multi-slab pro-rated bill discounts, separate service charge, and round-off', () => {
    const res = calculateBillTotals({
      lines: [
        {
          id: 'food',
          quantity: 2,
          unitPrice: '200.00',
          modifiersUnitTotal: '25.00',
          discountType: 'none',
          discountValue: '0',
          taxRatePercent: '5.00',
          taxInclusive: false
        },
        {
          id: 'soda',
          quantity: 1,
          unitPrice: '100.00',
          modifiersUnitTotal: '0',
          discountType: 'fixed',
          discountValue: '10.00',
          taxRatePercent: '18.00',
          taxInclusive: false
        }
      ],
      billDiscountType: 'percent',
      billDiscountValue: '10',
      taxMode: 'igst',
      serviceChargeEnabled: true,
      serviceChargePercent: '5',
      enableRoundOff: true
    });

    // Line 1 gross = 450, Line 2 gross = 100 - 10 item disc = 90 -> post item disc = 540
    // Bill discount 10% of 540 = 54 -> net taxable = 486.00 (405 at 5% = 20.25, 81 at 18% = 14.58 -> tax = 34.83)
    // Service charge 5% of 486 = 24.30 -> raw total = 486 + 34.83 + 24.30 = 545.13 -> roundOff -0.13 -> 545.00
    expect(res.subtotal).toBe('550.00');
    expect(res.itemDiscountTotal).toBe('10.00');
    expect(res.billDiscountTotal).toBe('54.00');
    expect(res.taxableAmount).toBe('486.00');
    expect(res.igstAmount).toBe('34.83');
    expect(res.cgstAmount).toBe('0.00');
    expect(res.serviceChargeAmount).toBe('24.30');
    expect(res.roundOff).toBe('-0.13');
    expect(res.grandTotal).toBe('545.00');
  });

  it('applies packaging, delivery (with free threshold), service charge dine-in filter, and overrides cleanly', () => {
    const baseLines = [
      {
        id: 'a',
        quantity: 1,
        unitPrice: '300.00',
        modifiersUnitTotal: '0',
        discountType: 'none' as const,
        discountValue: '0',
        taxRatePercent: '5.00',
        taxInclusive: false
      }
    ];

    // Delivery order below free delivery threshold (500): gets packaging (flat 20) + delivery (flat 40), skips dine-in-only service charge
    const delRes = calculateBillTotals({
      orderType: 'delivery',
      lines: baseLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: true,
      serviceChargePercent: '5',
      serviceChargeDineInOnly: true,
      packagingChargeEnabled: true,
      packagingChargeType: 'flat',
      packagingChargeValue: '20',
      packagingChargeApplyTo: 'takeaway_delivery',
      deliveryChargeEnabled: true,
      deliveryChargeType: 'flat',
      deliveryChargeValue: '40',
      deliveryFreeAbove: '500',
      enableRoundOff: false
    });
    expect(delRes.taxAmount).toBe('15.00');
    expect(delRes.serviceChargeAmount).toBe('0.00');
    expect(delRes.packagingChargeAmount).toBe('20.00');
    expect(delRes.deliveryChargeAmount).toBe('40.00');
    expect(delRes.grandTotal).toBe('375.00');

    // Delivery order meeting free delivery threshold (600 >= 500): delivery becomes 0
    const freeDelRes = calculateBillTotals({
      orderType: 'delivery',
      lines: [{ ...baseLines[0], quantity: 2 }],
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: false,
      serviceChargePercent: '0',
      packagingChargeEnabled: true,
      packagingChargeType: 'percent',
      packagingChargeValue: '5',
      packagingChargeApplyTo: 'takeaway_delivery',
      deliveryChargeEnabled: true,
      deliveryChargeType: 'flat',
      deliveryChargeValue: '40',
      deliveryFreeAbove: '500',
      enableRoundOff: false
    });
    expect(freeDelRes.packagingChargeAmount).toBe('30.00'); // 5% of 600
    expect(freeDelRes.deliveryChargeAmount).toBe('0.00'); // Free above 500

    // Per-order overrides work on Dine-In too
    const overrideRes = calculateBillTotals({
      orderType: 'dine_in',
      lines: baseLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: true,
      serviceChargePercent: '10',
      serviceChargeOverride: false, // Waived by manager
      packagingChargeEnabled: false,
      packagingChargeOverride: '15', // Custom box charge added
      enableRoundOff: false
    });
    expect(overrideRes.serviceChargeAmount).toBe('0.00');
    expect(overrideRes.packagingChargeAmount).toBe('15.00');
    expect(overrideRes.grandTotal).toBe('330.00');

    // Per-order custom service charge percentage override (e.g. 5% store default -> 10% custom or 0% free)
    const customSvcPct = calculateBillTotals({
      orderType: 'dine_in',
      lines: baseLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: true,
      serviceChargePercent: '5',
      serviceChargeOverride: true,
      serviceChargePercentOverride: '10',
      enableRoundOff: false
    });
    expect(customSvcPct.serviceChargeAmount).toBe('30.00');
    expect(customSvcPct.grandTotal).toBe('345.00');

    const zeroSvcPct = calculateBillTotals({
      orderType: 'dine_in',
      lines: baseLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: true,
      serviceChargePercent: '5',
      serviceChargeOverride: false,
      serviceChargePercentOverride: '0',
      enableRoundOff: false
    });
    expect(zeroSvcPct.serviceChargeAmount).toBe('0.00');
    expect(zeroSvcPct.grandTotal).toBe('315.00');
  });

  it('enforces store GST pricing modes: included, excluded, and product_wise', () => {
    const mixedLines = [
      {
        id: 'i1',
        quantity: 1,
        unitPrice: '105.00',
        modifiersUnitTotal: '0',
        discountType: 'none' as const,
        discountValue: '0',
        taxRatePercent: '5.00',
        taxInclusive: true
      },
      {
        id: 'i2',
        quantity: 1,
        unitPrice: '100.00',
        modifiersUnitTotal: '0',
        discountType: 'none' as const,
        discountValue: '0',
        taxRatePercent: '5.00',
        taxInclusive: false
      }
    ];

    const productWise = calculateBillTotals({
      gstPricingMode: 'product_wise',
      lines: mixedLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: false,
      serviceChargePercent: '0',
      enableRoundOff: false
    });
    // Item 1 inclusive: 100 + 5 = 105; Item 2 exclusive: 100 + 5 = 105 => 210.00
    expect(productWise.taxableAmount).toBe('200.00');
    expect(productWise.taxAmount).toBe('10.00');
    expect(productWise.grandTotal).toBe('210.00');

    const forceIncluded = calculateBillTotals({
      gstPricingMode: 'included',
      lines: mixedLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: false,
      serviceChargePercent: '0',
      enableRoundOff: false
    });
    expect(forceIncluded.grandTotal).toBe('205.00'); // 105 + 100

    const forceExcluded = calculateBillTotals({
      gstPricingMode: 'excluded',
      lines: mixedLines,
      billDiscountType: 'none',
      billDiscountValue: '0',
      taxMode: 'cgst_sgst',
      serviceChargeEnabled: false,
      serviceChargePercent: '0',
      enableRoundOff: false
    });
    // Item 1 becomes 105 + 5.25 = 110.25; Item 2 is 105.00 -> 215.25
    expect(forceExcluded.taxableAmount).toBe('205.00');
    expect(forceExcluded.taxAmount).toBe('10.25');
    expect(forceExcluded.grandTotal).toBe('215.25');
  });
});
