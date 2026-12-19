-- Migration 005: Hold Payment & Deferred / Partial Balance Tracking

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS is_payment_held BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS payment_hold_note VARCHAR(250),
  ADD COLUMN IF NOT EXISTS payment_held_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_held_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_payment_hold
  ON orders (tenant_id, is_payment_held, status)
  WHERE is_payment_held = TRUE;
