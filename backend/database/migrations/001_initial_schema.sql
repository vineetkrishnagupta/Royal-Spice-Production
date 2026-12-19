-- Migration 001: Initial Multi-Tenant Restaurant POS SaaS Schema
-- PostgreSQL / Supabase PostgreSQL compatible (NO Supabase Auth used)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Tenants
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(150) NOT NULL,
  display_name VARCHAR(150) NOT NULL,
  slug VARCHAR(80) NOT NULL UNIQUE,
  business_type VARCHAR(50) NOT NULL DEFAULT 'restaurant',
  status VARCHAR(30) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'inactive')),
  suspension_reason TEXT,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_step INT NOT NULL DEFAULT 1,
  owner_user_id UUID,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON tenants;
CREATE TRIGGER trg_tenants_updated_at BEFORE UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. Branches
CREATE TABLE IF NOT EXISTS branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(40) NOT NULL,
  address TEXT,
  city VARCHAR(100),
  state VARCHAR(100),
  pin_code VARCHAR(15),
  phone VARCHAR(25),
  email VARCHAR(150),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE INDEX IF NOT EXISTS idx_branches_tenant ON branches (tenant_id);
DROP TRIGGER IF EXISTS trg_branches_updated_at ON branches;
CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON branches FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3. App Users (Custom Auth; Super Admin has tenant_id IS NULL, restaurant users have tenant_id NOT NULL)
CREATE TABLE IF NOT EXISTS app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  user_scope VARCHAR(20) NOT NULL CHECK (user_scope IN ('super_admin', 'tenant_user')),
  username VARCHAR(80) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  mobile VARCHAR(25),
  email VARCHAR(150),
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_scope_tenant CHECK (
    (user_scope = 'super_admin' AND tenant_id IS NULL) OR
    (user_scope = 'tenant_user' AND tenant_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_super_admin_username ON app_users (LOWER(username)) WHERE tenant_id IS NULL AND archived_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_username ON app_users (tenant_id, LOWER(username)) WHERE tenant_id IS NOT NULL AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_app_users_tenant ON app_users (tenant_id);
DROP TRIGGER IF EXISTS trg_app_users_updated_at ON app_users;
CREATE TRIGGER trg_app_users_updated_at BEFORE UPDATE ON app_users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tenants_owner_user') THEN
    ALTER TABLE tenants
      ADD CONSTRAINT fk_tenants_owner_user
      FOREIGN KEY (owner_user_id) REFERENCES app_users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 4. Refresh Tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_token_id UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id);

-- 5. Password Reset Tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  created_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Roles
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  slug VARCHAR(60) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  max_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  max_discount_amount NUMERIC(12,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_system_roles_slug ON roles (LOWER(slug)) WHERE tenant_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_roles_slug ON roles (tenant_id, LOWER(slug)) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_roles_tenant ON roles (tenant_id);
DROP TRIGGER IF EXISTS trg_roles_updated_at ON roles;
CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON roles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. Permissions
CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(80) NOT NULL UNIQUE,
  module VARCHAR(50) NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Role Permissions
CREATE TABLE IF NOT EXISTS role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_id, permission_id)
);

-- 9. User Roles
CREATE TABLE IF NOT EXISTS user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_tenant_user ON user_roles (tenant_id, user_id);

