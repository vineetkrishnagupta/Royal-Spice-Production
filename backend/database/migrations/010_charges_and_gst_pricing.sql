-- Migration 010: Global & Per-Order Packaging/Delivery/Service Charges + 3-Mode GST Pricing (included / excluded / product_wise)

ALTER TABLE restaurant_settings
  ADD COLUMN IF NOT EXISTS gst_pricing_mode VARCHAR(20) NOT NULL DEFAULT 'product_wise'
    CHECK (gst_pricing_mode IN ('included', 'excluded', 'product_wise')),
  ADD COLUMN IF NOT EXISTS service_charge_dine_in_only BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS packaging_charge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS packaging_charge_type VARCHAR(15) NOT NULL DEFAULT 'flat'
    CHECK (packaging_charge_type IN ('flat', 'percent')),
  ADD COLUMN IF NOT EXISTS packaging_charge_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS packaging_charge_label VARCHAR(80) NOT NULL DEFAULT 'Packaging Charge',
  ADD COLUMN IF NOT EXISTS packaging_charge_apply_to VARCHAR(25) NOT NULL DEFAULT 'takeaway_delivery'
    CHECK (packaging_charge_apply_to IN ('takeaway_delivery', 'all')),
  ADD COLUMN IF NOT EXISTS delivery_charge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS delivery_charge_type VARCHAR(15) NOT NULL DEFAULT 'flat'
    CHECK (delivery_charge_type IN ('flat', 'percent')),
  ADD COLUMN IF NOT EXISTS delivery_charge_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_charge_label VARCHAR(80) NOT NULL DEFAULT 'Delivery Charge',
  ADD COLUMN IF NOT EXISTS delivery_charge_free_above NUMERIC(12,2);

-- Backfill gst_pricing_mode from legacy boolean default cleanly
UPDATE restaurant_settings
SET gst_pricing_mode = CASE
  WHEN tax_inclusive_default = TRUE THEN 'included'
  ELSE 'product_wise'
END
WHERE gst_pricing_mode = 'product_wise' AND tax_inclusive_default = TRUE;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS packaging_charge_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_charge_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS service_charge_override BOOLEAN,
  ADD COLUMN IF NOT EXISTS packaging_charge_override NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS delivery_charge_override NUMERIC(12,2);

ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS packaging_charge_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_charge_amount NUMERIC(12,2) NOT NULL DEFAULT 0;
