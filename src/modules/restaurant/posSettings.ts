import { z } from 'zod';
import { TIME_HHMM_RE } from '../../utils/businessDay.js';

export interface PosSettingsConfig {
  defaultOrderType: 'dine_in' | 'takeaway' | 'delivery';
  defaultLandingView: 'tables' | 'menu';
  itemClickBehavior: 'modal' | 'quick_add';
  defaultPaymentMethod: 'upi' | 'cash' | 'card' | 'other';
  menuGridDensity: 'compact' | 'comfortable' | 'large';
  showItemImagesOnPos: boolean;
  showSkuOnTiles: boolean;
  showStationFilterOnPos: boolean;
  enableSplitPayments: boolean;
  showKeyboardHints: boolean;
  showQuickNotesBar: boolean;
  showTableElapsedTimer: boolean;
  confirmBeforeCancelOrder: boolean;
  autoPrintKot: boolean;
  autoPrintBill: boolean;
  defaultKdsView: 'grid' | 'board';
  kdsAutoRefreshSeconds: 5 | 10 | 15 | 30;
  kdsLateWarningMinutes: number;
  openingTime: string;
  closingTime: string;
  dayResetTime: string;
  orderDailyStartNumber: number;
  orderRunningStartNumber: number;
  kotDailyStartNumber: number;
  kotRunningStartNumber: number;
}

export const DEFAULT_POS_SETTINGS: PosSettingsConfig = {
  defaultOrderType: 'dine_in',
  defaultLandingView: 'tables',
  itemClickBehavior: 'modal',
  defaultPaymentMethod: 'upi',
  menuGridDensity: 'compact',
  showItemImagesOnPos: false,
  showSkuOnTiles: false,
  showStationFilterOnPos: false,
  enableSplitPayments: false,
  showKeyboardHints: true,
  showQuickNotesBar: true,
  showTableElapsedTimer: true,
  confirmBeforeCancelOrder: true,
  autoPrintKot: true,
  autoPrintBill: true,
  defaultKdsView: 'grid',
  kdsAutoRefreshSeconds: 10,
  kdsLateWarningMinutes: 15,
  openingTime: '09:00',
  closingTime: '23:30',
  dayResetTime: '04:00',
  orderDailyStartNumber: 1,
  orderRunningStartNumber: 1,
  kotDailyStartNumber: 1,
  kotRunningStartNumber: 1
};

export const PosSettingsSchema = z.object({
  defaultOrderType: z.enum(['dine_in', 'takeaway', 'delivery']).default('dine_in'),
  defaultLandingView: z.enum(['tables', 'menu']).default('tables'),
  itemClickBehavior: z.enum(['modal', 'quick_add']).default('modal'),
  defaultPaymentMethod: z.enum(['upi', 'cash', 'card', 'other']).default('upi'),
  menuGridDensity: z.enum(['compact', 'comfortable', 'large']).default('compact'),
  showItemImagesOnPos: z.boolean().default(false),
  showSkuOnTiles: z.boolean().default(false),
  showStationFilterOnPos: z.boolean().default(false),
  enableSplitPayments: z.boolean().default(false),
  showKeyboardHints: z.boolean().default(true),
  showQuickNotesBar: z.boolean().default(true),
  showTableElapsedTimer: z.boolean().default(true),
  confirmBeforeCancelOrder: z.boolean().default(true),
  autoPrintKot: z.boolean().default(true),
  autoPrintBill: z.boolean().default(true),
  defaultKdsView: z.enum(['grid', 'board']).default('grid'),
  kdsAutoRefreshSeconds: z
    .union([z.literal(5), z.literal(10), z.literal(15), z.literal(30)])
    .default(10),
  kdsLateWarningMinutes: z.coerce.number().int().min(5).max(120).default(15),
  openingTime: z.string().trim().regex(TIME_HHMM_RE, 'Use HH:MM (24h) format').default('09:00'),
  closingTime: z.string().trim().regex(TIME_HHMM_RE, 'Use HH:MM (24h) format').default('23:30'),
  dayResetTime: z.string().trim().regex(TIME_HHMM_RE, 'Use HH:MM (24h) format').default('04:00'),
  orderDailyStartNumber: z.coerce.number().int().min(1).max(999999).default(1),
  orderRunningStartNumber: z.coerce.number().int().min(1).max(9999999).default(1),
  kotDailyStartNumber: z.coerce.number().int().min(1).max(999999).default(1),
  kotRunningStartNumber: z.coerce.number().int().min(1).max(9999999).default(1)
});

export function normalizePosSettings(raw: unknown): PosSettingsConfig {
  const input = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {};
  if (input.orderRunningStartNumber !== undefined && Number(input.orderRunningStartNumber) < 1) {
    input.orderRunningStartNumber = 1;
  }
  if (input.kotRunningStartNumber !== undefined && Number(input.kotRunningStartNumber) < 1) {
    input.kotRunningStartNumber = 1;
  }
  const parsed = PosSettingsSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  return { ...DEFAULT_POS_SETTINGS };
}