-- 10. Platform Settings
CREATE TABLE IF NOT EXISTS platform_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(100) NOT NULL UNIQUE,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_platform_settings_updated_at ON platform_settings;
CREATE TRIGGER trg_platform_settings_updated_at BEFORE UPDATE ON platform_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 11. Subscription Plans
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  code VARCHAR(60) NOT NULL UNIQUE,
  description TEXT,
  price_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
  billing_cycle VARCHAR(20) NOT NULL CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly', 'custom')),
  duration_days INT NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  trial_days INT NOT NULL DEFAULT 0 CHECK (trial_days >= 0),
  user_limit INT NOT NULL DEFAULT 5 CHECK (user_limit > 0),
  branch_limit INT NOT NULL DEFAULT 1 CHECK (branch_limit > 0),
  table_limit INT NOT NULL DEFAULT 20 CHECK (table_limit > 0),
  monthly_order_limit INT NOT NULL DEFAULT 1000 CHECK (monthly_order_limit > 0),
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_default_trial BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_subscription_plans_updated_at ON subscription_plans;
CREATE TRIGGER trg_subscription_plans_updated_at BEFORE UPDATE ON subscription_plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 12. Tenant Subscriptions
CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status VARCHAR(30) NOT NULL CHECK (status IN ('trial', 'active', 'grace_period', 'expired', 'cancelled', 'suspended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  grace_ends_at TIMESTAMPTZ,
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_subscriptions_tenant ON tenant_subscriptions (tenant_id, created_at DESC);
DROP TRIGGER IF EXISTS trg_tenant_subscriptions_updated_at ON tenant_subscriptions;
CREATE TRIGGER trg_tenant_subscriptions_updated_at BEFORE UPDATE ON tenant_subscriptions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 13. Subscription Payments
CREATE TABLE IF NOT EXISTS subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  subscription_id UUID NOT NULL REFERENCES tenant_subscriptions(id) ON DELETE RESTRICT,
  plan_id UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  amount_inr NUMERIC(12,2) NOT NULL CHECK (amount_inr >= 0),
  payment_method VARCHAR(40) NOT NULL DEFAULT 'manual',
  reference_number VARCHAR(120),
  status VARCHAR(30) NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'failed', 'refunded')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_tenant ON subscription_payments (tenant_id, paid_at DESC);
DROP TRIGGER IF EXISTS trg_subscription_payments_updated_at ON subscription_payments;
CREATE TRIGGER trg_subscription_payments_updated_at BEFORE UPDATE ON subscription_payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 14. File Uploads
CREATE TABLE IF NOT EXISTS file_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE RESTRICT,
  uploaded_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  storage_provider VARCHAR(30) NOT NULL CHECK (storage_provider IN ('supabase', 'local')),
  storage_bucket VARCHAR(120),
  storage_path TEXT NOT NULL,
  public_url TEXT,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT NOT NULL,
  entity_type VARCHAR(40) NOT NULL CHECK (entity_type IN ('logo', 'menu_item', 'other')),
  entity_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_file_uploads_tenant ON file_uploads (tenant_id);
DROP TRIGGER IF EXISTS trg_file_uploads_updated_at ON file_uploads;
CREATE TRIGGER trg_file_uploads_updated_at BEFORE UPDATE ON file_uploads FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 15. Restaurant Settings
CREATE TABLE IF NOT EXISTS restaurant_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE RESTRICT,
  address TEXT,
  city VARCHAR(100),
  state VARCHAR(100),
  pin_code VARCHAR(15),
  phone VARCHAR(25),
  email VARCHAR(150),
  gstin VARCHAR(20),
  fssai_number VARCHAR(20),
  invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
  next_invoice_seq INT NOT NULL DEFAULT 1,
  kot_prefix VARCHAR(20) NOT NULL DEFAULT 'KOT',
  next_kot_seq INT NOT NULL DEFAULT 1,
  order_prefix VARCHAR(20) NOT NULL DEFAULT 'ORD',
  next_order_seq INT NOT NULL DEFAULT 1,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  date_format VARCHAR(30) NOT NULL DEFAULT 'DD/MM/YYYY',
  time_format VARCHAR(20) NOT NULL DEFAULT '12h',
  receipt_header TEXT,
  receipt_footer TEXT DEFAULT 'Thank you for dining with us!',
  gst_mode VARCHAR(20) NOT NULL DEFAULT 'cgst_sgst' CHECK (gst_mode IN ('cgst_sgst', 'igst')),
  tax_inclusive_default BOOLEAN NOT NULL DEFAULT FALSE,
  service_charge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  service_charge_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  service_charge_label VARCHAR(80) NOT NULL DEFAULT 'Service Charge',
  enable_round_off BOOLEAN NOT NULL DEFAULT TRUE,
  allow_partial_payments BOOLEAN NOT NULL DEFAULT TRUE,
  allow_split_payments BOOLEAN NOT NULL DEFAULT TRUE,
  print_paper_width VARCHAR(10) NOT NULL DEFAULT '80mm' CHECK (print_paper_width IN ('58mm', '80mm', 'A4')),
  show_logo_on_receipt BOOLEAN NOT NULL DEFAULT TRUE,
  show_reprint_watermark BOOLEAN NOT NULL DEFAULT TRUE,
  logo_file_id UUID REFERENCES file_uploads(id) ON DELETE SET NULL,
  logo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_restaurant_settings_updated_at ON restaurant_settings;
CREATE TRIGGER trg_restaurant_settings_updated_at BEFORE UPDATE ON restaurant_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 16. Tax Rates
CREATE TABLE IF NOT EXISTS tax_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name VARCHAR(100) NOT NULL,
  rate_percent NUMERIC(5,2) NOT NULL CHECK (rate_percent >= 0 AND rate_percent <= 100),
  cgst_percent NUMERIC(5,2) NOT NULL,
  sgst_percent NUMERIC(5,2) NOT NULL,
  igst_percent NUMERIC(5,2) NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tax_rates_tenant ON tax_rates (tenant_id);
DROP TRIGGER IF EXISTS trg_tax_rates_updated_at ON tax_rates;
CREATE TRIGGER trg_tax_rates_updated_at BEFORE UPDATE ON tax_rates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 17. Categories
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_tenant ON categories (tenant_id, sort_order);
DROP TRIGGER IF EXISTS trg_categories_updated_at ON categories;
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 18. Menu Items
CREATE TABLE IF NOT EXISTS menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES branches(id) ON DELETE SET NULL,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  sku VARCHAR(60),
  base_price NUMERIC(12,2) NOT NULL CHECK (base_price >= 0),
  tax_rate_id UUID REFERENCES tax_rates(id) ON DELETE SET NULL,
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  food_type VARCHAR(20) NOT NULL DEFAULT 'veg' CHECK (food_type IN ('veg', 'non_veg', 'egg')),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  image_file_id UUID REFERENCES file_uploads(id) ON DELETE SET NULL,
  image_url TEXT,
  kitchen_station VARCHAR(80) NOT NULL DEFAULT 'Main Kitchen',
  sort_order INT NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_menu_items_tenant_cat ON menu_items (tenant_id, category_id);
DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON menu_items;
CREATE TRIGGER trg_menu_items_updated_at BEFORE UPDATE ON menu_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 19. Item Variants
CREATE TABLE IF NOT EXISTS item_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  menu_item_id UUID NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  sku VARCHAR(60),
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_item_variants_item ON item_variants (tenant_id, menu_item_id);
DROP TRIGGER IF EXISTS trg_item_variants_updated_at ON item_variants;
CREATE TRIGGER trg_item_variants_updated_at BEFORE UPDATE ON item_variants FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 20. Modifiers
CREATE TABLE IF NOT EXISTS modifiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name VARCHAR(100) NOT NULL,
  selection_type VARCHAR(20) NOT NULL DEFAULT 'multiple' CHECK (selection_type IN ('single', 'multiple')),
  is_required BOOLEAN NOT NULL DEFAULT FALSE,
  min_select INT NOT NULL DEFAULT 0,
  max_select INT NOT NULL DEFAULT 5,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_modifiers_tenant ON modifiers (tenant_id);
DROP TRIGGER IF EXISTS trg_modifiers_updated_at ON modifiers;
CREATE TRIGGER trg_modifiers_updated_at BEFORE UPDATE ON modifiers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 21. Menu Item Modifiers Join
CREATE TABLE IF NOT EXISTS menu_item_modifiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  menu_item_id UUID NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  modifier_id UUID NOT NULL REFERENCES modifiers(id) ON DELETE CASCADE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (menu_item_id, modifier_id)
);

