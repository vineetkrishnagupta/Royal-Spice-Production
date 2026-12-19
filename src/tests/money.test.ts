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
});
