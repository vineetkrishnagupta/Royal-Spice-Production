import { z } from 'zod';

export interface PosSettingsConfig {
  defaultOrderType: 'dine_in' | 'takeaway' | 'delivery';
  defaultLandingView: 'tables' | 'menu';
  itemClickBehavior: 'modal' | 'quick_add';
  defaultPaymentMethod: 'upi' | 'cash' | 'card' | 'other';
  menuGridDensity: 'compact' | 'comfortable' | 'large';
  showItemImagesOnPos: boolean;
  showSkuOnTiles: boolean;
  showKeyboardHints: boolean;
  showQuickNotesBar: boolean;
  showTableElapsedTimer: boolean;
  confirmBeforeCancelOrder: boolean;
  autoPrintKot: boolean;
  autoPrintBill: boolean;
  defaultKdsView: 'grid' | 'board';
  kdsAutoRefreshSeconds: 5 | 10 | 15 | 30;
  kdsLateWarningMinutes: number;
}

export const DEFAULT_POS_SETTINGS: PosSettingsConfig = {
  defaultOrderType: 'dine_in',
  defaultLandingView: 'tables',
  itemClickBehavior: 'modal',
  defaultPaymentMethod: 'upi',
  menuGridDensity: 'compact',
  showItemImagesOnPos: false,
  showSkuOnTiles: false,
  showKeyboardHints: true,
  showQuickNotesBar: true,
  showTableElapsedTimer: true,
  confirmBeforeCancelOrder: true,
  autoPrintKot: true,
  autoPrintBill: true,
  defaultKdsView: 'grid',
  kdsAutoRefreshSeconds: 10,
  kdsLateWarningMinutes: 15
};

export const PosSettingsSchema = z.object({
  defaultOrderType: z.enum(['dine_in', 'takeaway', 'delivery']).default('dine_in'),
  defaultLandingView: z.enum(['tables', 'menu']).default('tables'),
  itemClickBehavior: z.enum(['modal', 'quick_add']).default('modal'),
  defaultPaymentMethod: z.enum(['upi', 'cash', 'card', 'other']).default('upi'),
  menuGridDensity: z.enum(['compact', 'comfortable', 'large']).default('compact'),
  showItemImagesOnPos: z.boolean().default(false),
  showSkuOnTiles: z.boolean().default(false),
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
  kdsLateWarningMinutes: z.coerce.number().int().min(5).max(120).default(15)
});

export function normalizePosSettings(raw: unknown): PosSettingsConfig {
  const parsed = PosSettingsSchema.safeParse(raw && typeof raw === 'object' ? raw : {});
  if (parsed.success) return parsed.data;
  return { ...DEFAULT_POS_SETTINGS };
}