CREATE INDEX IF NOT EXISTS idx_menu_item_modifiers_item ON menu_item_modifiers (tenant_id, menu_item_id);

-- 22. Modifier Options
CREATE TABLE IF NOT EXISTS modifier_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  modifier_id UUID NOT NULL REFERENCES modifiers(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  price_delta NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (price_delta >= 0),
  food_type VARCHAR(20) NOT NULL DEFAULT 'veg' CHECK (food_type IN ('veg', 'non_veg', 'egg')),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_modifier_options_mod ON modifier_options (tenant_id, modifier_id);
DROP TRIGGER IF EXISTS trg_modifier_options_updated_at ON modifier_options;
CREATE TRIGGER trg_modifier_options_updated_at BEFORE UPDATE ON modifier_options FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 23. Dining Tables
CREATE TABLE IF NOT EXISTS dining_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  floor_section VARCHAR(80) NOT NULL DEFAULT 'Main Hall',
  table_number VARCHAR(30) NOT NULL,
  display_name VARCHAR(80),
  capacity INT NOT NULL DEFAULT 4 CHECK (capacity > 0),
  status VARCHAR(25) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved', 'cleaning')),
  active_order_id UUID,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_dining_table_number ON dining_tables (tenant_id, branch_id, LOWER(table_number)) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_dining_tables_tenant ON dining_tables (tenant_id, branch_id);
DROP TRIGGER IF EXISTS trg_dining_tables_updated_at ON dining_tables;
CREATE TRIGGER trg_dining_tables_updated_at BEFORE UPDATE ON dining_tables FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 24. Orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  order_number VARCHAR(50) NOT NULL,
  order_type VARCHAR(20) NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
  status VARCHAR(25) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'placed', 'preparing', 'ready', 'served', 'billed', 'partially_paid', 'paid', 'cancelled')),
  table_id UUID REFERENCES dining_tables(id) ON DELETE SET NULL,
  customer_name VARCHAR(120),
  customer_phone VARCHAR(25),
  customer_gstin VARCHAR(20),
  delivery_address TEXT,
  guest_count INT NOT NULL DEFAULT 1 CHECK (guest_count > 0),
  order_notes TEXT,
  discount_type VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'fixed')),
  discount_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_reason TEXT,
  tax_mode VARCHAR(20) NOT NULL DEFAULT 'cgst_sgst' CHECK (tax_mode IN ('cgst_sgst', 'igst')),
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  item_discount_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  bill_discount_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  service_charge_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(12,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  due_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  cancelled_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  cancellation_reason TEXT,
  billed_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, order_number)
);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_status ON orders (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_tenant_table ON orders (tenant_id, table_id);
DROP TRIGGER IF EXISTS trg_orders_updated_at ON orders;
CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_dining_tables_active_order') THEN
    ALTER TABLE dining_tables
      ADD CONSTRAINT fk_dining_tables_active_order
      FOREIGN KEY (active_order_id) REFERENCES orders(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 25. Order Items
CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  menu_item_id UUID NOT NULL REFERENCES menu_items(id) ON DELETE RESTRICT,
  variant_id UUID REFERENCES item_variants(id) ON DELETE SET NULL,
  item_name_snapshot VARCHAR(150) NOT NULL,
  variant_name_snapshot VARCHAR(80),
  sku_snapshot VARCHAR(60),
  food_type_snapshot VARCHAR(20) NOT NULL DEFAULT 'veg',
  kitchen_station_snapshot VARCHAR(80) NOT NULL DEFAULT 'Main Kitchen',
  quantity INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL,
  modifiers_unit_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_type VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'fixed')),
  discount_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  taxable_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  item_notes TEXT,
  kot_sent_qty INT NOT NULL DEFAULT 0,
  prep_status VARCHAR(25) NOT NULL DEFAULT 'pending' CHECK (prep_status IN ('pending', 'sent', 'preparing', 'ready', 'served', 'cancelled')),
  created_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (tenant_id, order_id);
