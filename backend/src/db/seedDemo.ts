import path from 'node:path';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { withAuthBypassContext } from './pool.js';
import { provisionTenantDefaults } from '../modules/tenants/provisioning.service.js';

export async function seedDemoRestaurant(): Promise<{ created: boolean; slug: string }> {
  const demoSlug = 'spice-garden';

  return withAuthBypassContext(async (client) => {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = $1`,
      [demoSlug]
    );
    if (existing.rowCount && existing.rowCount > 0) {
      return { created: false, slug: demoSlug };
    }

    const ownerHash = await bcrypt.hash('Demo@12345', 12);
    const staffHash = await bcrypt.hash('Staff@12345', 12);

    const tenantRes = await client.query<{ id: string }>(
      `INSERT INTO tenants (
        name, display_name, slug, business_type, status, onboarding_completed, onboarding_step
      ) VALUES (
        'Spice Garden Hospitality Pvt Ltd', 'Spice Garden Kitchen', $1, 'restaurant', 'active', TRUE, 6
      ) RETURNING id`,
      [demoSlug]
    );
    const tenantId = tenantRes.rows[0].id;

    const ownerRes = await client.query<{ id: string }>(
      `INSERT INTO app_users (
        tenant_id, user_scope, username, full_name, mobile, email, password_hash, is_active
      ) VALUES ($1, 'tenant_user', 'owner', 'Rajesh Sharma', '9876543210', 'rajesh@spicegarden.example', $2, TRUE)
      RETURNING id`,
      [tenantId, ownerHash]
    );
    const ownerId = ownerRes.rows[0].id;

    await client.query(`UPDATE tenants SET owner_user_id = $1 WHERE id = $2`, [ownerId, tenantId]);

    const { defaultBranchId, rolesBySlug, defaultTaxRates } = await provisionTenantDefaults(client, {
      tenantId,
      ownerUserId: ownerId,
      city: 'Bengaluru',
      state: 'Karnataka',
      phone: '9876543210',
      email: 'rajesh@spicegarden.example'
    });

    await client.query(`UPDATE app_users SET branch_id = $1 WHERE id = $2`, [defaultBranchId, ownerId]);

    await client.query(
      `UPDATE restaurant_settings SET
        address = '42, 100 Feet Road, Indiranagar',
        city = 'Bengaluru',
        state = 'Karnataka',
        pin_code = '560038',
        phone = '080-41234567',
        email = 'billing@spicegarden.example',
        gstin = '29ABCDE1234F1Z5',
        fssai_number = '11223344556677',
        invoice_prefix = 'SG',
        kot_prefix = 'SGK',
        receipt_header = 'Welcome to Spice Garden Kitchen',
        receipt_footer = 'Thank you for dining with us! Visit again.'
      WHERE tenant_id = $1`,
      [tenantId]
    );

    // Seed Demo Staff
    const staffDefs = [
      { username: 'manager', fullName: 'Priya Nair', mobile: '9876543211', roleSlug: 'manager' },
      { username: 'cashier', fullName: 'Amit Verma', mobile: '9876543212', roleSlug: 'cashier' },
      { username: 'captain', fullName: 'Rohan Das', mobile: '9876543213', roleSlug: 'captain' },
      { username: 'kitchen', fullName: 'Vikram Singh', mobile: '9876543214', roleSlug: 'kitchen' }
    ];

    for (const s of staffDefs) {
      const uRes = await client.query<{ id: string }>(
        `INSERT INTO app_users (
          tenant_id, branch_id, user_scope, username, full_name, mobile, password_hash, is_active
        ) VALUES ($1, $2, 'tenant_user', $3, $4, $5, $6, TRUE) RETURNING id`,
        [tenantId, defaultBranchId, s.username, s.fullName, s.mobile, staffHash]
      );
      const roleId = rolesBySlug.get(s.roleSlug);
      if (roleId) {
        await client.query(
          `INSERT INTO user_roles (tenant_id, user_id, role_id, branch_id) VALUES ($1, $2, $3, $4)`,
          [tenantId, uRes.rows[0].id, roleId, defaultBranchId]
        );
      }
    }

    const gst5Id = defaultTaxRates.get(5) ?? null;
    const gst18Id = defaultTaxRates.get(18) ?? gst5Id;

    // Seed Categories
    const catDefs = [
      { name: 'Starters & Tandoor', desc: 'Crisp appetizers & clay oven specialties', order: 1 },
      { name: 'Main Course', desc: 'Rich curries and Indian gravies', order: 2 },
      { name: 'Breads & Rice', desc: 'Fresh naan, roti, and aromatic biryanis', order: 3 },
      { name: 'Beverages', desc: 'Refreshing lassi, masala chai & coolers', order: 4 },
      { name: 'Desserts', desc: 'Traditional Indian sweets', order: 5 }
    ];

    const catMap = new Map<string, string>();
    for (const c of catDefs) {
      const res = await client.query<{ id: string }>(
        `INSERT INTO categories (tenant_id, branch_id, name, description, sort_order)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [tenantId, defaultBranchId, c.name, c.desc, c.order]
      );
      catMap.set(c.name, res.rows[0].id);
    }

    // Seed Modifiers
    const spiceModRes = await client.query<{ id: string }>(
      `INSERT INTO modifiers (tenant_id, name, selection_type, is_required, min_select, max_select)
       VALUES ($1, 'Spice Level', 'single', FALSE, 0, 1) RETURNING id`,
      [tenantId]
    );
    const spiceModId = spiceModRes.rows[0].id;
    await client.query(
      `INSERT INTO modifier_options (tenant_id, modifier_id, name, price_delta, sort_order) VALUES
        ($1, $2, 'Mild', 0, 1),
        ($1, $2, 'Medium', 0, 2),
        ($1, $2, 'Spicy', 0, 3)`,
      [tenantId, spiceModId]
    );

    const addonsModRes = await client.query<{ id: string }>(
      `INSERT INTO modifiers (tenant_id, name, selection_type, is_required, min_select, max_select)
       VALUES ($1, 'Add-ons', 'multiple', FALSE, 0, 3) RETURNING id`,
      [tenantId]
    );
    const addonsModId = addonsModRes.rows[0].id;
    await client.query(
      `INSERT INTO modifier_options (tenant_id, modifier_id, name, price_delta, sort_order) VALUES
        ($1, $2, 'Extra Butter', 25, 1),
        ($1, $2, 'Extra Cheese', 40, 2),
        ($1, $2, 'Mint Chutney', 15, 3)`,
      [tenantId, addonsModId]
    );

    // Seed Menu Items
    const items = [
      { cat: 'Starters & Tandoor', name: 'Paneer Tikka', sku: 'STR-01', price: 240, food: 'veg', station: 'Tandoor', taxId: gst5Id, modIds: [spiceModId, addonsModId] },
      { cat: 'Starters & Tandoor', name: 'Chicken Tandoori', sku: 'STR-02', price: 290, food: 'non_veg', station: 'Tandoor', taxId: gst5Id, variants: [{ name: 'Half', price: 290, def: true }, { name: 'Full', price: 520, def: false }], modIds: [spiceModId, addonsModId] },
      { cat: 'Starters & Tandoor', name: 'Crispy Veg Manchurian', sku: 'STR-03', price: 190, food: 'veg', station: 'Chinese Wok', taxId: gst5Id, modIds: [spiceModId] },
      { cat: 'Main Course', name: 'Dal Makhani', sku: 'MC-01', price: 230, food: 'veg', station: 'Main Kitchen', taxId: gst5Id, modIds: [addonsModId] },
      { cat: 'Main Course', name: 'Paneer Butter Masala', sku: 'MC-02', price: 270, food: 'veg', station: 'Main Kitchen', taxId: gst5Id, modIds: [spiceModId, addonsModId] },
      { cat: 'Main Course', name: 'Butter Chicken', sku: 'MC-03', price: 320, food: 'non_veg', station: 'Main Kitchen', taxId: gst5Id, variants: [{ name: 'Half', price: 320, def: true }, { name: 'Full', price: 560, def: false }], modIds: [spiceModId, addonsModId] },
      { cat: 'Breads & Rice', name: 'Butter Naan', sku: 'BR-01', price: 55, food: 'veg', station: 'Tandoor', taxId: gst5Id, modIds: [addonsModId] },
      { cat: 'Breads & Rice', name: 'Tandoori Roti', sku: 'BR-02', price: 30, food: 'veg', station: 'Tandoor', taxId: gst5Id, modIds: [] },
      { cat: 'Breads & Rice', name: 'Hyderabadi Veg Biryani', sku: 'BR-03', price: 250, food: 'veg', station: 'Main Kitchen', taxId: gst5Id, modIds: [spiceModId] },
      { cat: 'Breads & Rice', name: 'Chicken Dum Biryani', sku: 'BR-04', price: 310, food: 'non_veg', station: 'Main Kitchen', taxId: gst5Id, variants: [{ name: 'Regular', price: 310, def: true }, { name: 'Jumbo', price: 480, def: false }], modIds: [spiceModId] },
      { cat: 'Beverages', name: 'Sweet Punjabi Lassi', sku: 'BEV-01', price: 90, food: 'veg', station: 'Beverage Bar', taxId: gst5Id, modIds: [] },
      { cat: 'Beverages', name: 'Fresh Lime Soda', sku: 'BEV-02', price: 70, food: 'veg', station: 'Beverage Bar', taxId: gst18Id, modIds: [] },
      { cat: 'Beverages', name: 'Masala Chai', sku: 'BEV-03', price: 40, food: 'veg', station: 'Beverage Bar', taxId: gst5Id, modIds: [] },
      { cat: 'Desserts', name: 'Gulab Jamun (2 Pcs)', sku: 'DES-01', price: 80, food: 'veg', station: 'Main Kitchen', taxId: gst5Id, modIds: [] }
    ];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const itemRes = await client.query<{ id: string }>(
        `INSERT INTO menu_items (
          tenant_id, branch_id, category_id, name, sku, base_price, tax_rate_id, tax_inclusive, food_type, kitchen_station, sort_order
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8, $9, $10) RETURNING id`,
        [tenantId, defaultBranchId, catMap.get(it.cat), it.name, it.sku, it.price, it.taxId, it.food, it.station, i + 1]
      );
      const itemId = itemRes.rows[0].id;

      if (it.variants) {
        for (let vIdx = 0; vIdx < it.variants.length; vIdx++) {
          const v = it.variants[vIdx];
          await client.query(
            `INSERT INTO item_variants (tenant_id, menu_item_id, name, price, is_default, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [tenantId, itemId, v.name, v.price, v.def, vIdx + 1]
          );
        }
      }

      for (let mIdx = 0; mIdx < it.modIds.length; mIdx++) {
        await client.query(
          `INSERT INTO menu_item_modifiers (tenant_id, menu_item_id, modifier_id, sort_order)
           VALUES ($1, $2, $3, $4)`,
          [tenantId, itemId, it.modIds[mIdx], mIdx + 1]
        );
      }
    }

    // Seed Dining Tables
    const tables = [
      { section: 'Main Hall', num: 'T1', cap: 2 },
      { section: 'Main Hall', num: 'T2', cap: 4 },
      { section: 'Main Hall', num: 'T3', cap: 4 },
      { section: 'Main Hall', num: 'T4', cap: 6 },
      { section: 'AC Lounge', num: 'A1', cap: 4 },
      { section: 'AC Lounge', num: 'A2', cap: 4 },
      { section: 'AC Lounge', num: 'A3', cap: 8 },
      { section: 'Patio', num: 'P1', cap: 4 }
    ];

    for (let i = 0; i < tables.length; i++) {
      const t = tables[i];
      await client.query(
        `INSERT INTO dining_tables (tenant_id, branch_id, floor_section, table_number, display_name, capacity, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [tenantId, defaultBranchId, t.section, t.num, `Table ${t.num}`, t.cap, i + 1]
      );
    }

    // Seed Default Printers
    await client.query(
      `INSERT INTO printers (tenant_id, branch_id, name, printer_type, station_name, paper_width, is_default) VALUES
        ($1, $2, 'Front Counter Thermal 80mm', 'receipt', NULL, '80mm', TRUE),
        ($1, $2, 'Main Kitchen KOT', 'kot', 'Main Kitchen', '80mm', TRUE),
        ($1, $2, 'Tandoor KOT', 'kot', 'Tandoor', '58mm', FALSE)`,
      [tenantId, defaultBranchId]
    );

    return { created: true, slug: demoSlug };
  });
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  seedDemoRestaurant()
    .then((res) => {
      console.log(res.created ? `Seeded demo restaurant: ${res.slug}` : `Demo restaurant "${res.slug}" already exists.`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed demo error:', err);
      process.exit(1);
    });
}
