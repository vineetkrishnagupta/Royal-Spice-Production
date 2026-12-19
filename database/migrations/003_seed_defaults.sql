-- Migration 003: Seed system permissions, default role templates, platform settings, and baseline subscription plans

-- Permissions catalog
INSERT INTO permissions (code, module, name, description) VALUES
  ('dashboard:view', 'dashboard', 'View Dashboard', 'View restaurant KPIs and summary dashboard'),
  ('pos:view', 'pos', 'Access POS', 'Open POS terminal screen and view active orders'),
  ('pos:create_order', 'pos', 'Create Orders', 'Create dine-in, takeaway, and delivery orders'),
  ('pos:update_order', 'pos', 'Modify Orders', 'Add/remove items, notes, and update order statuses'),
  ('pos:apply_discount', 'pos', 'Apply Discounts', 'Apply item-level or bill-level discounts within role limits'),
  ('pos:cancel_order', 'pos', 'Cancel Orders', 'Cancel active unpaid orders with reason'),
  ('pos:transfer_merge_table', 'pos', 'Transfer/Merge Tables', 'Move orders across tables or merge tables'),
  ('kot:view', 'kot', 'View KOT & Kitchen Display', 'View kitchen tickets and kitchen display screen'),
  ('kot:send', 'kot', 'Send KOT', 'Send new or incremental items to kitchen'),
  ('kot:update_status', 'kot', 'Update Kitchen Prep Status', 'Mark KOT items as preparing or ready'),
  ('kot:reprint', 'kot', 'Reprint KOT', 'Reprint kitchen order tickets with audit tracking'),
  ('billing:view', 'billing', 'View Bills & Invoices', 'View invoices and payment history'),
  ('billing:generate_invoice', 'billing', 'Generate Invoices', 'Create tax invoices from orders'),
  ('billing:record_payment', 'billing', 'Record Payments', 'Record cash, UPI, card, or split payments'),
  ('billing:refund_void', 'billing', 'Refund / Void Invoices', 'Issue refunds or void invoices'),
  ('billing:reprint_invoice', 'billing', 'Reprint Invoices', 'Reprint customer invoices with duplicate mark'),
  ('menu:view', 'menu', 'View Menu', 'View categories, items, variants, and modifiers'),
  ('menu:manage', 'menu', 'Manage Menu', 'Create, edit, archive categories, items, variants, and modifiers'),
  ('tables:view', 'tables', 'View Tables', 'View floor sections, dining tables, and statuses'),
  ('tables:manage', 'tables', 'Manage Tables', 'Create, edit, and archive dining tables'),
  ('staff:view', 'staff', 'View Staff & Roles', 'View restaurant staff and role assignments'),
  ('staff:manage', 'staff', 'Manage Staff & Permissions', 'Create, edit, deactivate, reset staff, and configure role permissions'),
  ('reports:view', 'reports', 'View Reports', 'View daily sales, item, payment, and GST reports'),
  ('reports:export', 'reports', 'Export Reports', 'Export reports to CSV'),
  ('settings:view', 'settings', 'View Settings', 'View restaurant profile, GST, and printer settings'),
  ('settings:manage', 'settings', 'Manage Settings', 'Edit restaurant profile, logo, GST slabs, invoice & printer settings'),
  ('subscription:view', 'subscription', 'View Subscription', 'View SaaS subscription plan, usage limits, and payment history'),
  ('subscription:manage', 'subscription', 'Manage Subscription', 'Request plan changes or manage subscription billing'),
  ('audit:view', 'audit', 'View Audit Logs', 'View tenant audit trail')
ON CONFLICT (code) DO NOTHING;

-- System Role Templates (tenant_id IS NULL; cloned per restaurant upon registration)
INSERT INTO roles (tenant_id, name, slug, description, is_system, max_discount_percent, max_discount_amount) VALUES
  (NULL, 'Owner', 'owner', 'Full access to all restaurant operations, staff, settings, and billing', TRUE, 100.00, NULL),
  (NULL, 'Manager', 'manager', 'Manage daily operations, menu, tables, staff, reports, and refunds', TRUE, 50.00, NULL),
  (NULL, 'Cashier', 'cashier', 'Handle POS orders, billing, payments, KOT sending, and receipt reprints', TRUE, 15.00, 500.00),
  (NULL, 'Captain / Waiter', 'captain', 'Take dine-in/takeaway orders, transfer tables, and send KOT', TRUE, 5.00, 200.00),
  (NULL, 'Kitchen Staff', 'kitchen', 'View Kitchen Display Screen and update preparation statuses', TRUE, 0.00, 0.00)
