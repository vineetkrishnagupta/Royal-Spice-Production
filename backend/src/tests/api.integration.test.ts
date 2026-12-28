import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { pool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { seedSuperAdmin } from '../db/seedSuperAdmin.js';
import { env } from '../config/env.js';

const app = createApp();

// 1x1 valid PNG binary
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

describe('Restaurant POS Platform End-to-End Integration & Acceptance Tests', () => {
  let superAdminToken = '';
  let tenantAToken = '';
  let tenantASlug = '';
  let tenantAId = '';
  let tenantACatId = '';
  let tenantAItemId = '';
  let tenantATableId = '';
  let tenantALogoUrl = '';
  let tenantAOrderId = '';
  let tenantAInvoiceId = '';

  let tenantBToken = '';
  let tenantBSlug = '';
  let tenantBId = '';

  beforeAll(async () => {
    await runMigrations(pool);
    await seedSuperAdmin();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('1. Super Admin can login without Supabase Auth', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      loginType: 'super_admin',
      username: env.SUPER_ADMIN_USERNAME,
      password: env.SUPER_ADMIN_PASSWORD
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.session.scope).toBe('super_admin');
    expect(String(res.headers['set-cookie'] || '')).toContain('vp_sa_refresh_token=');
    superAdminToken = res.body.data.accessToken;
  });

  it('2. Restaurant A and B can register and login using username/password', async () => {
    const suffix = Date.now().toString().slice(-6);
    tenantASlug = `alpha-bistro-${suffix}`;
    tenantBSlug = `beta-cafe-${suffix}`;

    const regA = await request(app).post('/api/v1/auth/register').send({
      restaurantName: 'Alpha Bistro',
      restaurantCode: tenantASlug,
      ownerName: 'Aarav Mehta',
      username: 'owner',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      mobile: '9800000001',
      email: 'aarav@alpha.example',
      city: 'Pune',
      state: 'Maharashtra',
      acceptTerms: true
    });
    expect(regA.status).toBe(201);
    tenantAToken = regA.body.data.accessToken;
    tenantAId = regA.body.data.session.tenantId;

    const regB = await request(app).post('/api/v1/auth/register').send({
      restaurantName: 'Beta Cafe',
      restaurantCode: tenantBSlug,
      ownerName: 'Neha Kapoor',
      username: 'owner',
      password: 'Password@123',
      confirmPassword: 'Password@123',
      mobile: '9800000002',
      city: 'Jaipur',
      state: 'Rajasthan',
      acceptTerms: true
    });
    expect(regB.status).toBe(201);
    tenantBToken = regB.body.data.accessToken;
    tenantBId = regB.body.data.session.tenantId;

    expect(tenantAId).not.toBe(tenantBId);

    // Verify refresh cookie rotation works (and concurrent 5s race window does not log user out on F5/multi-tab)
    const cookies = regA.headers['set-cookie'];
    expect(cookies).toBeTruthy();
    expect(String(cookies)).toContain('vp_refresh_token=');
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-App-Scope', 'tenant_user')
      .set('Cookie', cookies);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    // Immediate concurrent/double refresh within 5s grace window must succeed and not revoke the newly issued token
    const raceRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-App-Scope', 'tenant_user')
      .set('Cookie', cookies);
    expect(raceRefreshRes.status).toBe(200);
    expect(raceRefreshRes.body.data.accessToken).toBeTruthy();

    // Subsequent refresh with rotated cookie also succeeds cleanly
    const followUpCookies = raceRefreshRes.headers['set-cookie'] || refreshRes.headers['set-cookie'];
    const followUpRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-App-Scope', 'tenant_user')
      .set('Cookie', followUpCookies);
    expect(followUpRes.status).toBe(200);
    tenantAToken = followUpRes.body.data.accessToken;
  });

  it('3. Restaurant A can configure GST, upload logo, create menu & tables; Restaurant B is strictly isolated', async () => {
    // Update GST & settings on A
    const profPatch = await request(app)
      .patch('/api/v1/restaurant/profile')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        gstin: '27ABCDE1234F1Z2',
        gstMode: 'cgst_sgst',
        invoicePrefix: 'ALP',
        enableRoundOff: true
      });
    expect(profPatch.status).toBe(200);

    // Upload Logo on A
    const logoRes = await request(app)
      .post('/api/v1/restaurant/logo')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .attach('logo', TINY_PNG, 'logo.png');
    expect(logoRes.status).toBe(201);
    tenantALogoUrl = logoRes.body.data.logoUrl;
    expect(tenantALogoUrl).toContain('/api/v1/files/');

    // Verify Restaurant B CANNOT fetch Restaurant A's uploaded file via Bearer token
    const fileId = tenantALogoUrl.split('/api/v1/files/')[1].split('/')[0];
    const stolenFileRes = await request(app)
      .get(`/api/v1/files/${fileId}/content`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect([403, 404]).toContain(stolenFileRes.status);

    // Create category, item, table on A
    const catRes = await request(app)
      .post('/api/v1/menu/categories')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'Mains' });
    expect(catRes.status).toBe(201);
    tenantACatId = catRes.body.data.id;

    const itemRes = await request(app)
      .post('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        categoryId: tenantACatId,
        name: 'Dal Tadka',
        basePrice: 200,
        foodType: 'veg'
      });
    expect(itemRes.status).toBe(201);
    tenantAItemId = itemRes.body.data.id;

    const tblRes = await request(app)
      .post('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ tableNumber: 'T1', capacity: 4 });
    expect(tblRes.status).toBe(201);
    tenantATableId = tblRes.body.data.id;

    // Restaurant B CANNOT read or modify Restaurant A's menu items or tables
    const bReadAItems = await request(app)
      .get('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(bReadAItems.status).toBe(200);
    expect(bReadAItems.body.data.find((i: any) => i.id === tenantAItemId)).toBeUndefined();

    const bEditATable = await request(app)
      .patch(`/api/v1/tables/${tenantATableId}`)
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ status: 'cleaning' });
    expect(bEditATable.status).toBe(404);
  });

  it('4. Staff RBAC permissions & Super Admin isolation from tenant transactions are enforced', async () => {
    const rolesRes = await request(app)
      .get('/api/v1/staff/roles')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const kitchenRole = rolesRes.body.data.roles.find((r: any) => r.slug === 'kitchen');
    expect(kitchenRole).toBeTruthy();

    const staffRes = await request(app)
      .post('/api/v1/staff/users')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        username: 'chef1',
        fullName: 'Chef Ramesh',
        password: 'Password@123',
        roleId: kitchenRole.id
      });
    expect(staffRes.status).toBe(201);

    const chefLogin = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: tenantASlug,
      username: 'chef1',
      password: 'Password@123'
    });
    expect(chefLogin.status).toBe(200);
    const chefToken = chefLogin.body.data.accessToken;

    // Kitchen staff CANNOT access settings or generate invoices
    const deniedSettings = await request(app)
      .patch('/api/v1/restaurant/profile')
      .set('Authorization', `Bearer ${chefToken}`)
      .send({ invoicePrefix: 'HACK' });
    expect(deniedSettings.status).toBe(403);

    // Super Admin CANNOT call tenant order/POS endpoints
    const adminDeniedPos = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(adminDeniedPos.status).toBe(403);
  });

  it('5. Full POS order -> incremental KOT -> active table lock -> idempotent invoice & split payment', async () => {
    // Create Dine-in order on Table T1
    const ordRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'dine_in',
        tableId: tenantATableId,
        items: [{ menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(ordRes.status).toBe(201);
    tenantAOrderId = ordRes.body.data.id;
    // Server-side calc: 2 * 200 = 400 + 5% GST = 420.00
    expect(ordRes.body.data.grand_total).toBe('420.00');

    // Table with active unpaid order CANNOT be marked available
    const releaseFail = await request(app)
      .patch(`/api/v1/tables/${tenantATableId}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ status: 'available' });
    expect(releaseFail.status).toBe(409);

    // Send first KOT
    const kot1 = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: tenantAOrderId });
    expect(kot1.status).toBe(201);
    expect(kot1.body.data[0].items[0].quantity).toBe(2);

    // Add 1 more quantity & send incremental KOT
    await request(app)
      .post(`/api/v1/orders/${tenantAOrderId}/items`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ items: [{ menuItemId: tenantAItemId, quantity: 1 }] });

    const kot2 = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: tenantAOrderId });
    expect(kot2.status).toBe(201);
    expect(kot2.body.data[0].items[0].quantity).toBe(1);

    // Reprint KOT increments count
    const reprintKot = await request(app)
      .post(`/api/v1/kot/${kot2.body.data[0].id}/reprint`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(reprintKot.status).toBe(200);
    expect(reprintKot.body.data.isReprint).toBe(true);
    expect(reprintKot.body.data.print_count).toBe(2);

    // Generate Invoice with idempotency key (call twice -> same invoice!)
    const invKey = `inv-${tenantAOrderId}`;
    const inv1 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .set('Idempotency-Key', invKey)
      .send({ orderId: tenantAOrderId });
    expect(inv1.status).toBe(201);
    tenantAInvoiceId = inv1.body.data.id;

    const inv2 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .set('Idempotency-Key', invKey)
      .send({ orderId: tenantAOrderId });
    expect(inv2.status).toBe(201);
    expect(inv2.body.data.id).toBe(tenantAInvoiceId);
    expect(inv2.body.data.grand_total).toBe('630.00'); // 3 * 200 + 5% = 630.00

    // Split payment is disabled by default in POS settings
    const payKey = `pay-${Date.now()}`;
    const payPayload = {
      invoiceId: tenantAInvoiceId,
      idempotencyKey: payKey,
      payments: [
        { paymentMethod: 'upi', amount: 400, referenceNumber: 'UPI123456' },
        { paymentMethod: 'cash', amount: 230 }
      ]
    };
    const blockedPay = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send(payPayload);
    expect(blockedPay.status).toBe(403);

    // Enable split payments in POS settings and retry
    const enableSplitRes = await request(app)
      .patch('/api/v1/restaurant/pos-settings')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ enableSplitPayments: true });
    expect(enableSplitRes.status).toBe(200);
    expect(enableSplitRes.body.data.posSettings.enableSplitPayments).toBe(true);

    const pay1 = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send(payPayload);
    expect(pay1.status).toBe(201);
    expect(pay1.body.data.status).toBe('paid');

    const pay2 = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send(payPayload);
    expect(pay2.status).toBe(201);
    expect(pay2.body.data.paid_amount).toBe('630.00');
    expect(pay2.body.data.payments.length).toBe(2);

    // Table is now released & available
    const tblsAfter = await request(app)
      .get('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const t1 = tblsAfter.body.data.find((t: any) => t.id === tenantATableId);
    expect(t1.status).toBe('available');
    expect(t1.active_order_id).toBeNull();
  });

  it('6. Reports are tenant-isolated and Super Admin suspension blocks restaurant login & API', async () => {
    const repA = await request(app)
      .get('/api/v1/reports/dashboard')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(repA.status).toBe(200);
    expect(repA.body.data.summary.grossSales).toBe(630);
    expect(repA.body.data.summary.paidTotal).toBe(630);
    expect(Array.isArray(repA.body.data.salesTrend)).toBe(true);
    expect(Array.isArray(repA.body.data.orderTypeBreakdown)).toBe(true);
    expect(Array.isArray(repA.body.data.categorySales)).toBe(true);
    expect(Array.isArray(repA.body.data.recentOrders)).toBe(true);
    expect(repA.body.data.liveStatus?.tables?.total).toBeGreaterThanOrEqual(1);

    const repB = await request(app)
      .get('/api/v1/reports/dashboard')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(repB.status).toBe(200);
    expect(repB.body.data.summary.grossSales).toBe(0);
    expect(repB.body.data.recentOrders.length).toBe(0);

    // Super Admin suspends Restaurant A
    const suspRes = await request(app)
      .patch(`/api/v1/super-admin/tenants/${tenantAId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'suspended', suspensionReason: 'Test suspension' });
    expect(suspRes.status).toBe(200);

    // Suspended Restaurant A is blocked from API and Login
    const blockedApi = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(blockedApi.status).toBe(403);

    const blockedLogin = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: tenantASlug,
      username: 'owner',
      password: 'Password@123'
    });
    expect(blockedLogin.status).toBe(403);

    // Reactivate Restaurant A
    const reactivateRes = await request(app)
      .patch(`/api/v1/super-admin/tenants/${tenantAId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'active' });
    expect(reactivateRes.status).toBe(200);

    const loginRestored = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: tenantASlug,
      username: 'owner',
      password: 'Password@123'
    });
    expect(loginRestored.status).toBe(200);
  });

  it('7. Super Admin can inspect details, edit restaurant, manage payments, archive and restore tenant', async () => {
    // 1. Inspect detailed view summary (including usage counts & sales totals)
    const detailRes = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantBId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.tenant.slug).toBe(tenantBSlug);
    expect(detailRes.body.data.usage.branches).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(detailRes.body.data.branches)).toBe(true);
    expect(Array.isArray(detailRes.body.data.subscriptions)).toBe(true);

    // 2. Edit restaurant & owner contact details
    const editRes = await request(app)
      .patch(`/api/v1/super-admin/tenants/${tenantBId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        displayName: 'Beta Cafe Updated',
        businessType: 'cafe',
        city: 'Udaipur',
        state: 'Rajasthan',
        address: 'Lake Pichola Road',
        pinCode: '313001',
        ownerName: 'Neha Kapoor Updated',
        unlockOwner: true
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.display_name).toBe('Beta Cafe Updated');
    expect(editRes.body.data.business_type).toBe('cafe');

    // 3. Assign subscription with manual payment & update payment status
    const plansRes = await request(app)
      .get('/api/v1/super-admin/plans')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(plansRes.status).toBe(200);
    const planId = plansRes.body.data[0].id;

    const subAssign = await request(app)
      .post(`/api/v1/super-admin/tenants/${tenantBId}/subscriptions`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        planId,
        status: 'active',
        durationDays: 30,
        amountInr: 499,
        paymentMethod: 'upi',
        referenceNumber: 'UPI-TEST-999'
      });
    expect(subAssign.status).toBe(201);

    const detailAfterSub = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantBId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(detailAfterSub.body.data.payments.length).toBeGreaterThanOrEqual(1);
    const paymentId = detailAfterSub.body.data.payments[0].id;

    const payPatch = await request(app)
      .patch(`/api/v1/super-admin/tenants/${tenantBId}/payments/${paymentId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'refunded', notes: 'Test adjustment' });
    expect(payPatch.status).toBe(200);
    expect(payPatch.body.data.status).toBe('refunded');

    // 4. Archive tenant and confirm login/API are blocked & tenant appears under status=archived
    const archRes = await request(app)
      .delete(`/api/v1/super-admin/tenants/${tenantBId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'End of integration test' });
    expect(archRes.status).toBe(200);

    const blockedLoginAfterArchive = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: tenantBSlug,
      username: 'owner',
      password: 'Password@123'
    });
    expect(blockedLoginAfterArchive.status).toBe(401);

    const blockedApiAfterArchive = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(blockedApiAfterArchive.status).toBe(401);

    const archivedList = await request(app)
      .get('/api/v1/super-admin/tenants?status=archived')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(archivedList.status).toBe(200);
    expect(archivedList.body.data.items.some((t: any) => t.id === tenantBId)).toBe(true);

    // 5. Restore archived tenant and verify login works again
    const restoreRes = await request(app)
      .post(`/api/v1/super-admin/tenants/${tenantBId}/restore`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(restoreRes.status).toBe(200);

    const loginAfterRestore = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: tenantBSlug,
      username: 'owner',
      password: 'Password@123'
    });
    expect(loginAfterRestore.status).toBe(200);
  });

  it('8. Menu categories support active/inactive POS filtering and delete with move or cascade archive', async () => {
    const c1 = await request(app)
      .post('/api/v1/menu/categories')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'Cat One', description: 'Source cat' });
    expect(c1.status).toBe(201);
    const cat1Id = c1.body.data.id;

    const c2 = await request(app)
      .post('/api/v1/menu/categories')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'Cat Two', description: 'Target cat' });
    expect(c2.status).toBe(201);
    const cat2Id = c2.body.data.id;

    const itemRes = await request(app)
      .post('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        categoryId: cat1Id,
        name: 'Cat Test Paneer Roll',
        basePrice: 120,
        foodType: 'veg',
        kitchenStation: 'Main Kitchen'
      });
    expect(itemRes.status).toBe(201);
    const rollId = itemRes.body.data.id;

    // Deactivate Cat One -> hidden from POS activeOnly categories and available items
    const deact = await request(app)
      .patch(`/api/v1/menu/categories/${cat1Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ isActive: false });
    expect(deact.status).toBe(200);
    expect(deact.body.data.is_active).toBe(false);

    const posCats = await request(app)
      .get('/api/v1/menu/categories?activeOnly=true')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(posCats.body.data.some((c: any) => c.id === cat1Id)).toBe(false);

    const posItems = await request(app)
      .get('/api/v1/menu/items?available=true')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(posItems.body.data.some((i: any) => i.id === rollId)).toBe(false);

    // Deleting Cat One without itemAction fails when it still contains items
    const delNoAction = await request(app)
      .delete(`/api/v1/menu/categories/${cat1Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delNoAction.status).toBe(400);

    // Deleting Cat One with itemAction: 'move' switches rollId to Cat Two
    const delMove = await request(app)
      .delete(`/api/v1/menu/categories/${cat1Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ itemAction: 'move', targetCategoryId: cat2Id });
    expect(delMove.status).toBe(200);
    expect(delMove.body.data.movedItems).toBe(1);

    const itemsAfterMove = await request(app)
      .get('/api/v1/menu/items?available=true')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const movedRoll = itemsAfterMove.body.data.find((i: any) => i.id === rollId);
    expect(movedRoll).toBeTruthy();
    expect(movedRoll.category_id).toBe(cat2Id);

    // Deleting Cat Two with itemAction: 'delete' archives both Cat Two and its item(s)
    const delCascade = await request(app)
      .delete(`/api/v1/menu/categories/${cat2Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ itemAction: 'delete' });
    expect(delCascade.status).toBe(200);
    expect(delCascade.body.data.archivedItems).toBe(1);

    const itemsAfterDel = await request(app)
      .get('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(itemsAfterDel.body.data.some((i: any) => i.id === rollId)).toBe(false);
  });

  it('9. Staff management supports CSV template, bulk CSV import/update, and password-safe CSV export', async () => {
    const tplRes = await request(app)
      .get('/api/v1/staff/users/import-template')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(tplRes.status).toBe(200);
    expect(tplRes.headers['content-type']).toContain('text/csv');
    expect(tplRes.text).toContain('username,full_name,mobile,email,role,password,is_active,branch_code');
    expect(tplRes.text).toContain('cashier_rahul');

    // Import new cashier + invalid rows + attempt to deactivate primary owner
    const importCsv1 = [
      'username,full_name,mobile,email,role,password,is_active,branch_code',
      'cashier_csv,Csv Cashier,9876500001,cashier@alpha.example,cashier,Staff@123,true,',
      'owner,Owner Guard,9800000001,,owner,,false,',
      'baduser,Missing Role User,9876500002,bad@alpha.example,nonexistent_role,,true,'
    ].join('\n');

    const impRes1 = await request(app)
      .post('/api/v1/staff/users/import-csv')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ csvText: importCsv1 });
    expect(impRes1.status).toBe(200);
    expect(impRes1.body.data.created).toBe(1);
    expect(impRes1.body.data.errors).toHaveLength(2);
    expect(impRes1.body.data.errors.some((e: any) => e.error.includes('owner'))).toBe(true);

    // Imported staff can log in immediately
    const staffLogin = await request(app).post('/api/v1/auth/login').send({
      loginType: 'restaurant',
      restaurantCode: tenantASlug,
      username: 'cashier_csv',
      password: 'Staff@123'
    });
    expect(staffLogin.status).toBe(200);
    expect(staffLogin.body.data.accessToken).toBeTruthy();

    // Skipping duplicates when updateExisting=false
    const impSkip = await request(app)
      .post('/api/v1/staff/users/import-csv?updateExisting=false')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        csvText: 'username,full_name,mobile,email,role,password,is_active,branch_code\ncashier_csv,Ignored Name,9876500001,,cashier,,true,'
      });
    expect(impSkip.status).toBe(200);
    expect(impSkip.body.data.skipped).toBe(1);
    expect(impSkip.body.data.updated).toBe(0);

    // Updating existing staff (including biodata fields) when updateExisting=true
    const impUpdate = await request(app)
      .post('/api/v1/staff/users/import-csv?updateExisting=true')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        csvText: [
          'username,full_name,mobile,email,role,password,is_active,branch_code,employee_code,gender,date_of_birth,designation,department,monthly_salary,pan_number',
          'cashier_csv,Csv Cashier Updated,9876500099,updated@alpha.example,captain,,true,,EMP-CSV-1,male,1995-08-20,Floor Captain,Service,21000,ABCDE5678G'
        ].join('\n')
      });
    expect(impUpdate.status).toBe(200);
    expect(impUpdate.body.data.updated).toBe(1);
    expect(impUpdate.body.data.created).toBe(0);

    // Exporting staff CSV includes updated biodata details without leaking passwords or hashes
    const expRes = await request(app)
      .get('/api/v1/staff/users/export')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(expRes.status).toBe(200);
    expect(expRes.headers['content-type']).toContain('text/csv');
    expect(expRes.text).toContain('cashier_csv,Csv Cashier Updated,9876500099,updated@alpha.example,captain,,true,');
    expect(expRes.text).toContain('EMP-CSV-1');
    expect(expRes.text).toContain('ABCDE5678G');
    expect(expRes.text).not.toContain('Staff@123');
    expect(expRes.text).not.toContain('$2b$');

    // Tenant B export must remain isolated
    const expB = await request(app)
      .get('/api/v1/staff/users/export')
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(expB.status).toBe(200);
    expect(expB.text).not.toContain('cashier_csv');
  });

  it('10. Customers CRM supports creation, order auto-linking, history, CSV import/export, and tenant isolation', async () => {
    // Create customer via API
    const createRes = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        name: 'Ananya Roy',
        phone: '9988776655',
        email: 'ananya@alpha.example',
        gstin: '27ABCDE1234F1Z5',
        address: 'FC Road, Pune',
        tags: 'VIP, Regular'
      });
    expect(createRes.status).toBe(201);
    const custId = createRes.body.data.id;

    // Reject duplicate active phone within same restaurant
    const dupRes = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'Duplicate', phone: '9988776655' });
    expect(dupRes.status).toBe(409);

    // Order with new phone auto-creates & links customer in directory
    const ordRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        customerName: 'Vikram Singh',
        customerPhone: '9911223344',
        items: []
      });
    expect(ordRes.status).toBe(201);
    expect(ordRes.body.data.customer_id).toBeTruthy();

    // Updating order customer phone links to existing customer Ananya Roy
    const patchOrdRes = await request(app)
      .patch(`/api/v1/orders/${ordRes.body.data.id}/details`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        customerName: 'Ananya Roy',
        customerPhone: '9988776655',
        orderNotes: 'Ring bell once'
      });
    expect(patchOrdRes.status).toBe(200);
    expect(patchOrdRes.body.data.customer_id).toBe(custId);

    // Detail endpoint includes linked orders
    const detailRes = await request(app)
      .get(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.orders.some((o: any) => o.id === ordRes.body.data.id)).toBe(true);

    // CSV template, import, and export
    const tplRes = await request(app)
      .get('/api/v1/customers/import-template')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(tplRes.status).toBe(200);
    expect(tplRes.headers['content-type']).toContain('text/csv');

    const impRes = await request(app)
      .post('/api/v1/customers/import-csv')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        csvText:
          'name,phone,email,gstin,address,tags,notes,is_active\n' +
          'Meera Nair,9800112233,meera@alpha.example,,Kothrud,Regular,,true\n' +
          'Ananya Roy Updated,9988776655,,,,,Prefers corner table,true'
      });
    expect(impRes.status).toBe(200);
    expect(impRes.body.data.created).toBe(1);
    expect(impRes.body.data.updated).toBe(1);

    const expRes = await request(app)
      .get('/api/v1/customers/export')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(expRes.status).toBe(200);
    expect(expRes.text).toContain('Ananya Roy Updated,9988776655');
    expect(expRes.text).toContain('Meera Nair,9800112233');

    // Tenant isolation: Restaurant B cannot view Restaurant A's customer
    const isoRes = await request(app)
      .get(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(isoRes.status).toBe(404);

    // Archive customer
    const delRes = await request(app)
      .delete(`/api/v1/customers/${custId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delRes.status).toBe(200);
  });

  it('11. Orders API supports combined takeaway,delivery filter and returns total summary counts', async () => {
    const delOrdRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'delivery',
        customerName: 'Rohan Kulkarni',
        customerPhone: '9822001122',
        deliveryAddress: 'FC Road Pune',
        items: [{ menuItemId: tenantAItemId, quantity: 1 }]
      });
    expect(delOrdRes.status).toBe(201);

    const tdListRes = await request(app)
      .get('/api/v1/orders?orderType=takeaway,delivery&limit=100')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(tdListRes.status).toBe(200);
    const tdData = tdListRes.body.data;
    expect(tdData.items.length).toBeGreaterThanOrEqual(2);
    expect(tdData.items.every((o: any) => o.order_type === 'takeaway' || o.order_type === 'delivery')).toBe(true);
    expect(tdData.summary.totalOrders).toBe(tdData.total);
    expect(tdData.summary.takeawayOrders).toBeGreaterThanOrEqual(1);
    expect(tdData.summary.deliveryOrders).toBeGreaterThanOrEqual(1);
    expect(tdData.summary.totalAmount).toBeGreaterThan(0);
  });

  it('12. Authorized POS customUnitPrice recalculates totals server-side and audits override', async () => {
    const customOrdRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: tenantAItemId, quantity: 2, customUnitPrice: 150 }]
      });
    expect(customOrdRes.status).toBe(201);
    // Server-side calc: 2 * 150 = 300 + 5% GST = 315.00
    expect(customOrdRes.body.data.items[0].unit_price).toBe('150.00');
    expect(customOrdRes.body.data.grand_total).toBe('315.00');
  });

  it('13. Enforces real-world item qty/void/reopen lifecycle across draft, KOT-sent, and billed orders', async () => {
    // 1. Create order with 1 draft item and update quantity (+ and -)
    const ordRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: tenantAItemId, quantity: 1 }]
      });
    expect(ordRes.status).toBe(201);
    const ordId = ordRes.body.data.id;
    const item1Id = ordRes.body.data.items[0].id;

    const incRes = await request(app)
      .patch(`/api/v1/orders/${ordId}/items/${item1Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ quantity: 2 });
    expect(incRes.status).toBe(200);
    expect(incRes.body.data.items[0].quantity).toBe(2);

    // 2. Fire KOT for 2 units, then cannot reduce qty below kot_sent_qty (2)
    const kotRes = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: ordId });
    expect(kotRes.status).toBe(201);

    const badDec = await request(app)
      .patch(`/api/v1/orders/${ordId}/items/${item1Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ quantity: 1 });
    expect(badDec.status).toBe(409);

    // 3. Can still add 2nd unsent line, generate unpaid invoice, block direct edit, reopen bill, and void with reason
    const add2 = await request(app)
      .post(`/api/v1/orders/${ordId}/items`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ items: [{ menuItemId: tenantAItemId, quantity: 1 }] });
    expect(add2.status).toBe(200);
    const draftItem2Id = add2.body.data.items[1].id;

    const inv1 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: ordId, idempotencyKey: `inv-${ordId}-v1` });
    expect(inv1.status).toBe(201);

    // Billed order rejects direct item delete until reopened
    const blockedDel = await request(app)
      .delete(`/api/v1/orders/${ordId}/items/${draftItem2Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(blockedDel.status).toBe(409);

    // Reopen voids unpaid invoice and restores order editability
    const reopenRes = await request(app)
      .post(`/api/v1/orders/${ordId}/reopen`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({});
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.status).toBe('placed');

    // Now unsent item removes cleanly (marked cancelled because inv1 retained historical snapshot), and KOT-sent item voids with reason
    const delDraft = await request(app)
      .delete(`/api/v1/orders/${ordId}/items/${draftItem2Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delDraft.status).toBe(200);
    const activeAfterDraftDel = delDraft.body.data.items.filter((i: any) => i.prep_status !== 'cancelled');
    expect(activeAfterDraftDel).toHaveLength(1);

    const voidFired = await request(app)
      .delete(`/api/v1/orders/${ordId}/items/${item1Id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ reason: 'Guest cancelled' });
    expect(voidFired.status).toBe(200);
    expect(voidFired.body.data.items.filter((i: any) => i.prep_status !== 'cancelled')).toHaveLength(0);
    expect(voidFired.body.data.grand_total).toBe('0.00');
  });

  it('14. Partial payment keeps dine-in table occupied, Hold Payment supports keeping or freeing table, and final settlement clears hold', async () => {
    const tblRes = await request(app)
      .post('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ tableNumber: 'T-HOLD', capacity: 4 });
    expect(tblRes.status).toBe(201);
    const holdTableId = tblRes.body.data.id;

    const ordRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'dine_in',
        tableId: holdTableId,
        items: [{ menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(ordRes.status).toBe(201);
    const holdOrderId = ordRes.body.data.id;
    expect(ordRes.body.data.grand_total).toBe('420.00');

    const invRes = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .set('Idempotency-Key', `inv-hold-${holdOrderId}`)
      .send({ orderId: holdOrderId });
    expect(invRes.status).toBe(201);
    const holdInvId = invRes.body.data.id;

    // 1. Partial payment keeps table occupied & still blocks manual release (409)
    const partialPay = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        invoiceId: holdInvId,
        idempotencyKey: `partial-pay-${Date.now()}`,
        payments: [{ paymentMethod: 'cash', amount: 200 }]
      });
    expect(partialPay.status).toBe(201);
    expect(partialPay.body.data.status).toBe('partially_paid');
    expect(partialPay.body.data.paid_amount).toBe('200.00');
    expect(partialPay.body.data.due_amount).toBe('220.00');

    const tablesAfterPartial = await request(app)
      .get('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const partialTable = tablesAfterPartial.body.data.find((t: any) => t.id === holdTableId);
    expect(partialTable.status).toBe('occupied');
    expect(partialTable.active_order_id).toBe(holdOrderId);

    const freeBlocked = await request(app)
      .patch(`/api/v1/tables/${holdTableId}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ status: 'available' });
    expect(freeBlocked.status).toBe(409);

    // 2. Explicit Hold Payment & Free Table moves bill to Hold queue and releases table
    const holdRes = await request(app)
      .post(`/api/v1/billing/invoices/${holdInvId}/hold`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        releaseTable: true,
        note: 'Regular guest will settle tonight'
      });
    expect(holdRes.status).toBe(200);
    expect(holdRes.body.data.is_payment_held).toBe(true);
    expect(holdRes.body.data.payment_hold_note).toBe('Regular guest will settle tonight');

    const tablesAfterHold = await request(app)
      .get('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const releasedTable = tablesAfterHold.body.data.find((t: any) => t.id === holdTableId);
    expect(releasedTable.status).toBe('available');
    expect(releasedTable.active_order_id).toBeNull();

    const heldQueue = await request(app)
      .get('/api/v1/orders?heldOnly=true')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(heldQueue.status).toBe(200);
    const heldEntry = heldQueue.body.data.items.find((o: any) => o.id === holdOrderId);
    expect(heldEntry).toBeTruthy();
    expect(heldEntry.is_payment_held).toBe(true);
    expect(heldEntry.due_amount).toBe('220.00');

    // 3. Final payment settles invoice & clears Hold status
    const finalPay = await request(app)
      .post('/api/v1/billing/payments')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        invoiceId: holdInvId,
        idempotencyKey: `final-pay-${Date.now()}`,
        payments: [{ paymentMethod: 'upi', amount: 220, referenceNumber: 'UPI-HOLD-1' }]
      });
    expect(finalPay.status).toBe(201);
    expect(finalPay.body.data.status).toBe('paid');
    expect(finalPay.body.data.due_amount).toBe('0.00');
    expect(finalPay.body.data.is_payment_held).toBe(false);

    const heldQueueAfter = await request(app)
      .get('/api/v1/orders?heldOnly=true')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(heldQueueAfter.body.data.items.find((o: any) => o.id === holdOrderId)).toBeUndefined();
  });

  it('15. Super Admin can inspect full Fooder operational data (orders, staff, customers, menu, tables) for any tenant', async () => {
    // Orders list + full order detail (with items, KOTs, invoices, payments)
    const saOrders = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/orders?limit=25`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saOrders.status).toBe(200);
    expect(saOrders.body.data.items.some((o: any) => o.id === tenantAOrderId)).toBe(true);
    expect(saOrders.body.data.summary.totalSales).toBeGreaterThan(0);

    const saOrderDetail = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/orders/${tenantAOrderId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saOrderDetail.status).toBe(200);
    expect(saOrderDetail.body.data.items.length).toBeGreaterThan(0);
    expect(saOrderDetail.body.data.kotTickets.length).toBeGreaterThan(0);
    expect(saOrderDetail.body.data.invoices.length).toBeGreaterThan(0);
    expect(saOrderDetail.body.data.payments.length).toBeGreaterThan(0);

    // Staff directory + Super Admin staff disable/enable + password reset
    const saStaff = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/staff`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saStaff.status).toBe(200);
    expect(saStaff.body.data.items.length).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(saStaff.body.data.roles)).toBe(true);
    const chefUser = saStaff.body.data.items.find((u: any) => !u.is_owner);
    expect(chefUser).toBeTruthy();

    const saDisableStaff = await request(app)
      .patch(`/api/v1/super-admin/tenants/${tenantAId}/staff/${chefUser.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: false });
    expect(saDisableStaff.status).toBe(200);
    expect(saDisableStaff.body.data.is_active).toBe(false);

    const saResetStaff = await request(app)
      .post(`/api/v1/super-admin/tenants/${tenantAId}/staff/${chefUser.id}/reset-password`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ temporaryPassword: 'TempReset@123' });
    expect(saResetStaff.status).toBe(200);
    expect(saResetStaff.body.data.temporaryPassword).toBe('TempReset@123');

    await request(app)
      .patch(`/api/v1/super-admin/tenants/${tenantAId}/staff/${chefUser.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: true, unlock: true });

    // Customers CRM directory + single customer order history
    const saCustomers = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/customers`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saCustomers.status).toBe(200);
    expect(saCustomers.body.data.items.length).toBeGreaterThanOrEqual(1);
    const firstCustId = saCustomers.body.data.items[0].id;

    const saCustDetail = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/customers/${firstCustId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saCustDetail.status).toBe(200);
    expect(saCustDetail.body.data.customer.id).toBe(firstCustId);

    // Menu catalog & operations (tables, printers, settings)
    const saMenu = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/menu`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saMenu.status).toBe(200);
    expect(saMenu.body.data.items.some((i: any) => i.id === tenantAItemId)).toBe(true);

    const saOps = await request(app)
      .get(`/api/v1/super-admin/tenants/${tenantAId}/operations`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saOps.status).toBe(200);
    expect(Array.isArray(saOps.body.data.tables)).toBe(true);
    expect(saOps.body.data.settings).toBeTruthy();
  });

  it('16. Bill & Pay (sendPendingKot: true) auto-creates KOT for unsent items on new or already-billed orders', async () => {
    // Part A: Fresh order with unsent item calls Bill & Pay (sendPendingKot: true)
    const ordRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(ordRes.status).toBe(201);
    const orderId = ordRes.body.data.id;

    const billRes = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderId,
        idempotencyKey: `inv-autokot-${orderId}-v1`,
        sendPendingKot: true
      });
    expect(billRes.status).toBe(201);
    expect(Array.isArray(billRes.body.data.generatedKotTickets)).toBe(true);
    expect(billRes.body.data.generatedKotTickets.length).toBeGreaterThanOrEqual(1);

    const ordAfter = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(ordAfter.status).toBe(200);
    expect(ordAfter.body.data.status).toBe('billed');
    expect(ordAfter.body.data.items[0].kot_sent_qty).toBe(2);
    expect(ordAfter.body.data.kotTickets.length).toBeGreaterThanOrEqual(1);

    // Part B: Existing billed order with leftover unsent items flushes KOT on Collect Payment without duplicating invoice
    const ordBRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: tenantAItemId, quantity: 1 }]
      });
    const ordBId = ordBRes.body.data.id;

    const legacyInvRes = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: ordBId, idempotencyKey: `inv-legacy-${ordBId}-v1` });
    expect(legacyInvRes.status).toBe(201);

    const collectRes = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderId: ordBId,
        idempotencyKey: `inv-collect-${ordBId}-v2`,
        sendPendingKot: true
      });
    expect(collectRes.status).toBe(201);
    expect(collectRes.body.data.id).toBe(legacyInvRes.body.data.id);
    expect(collectRes.body.data.generatedKotTickets.length).toBe(1);

    const ordBAfter = await request(app)
      .get(`/api/v1/orders/${ordBId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(ordBAfter.body.data.items[0].kot_sent_qty).toBe(1);
    expect(ordBAfter.body.data.kotTickets.length).toBe(1);
  });

  it('17. Customer 360 profile returns hold orders, top items, activity timeline & settles holds by date range', async () => {
    const custRes = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        name: 'Hold Order Regular Guest',
        phone: '9777888999',
        tags: 'Regular, VIP'
      });
    expect(custRes.status).toBe(201);
    const holdCustId = custRes.body.data.id;

    // Create 2 orders & put both on Hold Payment
    const o1 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        customerId: holdCustId,
        items: [{ menuItemId: tenantAItemId, quantity: 1 }]
      });
    expect(o1.status).toBe(201);
    const inv1 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: o1.body.data.id });
    expect(inv1.status).toBe(201);
    await request(app)
      .post(`/api/v1/billing/invoices/${inv1.body.data.id}/hold`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ note: 'Hold order 1' });

    const o2 = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'delivery',
        customerId: holdCustId,
        deliveryAddress: 'MG Road',
        items: [{ menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(o2.status).toBe(201);
    const inv2 = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ orderId: o2.body.data.id });
    expect(inv2.status).toBe(201);
    await request(app)
      .post(`/api/v1/billing/invoices/${inv2.body.data.id}/hold`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ note: 'Hold order 2' });

    // Inspect Customer 360 profile
    const detailBefore = await request(app)
      .get(`/api/v1/customers/${holdCustId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(detailBefore.status).toBe(200);
    expect(detailBefore.body.data.summary.holdOrdersCount).toBe(2);
    expect(detailBefore.body.data.summary.holdDueAmount).toBe(630);
    expect(detailBefore.body.data.summary.totalDue).toBe(630);
    expect(detailBefore.body.data.holdOrders).toHaveLength(2);
    expect(detailBefore.body.data.monthlyLedger).toBeUndefined();
    expect(detailBefore.body.data.topItems.length).toBeGreaterThanOrEqual(1);
    expect(detailBefore.body.data.orderItems.length).toBeGreaterThanOrEqual(2);
    expect(detailBefore.body.data.activityLogs.length).toBeGreaterThanOrEqual(1);

    // Settle all held bills matching IST date range
    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());

    const settleRes = await request(app)
      .post(`/api/v1/customers/${holdCustId}/settle-holds`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        from: todayIst,
        to: todayIst,
        paymentMethod: 'upi',
        referenceNumber: 'UPI-HOLD-01',
        idempotencyKey: `settle-${holdCustId}-1`
      });
    expect(settleRes.status).toBe(200);
    expect(settleRes.body.data.settledCount).toBe(2);
    expect(settleRes.body.data.settledTotal).toBe('630.00');
    expect(settleRes.body.data.remainingTargetDue).toBe('0.00');

    const detailAfter = await request(app)
      .get(`/api/v1/customers/${holdCustId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(detailAfter.status).toBe(200);
    expect(detailAfter.body.data.summary.holdOrdersCount).toBe(0);
    expect(detailAfter.body.data.summary.holdDueAmount).toBe(0);
    expect(detailAfter.body.data.summary.totalDue).toBe(0);
    expect(detailAfter.body.data.holdOrders).toHaveLength(0);
    expect(detailAfter.body.data.payments).toHaveLength(2);
    expect(detailAfter.body.data.activityLogs.some((l: any) => l.action === 'CUSTOMER_HOLDS_SETTLED')).toBe(
      true
    );
  });

  it('18. Staff biodata creation (required vs optional), profile view, photo upload/delete & tenant isolation work cleanly', async () => {
    const rolesRes = await request(app)
      .get('/api/v1/staff/roles')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(rolesRes.status).toBe(200);
    expect(Array.isArray(rolesRes.body.data.branches)).toBe(true);
    const cashierRole = rolesRes.body.data.roles.find((r: any) => r.slug === 'cashier');
    expect(cashierRole).toBeTruthy();

    // Create staff with core required fields + full optional biodata
    const createRes = await request(app)
      .post('/api/v1/staff/users')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        fullName: 'Vikram Rathore',
        username: 'vikram_biodata',
        password: 'StaffPass@123',
        roleId: cashierRole.id,
        mobile: '9888777666',
        email: 'vikram@alpha.example',
        employeeCode: 'EMP-018',
        gender: 'male',
        dateOfBirth: '1996-05-14',
        bloodGroup: 'B+',
        fatherOrSpouseName: 'Rajendra Rathore',
        maritalStatus: 'single',
        aadhaarNumber: '123456789012',
        panNumber: 'ABCDE1234F',
        address: '42 Station Road',
        state: 'Rajasthan',
        city: 'Jaipur',
        pinCode: '302001',
        designation: 'Senior Cashier',
        department: 'Billing & Counter',
        joiningDate: '2026-01-10',
        employmentType: 'full_time',
        shiftTiming: '10:00 AM - 08:00 PM',
        monthlySalary: 22000,
        bankAccountHolder: 'Vikram Rathore',
        bankName: 'HDFC Bank',
        bankAccountNumber: '50100123456789',
        bankIfsc: 'HDFC0001234',
        emergencyContactName: 'Sunita Rathore',
        emergencyContactRelation: 'Mother',
        emergencyContactPhone: '9888777665',
        qualifications: 'B.Com',
        experienceSummary: '3 years POS billing',
        notes: 'Night shift backup'
      });
    expect(createRes.status).toBe(201);
    const staffId = createRes.body.data.id;
    expect(createRes.body.data.employee_code).toBe('EMP-018');
    expect(createRes.body.data.aadhaar_number).toBe('123456789012');

    // Upload cropped 1:1 profile photo
    const photoRes = await request(app)
      .post(`/api/v1/staff/users/${staffId}/photo`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .attach('photo', TINY_PNG, 'staff-avatar.png');
    expect(photoRes.status).toBe(201);
    expect(photoRes.body.data.photo_url).toBeTruthy();

    // Inspect Staff View profile API
    const viewRes = await request(app)
      .get(`/api/v1/staff/users/${staffId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.body.data.full_name).toBe('Vikram Rathore');
    expect(viewRes.body.data.photo_url).toBe(photoRes.body.data.photo_url);
    expect(viewRes.body.data.restaurant).toBeTruthy();
    expect(viewRes.body.data.summary).toBeTruthy();
    expect(viewRes.body.data.pan_number).toBe('ABCDE1234F');
    expect(viewRes.body.data.monthly_salary).toBe('22000.00');

    // Update & clear an optional field cleanly
    const patchRes = await request(app)
      .patch(`/api/v1/staff/users/${staffId}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        designation: 'Lead Cashier',
        notes: null
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.designation).toBe('Lead Cashier');
    expect(patchRes.body.data.notes).toBeNull();

    // Remove photo cleanly
    const delPhotoRes = await request(app)
      .delete(`/api/v1/staff/users/${staffId}/photo`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delPhotoRes.status).toBe(200);
    expect(delPhotoRes.body.data.photo_url).toBeNull();

    // Server-paginated & filtered sub-endpoints for staff activity, orders, and payments
    const actRes = await request(app)
      .get(`/api/v1/staff/users/${staffId}/activity?page=1&limit=10&action=STAFF_PHOTO_UPDATED`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(actRes.status).toBe(200);
    expect(actRes.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(actRes.body.data.total).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(actRes.body.data.availableActions)).toBe(true);

    const ordRes = await request(app)
      .get(`/api/v1/staff/users/${staffId}/orders?page=1&limit=10`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(ordRes.status).toBe(200);
    expect(Array.isArray(ordRes.body.data.items)).toBe(true);

    const payRes = await request(app)
      .get(`/api/v1/staff/users/${staffId}/payments?page=1&limit=10`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(payRes.status).toBe(200);
    expect(Array.isArray(payRes.body.data.items)).toBe(true);

    // Tenant B cannot inspect Tenant A's staff profile
    const crossRes = await request(app)
      .get(`/api/v1/staff/users/${staffId}`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    expect(crossRes.status).toBe(404);
  });

  it('19. Supports business-day daily reset (from configured Start No.), 1-based continuous KOT/Order serials, and unaffected Invoices', async () => {
    // Configure overnight restaurant hours (6 PM -> 3 AM, cutoff 4 AM) + default Start Nos on Tenant B
    const cfgRes = await request(app)
      .patch('/api/v1/restaurant/pos-settings')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        openingTime: '18:00',
        closingTime: '03:00',
        dayResetTime: '04:00',
        orderDailyStartNumber: 1,
        orderRunningStartNumber: 1,
        kotDailyStartNumber: 1,
        kotRunningStartNumber: 1
      });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.data.posSettings.openingTime).toBe('18:00');
    expect(cfgRes.body.data.posSettings.closingTime).toBe('03:00');

    const catBRes = await request(app)
      .post('/api/v1/menu/categories')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ name: 'Late Night Snacks' });
    expect(catBRes.status).toBe(201);

    const itemBRes = await request(app)
      .post('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        categoryId: catBRes.body.data.id,
        name: 'Masala Chai',
        basePrice: 40,
        foodType: 'veg',
        kitchenStation: 'Tea Counter'
      });
    expect(itemBRes.status).toBe(201);
    const bItemId = itemBRes.body.data.id;

    // Day 1 - Order 1 & KOT 1 (Daily starts at 1, Continuous serial starts at 1, Invoice starts at 1)
    const o1Res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: bItemId, quantity: 1 }]
      });
    expect(o1Res.status).toBe(201);
    expect(o1Res.body.data.order_number).toBe('ORD-0001');
    expect(o1Res.body.data.daily_order_number).toBe(1);
    expect(o1Res.body.data.order_serial_number).toBe(1);

    const k1Res = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ orderId: o1Res.body.data.id });
    expect(k1Res.status).toBe(201);
    expect(k1Res.body.data[0].kot_number).toBe('KOT-0001');
    expect(k1Res.body.data[0].daily_kot_number).toBe(1);
    expect(k1Res.body.data[0].kot_serial_number).toBe(1);

    const inv1Res = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ orderId: o1Res.body.data.id });
    expect(inv1Res.status).toBe(201);
    expect(inv1Res.body.data.invoice_number).toBe('INV-00001');

    // Day 1 - Order 2 & KOT 2
    const o2Res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: bItemId, quantity: 1 }]
      });
    expect(o2Res.status).toBe(201);
    expect(o2Res.body.data.order_number).toBe('ORD-0002');
    expect(o2Res.body.data.daily_order_number).toBe(2);
    expect(o2Res.body.data.order_serial_number).toBe(2);

    const k2Res = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ orderId: o2Res.body.data.id });
    expect(k2Res.status).toBe(201);
    expect(k2Res.body.data[0].kot_number).toBe('KOT-0002');
    expect(k2Res.body.data[0].daily_kot_number).toBe(2);
    expect(k2Res.body.data[0].kot_serial_number).toBe(2);

    // Simulate business day change (prior business date rolls forward to active IST business day)
    await pool.query(
      `UPDATE orders SET business_date = '2020-01-01'::date WHERE tenant_id = $1`,
      [tenantBId]
    );
    await pool.query(
      `UPDATE kot_tickets SET business_date = '2020-01-01'::date WHERE tenant_id = $1`,
      [tenantBId]
    );
    await pool.query(
      `UPDATE restaurant_settings
       SET order_seq_business_date = '2020-01-01'::date,
           kot_seq_business_date = '2020-01-01'::date
       WHERE tenant_id = $1`,
      [tenantBId]
    );

    // New Business Day - Daily KOT & Order reset to 1, while 1-based Serial keeps incrementing (3), and Invoice continues (INV-00002)!
    const o3Res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: bItemId, quantity: 1 }]
      });
    expect(o3Res.status).toBe(201);
    expect(o3Res.body.data.order_number).toBe('ORD-0001');
    expect(o3Res.body.data.daily_order_number).toBe(1);
    expect(o3Res.body.data.order_serial_number).toBe(3);

    const k3Res = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ orderId: o3Res.body.data.id });
    expect(k3Res.status).toBe(201);
    expect(k3Res.body.data[0].kot_number).toBe('KOT-0001');
    expect(k3Res.body.data[0].daily_kot_number).toBe(1);
    expect(k3Res.body.data[0].kot_serial_number).toBe(3);

    const inv2Res = await request(app)
      .post('/api/v1/billing/invoices')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ orderId: o3Res.body.data.id });
    expect(inv2Res.status).toBe(201);
    expect(inv2Res.body.data.invoice_number).toBe('INV-00002');

    // Custom Start No. via POS Settings updates next Order/KOT numbers cleanly
    const startCfgRes = await request(app)
      .patch('/api/v1/restaurant/pos-settings')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        openingTime: '18:00',
        closingTime: '03:00',
        dayResetTime: '04:00',
        orderDailyStartNumber: 101,
        orderRunningStartNumber: 1000,
        kotDailyStartNumber: 501,
        kotRunningStartNumber: 2000
      });
    expect(startCfgRes.status).toBe(200);
    expect(startCfgRes.body.data.sequenceStatus.nextOrderDailyNumber).toBe(101);
    expect(startCfgRes.body.data.sequenceStatus.nextOrderSerial).toBe(1000);
    expect(startCfgRes.body.data.sequenceStatus.nextKotDailyNumber).toBe(501);
    expect(startCfgRes.body.data.sequenceStatus.nextKotSerial).toBe(2000);

    const o4Res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ menuItemId: bItemId, quantity: 1 }]
      });
    expect(o4Res.status).toBe(201);
    expect(o4Res.body.data.order_number).toBe('ORD-0101');
    expect(o4Res.body.data.daily_order_number).toBe(101);
    expect(o4Res.body.data.order_serial_number).toBe(1000);

    const k4Res = await request(app)
      .post('/api/v1/kot/send')
      .set('Authorization', `Bearer ${tenantBToken}`)
      .send({ orderId: o4Res.body.data.id });
    expect(k4Res.status).toBe(201);
    expect(k4Res.body.data[0].kot_number).toBe('KOT-0501');
    expect(k4Res.body.data[0].daily_kot_number).toBe(501);
    expect(k4Res.body.data[0].kot_serial_number).toBe(2000);
  });

  it('27. Public Website CMS bootstrap, home, legal pages, blog & sitemap work cleanly without banned terminology', async () => {
    const bootRes = await request(app).get('/api/v1/public/website/bootstrap');
    expect(bootRes.status).toBe(200);
    expect(bootRes.body.data.settings.site_name).toBeTruthy();
    expect(Array.isArray(bootRes.body.data.plans)).toBe(true);
    expect(JSON.stringify(bootRes.body).toLowerCase()).not.toContain('saas');

    const homeRes = await request(app).get('/api/v1/public/website/home');
    expect(homeRes.status).toBe(200);
    expect(homeRes.body.data.settings.home_sections.hero.headline).toBeTruthy();
    expect(homeRes.body.data.testimonials.length).toBeGreaterThanOrEqual(3);
    expect(homeRes.body.data.faqs.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(homeRes.body).toLowerCase()).not.toContain('saas');

    const legalAliasRes = await request(app).get('/api/v1/public/website/pages/refund-policy');
    expect(legalAliasRes.status).toBe(200);
    expect(legalAliasRes.body.data.page.slug).toBe('refund-cancellation-policy');

    const blogListRes = await request(app).get('/api/v1/public/website/blog');
    expect(blogListRes.status).toBe(200);
    expect(blogListRes.body.data.items.length).toBeGreaterThanOrEqual(1);
    const firstSlug = blogListRes.body.data.items[0].slug;

    const blogPostRes = await request(app).get(`/api/v1/public/website/blog/${firstSlug}`);
    expect(blogPostRes.status).toBe(200);
    expect(blogPostRes.body.data.post.content_html).toBeTruthy();

    const sitemapRes = await request(app).get('/api/v1/public/website/sitemap-data');
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.body.data.pages.length).toBeGreaterThanOrEqual(15);
  });

  it('28. Super Admin Website CMS enforces auth, sanitizes HTML, validates JSON-LD schema, uploads media & tracks leads', async () => {
    // Tenant user cannot access Super Admin Website CMS
    const denied = await request(app)
      .get('/api/v1/super-admin/website/overview')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(denied.status).toBe(403);

    const ovRes = await request(app)
      .get('/api/v1/super-admin/website/overview')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data.stats.legal_pages).toBeGreaterThanOrEqual(8);

    // Settings update & restore
    const origSettingsRes = await request(app)
      .get('/api/v1/super-admin/website/settings')
      .set('Authorization', `Bearer ${superAdminToken}`);
    const origSiteName = origSettingsRes.body.data.site_name;

    const patchRes = await request(app)
      .patch('/api/v1/super-admin/website/settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ siteName: 'RestoKit Pos Live Smoke Brand' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.site_name).toBe('RestoKit Pos Live Smoke Brand');

    await request(app)
      .patch('/api/v1/super-admin/website/settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ siteName: origSiteName });

    // Schema JSON validation rejects malformed JSON
    const badSchemaRes = await request(app)
      .post('/api/v1/super-admin/website/pages')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        slug: 'bad-schema-page',
        title: 'Bad Schema Page',
        schemaJson: '{invalid-json'
      });
    expect(badSchemaRes.status).toBe(400);

    // Custom page creation sanitizes XSS tags
    const customSlug = `pos-checklist-${Date.now().toString().slice(-6)}`;
    const pageCreate = await request(app)
      .post('/api/v1/super-admin/website/pages')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        slug: customSlug,
        title: 'Restaurant Opening Checklist',
        pageType: 'custom',
        contentHtml: '<h2>Pre-Opening</h2><script>alert("xss")</script><p>Check thermal roll and KOT printers.</p>',
        schemaJson: { '@context': 'https://schema.org', '@type': 'WebPage', name: 'Checklist' }
      });
    expect(pageCreate.status).toBe(201);
    expect(pageCreate.body.data.content_html).toContain('<h2>Pre-Opening</h2>');
    expect(pageCreate.body.data.content_html).not.toContain('<script');

    // Public read returns sanitized custom page
    const pubCustom = await request(app).get(`/api/v1/public/website/pages/${customSlug}`);
    expect(pubCustom.status).toBe(200);
    expect(pubCustom.body.data.page.slug).toBe(customSlug);

    // Media upload & public retrieval
    const mediaUpload = await request(app)
      .post('/api/v1/super-admin/website/media/upload')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .field('title', 'Test Brand Banner')
      .field('folder', 'brand')
      .attach('file', TINY_PNG, 'banner.png');
    expect(mediaUpload.status).toBe(201);
    const mediaId = mediaUpload.body.data.id;

    const mediaFetch = await request(app).get(`/api/v1/public/website/media/${mediaId}/content`);
    expect(mediaFetch.status).toBe(200);

    // Public Inquiry & Newsletter -> Super Admin visibility -> Cleanup
    const inqEmail = `lead-${Date.now().toString().slice(-6)}@example.com`;
    const inqRes = await request(app).post('/api/v1/public/website/inquiries').send({
      inquiryType: 'demo',
      name: 'Kabir Verma',
      email: inqEmail,
      phone: '+91 9811122334',
      restaurantName: 'Royal Courtyard Cafe',
      preferredDate: '2026-12-30',
      preferredTime: '11:00 AM IST',
      message: 'Need 2-counter dine-in demo.'
    });
    expect(inqRes.status).toBe(201);
    const inqId = inqRes.body.data.inquiry.id;

    const subRes = await request(app).post('/api/v1/public/website/newsletter').send({
      email: inqEmail,
      source: 'footer'
    });
    expect(subRes.status).toBe(201);
    const subId = subRes.body.data.subscriber.id;

    const saInqList = await request(app)
      .get(`/api/v1/super-admin/website/inquiries?search=${encodeURIComponent(inqEmail)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saInqList.status).toBe(200);
    expect(saInqList.body.data.items.some((x: any) => x.id === inqId)).toBe(true);

    // Clean up test records
    await request(app)
      .delete(`/api/v1/super-admin/website/pages/${pageCreate.body.data.id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .delete(`/api/v1/super-admin/website/media/${mediaId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .delete(`/api/v1/super-admin/website/inquiries/${inqId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    await request(app)
      .delete(`/api/v1/super-admin/website/subscribers/${subId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
  });

  it('29. Kitchen Stations automatically include default Main Kitchen, support CRUD, and reassign items on delete', async () => {
    const listRes = await request(app)
      .get('/api/v1/menu/kitchen-stations')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(listRes.status).toBe(200);
    const defaultStation = listRes.body.data.find((s: any) => s.name === 'Main Kitchen');
    expect(defaultStation).toBeTruthy();
    expect(defaultStation.is_default).toBe(true);

    // Default Main Kitchen cannot be deleted
    const delDefaultRes = await request(app)
      .delete(`/api/v1/menu/kitchen-stations/${defaultStation.id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delDefaultRes.status).toBe(400);

    // Create a custom kitchen station (+ modal flow)
    const createSt = await request(app)
      .post('/api/v1/menu/kitchen-stations')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'Tandoor Counter', description: 'Flatbreads & kebabs' });
    expect(createSt.status).toBe(201);
    expect(createSt.body.data.name).toBe('Tandoor Counter');

    // Duplicate case-insensitive name rejected
    const dupSt = await request(app)
      .post('/api/v1/menu/kitchen-stations')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'tandoor counter' });
    expect(dupSt.status).toBe(409);

    // Create item assigned to new station & verify deletion reassigns item to Main Kitchen
    const itemRes = await request(app)
      .post('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        categoryId: tenantACatId,
        name: 'Tandoori Paneer',
        basePrice: 280,
        foodType: 'veg',
        kitchenStation: 'Tandoor Counter'
      });
    expect(itemRes.status).toBe(201);

    const delCustomRes = await request(app)
      .delete(`/api/v1/menu/kitchen-stations/${createSt.body.data.id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delCustomRes.status).toBe(200);
    expect(delCustomRes.body.data.reassignedItems).toBeGreaterThanOrEqual(1);

    const itemsAfter = await request(app)
      .get('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const moved = itemsAfter.body.data.find((i: any) => i.id === itemRes.body.data.id);
    expect(moved.kitchen_station).toBe('Main Kitchen');
  });

  it('30. Self-service user profile update and photo upload reflect cleanly in /auth/me', async () => {
    const profRes = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        fullName: 'Alpha Owner Updated',
        designation: 'Managing Director',
        mobile: '9876543211',
        email: 'owner@alphabistro.example'
      });
    expect(profRes.status).toBe(200);
    expect(profRes.body.data.session.fullName).toBe('Alpha Owner Updated');
    expect(profRes.body.data.session.designation).toBe('Managing Director');
    expect(profRes.body.data.session.mobile).toBe('9876543211');
    expect(profRes.body.data.session.email).toBe('owner@alphabistro.example');

    const photoRes = await request(app)
      .post('/api/v1/auth/profile/photo')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .attach('photo', TINY_PNG, { filename: 'avatar.png', contentType: 'image/png' });
    expect(photoRes.status).toBe(201);
    expect(photoRes.body.data.photoUrl).toBeTruthy();
    expect(photoRes.body.data.session.photoUrl).toBe(photoRes.body.data.photoUrl);

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.session.fullName).toBe('Alpha Owner Updated');
    expect(meRes.body.data.session.photoUrl).toBe(photoRes.body.data.photoUrl);
  });

  it('31. Restaurant signup seeds 4 default GST slabs (0, 5, 18, 40) and supports editing & deleting slabs with item reassignment', async () => {
    const listRes = await request(app)
      .get('/api/v1/restaurant/tax-rates')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(listRes.status).toBe(200);
    const rates = listRes.body.data.map((r: any) => Number(r.rate_percent));
    expect(rates).toEqual([0, 5, 18, 40]);

    const gst5 = listRes.body.data.find((r: any) => Number(r.rate_percent) === 5);
    const gst40 = listRes.body.data.find((r: any) => Number(r.rate_percent) === 40);
    expect(gst5?.is_default).toBe(true);
    expect(gst40).toBeTruthy();

    // Edit 40% slab name/rate and confirm cgst/sgst/igst update
    const patchRes = await request(app)
      .patch(`/api/v1/restaurant/tax-rates/${gst40.id}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'Luxury Beverage GST 40%', ratePercent: 40 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.name).toBe('Luxury Beverage GST 40%');
    expect(Number(patchRes.body.data.cgst_percent)).toBe(20);
    expect(Number(patchRes.body.data.sgst_percent)).toBe(20);

    // Cannot delete default slab directly
    const delDefaultRes = await request(app)
      .delete(`/api/v1/restaurant/tax-rates/${gst5.id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delDefaultRes.status).toBe(400);

    // Assign an item to the 40% slab, delete slab, and verify reassignment back to default 5% slab
    const taxedItem = await request(app)
      .post('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        categoryId: tenantACatId,
        name: 'Aerated Craft Cola',
        basePrice: 120,
        taxRateId: gst40.id,
        foodType: 'veg'
      });
    expect(taxedItem.status).toBe(201);

    const delCustomRes = await request(app)
      .delete(`/api/v1/restaurant/tax-rates/${gst40.id}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delCustomRes.status).toBe(200);
    expect(delCustomRes.body.data.reassignedItems).toBeGreaterThanOrEqual(1);

    const verifyItems = await request(app)
      .get('/api/v1/menu/items')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const movedItem = verifyItems.body.data.find((i: any) => i.id === taxedItem.body.data.id);
    expect(movedItem.tax_rate_id).toBe(gst5.id);
  });

  it('32. Temp POS drafts allocate no order numbers, checkout creates Order+KOT+Invoice atomically with idempotency, rollback preserves draft, and CSV savepoints isolate failures', async () => {
    const tblRes = await request(app)
      .post('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ tableNumber: 'T-DRAFT', capacity: 4 });
    expect(tblRes.status).toBe(201);
    const draftTableId = tblRes.body.data.id;

    const ordersBefore = await request(app)
      .get('/api/v1/orders?limit=500')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const initialOrderCount = Number(ordersBefore.body.data.total);

    // 1. Save a temp dine-in draft into pos_drafts: NO order #, NO invoice #, table stays available
    const draftPut = await request(app)
      .put('/api/v1/pos-drafts')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'dine_in',
        tableId: draftTableId,
        customerName: 'Draft Guest',
        customerPhone: '9876543219',
        items: [{ clientLineId: 'dl-1', menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(draftPut.status).toBe(200);
    expect(draftPut.body.data._isTempDraft).toBe(true);
    expect(draftPut.body.data.order_number).toBeNull();
    expect(draftPut.body.data.order_serial_number).toBeNull();
    expect(draftPut.body.data.grand_total).toBe('420.00');
    const draftId = draftPut.body.data.id;

    const ordersMid = await request(app)
      .get('/api/v1/orders?limit=500')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(Number(ordersMid.body.data.total)).toBe(initialOrderCount);

    const tablesMid = await request(app)
      .get('/api/v1/tables')
      .set('Authorization', `Bearer ${tenantAToken}`);
    const tDraftMid = tablesMid.body.data.find((t: any) => t.id === draftTableId);
    expect(tDraftMid.status).toBe('available');
    expect(tDraftMid.active_order_id).toBeNull();

    // 2. Rollback safety: failing checkout (e.g. non-existent item UUID) rolls back completely & keeps draft intact
    const badCheckout = await request(app)
      .post('/api/v1/orders/checkout')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        action: 'bill',
        idempotencyKey: `chk-fail-${Date.now()}`,
        draftId,
        orderType: 'dine_in',
        tableId: draftTableId,
        items: [{ menuItemId: '00000000-0000-4000-8000-000000000099', quantity: 1 }]
      });
    expect(badCheckout.status).toBe(400);

    const draftsAfterFail = await request(app)
      .get('/api/v1/pos-drafts')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(draftsAfterFail.body.data.some((d: any) => d.id === draftId)).toBe(true);

    // 3. Single atomic API checkout (action='bill'): creates Order + KOT + Invoice and deletes pos_drafts row
    const billKey = `chk-bill-${Date.now()}`;
    const checkoutBill = await request(app)
      .post('/api/v1/orders/checkout')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .set('Idempotency-Key', billKey)
      .send({
        action: 'bill',
        idempotencyKey: billKey,
        draftId,
        orderType: 'dine_in',
        tableId: draftTableId,
        items: [{ menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(checkoutBill.status).toBe(201);
    expect(checkoutBill.body.data.order.order_number).toBeTruthy();
    expect(checkoutBill.body.data.kotTickets.length).toBeGreaterThanOrEqual(1);
    expect(checkoutBill.body.data.invoice.invoice_number).toBeTruthy();
    expect(checkoutBill.body.data.draftDeleted).toBe(true);

    // Idempotent replay after network drop returns exact same order & invoice with zero duplicates
    const replayBill = await request(app)
      .post('/api/v1/orders/checkout')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .set('Idempotency-Key', billKey)
      .send({
        action: 'bill',
        idempotencyKey: billKey,
        draftId,
        orderType: 'dine_in',
        tableId: draftTableId,
        items: [{ menuItemId: tenantAItemId, quantity: 2 }]
      });
    expect(replayBill.status).toBe(201);
    expect(replayBill.body.data.idempotentReplay).toBe(true);
    expect(replayBill.body.data.order.id).toBe(checkoutBill.body.data.order.id);
    expect(replayBill.body.data.invoice.id).toBe(checkoutBill.body.data.invoice.id);

    const draftsAfterCommit = await request(app)
      .get('/api/v1/pos-drafts')
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(draftsAfterCommit.body.data.some((d: any) => d.id === draftId)).toBe(false);

    // 4. Draft discard deletes ONLY from pos_drafts cleanly, allocating zero orders
    const discardDraftPut = await request(app)
      .put('/api/v1/pos-drafts')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        orderType: 'takeaway',
        items: [{ clientLineId: 'tw-1', menuItemId: tenantAItemId, quantity: 1 }]
      });
    expect(discardDraftPut.status).toBe(200);
    const discardId = discardDraftPut.body.data.id;

    const delDraftRes = await request(app)
      .delete(`/api/v1/pos-drafts/${discardId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    expect(delDraftRes.status).toBe(200);

    // 5. CSV import savepoint keeps valid rows & audit log intact even when another row fails
    const csvRes = await request(app)
      .post('/api/v1/customers/import-csv')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        csvText: 'name,phone,email\nBadRow,123,bad\nSavepoint Valid Guest,9898989891,savepoint@example.com'
      });
    expect(csvRes.status).toBe(200);
    expect(csvRes.body.data.created).toBeGreaterThanOrEqual(1);
    expect(csvRes.body.data.errors.length).toBeGreaterThanOrEqual(1);
  });
});
