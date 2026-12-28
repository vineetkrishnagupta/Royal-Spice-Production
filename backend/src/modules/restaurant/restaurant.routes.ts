import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { loadAppConfig } from '../../config/config.js';
import {
  authenticate,
  requireActiveSubscription,
  requirePermission,
  requireTenantUser,
  withReqTenant
} from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { writeAuditLog } from '../../utils/audit.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import {
  optionalEmailSchema,
  optionalFssaiSchema,
  optionalGstinSchema,
  optionalIndianPhoneSchema,
  optionalPinCodeSchema
} from '../../utils/validators.js';
import { storeUploadedImage } from '../files/storage.service.js';
import { computeBusinessDate } from '../../utils/businessDay.js';
import { getTenantSequencePreview } from '../../utils/sequences.js';
import { normalizePosSettings, PosSettingsSchema } from './posSettings.js';
import { recalculateAndSaveOrder } from '../orders/orders.recalc.js';

export const restaurantRouter = Router();
const upload = multer({ storage: multer.memoryStorage() });

restaurantRouter.use(authenticate, requireTenantUser);

restaurantRouter.get('/profile', requirePermission('settings:view', 'pos:view', 'dashboard:view'), async (req, res, next) => {
  try {
    const data = await withReqTenant(req, async (client) => {
      const tenantRes = await client.query(
        `SELECT id, name, display_name, slug, business_type, status, onboarding_completed, onboarding_step, created_at
         FROM tenants WHERE id = $1`,
        [req.auth!.tenantId]
      );
      const settingsRes = await client.query(
        `SELECT * FROM restaurant_settings WHERE tenant_id = $1`,
        [req.auth!.tenantId]
      );
      const branchesRes = await client.query(
        `SELECT * FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC, name ASC`,
        [req.auth!.tenantId]
      );
      const taxRatesRes = await client.query(
        `SELECT tr.*,
                COALESCE(mi.cnt, 0)::int AS menu_items_count
         FROM tax_rates tr
         LEFT JOIN (
           SELECT tax_rate_id, COUNT(*)::int AS cnt
           FROM menu_items
           WHERE tenant_id = $1 AND archived_at IS NULL
           GROUP BY tax_rate_id
         ) mi ON mi.tax_rate_id = tr.id
         WHERE tr.tenant_id = $1
         ORDER BY tr.rate_percent ASC, tr.name ASC`,
        [req.auth!.tenantId]
      );
      const printersRes = await client.query(
        `SELECT p.*, b.name AS branch_name
         FROM printers p
         JOIN branches b ON b.id = p.branch_id
         WHERE p.tenant_id = $1
         ORDER BY p.printer_type ASC, p.name ASC`,
        [req.auth!.tenantId]
      );
      return {
        tenant: tenantRes.rows[0],
        settings: settingsRes.rows[0],
        posSettings: normalizePosSettings(settingsRes.rows[0]?.pos_settings),
        sequenceStatus: await getTenantSequencePreview(client, req.auth!.tenantId!),
        branches: branchesRes.rows,
        taxRates: taxRatesRes.rows,
        printers: printersRes.rows
      };
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  displayName: z.string().trim().min(2).max(150).optional(),
  businessType: z.string().trim().max(50).optional(),
  address: z.string().trim().max(500).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  pinCode: optionalPinCodeSchema,
  phone: optionalIndianPhoneSchema,
  email: optionalEmailSchema,
  gstin: optionalGstinSchema,
  fssaiNumber: optionalFssaiSchema,
  invoicePrefix: z.string().trim().min(1).max(20).optional(),
  kotPrefix: z.string().trim().min(1).max(20).optional(),
  orderPrefix: z.string().trim().min(1).max(20).optional(),
  dateFormat: z.string().trim().max(30).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  receiptHeader: z.string().trim().max(500).optional().nullable(),
  receiptFooter: z.string().trim().max(500).optional().nullable(),
  gstMode: z.enum(['cgst_sgst', 'igst']).optional(),
  gstPricingMode: z.enum(['included', 'excluded', 'product_wise']).optional(),
  taxInclusiveDefault: z.boolean().optional(),
  serviceChargeEnabled: z.boolean().optional(),
  serviceChargePercent: z.coerce.number().min(0).max(50).optional(),
  serviceChargeLabel: z.string().trim().min(1).max(80).optional(),
  serviceChargeDineInOnly: z.boolean().optional(),
  packagingChargeEnabled: z.boolean().optional(),
  packagingChargeType: z.enum(['flat', 'percent']).optional(),
  packagingChargeValue: z.coerce.number().min(0).max(10000).optional(),
  packagingChargeLabel: z.string().trim().min(1).max(80).optional(),
  packagingChargeApplyTo: z.enum(['takeaway_delivery', 'all']).optional(),
  deliveryChargeEnabled: z.boolean().optional(),
  deliveryChargeType: z.enum(['flat', 'percent']).optional(),
  deliveryChargeValue: z.coerce.number().min(0).max(10000).optional(),
  deliveryChargeLabel: z.string().trim().min(1).max(80).optional(),
  deliveryChargeFreeAbove: z.coerce.number().min(0).max(1000000).nullable().optional(),
  enableRoundOff: z.boolean().optional(),
  allowPartialPayments: z.boolean().optional(),
  allowSplitPayments: z.boolean().optional(),
  printPaperWidth: z.enum(['58mm', '80mm', 'A4']).optional(),
  showLogoOnReceipt: z.boolean().optional(),
  showReprintWatermark: z.boolean().optional(),
  upiId: z
    .string()
    .trim()
    .max(120)
    .refine(
      (v) => v === '' || /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(v),
      'Enter a valid UPI ID (e.g. name@okaxis)'
    )
    .optional()
    .nullable(),
  upiPayeeName: z.string().trim().max(120).optional().nullable(),
  showUpiQrOnBill: z.boolean().optional(),
  uiThemeMode: z.enum(['light', 'dark']).optional(),
  uiThemeAccent: z.enum(['orange', 'indigo', 'emerald', 'blue', 'rose', 'amber', 'teal', 'violet']).optional(),
  uiThemeSidebar: z.enum(['dark', 'light', 'brand']).optional()
});

restaurantRouter.patch(
  '/profile',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(UpdateProfileSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        if (b.name || b.displayName || b.businessType) {
          await client.query(
            `UPDATE tenants
             SET name = COALESCE($1, name),
                 display_name = COALESCE($2, display_name),
                 business_type = COALESCE($3, business_type)
             WHERE id = $4`,
            [b.name ?? null, b.displayName ?? null, b.businessType ?? null, req.auth!.tenantId]
          );
        }

        const curSettingsRes = await client.query<{
          address: string | null;
          city: string | null;
          state: string | null;
          pin_code: string | null;
          phone: string | null;
          email: string | null;
          gstin: string | null;
          fssai_number: string | null;
          receipt_header: string | null;
          receipt_footer: string | null;
          upi_id: string | null;
          upi_payee_name: string | null;
        }>(
          `SELECT address, city, state, pin_code, phone, email, gstin, fssai_number, receipt_header, receipt_footer, upi_id, upi_payee_name
           FROM restaurant_settings WHERE tenant_id = $1`,
          [req.auth!.tenantId]
        );
        const cur = curSettingsRes.rows[0];
        const resolveNullable = <K extends keyof NonNullable<typeof cur>>(
          incoming: string | null | undefined,
          key: K
        ) => (incoming !== undefined ? (incoming || null) : (cur?.[key] ?? null));

        const resolvedTaxInclusiveDefault = false;
        const resolvedGstPricingMode = 'product_wise';

        const settingsRes = await client.query(
          `UPDATE restaurant_settings
           SET address = $1,
               city = $2,
               state = $3,
               pin_code = $4,
               phone = $5,
               email = $6,
               gstin = $7,
               fssai_number = $8,
               invoice_prefix = COALESCE($9, invoice_prefix),
               kot_prefix = COALESCE($10, kot_prefix),
               order_prefix = COALESCE($11, order_prefix),
               date_format = COALESCE($12, date_format),
               time_format = COALESCE($13, time_format),
               receipt_header = $14,
               receipt_footer = $15,
               gst_mode = COALESCE($16, gst_mode),
               tax_inclusive_default = COALESCE($17, tax_inclusive_default),
               service_charge_enabled = COALESCE($18, service_charge_enabled),
               service_charge_percent = COALESCE($19, service_charge_percent),
               service_charge_label = COALESCE($20, service_charge_label),
               enable_round_off = COALESCE($21, enable_round_off),
               allow_partial_payments = COALESCE($22, allow_partial_payments),
               allow_split_payments = COALESCE($23, allow_split_payments),
               print_paper_width = COALESCE($24, print_paper_width),
               show_logo_on_receipt = COALESCE($25, show_logo_on_receipt),
               show_reprint_watermark = COALESCE($26, show_reprint_watermark),
               ui_theme_mode = COALESCE($27, ui_theme_mode),
               ui_theme_accent = COALESCE($28, ui_theme_accent),
               ui_theme_sidebar = COALESCE($29, ui_theme_sidebar),
               gst_pricing_mode = COALESCE($30, gst_pricing_mode),
               service_charge_dine_in_only = COALESCE($31, service_charge_dine_in_only),
               packaging_charge_enabled = COALESCE($32, packaging_charge_enabled),
               packaging_charge_type = COALESCE($33, packaging_charge_type),
               packaging_charge_value = COALESCE($34, packaging_charge_value),
               packaging_charge_label = COALESCE($35, packaging_charge_label),
               packaging_charge_apply_to = COALESCE($36, packaging_charge_apply_to),
               delivery_charge_enabled = COALESCE($37, delivery_charge_enabled),
               delivery_charge_type = COALESCE($38, delivery_charge_type),
               delivery_charge_value = COALESCE($39, delivery_charge_value),
               delivery_charge_label = COALESCE($40, delivery_charge_label),
               delivery_charge_free_above = CASE
                 WHEN $41::boolean THEN $42::numeric
                 ELSE delivery_charge_free_above
               END,
               upi_id = $43,
               upi_payee_name = $44,
               show_upi_qr_on_bill = COALESCE($45, show_upi_qr_on_bill)
           WHERE tenant_id = $46
           RETURNING *`,
          [
            resolveNullable(b.address, 'address'),
            resolveNullable(b.city, 'city'),
            resolveNullable(b.state, 'state'),
            resolveNullable(b.pinCode, 'pin_code'),
            resolveNullable(b.phone, 'phone'),
            resolveNullable(b.email, 'email'),
            resolveNullable(b.gstin, 'gstin'),
            resolveNullable(b.fssaiNumber, 'fssai_number'),
            b.invoicePrefix ?? null,
            b.kotPrefix ?? null,
            b.orderPrefix ?? null,
            b.dateFormat ?? null,
            b.timeFormat ?? null,
            resolveNullable(b.receiptHeader, 'receipt_header'),
            resolveNullable(b.receiptFooter, 'receipt_footer'),
            b.gstMode ?? null,
            resolvedTaxInclusiveDefault,
            b.serviceChargeEnabled ?? null,
            b.serviceChargePercent ?? null,
            b.serviceChargeLabel ?? null,
            b.enableRoundOff ?? null,
            b.allowPartialPayments ?? null,
            b.allowSplitPayments ?? null,
            b.printPaperWidth ?? null,
            b.showLogoOnReceipt ?? null,
            b.showReprintWatermark ?? null,
            b.uiThemeMode ?? null,
            b.uiThemeAccent ?? null,
            b.uiThemeSidebar ?? null,
            resolvedGstPricingMode,
            b.serviceChargeDineInOnly ?? null,
            b.packagingChargeEnabled ?? null,
            b.packagingChargeType ?? null,
            b.packagingChargeValue ?? null,
            b.packagingChargeLabel ?? null,
            b.packagingChargeApplyTo ?? null,
            b.deliveryChargeEnabled ?? null,
            b.deliveryChargeType ?? null,
            b.deliveryChargeValue ?? null,
            b.deliveryChargeLabel ?? null,
            b.deliveryChargeFreeAbove !== undefined,
            b.deliveryChargeFreeAbove === null ? null : b.deliveryChargeFreeAbove ?? null,
            resolveNullable(b.upiId, 'upi_id'),
            resolveNullable(b.upiPayeeName, 'upi_payee_name'),
            b.showUpiQrOnBill ?? null,
            req.auth!.tenantId
          ]
        );

        // Recalculate active unbilled open orders whenever billing/charge/GST rules change
        const pricingOrChargeTouched =
          b.gstPricingMode !== undefined ||
          b.taxInclusiveDefault !== undefined ||
          b.serviceChargeEnabled !== undefined ||
          b.serviceChargePercent !== undefined ||
          b.serviceChargeDineInOnly !== undefined ||
          b.packagingChargeEnabled !== undefined ||
          b.packagingChargeType !== undefined ||
          b.packagingChargeValue !== undefined ||
          b.packagingChargeApplyTo !== undefined ||
          b.deliveryChargeEnabled !== undefined ||
          b.deliveryChargeType !== undefined ||
          b.deliveryChargeValue !== undefined ||
          b.deliveryChargeFreeAbove !== undefined ||
          b.enableRoundOff !== undefined;

        if (pricingOrChargeTouched) {
          const openOrders = await client.query<{ id: string }>(
            `SELECT id FROM orders
             WHERE tenant_id = $1
               AND status IN ('draft', 'placed', 'preparing', 'ready', 'served')
             LIMIT 250`,
            [req.auth!.tenantId]
          );
          for (const openOrd of openOrders.rows) {
            await recalculateAndSaveOrder(client, req.auth!.tenantId!, openOrd.id);
          }
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'RESTAURANT_SETTINGS_UPDATED',
          entityType: 'restaurant_settings',
          entityId: settingsRes.rows[0]?.id,
          summary: 'Updated restaurant profile, GST, or invoice settings',
          metadata: { changedFields: Object.keys(b) },
          ipAddress: req.ip
        });

        return settingsRes.rows[0];
      });

      res.json({ success: true, data: { settings: updated } });
    } catch (err) {
      next(err);
    }
  }
);