DROP TRIGGER IF EXISTS trg_order_items_updated_at ON order_items;
CREATE TRIGGER trg_order_items_updated_at BEFORE UPDATE ON order_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 26. Order Item Modifiers
CREATE TABLE IF NOT EXISTS order_item_modifiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  modifier_id UUID REFERENCES modifiers(id) ON DELETE SET NULL,
  modifier_option_id UUID REFERENCES modifier_options(id) ON DELETE SET NULL,
  modifier_name_snapshot VARCHAR(100) NOT NULL,
  option_name_snapshot VARCHAR(100) NOT NULL,
  price_delta NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_item_modifiers_item ON order_item_modifiers (tenant_id, order_item_id);

-- 27. Printers
CREATE TABLE IF NOT EXISTS printers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  name VARCHAR(100) NOT NULL,
  printer_type VARCHAR(20) NOT NULL CHECK (printer_type IN ('receipt', 'kot', 'token')),
  station_name VARCHAR(80),
  paper_width VARCHAR(10) NOT NULL DEFAULT '80mm' CHECK (paper_width IN ('58mm', '80mm', 'A4')),
  connection_type VARCHAR(40) NOT NULL DEFAULT 'browser_print',
  notes TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_printers_tenant ON printers (tenant_id, branch_id);
DROP TRIGGER IF EXISTS trg_printers_updated_at ON printers;
CREATE TRIGGER trg_printers_updated_at BEFORE UPDATE ON printers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 28. KOT Tickets
CREATE TABLE IF NOT EXISTS kot_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  kot_number VARCHAR(50) NOT NULL,
  station_name VARCHAR(80) NOT NULL DEFAULT 'Main Kitchen',
  printer_id UUID REFERENCES printers(id) ON DELETE SET NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  print_count INT NOT NULL DEFAULT 1,
  notes TEXT,
  created_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, kot_number)
);

