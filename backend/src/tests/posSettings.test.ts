import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POS_SETTINGS,
  normalizePosSettings,
  PosSettingsSchema
} from '../modules/restaurant/posSettings.js';
import {
  computeBusinessDate,
  isCutoffInsideServiceWindow,
  isOvernightSchedule,
  suggestDayResetTime
} from '../utils/businessDay.js';

describe('POS & KDS Customization Settings Schema', () => {
  it('returns default configuration for null or invalid inputs', () => {
    expect(normalizePosSettings(null)).toEqual(DEFAULT_POS_SETTINGS);
    expect(normalizePosSettings(undefined)).toEqual(DEFAULT_POS_SETTINGS);
    expect(normalizePosSettings({ defaultOrderType: 'invalid_mode' })).toEqual(DEFAULT_POS_SETTINGS);
  });

  it('validates and normalizes valid POS setting updates including timing and start numbers', () => {
    const parsed = PosSettingsSchema.parse({
      defaultOrderType: 'takeaway',
      defaultLandingView: 'menu',
      itemClickBehavior: 'quick_add',
      defaultPaymentMethod: 'cash',
      menuGridDensity: 'comfortable',
      showItemImagesOnPos: true,
      showSkuOnTiles: true,
      showStationFilterOnPos: true,
      enableSplitPayments: true,
      showKeyboardHints: false,
      showQuickNotesBar: false,
      showTableElapsedTimer: false,
      confirmBeforeCancelOrder: false,
      autoPrintKot: false,
      autoPrintBill: true,
      defaultKdsView: 'board',
      kdsAutoRefreshSeconds: 5,
      kdsLateWarningMinutes: 20,
      openingTime: '18:00',
      closingTime: '03:00',
      dayResetTime: '04:00',
      orderDailyStartNumber: 101,
      orderRunningStartNumber: 500,
      kotDailyStartNumber: 11,
      kotRunningStartNumber: 1
    });

    expect(parsed.itemClickBehavior).toBe('quick_add');
    expect(parsed.showStationFilterOnPos).toBe(true);
    expect(DEFAULT_POS_SETTINGS.showStationFilterOnPos).toBe(false);
    expect(parsed.enableSplitPayments).toBe(true);
    expect(DEFAULT_POS_SETTINGS.enableSplitPayments).toBe(false);
    expect(parsed.defaultPaymentMethod).toBe('cash');
    expect(parsed.defaultKdsView).toBe('board');
    expect(parsed.kdsAutoRefreshSeconds).toBe(5);
    expect(parsed.kdsLateWarningMinutes).toBe(20);
    expect(parsed.openingTime).toBe('18:00');
    expect(parsed.closingTime).toBe('03:00');
    expect(parsed.dayResetTime).toBe('04:00');
    expect(parsed.orderDailyStartNumber).toBe(101);
    expect(parsed.orderRunningStartNumber).toBe(500);
    expect(parsed.kotDailyStartNumber).toBe(11);
    expect(parsed.kotRunningStartNumber).toBe(1);

    const legacy = normalizePosSettings({
      openingTime: '18:00',
      orderRunningStartNumber: 0,
      kotRunningStartNumber: 0
    });
    expect(legacy.openingTime).toBe('18:00');
    expect(legacy.orderRunningStartNumber).toBe(1);
    expect(legacy.kotRunningStartNumber).toBe(1);
  });

  it('handles Indian overnight restaurant hours (6:00 PM - 3:00 AM) business day transitions cleanly', () => {
    expect(isOvernightSchedule('18:00', '03:00')).toBe(true);
    expect(isOvernightSchedule('09:00', '23:30')).toBe(false);
    expect(suggestDayResetTime('18:00', '03:00')).toBe('04:00');
    expect(isCutoffInsideServiceWindow('02:00', '18:00', '03:00')).toBe(true);
    expect(isCutoffInsideServiceWindow('04:00', '18:00', '03:00')).toBe(false);

    // Opening at 6:30 PM IST on Dec 23 -> business date is Dec 23
    expect(computeBusinessDate(new Date('2026-12-23T18:30:00+05:30'), '04:00')).toBe('2026-12-23');
    // 11:59 PM IST on Dec 23 -> business date is Dec 23
    expect(computeBusinessDate(new Date('2026-12-23T23:59:00+05:30'), '04:00')).toBe('2026-12-23');
    // 12:30 AM IST on Dec 24 (after midnight, before 3 AM close & 4 AM reset) -> STILL Dec 23!
    expect(computeBusinessDate(new Date('2026-12-24T00:30:00+05:30'), '04:00')).toBe('2026-12-23');
    // 02:55 AM IST on Dec 24 -> STILL Dec 23!
    expect(computeBusinessDate(new Date('2026-12-24T02:55:00+05:30'), '04:00')).toBe('2026-12-23');
    // 03:59 AM IST on Dec 24 -> STILL Dec 23!
    expect(computeBusinessDate(new Date('2026-12-24T03:59:00+05:30'), '04:00')).toBe('2026-12-23');
    // 04:00 AM IST on Dec 24 -> rolls over to Dec 24!
    expect(computeBusinessDate(new Date('2026-12-24T04:00:00+05:30'), '04:00')).toBe('2026-12-24');
    // Month/Year rollover before cutoff -> Dec 31 previous year
    expect(computeBusinessDate(new Date('2027-01-01T02:00:00+05:30'), '04:00')).toBe('2026-12-31');
  });
});
