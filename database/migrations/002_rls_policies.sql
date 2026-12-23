-- Migration 002: Fail-closed PostgreSQL Row Level Security (RLS) Policies
-- Provides database-layer tenant isolation in addition to Express middleware & query scoping.
-- Uses session GUCs set via SET LOCAL inside scoped transactions:
--   app.current_tenant_id (UUID string)
--   app.user_scope ('super_admin' | 'tenant_user')
--   app.rls_bypass ('true' ONLY during auth lookups, registration, or CLI seeding)

CREATE OR REPLACE FUNCTION app_current_tenant_id()
RETURNS UUID AS $$
BEGIN
  RETURN NULLIF(current_setting('app.current_tenant_id', true), '')::UUID;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_is_super_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN current_setting('app.user_scope', true) = 'super_admin';
END;
$$ LANGUAGE plpgsql STABLE;

CREATE OR REPLACE FUNCTION app_is_rls_bypass()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN current_setting('app.rls_bypass', true) = 'true';
END;
$$ LANGUAGE plpgsql STABLE;

-- Strictly tenant-isolated operational & financial tables
-- Notice: Super Admin CANNOT read or mutate restaurant transactional records by default!
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'categories',
    'menu_items',
    'item_variants',
    'modifiers',
    'menu_item_modifiers',
    'modifier_options',
    'dining_tables',
    'printers',
    'orders',
    'order_items',
    'order_item_modifiers',
    'kot_tickets',
    'kot_items',
    'invoices',
    'invoice_items',
    'payments',
    'refunds',
    'file_uploads'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
       USING (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())
       WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())',
      tbl
    );
  END LOOP;
END $$;

-- Tables accessible to their own tenant OR to Super Admin for platform administration (non-transactional)
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenants_isolation_policy ON tenants;
CREATE POLICY tenants_isolation_policy ON tenants
  USING (id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
  WITH CHECK (id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass());

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'branches',
    'restaurant_settings',
    'tax_rates',
    'user_roles',
    'tenant_subscriptions',
    'subscription_payments'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_or_admin_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_or_admin_policy ON %I
       USING (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
       WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())',
      tbl
    );
  END LOOP;
END $$;

-- Users & Roles (nullable tenant_id for Super Admin / system roles)
ALTER TABLE app_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_users_policy ON app_users;
CREATE POLICY app_users_policy ON app_users
  USING (
    tenant_id = app_current_tenant_id()
    OR app_is_super_admin()
    OR app_is_rls_bypass()
  )
  WITH CHECK (
    tenant_id = app_current_tenant_id()
    OR app_is_super_admin()
    OR app_is_rls_bypass()
  );

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS roles_policy ON roles;
CREATE POLICY roles_policy ON roles
  USING (
    tenant_id IS NULL
    OR tenant_id = app_current_tenant_id()
    OR app_is_super_admin()
    OR app_is_rls_bypass()
  )
  WITH CHECK (
    tenant_id = app_current_tenant_id()
    OR app_is_super_admin()
    OR app_is_rls_bypass()
  );

ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS role_permissions_policy ON role_permissions;
CREATE POLICY role_permissions_policy ON role_permissions
  USING (
    EXISTS (
      SELECT 1 FROM roles r
      WHERE r.id = role_permissions.role_id
      AND (r.tenant_id IS NULL OR r.tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM roles r
      WHERE r.id = role_permissions.role_id
      AND (r.tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
    )
  );

ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS refresh_tokens_policy ON refresh_tokens;
CREATE POLICY refresh_tokens_policy ON refresh_tokens
  USING (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass());

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS password_reset_tokens_policy ON password_reset_tokens;
CREATE POLICY password_reset_tokens_policy ON password_reset_tokens
  USING (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass());

-- Audit logs: tenants read only their own; super admin reads all
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_policy ON audit_logs;
CREATE POLICY audit_logs_policy ON audit_logs
  USING (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass() OR tenant_id IS NULL);

-- Shared platform tables
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_plans_read_policy ON subscription_plans;
CREATE POLICY subscription_plans_read_policy ON subscription_plans
  FOR SELECT USING (true);
DROP POLICY IF EXISTS subscription_plans_write_policy ON subscription_plans;
CREATE POLICY subscription_plans_write_policy ON subscription_plans
  FOR ALL USING (app_is_super_admin() OR app_is_rls_bypass())
  WITH CHECK (app_is_super_admin() OR app_is_rls_bypass());

ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_settings_policy ON platform_settings;
CREATE POLICY platform_settings_policy ON platform_settings
  USING (app_is_super_admin() OR app_is_rls_bypass())
  WITH CHECK (app_is_super_admin() OR app_is_rls_bypass());
