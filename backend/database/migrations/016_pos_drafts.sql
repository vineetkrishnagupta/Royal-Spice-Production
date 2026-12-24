-- Migration 016: Temporary POS Drafts Staging Table & Order Idempotency Keys
-- Drafts stay isolated in pos_drafts without allocating order_number, invoice_number,
-- serial sequences, or occupying tables until KOT / Checkout commits atomically.

CREATE TABLE IF NOT EXISTS pos_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  order_type VARCHAR(20) NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
  table_id UUID REFERENCES dining_tables(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name VARCHAR(120),
  customer_phone VARCHAR(25),
  customer_gstin VARCHAR(20),
  delivery_address TEXT,
  guest_count INT NOT NULL DEFAULT 1 CHECK (guest_count > 0),
  order_notes TEXT,
  tax_mode VARCHAR(20) NOT NULL DEFAULT 'cgst_sgst' CHECK (tax_mode IN ('cgst_sgst', 'igst')),
  discount_type VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'fixed')),
  discount_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_reason TEXT,
  service_charge_override BOOLEAN,
  packaging_charge_override NUMERIC(12,2),
  delivery_charge_override NUMERIC(12,2),
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  preview_json JSONB,
  created_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pos_drafts_tenant
  ON pos_drafts (tenant_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_drafts_dine_in_table
  ON pos_drafts (tenant_id, table_id)
  WHERE table_id IS NOT NULL AND order_type = 'dine_in';

DROP TRIGGER IF EXISTS trg_pos_drafts_updated_at ON pos_drafts;
CREATE TRIGGER trg_pos_drafts_updated_at
  BEFORE UPDATE ON pos_drafts
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE pos_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE pos_drafts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON pos_drafts;
CREATE POLICY tenant_isolation_policy ON pos_drafts
  USING (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_rls_bypass());

ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120);
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_tenant_idempotency
  ON orders (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
