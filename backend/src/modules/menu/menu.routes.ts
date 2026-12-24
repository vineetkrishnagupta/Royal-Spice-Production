import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { runInSavepoint } from '../../db/pool.js';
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
import {
  buildCsv,
  extractCsvTextFromUpload,
  parseBoolCsv,
  parseCsv,
  pickCsvField
} from '../../utils/csv.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors.js';
import { storeUploadedImage } from '../files/storage.service.js';

export const menuRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }
});

menuRouter.use(authenticate, requireTenantUser);

// Categories
const CategorySchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
  isActive: z.boolean().optional().default(true)
});

menuRouter.get('/categories', requirePermission('menu:view', 'pos:view', 'kot:view'), async (req, res, next) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const activeOnly = req.query.activeOnly === 'true';
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT c.*,
                (SELECT COUNT(*)::int FROM menu_items m WHERE m.category_id = c.id AND m.archived_at IS NULL) AS item_count
         FROM categories c
         WHERE c.tenant_id = $1
           ${includeArchived ? '' : 'AND c.archived_at IS NULL'}
           ${activeOnly ? 'AND c.is_active = TRUE' : ''}
         ORDER BY c.sort_order ASC, c.name ASC`,
        [req.auth!.tenantId]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

menuRouter.post(
  '/categories',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(CategorySchema),
  async (req, res, next) => {
    try {
      const row = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `INSERT INTO categories (tenant_id, name, description, sort_order, is_active)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [req.auth!.tenantId, req.body.name, req.body.description ?? null, req.body.sortOrder, req.body.isActive]
        );
        return r.rows[0];
      });
      res.status(201).json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.patch(
  '/categories/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(CategorySchema.partial()),
  async (req, res, next) => {
    try {
      const row = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE categories
           SET name = COALESCE($1, name),
               description = COALESCE($2, description),
               sort_order = COALESCE($3, sort_order),
               is_active = COALESCE($4, is_active)
           WHERE id = $5 AND tenant_id = $6 AND archived_at IS NULL RETURNING *`,
          [
            req.body.name ?? null,
            req.body.description ?? null,
            req.body.sortOrder ?? null,
            req.body.isActive ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );
        if (!r.rows[0]) throw new NotFoundError('Category not found');
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

const DeleteCategoryOptionsSchema = z.object({
  itemAction: z.enum(['move', 'delete']).optional(),
  targetCategoryId: z.string().uuid().optional()
});

menuRouter.delete(
  '/categories/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  async (req, res, next) => {
    try {
      const rawInput = {
        ...(req.body && typeof req.body === 'object' ? req.body : {}),
        ...(typeof req.query.itemAction === 'string' ? { itemAction: req.query.itemAction } : {}),
        ...(typeof req.query.targetCategoryId === 'string' ? { targetCategoryId: req.query.targetCategoryId } : {})
      };
      const parsed = DeleteCategoryOptionsSchema.safeParse(rawInput);
      if (!parsed.success) {
        throw new BadRequestError('Invalid category delete options');
      }
      const { itemAction, targetCategoryId } = parsed.data;

      const result = await withReqTenant(req, async (client) => {
        const catRes = await client.query<{ id: string; name: string }>(
          `SELECT id, name FROM categories WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        const category = catRes.rows[0];
        if (!category) throw new NotFoundError('Category not found');

        const itemsRes = await client.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM menu_items WHERE category_id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        const itemCount = Number(itemsRes.rows[0].cnt);
        let movedItems = 0;
        let archivedItems = 0;

        if (itemCount > 0) {
          if (itemAction === 'move') {
            if (!targetCategoryId || targetCategoryId === req.params.id) {
              throw new BadRequestError('Please select a different destination category to move menu items');
            }
            const targetRes = await client.query<{ id: string; name: string }>(
              `SELECT id, name FROM categories WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
              [targetCategoryId, req.auth!.tenantId]
            );
            const targetCat = targetRes.rows[0];
            if (!targetCat) {
              throw new BadRequestError('Destination category not found');
            }
            const moveUpd = await client.query(
              `UPDATE menu_items SET category_id = $1 WHERE category_id = $2 AND tenant_id = $3 AND archived_at IS NULL`,
              [targetCategoryId, req.params.id, req.auth!.tenantId]
            );
            movedItems = moveUpd.rowCount || 0;
          } else if (itemAction === 'delete') {
            const delUpd = await client.query(
              `UPDATE menu_items
               SET archived_at = NOW(), is_available = FALSE, is_active = FALSE
               WHERE category_id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
              [req.params.id, req.auth!.tenantId]
            );
            archivedItems = delUpd.rowCount || 0;
          } else {
            throw new BadRequestError(
              'Category has menu items. Choose to switch them to another category or delete them.'
            );
          }
        }

        await client.query(
          `UPDATE categories SET archived_at = NOW(), is_active = FALSE WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action:
            movedItems > 0
              ? 'CATEGORY_ARCHIVED_ITEMS_MOVED'
              : archivedItems > 0
              ? 'CATEGORY_AND_ITEMS_ARCHIVED'
              : 'CATEGORY_ARCHIVED',
          entityType: 'category',
          entityId: category.id,
          summary: `Deleted category "${category.name}" (moved: ${movedItems}, archived items: ${archivedItems})`,
          ipAddress: req.ip
        });

        return { archived: true, movedItems, archivedItems };
      });

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// Modifiers
const ModifierSchema = z.object({
  name: z.string().trim().min(1).max(100),
  selectionType: z.enum(['single', 'multiple']).default('multiple'),
  isRequired: z.boolean().default(false),
  minSelect: z.coerce.number().int().min(0).default(0),
  maxSelect: z.coerce.number().int().min(1).default(5),
  options: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(100),
        priceDelta: z.coerce.number().min(0).default(0),
        foodType: z.enum(['veg', 'non_veg', 'egg']).default('veg'),
        isAvailable: z.boolean().default(true)
      })
    )
    .min(1)
});

menuRouter.get('/modifiers', requirePermission('menu:view', 'pos:view'), async (req, res, next) => {
  try {
    const rows = await withReqTenant(req, async (client) => {
      const r = await client.query(
        `SELECT m.*,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'id', mo.id,
                      'name', mo.name,
                      'price_delta', mo.price_delta,
                      'food_type', mo.food_type,
                      'is_available', mo.is_available,
                      'sort_order', mo.sort_order
                    ) ORDER BY mo.sort_order ASC, mo.name ASC
                  ) FILTER (WHERE mo.id IS NOT NULL),
                  '[]'
                ) AS options
         FROM modifiers m
         LEFT JOIN modifier_options mo ON mo.modifier_id = m.id
         WHERE m.tenant_id = $1 AND m.archived_at IS NULL
         GROUP BY m.id
         ORDER BY m.name ASC`,
        [req.auth!.tenantId]
      );
      return r.rows;
    });
    res.json({ success: true, data: rows });
  } catch (err) {
    next(err);
  }
});

menuRouter.post(
  '/modifiers',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(ModifierSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const created = await withReqTenant(req, async (client) => {
        const modRes = await client.query(
          `INSERT INTO modifiers (tenant_id, name, selection_type, is_required, min_select, max_select)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [req.auth!.tenantId, b.name, b.selectionType, b.isRequired, b.minSelect, b.maxSelect]
        );
        const modId = modRes.rows[0].id;
        for (let i = 0; i < b.options.length; i++) {
          const opt = b.options[i];
          await client.query(
            `INSERT INTO modifier_options (tenant_id, modifier_id, name, price_delta, food_type, is_available, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [req.auth!.tenantId, modId, opt.name, opt.priceDelta, opt.foodType, opt.isAvailable, i + 1]
          );
        }
        return modRes.rows[0];
      });
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.patch(
  '/modifiers/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(ModifierSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const modRes = await client.query(
          `UPDATE modifiers
           SET name = COALESCE($1, name),
               selection_type = COALESCE($2, selection_type),
               is_required = COALESCE($3, is_required),
               min_select = COALESCE($4, min_select),
               max_select = COALESCE($5, max_select)
           WHERE id = $6 AND tenant_id = $7 AND archived_at IS NULL RETURNING *`,
          [
            b.name ?? null,
            b.selectionType ?? null,
            b.isRequired ?? null,
            b.minSelect ?? null,
            b.maxSelect ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );
        if (!modRes.rows[0]) throw new NotFoundError('Modifier group not found');

        if (b.options) {
          await client.query(`DELETE FROM modifier_options WHERE modifier_id = $1 AND tenant_id = $2`, [
            req.params.id,
            req.auth!.tenantId
          ]);
          for (let i = 0; i < b.options.length; i++) {
            const opt = b.options[i];
            await client.query(
              `INSERT INTO modifier_options (tenant_id, modifier_id, name, price_delta, food_type, is_available, sort_order)
               VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [req.auth!.tenantId, req.params.id, opt.name, opt.priceDelta, opt.foodType, opt.isAvailable, i + 1]
            );
          }
        }
        return modRes.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.delete(
  '/modifiers/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  async (req, res, next) => {
    try {
      await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE modifiers SET archived_at = NOW(), is_active = FALSE WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!r.rowCount) throw new NotFoundError('Modifier group not found');
      });
      res.json({ success: true, data: { archived: true } });
    } catch (err) {
      next(err);
    }
  }
);

