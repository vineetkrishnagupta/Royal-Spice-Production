import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POS_SETTINGS,
  normalizePosSettings,
  PosSettingsSchema
} from '../modules/restaurant/posSettings.js';

describe('POS & KDS Customization Settings Schema', () => {
  it('returns default configuration for null or invalid inputs', () => {
    expect(normalizePosSettings(null)).toEqual(DEFAULT_POS_SETTINGS);
    expect(normalizePosSettings(undefined)).toEqual(DEFAULT_POS_SETTINGS);
    expect(normalizePosSettings({ defaultOrderType: 'invalid_mode' })).toEqual(DEFAULT_POS_SETTINGS);
  });

  it('validates and normalizes valid POS setting updates', () => {
    const parsed = PosSettingsSchema.parse({
      defaultOrderType: 'takeaway',
      defaultLandingView: 'menu',
      itemClickBehavior: 'quick_add',
      defaultPaymentMethod: 'cash',
      menuGridDensity: 'comfortable',
      showItemImagesOnPos: true,
      showSkuOnTiles: true,
      showKeyboardHints: false,
      showQuickNotesBar: false,
      showTableElapsedTimer: false,
      confirmBeforeCancelOrder: false,
      autoPrintKot: false,
      autoPrintBill: true,
      defaultKdsView: 'board',
      kdsAutoRefreshSeconds: 5,
      kdsLateWarningMinutes: 20
    });

    expect(parsed.itemClickBehavior).toBe('quick_add');
    expect(parsed.defaultPaymentMethod).toBe('cash');
    expect(parsed.defaultKdsView).toBe('board');
    expect(parsed.kdsAutoRefreshSeconds).toBe(5);
    expect(parsed.kdsLateWarningMinutes).toBe(20);
  });
});
