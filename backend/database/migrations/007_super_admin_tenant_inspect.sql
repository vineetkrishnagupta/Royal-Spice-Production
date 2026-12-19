-- Migration 007: Allow Super Admin read-only RLS SELECT access across tenant operational tables
-- Tenant mutations remain strictly isolated to app_current_tenant_id() OR app_is_rls_bypass().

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
    'file_uploads',
    'customers'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_read_or_admin_policy ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_write_policy ON %I', tbl);

    EXECUTE format(
      'CREATE POLICY tenant_read_or_admin_policy ON %I
       FOR SELECT
       USING (tenant_id = app_current_tenant_id() OR app_is_super_admin() OR app_is_rls_bypass())',
      tbl
    );

    EXECUTE format(
      'CREATE POLICY tenant_write_policy ON %I
       FOR ALL
       USING (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())
       WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())',
      tbl
    );
  END LOOP;
END $$;