// Menu Items
const VariantInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  sku: z.string().trim().max(60).optional().nullable(),
  price: z.coerce.number().min(0),
  isDefault: z.boolean().optional().default(false),
  isAvailable: z.boolean().optional().default(true)
});

const MenuItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(500).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  basePrice: z.coerce.number().min(0),
  taxRateId: z.string().uuid().optional().nullable(),
  taxInclusive: z.boolean().optional().default(false),
  foodType: z.enum(['veg', 'non_veg', 'egg']).default('veg'),
  kitchenStation: z.string().trim().min(1).max(80).default('Main Kitchen'),
  isAvailable: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
  variants: z.array(VariantInputSchema).optional(),
  modifierIds: z.array(z.string().uuid()).optional()
});

menuRouter.get('/items', requirePermission('menu:view', 'pos:view', 'kot:view'), async (req, res, next) => {
  try {
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const foodType = typeof req.query.foodType === 'string' ? req.query.foodType : undefined;
    const availableOnly = req.query.available === 'true';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const items = await withReqTenant(req, async (client) => {
      const params: unknown[] = [req.auth!.tenantId];
      let where = `m.tenant_id = $1 AND m.archived_at IS NULL`;
      if (categoryId) {
        params.push(categoryId);
        where += ` AND m.category_id = $${params.length}`;
      }
      if (foodType && ['veg', 'non_veg', 'egg'].includes(foodType)) {
        params.push(foodType);
        where += ` AND m.food_type = $${params.length}`;
      }
      if (availableOnly) {
        where += ` AND m.is_available = TRUE AND m.is_active = TRUE AND c.archived_at IS NULL AND c.is_active = TRUE`;
      }
      if (search) {
        params.push(`%${search}%`);
        where += ` AND (m.name ILIKE $${params.length} OR m.sku ILIKE $${params.length})`;
      }

      const itemsRes = await client.query(
        `SELECT m.*,
                c.name AS category_name,
                tr.name AS tax_rate_name,
                COALESCE(tr.rate_percent, 0) AS tax_rate_percent
         FROM menu_items m
         JOIN categories c ON c.id = m.category_id
         LEFT JOIN tax_rates tr ON tr.id = m.tax_rate_id
         WHERE ${where}
         ORDER BY c.sort_order ASC, m.sort_order ASC, m.name ASC`,
        params
      );

      if (itemsRes.rows.length === 0) return [];
      const itemIds = itemsRes.rows.map((r) => r.id);

      const variantsRes = await client.query(
        `SELECT * FROM item_variants
         WHERE tenant_id = $1 AND menu_item_id = ANY($2::uuid[]) AND archived_at IS NULL
         ORDER BY sort_order ASC, price ASC`,
        [req.auth!.tenantId, itemIds]
      );

      const modLinksRes = await client.query(
        `SELECT mim.menu_item_id, mod.id, mod.name, mod.selection_type, mod.is_required, mod.min_select, mod.max_select,
                COALESCE(
                  json_agg(
                    json_build_object(
                      'id', mo.id,
                      'name', mo.name,
                      'price_delta', mo.price_delta,
                      'food_type', mo.food_type,
                      'is_available', mo.is_available
                    ) ORDER BY mo.sort_order ASC
                  ) FILTER (WHERE mo.id IS NOT NULL),
                  '[]'
                ) AS options
         FROM menu_item_modifiers mim
         JOIN modifiers mod ON mod.id = mim.modifier_id AND mod.archived_at IS NULL
         LEFT JOIN modifier_options mo ON mo.modifier_id = mod.id
         WHERE mim.tenant_id = $1 AND mim.menu_item_id = ANY($2::uuid[])
         GROUP BY mim.menu_item_id, mod.id, mim.sort_order
         ORDER BY mim.sort_order ASC`,
        [req.auth!.tenantId, itemIds]
      );

      const variantsMap = new Map<string, unknown[]>();
      for (const v of variantsRes.rows) {
        const list = variantsMap.get(v.menu_item_id) || [];
        list.push(v);
        variantsMap.set(v.menu_item_id, list);
      }

      const modsMap = new Map<string, unknown[]>();
      for (const ml of modLinksRes.rows) {
        const list = modsMap.get(ml.menu_item_id) || [];
        list.push(ml);
        modsMap.set(ml.menu_item_id, list);
      }

      return itemsRes.rows.map((item) => ({
        ...item,
        variants: variantsMap.get(item.id) || [],
        modifiers: modsMap.get(item.id) || []
      }));
    });

    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

menuRouter.post(
  '/items',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(MenuItemSchema),
  async (req, res, next) => {
    try {
      const b = req.body;
      const item = await withReqTenant(req, async (client) => {
        const catCheck = await client.query(
          `SELECT id FROM categories WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [b.categoryId, req.auth!.tenantId]
        );
        if (!catCheck.rows[0]) throw new BadRequestError('Invalid category');

        let taxRateId = b.taxRateId ?? null;
        if (!taxRateId) {
          const defTax = await client.query<{ id: string }>(
            `SELECT id FROM tax_rates WHERE tenant_id = $1 AND is_default = TRUE LIMIT 1`,
            [req.auth!.tenantId]
          );
          taxRateId = defTax.rows[0]?.id ?? null;
        }

        const itemRes = await client.query(
          `INSERT INTO menu_items (
            tenant_id, category_id, name, description, sku, base_price, tax_rate_id,
            tax_inclusive, food_type, kitchen_station, is_available, is_active, sort_order
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
          [
            req.auth!.tenantId,
            b.categoryId,
            b.name,
            b.description ?? null,
            b.sku ?? null,
            b.basePrice,
            taxRateId,
            b.taxInclusive,
            b.foodType,
            b.kitchenStation,
            b.isAvailable,
            b.isActive,
            b.sortOrder
          ]
        );
        const itemId = itemRes.rows[0].id;

        if (b.variants && b.variants.length > 0) {
          for (let i = 0; i < b.variants.length; i++) {
            const v = b.variants[i];
            await client.query(
              `INSERT INTO item_variants (tenant_id, menu_item_id, name, sku, price, is_default, is_available, sort_order)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [req.auth!.tenantId, itemId, v.name, v.sku ?? null, v.price, v.isDefault, v.isAvailable, i + 1]
            );
          }
        }

        if (b.modifierIds && b.modifierIds.length > 0) {
          for (let i = 0; i < b.modifierIds.length; i++) {
            await client.query(
              `INSERT INTO menu_item_modifiers (tenant_id, menu_item_id, modifier_id, sort_order)
               VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
              [req.auth!.tenantId, itemId, b.modifierIds[i], i + 1]
            );
          }
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'MENU_ITEM_CREATED',
          entityType: 'menu_item',
          entityId: itemId,
          summary: `Created menu item "${b.name}" (₹${b.basePrice})`,
          ipAddress: req.ip
        });

        return itemRes.rows[0];
      });
      res.status(201).json({ success: true, data: item });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.patch(
  '/items/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(MenuItemSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body;
      const updated = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE menu_items
           SET category_id = COALESCE($1, category_id),
               name = COALESCE($2, name),
               description = COALESCE($3, description),
               sku = COALESCE($4, sku),
               base_price = COALESCE($5, base_price),
               tax_rate_id = COALESCE($6, tax_rate_id),
               tax_inclusive = COALESCE($7, tax_inclusive),
               food_type = COALESCE($8, food_type),
               kitchen_station = COALESCE($9, kitchen_station),
               is_available = COALESCE($10, is_available),
               is_active = COALESCE($11, is_active),
               sort_order = COALESCE($12, sort_order)
           WHERE id = $13 AND tenant_id = $14 AND archived_at IS NULL RETURNING *`,
          [
            b.categoryId ?? null,
            b.name ?? null,
            b.description === undefined ? null : b.description,
            b.sku === undefined ? null : b.sku,
            b.basePrice ?? null,
            b.taxRateId === undefined ? null : b.taxRateId,
            b.taxInclusive ?? null,
            b.foodType ?? null,
            b.kitchenStation ?? null,
            b.isAvailable ?? null,
            b.isActive ?? null,
            b.sortOrder ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );
        if (!r.rows[0]) throw new NotFoundError('Menu item not found');

        if (b.variants) {
          await client.query(
            `UPDATE item_variants SET archived_at = NOW() WHERE menu_item_id = $1 AND tenant_id = $2`,
            [req.params.id, req.auth!.tenantId]
          );
          for (let i = 0; i < b.variants.length; i++) {
            const v = b.variants[i];
            await client.query(
              `INSERT INTO item_variants (tenant_id, menu_item_id, name, sku, price, is_default, is_available, sort_order)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [req.auth!.tenantId, req.params.id, v.name, v.sku ?? null, v.price, v.isDefault, v.isAvailable, i + 1]
            );
          }
        }

        if (b.modifierIds) {
          await client.query(
            `DELETE FROM menu_item_modifiers WHERE menu_item_id = $1 AND tenant_id = $2`,
            [req.params.id, req.auth!.tenantId]
          );
          for (let i = 0; i < b.modifierIds.length; i++) {
            await client.query(
              `INSERT INTO menu_item_modifiers (tenant_id, menu_item_id, modifier_id, sort_order)
               VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
              [req.auth!.tenantId, req.params.id, b.modifierIds[i], i + 1]
            );
          }
        }

        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.patch(
  '/items/:id/availability',
  requireActiveSubscription,
  requirePermission('menu:manage', 'kot:update_status'),
  validateBody(z.object({ isAvailable: z.boolean() })),
  async (req, res, next) => {
    try {
      const row = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE menu_items SET is_available = $1 WHERE id = $2 AND tenant_id = $3 AND archived_at IS NULL RETURNING id, name, is_available`,
          [req.body.isAvailable, req.params.id, req.auth!.tenantId]
        );
        if (!r.rows[0]) throw new NotFoundError('Menu item not found');
        return r.rows[0];
      });
      res.json({ success: true, data: row });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.post(
  '/items/:id/image',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  upload.single('image'),
  async (req, res, next) => {
    try {
      if (!req.file) throw new BadRequestError('Image file is required');
      const cfg = loadAppConfig();
      const stored = await storeUploadedImage({
        tenantId: req.auth!.tenantId!,
        entityType: 'menu_item',
        file: req.file,
        maxSizeMb: cfg.uploads.maxImageSizeMb
      });

      const result = await withReqTenant(req, async (client) => {
        await client.query(
          `INSERT INTO file_uploads (
            id, tenant_id, uploaded_by_user_id, storage_provider, storage_bucket,
            storage_path, public_url, original_filename, mime_type, size_bytes, entity_type, entity_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'menu_item', $11)`,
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
            req.file!.size,
            req.params.id
          ]
        );
        const upd = await client.query(
          `UPDATE menu_items SET image_file_id = $1, image_url = $2 WHERE id = $3 AND tenant_id = $4 RETURNING id, image_url`,
          [stored.fileId, stored.publicUrl, req.params.id, req.auth!.tenantId]
        );
        if (!upd.rows[0]) throw new NotFoundError('Menu item not found');
        return upd.rows[0];
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.delete(
  '/items/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  async (req, res, next) => {
    try {
      await withReqTenant(req, async (client) => {
        const r = await client.query(
          `UPDATE menu_items SET archived_at = NOW(), is_active = FALSE WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!r.rowCount) throw new NotFoundError('Menu item not found');
      });
      res.json({ success: true, data: { archived: true } });
    } catch (err) {
      next(err);
    }
  }
);

const MENU_CSV_HEADERS = [
  'name',
  'category',
  'price',
  'food_type',
  'gst_percent',
  'tax_inclusive',
  'sku',
  'kitchen_station',
  'description',
  'available'
];

function normalizeFoodTypeCsv(val: string): 'veg' | 'non_veg' | 'egg' {
  if (!val) return 'veg';
  const v = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (v === 'veg' || v === 'vegetarian') return 'veg';
  if (v === 'non_veg' || v === 'nonveg') return 'non_veg';
  if (v === 'egg' || v === 'eggetarian') return 'egg';
  throw new Error(`Invalid food_type "${val}" (use veg, non_veg, or egg)`);
}

menuRouter.get(
  '/items/import-template',
  requirePermission('menu:view', 'menu:manage'),
  (_req, res) => {
    const csv = buildCsv(MENU_CSV_HEADERS, [
      ['Paneer Tikka', 'Starters', '240', 'veg', '5', 'false', 'STR-01', 'Tandoor', 'Charcoal grilled cottage cheese', 'true'],
      ['Butter Chicken', 'Main Course', '360', 'non_veg', '5', 'false', 'MAIN-01', 'Main Kitchen', 'Rich tomato makhani gravy', 'true'],
      ['Egg Fried Rice', 'Rice & Noodles', '190', 'egg', '5', 'false', 'RICE-01', 'Wok Station', 'Wok-tossed basmati rice with egg', 'true']
    ]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="menu-import-template.csv"');
    res.send(csv);
  }
);

menuRouter.get(
  '/items/export',
  requirePermission('menu:view', 'menu:manage'),
  async (req, res, next) => {
    try {
      const rows = await withReqTenant(req, async (client) => {
        const r = await client.query(
          `SELECT m.name, c.name AS category_name, m.base_price, m.food_type,
                  tr.rate_percent AS gst_percent, m.tax_inclusive, m.sku,
                  m.kitchen_station, m.description, m.is_available
           FROM menu_items m
           JOIN categories c ON c.id = m.category_id
           LEFT JOIN tax_rates tr ON tr.id = m.tax_rate_id
           WHERE m.tenant_id = $1 AND m.archived_at IS NULL
           ORDER BY c.sort_order ASC, c.name ASC, m.sort_order ASC, m.name ASC`,
          [req.auth!.tenantId]
        );
        return r.rows;
      });

      const csv = buildCsv(
        MENU_CSV_HEADERS,
        rows.map((r) => [
          r.name,
          r.category_name,
          r.base_price,
          r.food_type,
          r.gst_percent ?? '',
          r.tax_inclusive,
          r.sku ?? '',
          r.kitchen_station ?? 'Main Kitchen',
          r.description ?? '',
          r.is_available
        ])
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="menu-items.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.post(
  '/items/import-csv',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const csvText = extractCsvTextFromUpload(req.file, req.body?.csvText);

      const parsed = parseCsv(csvText);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        throw new BadRequestError('CSV must include a header row and at least one menu item row');
      }
      if (parsed.rows.length > 500) {
        throw new BadRequestError('Maximum 500 menu items can be imported per CSV upload');
      }

      const updateExisting =
        String(req.query.updateExisting ?? req.body?.updateExisting ?? 'true').toLowerCase() !== 'false';

      const summary = await withReqTenant(req, async (client) => {
        const catRes = await client.query<{ id: string; name: string }>(
          `SELECT id, name FROM categories WHERE tenant_id = $1 AND archived_at IS NULL`,
          [req.auth!.tenantId]
        );
        const categoryByLowerName = new Map<string, string>();
        for (const c of catRes.rows) {
          categoryByLowerName.set(c.name.trim().toLowerCase(), c.id);
        }

        const taxRes = await client.query<{ id: string; rate_percent: string; is_default: boolean }>(
          `SELECT id, rate_percent, is_default FROM tax_rates WHERE tenant_id = $1 AND is_active = TRUE`,
          [req.auth!.tenantId]
        );
        const taxByPercent = new Map<number, string>();
        let defaultTaxRateId: string | null = null;
        for (const t of taxRes.rows) {
          taxByPercent.set(Number(t.rate_percent), t.id);
          if (t.is_default || !defaultTaxRateId) defaultTaxRateId = t.id;
        }

        const existingItemsRes = await client.query<{
          id: string;
          name: string;
          sku: string | null;
          category_id: string;
        }>(
          `SELECT id, name, sku, category_id FROM menu_items WHERE tenant_id = $1 AND archived_at IS NULL`,
          [req.auth!.tenantId]
        );
        const existingBySku = new Map<string, string>();
        const existingByNameCat = new Map<string, string>();
        for (const it of existingItemsRes.rows) {
          if (it.sku) existingBySku.set(it.sku.trim().toLowerCase(), it.id);
          existingByNameCat.set(`${it.name.trim().toLowerCase()}::${it.category_id}`, it.id);
        }

        let created = 0;
        let updated = 0;
        let skipped = 0;
        let categoriesCreated = 0;
        const errors: Array<{ row: number; name: string; error: string }> = [];

        for (let idx = 0; idx < parsed.rows.length; idx++) {
          const rowNum = idx + 2; // 1-based including header row
          const raw = parsed.rows[idx];
          const itemName = pickCsvField(raw, ['name', 'item_name', 'dish', 'dish_name']);

          try {
            await runInSavepoint(client, 'csv_row', async () => {
              const categoryName = pickCsvField(raw, ['category', 'category_name']);
              const priceStr = pickCsvField(raw, ['price', 'base_price', 'rate']);
              const foodTypeStr = pickCsvField(raw, ['food_type', 'type', 'dietary']);
              const gstStr = pickCsvField(raw, ['gst_percent', 'tax_percent', 'gst', 'tax_rate']);
              const taxInclusiveStr = pickCsvField(raw, ['tax_inclusive', 'inclusive']);
              const sku = pickCsvField(raw, ['sku', 'item_code', 'code']).slice(0, 60);
              const kitchenStation =
                pickCsvField(raw, ['kitchen_station', 'station', 'counter']).slice(0, 80) || 'Main Kitchen';
              const description = pickCsvField(raw, ['description', 'desc']) || null;
              const availableStr = pickCsvField(raw, ['available', 'is_available', 'in_stock']);

              if (!itemName || itemName.length > 150) {
                throw new Error('Item name is required (max 150 characters)');
              }
              if (!categoryName || categoryName.length > 120) {
                throw new Error('Category name is required (max 120 characters)');
              }

              const basePrice = Number(priceStr);
              if (priceStr === '' || !Number.isFinite(basePrice) || basePrice < 0) {
                throw new Error(`Invalid price "${priceStr}"`);
              }

              const foodType = normalizeFoodTypeCsv(foodTypeStr);
              const taxInclusive = parseBoolCsv(taxInclusiveStr, false);
              const isAvailable = parseBoolCsv(availableStr, true);

              let taxRateId = defaultTaxRateId;
              if (gstStr !== '') {
                const gstNum = Number(gstStr.replace('%', '').trim());
                if (!Number.isFinite(gstNum) || !taxByPercent.has(gstNum)) {
                  throw new Error(`GST slab "${gstStr}" is not configured in Settings -> GST Slabs`);
                }
                taxRateId = taxByPercent.get(gstNum)!;
              }

              // Ensure category exists (or create it inside this row savepoint)
              const catKey = categoryName.toLowerCase();
              let categoryId = categoryByLowerName.get(catKey);
              let newlyCreatedCategoryId: string | null = null;
              if (!categoryId) {
                const createdCat = await client.query<{ id: string }>(
                  `INSERT INTO categories (tenant_id, name, sort_order, is_active)
                   VALUES ($1, $2, 0, TRUE) RETURNING id`,
                  [req.auth!.tenantId, categoryName]
                );
                categoryId = createdCat.rows[0].id;
                newlyCreatedCategoryId = categoryId;
              }

              const existingId =
                (sku ? existingBySku.get(sku.toLowerCase()) : undefined) ??
                existingByNameCat.get(`${itemName.toLowerCase()}::${categoryId}`);

              if (existingId) {
                if (!updateExisting) {
                  skipped++;
                  return;
                }
                await client.query(
                  `UPDATE menu_items
                   SET category_id = $1,
                       name = $2,
                       description = COALESCE($3, description),
                       sku = COALESCE($4, sku),
                       base_price = $5,
                       tax_rate_id = $6,
                       tax_inclusive = $7,
                       food_type = $8,
                       kitchen_station = $9,
                       is_available = $10
                   WHERE id = $11 AND tenant_id = $12`,
                  [
                    categoryId,
                    itemName,
                    description,
                    sku || null,
                    basePrice.toFixed(2),
                    taxRateId,
                    taxInclusive,
                    foodType,
                    kitchenStation,
                    isAvailable,
                    existingId,
                    req.auth!.tenantId
                  ]
                );
                updated++;
              } else {
                const ins = await client.query<{ id: string }>(
                  `INSERT INTO menu_items (
                    tenant_id, category_id, name, description, sku, base_price, tax_rate_id,
                    tax_inclusive, food_type, kitchen_station, is_available, is_active, sort_order
                  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE, 0) RETURNING id`,
                  [
                    req.auth!.tenantId,
                    categoryId,
                    itemName,
                    description,
                    sku || null,
                    basePrice.toFixed(2),
                    taxRateId,
                    taxInclusive,
                    foodType,
                    kitchenStation,
                    isAvailable
                  ]
                );
                const newId = ins.rows[0].id;
                if (sku) existingBySku.set(sku.toLowerCase(), newId);
                existingByNameCat.set(`${itemName.toLowerCase()}::${categoryId}`, newId);
                created++;
              }

              if (newlyCreatedCategoryId) {
                categoryByLowerName.set(catKey, newlyCreatedCategoryId);
                categoriesCreated++;
              }

              if (kitchenStation && kitchenStation.toLowerCase() !== 'main kitchen') {
                await client.query(
                  `INSERT INTO kitchen_stations (tenant_id, name, is_default, is_active, sort_order)
                   VALUES ($1, $2, FALSE, TRUE, 10)
                   ON CONFLICT (tenant_id, LOWER(name)) DO NOTHING`,
                  [req.auth!.tenantId, kitchenStation]
                );
              }
            });
          } catch (rowErr) {
            errors.push({
              row: rowNum,
              name: itemName || `Row ${rowNum}`,
              error: (rowErr as Error).message
            });
          }
        }

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'MENU_CSV_IMPORTED',
          entityType: 'menu_item',
          summary: `Imported CSV menu: ${created} created, ${updated} updated, ${skipped} skipped, ${errors.length} failed`,
          metadata: {
            totalRows: parsed.rows.length,
            created,
            updated,
            skipped,
            categoriesCreated,
            errorCount: errors.length
          },
          ipAddress: req.ip
        });

        return {
          totalRows: parsed.rows.length,
          created,
          updated,
          skipped,
          categoriesCreated,
          errors
        };
      });

      res.status(200).json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
);

// ========================
// KITCHEN STATIONS (Default: Main Kitchen)
// ========================
const KitchenStationSchema = z.object({
  name: z.string().trim().min(1, 'Kitchen station name is required').max(80),
  description: z.string().trim().max(240).optional().nullable(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).optional().default(10)
});

async function ensureDefaultKitchenStations(client: any, tenantId: string) {
  await client.query(
    `INSERT INTO kitchen_stations (tenant_id, name, description, is_default, is_active, sort_order)
     VALUES ($1::uuid, 'Main Kitchen', 'Primary default kitchen station', TRUE, TRUE, 0)
     ON CONFLICT (tenant_id, LOWER(name)) DO UPDATE SET is_default = TRUE`,
    [tenantId]
  );

  await client.query(
    `INSERT INTO kitchen_stations (tenant_id, name, is_default, is_active, sort_order)
     SELECT DISTINCT ON (LOWER(TRIM(kitchen_station))) $1::uuid, TRIM(kitchen_station), FALSE, TRUE, 10
     FROM menu_items
     WHERE tenant_id = $1::uuid AND kitchen_station IS NOT NULL AND TRIM(kitchen_station) <> ''
     ORDER BY LOWER(TRIM(kitchen_station)), created_at ASC
     ON CONFLICT (tenant_id, LOWER(name)) DO NOTHING`,
    [tenantId]
  );
}

menuRouter.get(
  '/kitchen-stations',
  requirePermission('menu:view', 'pos:view', 'kot:view'),
  async (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      const rows = await withReqTenant(req, async (client) => {
        await ensureDefaultKitchenStations(client, req.auth!.tenantId!);
        const r = await client.query(
          `SELECT ks.*,
                  (SELECT COUNT(*)::int FROM menu_items m
                   WHERE m.tenant_id = ks.tenant_id
                     AND m.archived_at IS NULL
                     AND LOWER(COALESCE(m.kitchen_station, 'Main Kitchen')) = LOWER(ks.name)) AS item_count
           FROM kitchen_stations ks
           WHERE ks.tenant_id = $1
             ${activeOnly ? 'AND ks.is_active = TRUE' : ''}
           ORDER BY ks.is_default DESC, ks.sort_order ASC, ks.name ASC`,
          [req.auth!.tenantId]
        );
        return r.rows;
      });
      res.json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.post(
  '/kitchen-stations',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(KitchenStationSchema),
  async (req, res, next) => {
    try {
      const b = req.body as z.infer<typeof KitchenStationSchema>;
      const row = await withReqTenant(req, async (client) => {
        await ensureDefaultKitchenStations(client, req.auth!.tenantId!);
        const dup = await client.query(
          `SELECT id FROM kitchen_stations WHERE tenant_id = $1 AND LOWER(name) = LOWER($2)`,
          [req.auth!.tenantId, b.name]
        );
        if (dup.rowCount) {
          throw new ConflictError(`Kitchen station "${b.name}" already exists`);
        }

        const r = await client.query(
          `INSERT INTO kitchen_stations (tenant_id, name, description, is_default, is_active, sort_order)
           VALUES ($1, $2, $3, FALSE, $4, $5)
           RETURNING *, 0::int AS item_count`,
          [req.auth!.tenantId, b.name, b.description ?? null, b.isActive, b.sortOrder]
        );

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'KITCHEN_STATION_CREATED',
          entityType: 'kitchen_station',
          entityId: r.rows[0].id,
          summary: `Created kitchen station "${b.name}"`,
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

menuRouter.patch(
  '/kitchen-stations/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  validateBody(KitchenStationSchema.partial()),
  async (req, res, next) => {
    try {
      const b = req.body as Partial<z.infer<typeof KitchenStationSchema>>;
      const updated = await withReqTenant(req, async (client) => {
        const curRes = await client.query(
          `SELECT * FROM kitchen_stations WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('Kitchen station not found');

        if (cur.is_default && b.isActive === false) {
          throw new BadRequestError('Default "Main Kitchen" station must remain active');
        }

        if (b.name && b.name.toLowerCase() !== cur.name.toLowerCase()) {
          const dup = await client.query(
            `SELECT 1 FROM kitchen_stations WHERE tenant_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3`,
            [req.auth!.tenantId, b.name, req.params.id]
          );
          if (dup.rowCount) {
            throw new ConflictError(`Kitchen station "${b.name}" already exists`);
          }
        }

        const nextName = b.name ?? cur.name;
        const r = await client.query(
          `UPDATE kitchen_stations
           SET name = $1,
               description = $2,
               is_active = COALESCE($3, is_active),
               sort_order = COALESCE($4, sort_order)
           WHERE id = $5 AND tenant_id = $6
           RETURNING *`,
          [
            nextName,
            b.description !== undefined ? b.description ?? null : cur.description,
            b.isActive ?? null,
            b.sortOrder ?? null,
            req.params.id,
            req.auth!.tenantId
          ]
        );

        if (b.name && b.name !== cur.name) {
          await client.query(
            `UPDATE menu_items SET kitchen_station = $1 WHERE tenant_id = $2 AND LOWER(kitchen_station) = LOWER($3)`,
            [nextName, req.auth!.tenantId, cur.name]
          );
        }

        return r.rows[0];
      });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

menuRouter.delete(
  '/kitchen-stations/:id',
  requireActiveSubscription,
  requirePermission('menu:manage'),
  async (req, res, next) => {
    try {
      const result = await withReqTenant(req, async (client) => {
        const curRes = await client.query(
          `SELECT * FROM kitchen_stations WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [req.params.id, req.auth!.tenantId]
        );
        const cur = curRes.rows[0];
        if (!cur) throw new NotFoundError('Kitchen station not found');
        if (cur.is_default || cur.name.toLowerCase() === 'main kitchen') {
          throw new BadRequestError('Default "Main Kitchen" station cannot be deleted');
        }

        const moveRes = await client.query(
          `UPDATE menu_items SET kitchen_station = 'Main Kitchen'
           WHERE tenant_id = $1 AND archived_at IS NULL AND LOWER(kitchen_station) = LOWER($2)`,
          [req.auth!.tenantId, cur.name]
        );

        await client.query(`DELETE FROM kitchen_stations WHERE id = $1 AND tenant_id = $2`, [
          req.params.id,
          req.auth!.tenantId
        ]);

        await writeAuditLog(client, {
          tenantId: req.auth!.tenantId!,
          actorUserId: req.auth!.userId,
          actorUsername: req.auth!.username,
          actorScope: 'tenant_user',
          action: 'KITCHEN_STATION_DELETED',
          entityType: 'kitchen_station',
          entityId: cur.id,
          summary: `Deleted kitchen station "${cur.name}" (reassigned ${moveRes.rowCount || 0} item(s) to Main Kitchen)`,
          ipAddress: req.ip
        });

        return { deleted: true, reassignedItems: moveRes.rowCount || 0 };
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);