ON CONFLICT DO NOTHING;

-- Assign permissions to system template roles
-- Owner: all permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.tenant_id IS NULL AND r.slug = 'owner'
ON CONFLICT DO NOTHING;

-- Manager: all except subscription:manage (or all operational + reports + staff + settings)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:view', 'pos:view', 'pos:create_order', 'pos:update_order', 'pos:apply_discount',
  'pos:cancel_order', 'pos:transfer_merge_table', 'kot:view', 'kot:send', 'kot:update_status', 'kot:reprint',
  'billing:view', 'billing:generate_invoice', 'billing:record_payment', 'billing:refund_void', 'billing:reprint_invoice',
  'menu:view', 'menu:manage', 'tables:view', 'tables:manage', 'staff:view', 'staff:manage',
  'reports:view', 'reports:export', 'settings:view', 'settings:manage', 'subscription:view', 'audit:view'
)
WHERE r.tenant_id IS NULL AND r.slug = 'manager'
ON CONFLICT DO NOTHING;

-- Cashier
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'dashboard:view', 'pos:view', 'pos:create_order', 'pos:update_order', 'pos:apply_discount',
  'kot:view', 'kot:send', 'kot:reprint', 'billing:view', 'billing:generate_invoice',
  'billing:record_payment', 'billing:reprint_invoice', 'menu:view', 'tables:view', 'reports:view'
)
WHERE r.tenant_id IS NULL AND r.slug = 'cashier'
ON CONFLICT DO NOTHING;

-- Captain / Waiter
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'pos:view', 'pos:create_order', 'pos:update_order', 'pos:apply_discount',
  'pos:transfer_merge_table', 'kot:view', 'kot:send', 'menu:view', 'tables:view'
)
WHERE r.tenant_id IS NULL AND r.slug = 'captain'
ON CONFLICT DO NOTHING;

-- Kitchen Staff
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code IN (
  'kot:view', 'kot:update_status', 'menu:view'
)
WHERE r.tenant_id IS NULL AND r.slug = 'kitchen'
ON CONFLICT DO NOTHING;

-- Platform Settings defaults
INSERT INTO platform_settings (key, value) VALUES
  ('grace_period_days', '{"days": 7}'::jsonb),
  ('registration', '{"requireEmail": false, "allowSelfRegistration": true}'::jsonb),
  ('platform_branding', '{"name": "VyaparBite Restaurant POS", "supportPhone": "+91-9800000000", "supportEmail": "support@example.com"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Default Subscription Plans
INSERT INTO subscription_plans (
  name, code, description, price_inr, billing_cycle, duration_days, trial_days,
  user_limit, branch_limit, table_limit, monthly_order_limit, features, is_active, is_default_trial, sort_order
) VALUES
  (
    'Free Trial', 'trial', '14-day full-featured trial for new Indian restaurants and cafes',
    0.00, 'monthly', 14, 14, 5, 1, 15, 500,
    '{"enableDelivery": true, "enableTableManagement": true, "enableCsvExport": true, "enableKds": true}'::jsonb,
    TRUE, TRUE, 1
  ),
  (
    'Basic', 'basic', 'Ideal for single-outlet cafes, QSRs, and takeaway counters',
    999.00, 'monthly', 30, 0, 10, 1, 30, 3000,
    '{"enableDelivery": true, "enableTableManagement": true, "enableCsvExport": true, "enableKds": true}'::jsonb,
    TRUE, FALSE, 2
  ),
  (
    'Pro', 'pro', 'Multi-branch restaurants with high order volume and advanced staff roles',
    2499.00, 'monthly', 30, 0, 35, 5, 120, 25000,
    '{"enableDelivery": true, "enableTableManagement": true, "enableCsvExport": true, "enableKds": true}'::jsonb,
    TRUE, FALSE, 3
  )
ON CONFLICT (code) DO NOTHING;