CREATE INDEX IF NOT EXISTS idx_kot_tickets_tenant_status ON kot_tickets (tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_kot_tickets_order ON kot_tickets (tenant_id, order_id);
DROP TRIGGER IF EXISTS trg_kot_tickets_updated_at ON kot_tickets;
CREATE TRIGGER trg_kot_tickets_updated_at BEFORE UPDATE ON kot_tickets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 29. KOT Items
CREATE TABLE IF NOT EXISTS kot_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  kot_ticket_id UUID NOT NULL REFERENCES kot_tickets(id) ON DELETE RESTRICT,
  order_item_id UUID NOT NULL REFERENCES order_items(id) ON DELETE RESTRICT,
  item_name_snapshot VARCHAR(150) NOT NULL,
  variant_name_snapshot VARCHAR(80),
  modifiers_summary TEXT,
  quantity INT NOT NULL CHECK (quantity > 0),
  item_notes TEXT,
  status VARCHAR(25) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'preparing', 'ready', 'cancelled')),
  updated_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kot_items_ticket ON kot_items (tenant_id, kot_ticket_id);
DROP TRIGGER IF EXISTS trg_kot_items_updated_at ON kot_items;
CREATE TRIGGER trg_kot_items_updated_at BEFORE UPDATE ON kot_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 30. Invoices
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(50) NOT NULL,
  idempotency_key VARCHAR(120),
  status VARCHAR(25) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'partially_paid', 'paid', 'void', 'refunded')),
  customer_name VARCHAR(120),
  customer_phone VARCHAR(25),
  customer_gstin VARCHAR(20),
  order_type VARCHAR(20) NOT NULL,
  table_number_snapshot VARCHAR(30),
  cashier_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  cashier_name_snapshot VARCHAR(150),
  restaurant_snapshot JSONB NOT NULL,
  tax_mode VARCHAR(20) NOT NULL CHECK (tax_mode IN ('cgst_sgst', 'igst')),
  subtotal NUMERIC(12,2) NOT NULL,
  item_discount_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  bill_discount_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_amount NUMERIC(12,2) NOT NULL,
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  service_charge_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(12,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12,2) NOT NULL,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  due_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  reprint_count INT NOT NULL DEFAULT 0,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  voided_at TIMESTAMPTZ,
  voided_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  void_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, invoice_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_tenant_idempotency ON invoices (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_tenant_issued ON invoices (tenant_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_order ON invoices (tenant_id, order_id);
DROP TRIGGER IF EXISTS trg_invoices_updated_at ON invoices;
CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 31. Invoice Items
CREATE TABLE IF NOT EXISTS invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  order_item_id UUID REFERENCES order_items(id) ON DELETE RESTRICT,
  item_name_snapshot VARCHAR(150) NOT NULL,
  variant_name_snapshot VARCHAR(80),
  modifiers_summary TEXT,
  quantity INT NOT NULL,
  unit_price NUMERIC(12,2) NOT NULL,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE,
  taxable_amount NUMERIC(12,2) NOT NULL,
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items (tenant_id, invoice_id);

-- 32. Payments
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(120),
  payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'other')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  reference_number VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'reversed')),
  notes TEXT,
  received_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_tenant_idempotency ON payments (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_tenant_paid ON payments (tenant_id, paid_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments (tenant_id, invoice_id);
DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 33. Refunds
CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  payment_id UUID REFERENCES payments(id) ON DELETE RESTRICT,
  idempotency_key VARCHAR(120),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  refund_method VARCHAR(20) NOT NULL CHECK (refund_method IN ('cash', 'upi', 'card', 'other')),
  reason TEXT NOT NULL,
  reference_number VARCHAR(120),
  processed_by_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  refunded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_refunds_tenant_idempotency ON refunds (tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_refunds_tenant ON refunds (tenant_id, refunded_at DESC);

-- 34. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
  actor_username VARCHAR(80),
  actor_scope VARCHAR(20),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id UUID,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON audit_logs (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
