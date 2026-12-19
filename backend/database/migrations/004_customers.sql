-- Migration 004: Customer Directory (CRM), Order Customer Link, RLS & Permissions

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  email VARCHAR(160),
  gstin VARCHAR(20),
  address TEXT,
  tags VARCHAR(200),
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_tenant_phone
  ON customers (tenant_id, LOWER(TRIM(phone)))
  WHERE archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_customers_tenant
  ON customers (tenant_id, archived_at, created_at DESC);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_customer
  ON orders (tenant_id, customer_id)
  WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_cust_phone
  ON orders (tenant_id, customer_phone)
  WHERE customer_phone IS NOT NULL;

-- Fail-closed PostgreSQL RLS for customers
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON customers;
CREATE POLICY tenant_isolation_policy ON customers
  USING (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_rls_bypass());

-- Permissions for Customer Management
INSERT INTO permissions (code, module, name, description) VALUES
  ('customers:view', 'customers', 'View Customers', 'View customer directory, profiles, and order history'),
  ('customers:manage', 'customers', 'Manage Customers', 'Create, edit, import CSV, and archive customer profiles')
ON CONFLICT (code) DO NOTHING;

-- Assign to both system template roles (tenant_id IS NULL) and existing restaurant roles
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('customers:view', 'customers:manage')
WHERE r.slug IN ('owner', 'manager', 'cashier')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'customers:view'
WHERE r.slug = 'captain'
ON CONFLICT DO NOTHING;
