export interface PublicPlan {
  id: string;
  name: string;
  code: string;
  description: string | null;
  priceInr: number;
  billingCycle: string;
  durationDays: number;
  trialDays: number;
  limits: {
    users: number;
    branches: number;
    tables: number;
    monthlyOrders: number;
  };
  isDefaultTrial: boolean;
}

export interface PublicConfig {
  app: {
    name: string;
    defaultCurrency: string;
    defaultTimeZone: string;
    defaultLocale: string;
    supportEmail?: string;
  };
  features: {
    enableDelivery: boolean;
    enableTableManagement: boolean;
    enableSubscriptions: boolean;
    enableCsvExport: boolean;
    requireEmailOnRegistration: boolean;
    enableSplitPayments: boolean;
    enablePartialPayments: boolean;
  };
  printing: {
    defaultPaperWidth: '58mm' | '80mm' | 'A4';
    supportedPaperWidths: Array<'58mm' | '80mm' | 'A4'>;
    showLogo: boolean;
    showReprintWatermark: boolean;
  };
  gst: {
    defaultRates: number[];
    defaultTaxRate: number;
    allowRestaurantOverrides: boolean;
    defaultTaxMode: 'cgst_sgst' | 'igst';
  };
  auth: {
    minPasswordLength: number;
  };
  uploads: {
    maxLogoSizeMb: number;
    maxImageSizeMb: number;
    allowedMimeTypes: string[];
  };
  plans: PublicPlan[];
  registration: {
    requireEmail?: boolean;
    allowSelfRegistration?: boolean;
  };
  branding: {
    name?: string;
    supportEmail?: string;
    supportPhone?: string;
  };
}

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

export interface TenantSequencePreview {
  businessDate: string;
  openingTime: string;
  closingTime: string;
  dayResetTime: string;
  nextOrderNumber: string;
  nextOrderDailyNumber: number;
  nextOrderSerial: number;
  nextKotNumber: string;
  nextKotDailyNumber: number;
  nextKotSerial: number;
  nextInvoiceNumber: string;
}

export interface BillingSettingsConfig {
  gstPricingMode: 'included' | 'excluded' | 'product_wise';
  serviceChargeEnabled: boolean;
  serviceChargePercent: number;
  serviceChargeLabel: string;
  serviceChargeDineInOnly: boolean;
  packagingChargeEnabled: boolean;
  packagingChargeType: 'flat' | 'percent';
  packagingChargeValue: number;
  packagingChargeLabel: string;
  packagingChargeApplyTo: 'takeaway_delivery' | 'all';
  deliveryChargeEnabled: boolean;
  deliveryChargeType: 'flat' | 'percent';
  deliveryChargeValue: number;
  deliveryChargeLabel: string;
  deliveryChargeFreeAbove: number | null;
  enableRoundOff: boolean;
  allowPartialPayments?: boolean;
  allowSplitPayments?: boolean;
  upiId?: string | null;
  upiPayeeName?: string | null;
  showUpiQrOnBill?: boolean;
}

export interface SessionData {
  userId: string;
  username: string;
  fullName: string;
  mobile?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  designation?: string | null;
  scope: 'super_admin' | 'tenant_user';
  tenantId: string | null;
  branchId: string | null;
  branchName?: string | null;
  mustChangePassword: boolean;
  tenant: {
    id: string;
    name: string;
    displayName: string;
    slug: string;
    status: string;
    onboardingCompleted: boolean;
    onboardingStep: number;
    address?: string | null;
    theme?: {
      mode: 'light' | 'dark' | 'system';
      accent: string;
      sidebar: 'dark' | 'light' | 'brand';
    };
    posSettings?: PosSettingsConfig;
    billingSettings?: BillingSettingsConfig;
  } | null;
  subscription: {
    status: string;
    planName: string;
    planCode: string;
    expiresAt: string;
    graceEndsAt: string | null;
    isOperationalAllowed: boolean;
    limits: {
      users: number;
      branches: number;
      tables: number;
      monthlyOrders: number;
    };
  } | null;
  roles: Array<{ id: string; slug: string; name: string }>;
  permissions: string[];
  maxDiscountPercent: number;
  maxDiscountAmount: number | null;
}
