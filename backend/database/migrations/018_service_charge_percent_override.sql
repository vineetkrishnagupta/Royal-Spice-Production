-- Allow per-order and per-draft custom Service Charge percentage override (0% to 50%)
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS service_charge_percent_override NUMERIC(5,2)
  CHECK (
    service_charge_percent_override IS NULL OR
    (service_charge_percent_override >= 0 AND service_charge_percent_override <= 50)
  );

ALTER TABLE pos_drafts
  ADD COLUMN IF NOT EXISTS service_charge_percent_override NUMERIC(5,2)
  CHECK (
    service_charge_percent_override IS NULL OR
    (service_charge_percent_override >= 0 AND service_charge_percent_override <= 50)
  );