restaurantRouter.post(
  '/logo',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  upload.single('logo'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new BadRequestError('Logo image file is required (field name: logo)');
      }
      const cfg = loadAppConfig();
      const stored = await storeUploadedImage({
        tenantId: req.auth!.tenantId!,
        entityType: 'logo',
        file: req.file,
        maxSizeMb: cfg.uploads.maxLogoSizeMb
      });

      const result = await withReqTenant(req, async (client) => {
        await client.query(
          `INSERT INTO file_uploads (
            id, tenant_id, uploaded_by_user_id, storage_provider, storage_bucket,
            storage_path, public_url, original_filename, mime_type, size_bytes, entity_type
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'logo')`,
          [
            stored.fileId,
            req.auth!.tenantId,
            req.auth!.userId,
            stored.storageProvider,
            stored.storageBucket,
            stored.storagePath,
            stored.publicUrl,
            req.file!.originalname,
            req.file!.mimetype,
            req.file!.size
          ]
        );

        await client.query(
          `UPDATE restaurant_settings SET logo_file_id = $1, logo_url = $2 WHERE tenant_id = $3`,
          [stored.fileId, stored.publicUrl, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'RESTAURANT_LOGO_UPLOADED',
          entityType: 'file_upload',
          entityId: stored.fileId,
          summary: `Uploaded restaurant logo (${req.file!.originalname})`,
          ipAddress: req.ip
        });

        return { logoUrl: stored.publicUrl, fileId: stored.fileId };
      });

      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

const OnboardingSchema = z.object({
  step: z.coerce.number().int().min(1).max(6),
  completed: z.boolean().optional()
});

restaurantRouter.post(
  '/onboarding',
  requirePermission('settings:manage'),
  validateBody(OnboardingSchema),
  async (req, res, next) => {
    try {
      const updated = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE tenants
           SET onboarding_step = $1,
               onboarding_completed = COALESCE($2, onboarding_completed)
           WHERE id = $3
           RETURNING id, onboarding_step, onboarding_completed`,
          [req.body.step, req.body.completed ?? null, req.auth!.tenantId]
        );
        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

// Tax Rates
const TaxRateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  ratePercent: z.coerce.number().min(0).max(100),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true)
});

restaurantRouter.get('/tax-rates', requirePermission('settings:view', 'menu:view', 'pos:view'), async (req, res, next) => {
  try {
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT tr.*,
                COALESCE(mi.cnt, 0)::int AS menu_items_count
         FROM tax_rates tr
         LEFT JOIN (
           SELECT tax_rate_id, COUNT(*)::int AS cnt
           FROM menu_items
           WHERE tenant_id = $1 AND archived_at IS NULL
           GROUP BY tax_rate_id
         ) mi ON mi.tax_rate_id = tr.id
         WHERE tr.tenant_id = $1
         ORDER BY tr.rate_percent ASC, tr.name ASC`,
        [req.auth!.tenantId]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

restaurantRouter.post(
  '/tax-rates',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(TaxRateSchema),
  async (req, res, next) => {
    try {
      const cfg = loadAppConfig();
      if (!cfg.gst.allowRestaurantOverrides) {
        throw new ForbiddenError('Tax slab overrides are disabled in platform configuration');
      }
      const { name, ratePercent, isDefault, isActive } = req.body;
      const half = Number((ratePercent / 2).toFixed(2));
      const row = await withReqTenant(req, async (client) => {
        if (isDefault) {
          await client.query(`UPDATE tax_rates SET is_default = FALSE WHERE tenant_id = $1`, [req.auth!.tenantId]);
        }
        const r = await client.query(
          `INSERT INTO tax_rates (tenant_id, name, rate_percent, cgst_percent, sgst_percent, igst_percent, is_default, is_active)
           VALUES ($1, $2, $3, $4, $4, $3, $5, $6) RETURNING *`,
          [req.auth!.tenantId, name, ratePercent, half, isDefault, isActive]
        );
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'TAX_RATE_CREATED',
          entityType: 'tax_rate',
          entityId: r.rows[0].id,
          summary: `Created GST slab "${name}" (${ratePercent}%)`,
          ipAddress: req.ip
        });
        return r.rows[0];
      });
      res.status(201).json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

restaurantRouter.patch(
  '/tax-rates/:id',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(TaxRateSchema.partial()),
  async (req, res, next) => {
    try {
      const cfg = loadAppConfig();
      if (!cfg.gst.allowRestaurantOverrides) {
        throw new ForbiddenError('Tax slab overrides are disabled in platform configuration');
      }
      const row = await withReqTenant(req, async (client) => {
        const existing = await client.query(`SELECT * FROM tax_rates WHERE id = $1 AND tenant_id = $2 FOR UPDATE`, [
          req.params.id,
          req.auth!.tenantId
        ]);
        if (!existing.rows[0]) throw new NotFoundError('Tax rate not found');
        if (req.body.isDefault === false && existing.rows[0].is_default) {
          throw new BadRequestError('Default GST slab cannot be unset directly. Mark another slab as default instead.');
        }
        if (req.body.isDefault) {
          await client.query(`UPDATE tax_rates SET is_default = FALSE WHERE tenant_id = $1`, [req.auth!.tenantId]);
        }

        const rate = req.body.ratePercent ?? Number(existing.rows[0].rate_percent);
        const half = Number((rate / 2).toFixed(2));
        const r = await client.query(
          `UPDATE tax_rates
           SET name = COALESCE($1, name),
               rate_percent = $2,
               cgst_percent = $3,
               sgst_percent = $3,
               igst_percent = $2,
               is_default = COALESCE($4, is_default),
               is_active = COALESCE($5, is_active)
           WHERE id = $6 AND tenant_id = $7 RETURNING *`,
          [
            req.body.name ?? null,
            rate,
            half,
            req.body.isDefault ?? null,
            req.body.isActive ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );
        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'TAX_RATE_UPDATED',
          entityType: 'tax_rate',
          entityId: r.rows[0].id,
          summary: `Updated GST slab "${r.rows[0].name}" (${r.rows[0].rate_percent}%)`,
          ipAddress: req.ip
        });
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

restaurantRouter.delete(
  '/tax-rates/:id',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  async (req, res, next) => {
    try {
      const cfg = loadAppConfig();
      if (!cfg.gst.allowRestaurantOverrides) {
        throw new ForbiddenError('Tax slab overrides are disabled in platform configuration');
      }
      const result = await withReqTenant(req, async (client) => {
        const curRes = await client.query(
          `SELECT * FROM tax_rates WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('GST slab not found');

        const countRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM tax_rates WHERE tenant_id = $1`,
          [req.auth!.tenantId]
        );
        if ((countRes.rows[0]?.cnt ?? 0) <= 1) {
          throw new BadRequestError('At least one GST slab is required.');
        }

        if (cur.is_default) {
          throw new BadRequestError('Default GST slab cannot be deleted. Set another slab as default first.');
        }

        const fallbackRes = await client.query<{ id: string; name: string }>(
          `SELECT id, name FROM tax_rates
           WHERE tenant_id = $1 AND id <> $2
           ORDER BY is_default DESC, rate_percent ASC
           LIMIT 1`,
          [req.auth!.tenantId, cur.id]
        );
        const fallback = fallbackRes.rows[0] ?? null;

        let reassignedItems = 0;
        if (fallback) {
          const moveRes = await client.query(
            `UPDATE menu_items SET tax_rate_id = $1
             WHERE tenant_id = $2 AND tax_rate_id = $3`,
            [fallback.id, req.auth!.tenantId, cur.id]
          );
          reassignedItems = moveRes.rowCount || 0;
        }

        await client.query(`DELETE FROM tax_rates WHERE id = $1 AND tenant_id = $2`, [
          cur.id,
          req.auth!.tenantId
        ]);

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'TAX_RATE_DELETED',
          entityType: 'tax_rate',
          entityId: cur.id,
          summary: `Deleted GST slab "${cur.name}" (${cur.rate_percent}%)${
            reassignedItems > 0 && fallback
              ? ` and reassigned ${reassignedItems} menu item(s) to "${fallback.name}"`
              : ''
          }`,
          ipAddress: req.ip
        });

        return {
          deleted: true,
          reassignedItems,
          fallbackSlabName: fallback?.name || null
        };
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Branches (Plan-limit enforced)
const BranchSchema = z.object({
  name: z.string().trim().min(2).max(150),
  code: z
    .string()
    .trim()
    .regex(/^[A-Z0-9_-]{2,40}$/i, 'Branch code may use letters, numbers, hyphens, or underscores')
    .toUpperCase(),
  address: z.string().trim().max(500).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  pinCode: optionalPinCodeSchema,
  phone: optionalIndianPhoneSchema,
  email: optionalEmailSchema,
  isActive: z.boolean().optional().default(true)
});

restaurantRouter.get('/branches', requirePermission('settings:view', 'pos:view', 'tables:view'), async (req, res, next) => {
  try {
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT * FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC, name ASC`,
        [req.auth!.tenantId]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

restaurantRouter.post(
  '/branches',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(BranchSchema),
  async (req, res, next) => {
    try {
      const row = await withReqTenant(req, async (client) => {
        const countRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM branches WHERE tenant_id = $1 AND archived_at IS NULL`,
          [req.auth!.tenantId]
        );
        const currentCount = Number(countRes.rows[0].cnt);
        const limit = req.auth!.subscription?.limits.branches ?? 1;
        if (currentCount >= limit) {
          throw new ForbiddenError(
            `Plan branch limit reached (${limit}). Upgrade your subscription to add more branches.`,
            'PLAN_LIMIT_REACHED'
          );
        }

        const r = await client.query(
          `INSERT INTO branches (tenant_id, name, code, address, city, state, pin_code, phone, email, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
          [
            req.auth!.tenantId,
            req.body.name,
            req.body.code,
            req.body.address ?? null,
            req.body.city ?? null,
            req.body.state ?? null,
            req.body.pinCode ?? null,
            req.body.phone ?? null,
            req.body.email || null,
            req.body.isActive
          ]
        );
        return r.rows[0];
      });
      res.status(201).json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

restaurantRouter.patch(
  '/branches/:id',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(BranchSchema.partial()),
  async (req, res, next) => {
    try {
      const row = await withReqTenant(req, async (client) => {
        const b = req.body;
        const curRes = await client.query<{
          address: string | null;
          city: string | null;
          state: string | null;
          pin_code: string | null;
          phone: string | null;
          email: string | null;
        }>(
          `SELECT address, city, state, pin_code, phone, email
           FROM branches WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!curRes.rows[0]) throw new NotFoundError('Branch not found');
        const cur = curRes.rows[0];
        const nextVal = <K extends keyof typeof cur>(val: string | null | undefined, key: K) =>
          val !== undefined ? (val || null) : cur[key];

        const r = await client.query(
          `UPDATE branches
           SET name = COALESCE($1, name),
               address = $2,
               city = $3,
               state = $4,
               pin_code = $5,
               phone = $6,
               email = $7,
               is_active = COALESCE($8, is_active)
           WHERE id = $9 AND tenant_id = $10 AND archived_at IS NULL RETURNING *`,
          [
            b.name ?? null,
            nextVal(b.address, 'address'),
            nextVal(b.city, 'city'),
            nextVal(b.state, 'state'),
            nextVal(b.pinCode, 'pin_code'),
            nextVal(b.phone, 'phone'),
            nextVal(b.email, 'email'),
            b.isActive ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

// Printers
const PrinterSchema = z.object({
  branchId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(100),
  printerType: z.enum(['receipt', 'kot', 'token']),
  stationName: z.string().trim().max(80).optional().nullable(),
  paperWidth: z.enum(['58mm', '80mm', 'A4']).default('80mm'),
  connectionType: z.enum(['browser_print', 'local_bridge_planned']).default('browser_print'),
  notes: z.string().trim().max(300).optional().nullable(),
  isDefault: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true)
});

restaurantRouter.get('/printers', requirePermission('settings:view', 'pos:view', 'kot:view'), async (req, res, next) => {
  try {
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT * FROM printers WHERE tenant_id = $1 ORDER BY printer_type ASC, is_default DESC, name ASC`,
        [req.auth!.tenantId]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

restaurantRouter.post(
  '/printers',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(PrinterSchema),
  async (req, res, next) => {
    try {
      const row = await withReqTenant(req, async (client) => {
        let branchId = req.body.branchId || req.auth!.branchId;
        if (!branchId) {
          const bRes = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
            [req.auth!.tenantId]
          );
          branchId = bRes.rows[0]?.id;
        }
        if (!branchId) throw new BadRequestError('Branch is required');

        if (req.body.isDefault) {
          await client.query(
            `UPDATE printers SET is_default = FALSE WHERE tenant_id = $1 AND printer_type = $2`,
            [req.auth!.tenantId, req.body.printerType]
          );
        }

        const r = await client.query(
          `INSERT INTO printers (tenant_id, branch_id, name, printer_type, station_name, paper_width, connection_type, notes, is_default, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
          [
            req.auth!.tenantId,
            branchId,
            req.body.name,
            req.body.printerType,
            req.body.stationName ?? null,
            req.body.paperWidth,
            req.body.connectionType,
            req.body.notes ?? null,
            req.body.isDefault,
            req.body.isActive
          ]
        );
        return r.rows[0];
      });
      res.status(201).json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

restaurantRouter.delete(
  '/printers/:id',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  async (req, res, next) => {
    try {
      await withReqTenant(req, async (client) => {
        const r = await client.query(`DELETE FROM printers WHERE id = $1 AND tenant_id = $2`, [
          req.params.id,
          req.auth!.tenantId
        ]);
        if (!r.rowCount) throw new NotFoundError('Printer not found');
      });
      res.json({ success: true, data: { deleted: true } });
    } catch (err) {
      next(err);
    }
  }
);

const UpdateThemeSchema = z.object({
  mode: z.enum(['light', 'dark', 'system']),
  accent: z.enum(['orange', 'indigo', 'emerald', 'blue', 'rose', 'amber', 'teal', 'violet']),
  sidebar: z.enum(['dark', 'light', 'brand'])
});

restaurantRouter.patch(
  '/theme',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(UpdateThemeSchema),
  async (req, res, next) => {
    try {
      const { mode, accent, sidebar } = req.body as z.infer<typeof UpdateThemeSchema>;
      const updated = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE restaurant_settings
           SET ui_theme_mode = $1,
               ui_theme_accent = $2,
               ui_theme_sidebar = $3
           WHERE tenant_id = $4
           RETURNING ui_theme_mode, ui_theme_accent, ui_theme_sidebar`,
          [mode, accent, sidebar, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'RESTAURANT_THEME_UPDATED',
          entityType: 'restaurant_settings',
          summary: `Updated restaurant UI theme (${mode}, ${accent}, ${sidebar} sidebar)`,
          metadata: { mode, accent, sidebar },
          ipAddress: req.ip
        });

        return r.rows[0];
      });

      res.json({
        success: true,
        data: {
          theme: {
            mode: updated.ui_theme_mode,
            accent: updated.ui_theme_accent,
            sidebar: updated.ui_theme_sidebar
          }
        }
      });
    } catch (err) {
      next(err);
    }
  }
);

restaurantRouter.patch(
  '/pos-settings',
  requireActiveSubscription,
  requirePermission('settings:manage'),
  validateBody(PosSettingsSchema),
  async (req, res, next) => {
    try {
      const nextPosSettings = normalizePosSettings(req.body);
      const updated = await withReqTenant(req, async (client) => {
        const curRes = await client.query<{
          pos_settings: unknown;
          timezone: string | null;
          order_seq_business_date: string | null;
          order_daily_seq: number;
          next_order_serial: number;
          kot_seq_business_date: string | null;
          kot_daily_seq: number;
          next_kot_serial: number;
        }>(
          `SELECT pos_settings,
                  timezone,
                  TO_CHAR(order_seq_business_date, 'YYYY-MM-DD') AS order_seq_business_date,
                  order_daily_seq,
                  next_order_serial,
                  TO_CHAR(kot_seq_business_date, 'YYYY-MM-DD') AS kot_seq_business_date,
                  kot_daily_seq,
                  next_kot_serial
           FROM restaurant_settings
           WHERE tenant_id = $1
           FOR UPDATE`,
          [req.auth!.tenantId]
        );

        const cur = curRes.rows[0];
        const prevPosSettings = normalizePosSettings(cur?.pos_settings);
        const tz = cur?.timezone || 'Asia/Kolkata';
        const activeBizDate = computeBusinessDate(new Date(), nextPosSettings.dayResetTime, tz);

        const [ordAgg, kotAgg] = await Promise.all([
          client.query<{ max_day: number | null; max_serial: number | null }>(
            `SELECT
               MAX(daily_order_number) FILTER (WHERE business_date = $2::date)::int AS max_day,
               MAX(order_serial_number)::int AS max_serial
             FROM orders
             WHERE tenant_id = $1`,
            [req.auth!.tenantId, activeBizDate]
          ),
          client.query<{ max_day: number | null; max_serial: number | null }>(
            `SELECT
               MAX(daily_kot_number) FILTER (WHERE business_date = $2::date)::int AS max_day,
               MAX(kot_serial_number)::int AS max_serial
             FROM kot_tickets
             WHERE tenant_id = $1`,
            [req.auth!.tenantId, activeBizDate]
          )
        ]);

        let nextOrderBizDate = cur?.order_seq_business_date ?? null;
        let nextOrderDaily = Number(cur?.order_daily_seq ?? nextPosSettings.orderDailyStartNumber);
        if (nextPosSettings.orderDailyStartNumber !== prevPosSettings.orderDailyStartNumber) {
          const minDayOrd = ordAgg.rows[0]?.max_day !== null && ordAgg.rows[0]?.max_day !== undefined
            ? Number(ordAgg.rows[0].max_day) + 1
            : 0;
          nextOrderBizDate = activeBizDate;
          nextOrderDaily = Math.max(minDayOrd, nextPosSettings.orderDailyStartNumber);
        }

        let nextOrderSerial = Math.max(1, Number(cur?.next_order_serial ?? 1));
        if (nextPosSettings.orderRunningStartNumber !== prevPosSettings.orderRunningStartNumber) {
          const minOrdSerial = ordAgg.rows[0]?.max_serial !== null && ordAgg.rows[0]?.max_serial !== undefined
            ? Number(ordAgg.rows[0].max_serial) + 1
            : 1;
          nextOrderSerial = Math.max(minOrdSerial, nextPosSettings.orderRunningStartNumber);
        }

        let nextKotBizDate = cur?.kot_seq_business_date ?? null;
        let nextKotDaily = Number(cur?.kot_daily_seq ?? nextPosSettings.kotDailyStartNumber);
        if (nextPosSettings.kotDailyStartNumber !== prevPosSettings.kotDailyStartNumber) {
          const minDayKot = kotAgg.rows[0]?.max_day !== null && kotAgg.rows[0]?.max_day !== undefined
            ? Number(kotAgg.rows[0].max_day) + 1
            : 0;
          nextKotBizDate = activeBizDate;
          nextKotDaily = Math.max(minDayKot, nextPosSettings.kotDailyStartNumber);
        }

        let nextKotSerial = Math.max(1, Number(cur?.next_kot_serial ?? 1));
        if (nextPosSettings.kotRunningStartNumber !== prevPosSettings.kotRunningStartNumber) {
          const minKotSerial = kotAgg.rows[0]?.max_serial !== null && kotAgg.rows[0]?.max_serial !== undefined
            ? Number(kotAgg.rows[0].max_serial) + 1
            : 1;
          nextKotSerial = Math.max(minKotSerial, nextPosSettings.kotRunningStartNumber);
        }

        const r = await client.query<{ pos_settings: unknown }>(
          `UPDATE restaurant_settings
           SET pos_settings = $1::jsonb,
               allow_split_payments = $8,
               order_seq_business_date = $2::date,
               order_daily_seq = $3,
               next_order_seq = $3,
               next_order_serial = $4,
               kot_seq_business_date = $5::date,
               kot_daily_seq = $6,
               next_kot_seq = $6,
               next_kot_serial = $7
           WHERE tenant_id = $9
           RETURNING pos_settings`,
          [
            JSON.stringify(nextPosSettings),
            nextOrderBizDate,
            nextOrderDaily,
            nextOrderSerial,
            nextKotBizDate,
            nextKotDaily,
            nextKotSerial,
            nextPosSettings.enableSplitPayments,
            req.auth!.tenantId
          ]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'RESTAURANT_POS_SETTINGS_UPDATED',
          entityType: 'restaurant_settings',
          summary: `Updated POS workflow, business timing (${nextPosSettings.openingTime}-${nextPosSettings.closingTime}, reset ${nextPosSettings.dayResetTime}), and start numbers`,
          metadata: nextPosSettings as unknown as Record<string, unknown>,
          ipAddress: req.ip
        });

        return {
          posSettings: normalizePosSettings(r.rows[0]?.pos_settings ?? nextPosSettings),
          sequenceStatus: await getTenantSequencePreview(client, req.auth!.tenantId!)
        };
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);
