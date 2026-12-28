import type { ChargeType, GstPricingMode } from '../../utils/money.js';

export interface BillingSettingsConfig {
  gstPricingMode: GstPricingMode;
  serviceChargeEnabled: boolean;
  serviceChargePercent: number;
  serviceChargeLabel: string;
  serviceChargeDineInOnly: boolean;
  packagingChargeEnabled: boolean;
  packagingChargeType: ChargeType;
  packagingChargeValue: number;
  packagingChargeLabel: string;
  packagingChargeApplyTo: 'takeaway_delivery' | 'all';
  deliveryChargeEnabled: boolean;
  deliveryChargeType: ChargeType;
  deliveryChargeValue: number;
  deliveryChargeLabel: string;
  deliveryChargeFreeAbove: number | null;
  enableRoundOff: boolean;
  allowPartialPayments: boolean;
  allowSplitPayments: boolean;
  upiId: string | null;
  upiPayeeName: string | null;
  showUpiQrOnBill: boolean;
}

export function normalizeBillingSettings(raw: Record<string, unknown> | null | undefined): BillingSettingsConfig {
  const r = raw || {};
  const gstPricingMode: GstPricingMode = 'product_wise';

  const freeAboveRaw = r.delivery_charge_free_above;
  const freeAbove =
    freeAboveRaw !== undefined && freeAboveRaw !== null && freeAboveRaw !== '' && Number.isFinite(Number(freeAboveRaw))
      ? Number(freeAboveRaw)
      : null;

  return {
    gstPricingMode,
    serviceChargeEnabled: Boolean(r.service_charge_enabled),
    serviceChargePercent: Number(r.service_charge_percent ?? 0) || 0,
    serviceChargeLabel: String(r.service_charge_label || 'Service Charge'),
    serviceChargeDineInOnly: Boolean(r.service_charge_dine_in_only),
    packagingChargeEnabled: Boolean(r.packaging_charge_enabled),
    packagingChargeType: r.packaging_charge_type === 'percent' ? 'percent' : 'flat',
    packagingChargeValue: Number(r.packaging_charge_value ?? 0) || 0,
    packagingChargeLabel: String(r.packaging_charge_label || 'Packaging Charge'),
    packagingChargeApplyTo: r.packaging_charge_apply_to === 'all' ? 'all' : 'takeaway_delivery',
    deliveryChargeEnabled: Boolean(r.delivery_charge_enabled),
    deliveryChargeType: r.delivery_charge_type === 'percent' ? 'percent' : 'flat',
    deliveryChargeValue: Number(r.delivery_charge_value ?? 0) || 0,
    deliveryChargeLabel: String(r.delivery_charge_label || 'Delivery Charge'),
    deliveryChargeFreeAbove: freeAbove,
    enableRoundOff: r.enable_round_off !== undefined ? Boolean(r.enable_round_off) : true,
    allowPartialPayments: r.allow_partial_payments !== undefined ? Boolean(r.allow_partial_payments) : true,
    allowSplitPayments: r.allow_split_payments !== undefined ? Boolean(r.allow_split_payments) : true,
    upiId: r.upi_id ? String(r.upi_id) : null,
    upiPayeeName: r.upi_payee_name ? String(r.upi_payee_name) : null,
    showUpiQrOnBill: Boolean(r.show_upi_qr_on_bill)
  };
}
