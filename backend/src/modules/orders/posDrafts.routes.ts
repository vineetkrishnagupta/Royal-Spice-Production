import { Router } from 'express';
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
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { calculateBillTotals, type DiscountType, type TaxMode } from '../../utils/money.js';
import { normalizeBillingSettings } from '../restaurant/billingSettings.js';
import {
  OrderItemInputSchema,
  resolveValidatedOrderLines,
  validateDiscountLimit
} from './orderShared.js';

export const posDraftsRouter = Router();
posDraftsRouter.use(authenticate, requireTenantUser);

const DraftItemSchema = OrderItemInputSchema.extend({
  clientLineId: z.string().trim().max(80).optional().nullable()
});

const UpsertDraftSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  orderType: z.enum(['dine_in', 'takeaway', 'delivery']),
  tableId: z.string().uuid().optional().nullable(),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().max(120).optional().nullable(),
  customerPhone: z.string().trim().max(25).optional().nullable(),
  customerGstin: z.string().trim().max(20).optional().nullable(),
  deliveryAddress: z.string().trim().max(500).optional().nullable(),
  customerTags: z.string().trim().max(200).optional().nullable(),
  guestCount: z.coerce.number().int().min(1).max(100).optional().default(1),
  orderNotes: z.string().trim().max(500).optional().nullable(),
  taxMode: z.enum(['cgst_sgst', 'igst']).optional(),
  discountType: z.enum(['none', 'percent', 'fixed']).optional().default('none'),
  discountValue: z.coerce.number().min(0).optional().default(0),
  discountReason: z.string().trim().max(250).optional().nullable(),
  serviceChargeOverride: z.boolean().nullable().optional(),
  serviceChargePercentOverride: z.coerce.number().min(0).max(50).nullable().optional(),
  packagingChargeOverride: z.coerce.number().min(0).max(50000).nullable().optional(),
  deliveryChargeOverride: z.coerce.number().min(0).max(50000).nullable().optional(),
  items: z.array(DraftItemSchema).max(200).default([])
});

function formatDraftRow(row: any) {
  const preview = row.preview_json || {};
  return {
    id: row.id,
    _isTempDraft: true,
    branch_id: row.branch_id,
    order_type: row.order_type,
    status: 'draft',
    order_number: null,
    order_serial_number: null,
    table_id: row.table_id,
    table_number: row.table_number ?? null,
    floor_section: row.floor_section ?? null,
    customer_id: row.customer_id,
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    customer_gstin: row.customer_gstin,
    delivery_address: row.delivery_address,
    customer_tags: row.customer_tags ?? preview.customer_tags ?? null,
    guest_count: row.guest_count,
    order_notes: row.order_notes,
    tax_mode: row.tax_mode,
    discount_type: row.discount_type,
    discount_value: row.discount_value,
    discount_reason: row.discount_reason,
    service_charge_override: row.service_charge_override,
    service_charge_percent_override: row.service_charge_percent_override ?? null,
    packaging_charge_override: row.packaging_charge_override,
    delivery_charge_override: row.delivery_charge_override,
    items: Array.isArray(preview.items) ? preview.items : [],
    subtotal: preview.subtotal ?? '0.00',
    item_discount_total: preview.item_discount_total ?? '0.00',
    bill_discount_total: preview.bill_discount_total ?? '0.00',
    discount_amount: preview.discount_amount ?? '0.00',
    taxable_amount: preview.taxable_amount ?? '0.00',
    cgst_amount: preview.cgst_amount ?? '0.00',
    sgst_amount: preview.sgst_amount ?? '0.00',
    igst_amount: preview.igst_amount ?? '0.00',
    tax_amount: preview.tax_amount ?? '0.00',
    service_charge_amount: preview.service_charge_amount ?? '0.00',
    packaging_charge_amount: preview.packaging_charge_amount ?? '0.00',
    delivery_charge_amount: preview.delivery_charge_amount ?? '0.00',
    round_off: preview.round_off ?? '0.00',
    grand_total: preview.grand_total ?? '0.00',
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

posDraftsRouter.get('/', requirePermission('pos:view', 'pos:create_order'), async (req, res, next) => {
  try {
    const drafts = await withReqTenant(req, async (client) => {
      // Prune stale dine-in drafts if the table already has an active official order
      await client.query(
        `DELETE FROM pos_drafts d
         USING dining_tables dt
         WHERE d.tenant_id = $1
           AND d.table_id = dt.id
           AND d.order_type = 'dine_in'
           AND dt.active_order_id IS NOT NULL`,
        [req.auth!.tenantId]
      );

      const resRows = await client.query(
        `SELECT d.*, dt.table_number, dt.floor_section, c.tags AS customer_tags
         FROM pos_drafts d
         LEFT JOIN dining_tables dt ON dt.id = d.table_id
         LEFT JOIN customers c ON c.id = d.customer_id
         WHERE d.tenant_id = $1
         ORDER BY d.updated_at DESC`,
        [req.auth!.tenantId]
      );
      return resRows.rows.map(formatDraftRow);
    });
    res.json({ success: true, data: drafts });
  } catch (err) {
    next(err);
  }
});

posDraftsRouter.put(
  '/',
  requireActiveSubscription,
  requirePermission('pos:create_order'),
  validateBody(UpsertDraftSchema),
  async (req, res, next) => {
    try {
      const cfg = loadAppConfig();
      const b = req.body;
      if (b.orderType === 'delivery' && !cfg.features.enableDelivery) {
        throw new ForbiddenError('Delivery orders are disabled in platform configuration');
      }
      if (b.orderType === 'dine_in' && !b.tableId) {
        throw new BadRequestError('Please select a dining table for dine-in drafts');
      }

      const outcome = await withReqTenant(req, async (client) => {
        const tenantId = req.auth!.tenantId!;
        let branchId = b.branchId || req.auth!.branchId || null;
        if (!branchId) {
          const br = await client.query<{ id: string }>(
            `SELECT id FROM branches WHERE tenant_id = $1 AND archived_at IS NULL ORDER BY is_default DESC LIMIT 1`,
            [tenantId]
          );
          branchId = br.rows[0]?.id ?? null;
        }
        if (!branchId) throw new BadRequestError('No active branch available');

        if (b.orderType === 'dine_in' && b.tableId) {
          const tblRes = await client.query<{
            id: string;
            table_number: string;
            branch_id: string;
            active_order_id: string | null;
          }>(
            `SELECT id, table_number, branch_id, active_order_id
             FROM dining_tables
             WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
            [b.tableId, tenantId]
          );
          const tbl = tblRes.rows[0];
          if (!tbl) throw new BadRequestError('Selected dining table not found');
          if (tbl.active_order_id) {
            throw new ConflictError(`Table ${tbl.table_number} already has an active order`);
          }
          branchId = tbl.branch_id;
        }

        const hasMeaningfulContent =
          b.items.length > 0 ||
          Boolean(b.customerId) ||
          Boolean(b.customerName) ||
          Boolean(b.customerPhone) ||
          Boolean(b.orderNotes) ||
          Boolean(b.deliveryAddress) ||
          (b.discountType !== 'none' && Number(b.discountValue || 0) > 0);

        if (!hasMeaningfulContent) {
          let deletedId: string | null = null;
          if (b.orderType === 'dine_in' && b.tableId) {
            const del = await client.query<{ id: string }>(
              `DELETE FROM pos_drafts WHERE tenant_id = $1 AND table_id = $2 AND order_type = 'dine_in' RETURNING id`,
              [tenantId, b.tableId]
            );
            deletedId = del.rows[0]?.id ?? null;
          } else if (b.id) {
            const del = await client.query<{ id: string }>(
              `DELETE FROM pos_drafts WHERE id = $1 AND tenant_id = $2 RETURNING id`,
              [b.id, tenantId]
            );
            deletedId = del.rows[0]?.id ?? null;
          }
          return { deleted: true, id: deletedId };
        }

        const settingsRes = await client.query<Record<string, unknown>>(
          `SELECT * FROM restaurant_settings WHERE tenant_id = $1`,
          [tenantId]
        );
        const settingsRow = settingsRes.rows[0] || {};
        const billing = normalizeBillingSettings(settingsRow);
        const resolvedTaxMode: TaxMode =
          b.taxMode || (String(settingsRow.gst_mode || '') === 'igst' ? 'igst' : 'cgst_sgst');

        const isOwner = req.auth!.roles.some((r) => r.slug === 'owner');
        const canOverridePrice = req.auth!.permissions.includes('pos:apply_discount') || isOwner;
        const validatedLines = await resolveValidatedOrderLines(client, {
          tenantId,
          canOverridePrice,
          items: b.items
        });

        const calc = calculateBillTotals({
          orderType: b.orderType,
          gstPricingMode: billing.gstPricingMode,
          lines: validatedLines.map((ln, idx) => ({
            id: b.items[idx]?.clientLineId || `draft-line-${idx}`,
            quantity: ln.quantity,
            unitPrice: ln.unitPrice,
            modifiersUnitTotal: ln.modifiersUnitTotal,
            discountType: 'none',
            discountValue: '0',
            taxRatePercent: ln.taxRatePercent,
            taxInclusive: ln.taxInclusive
          })),
          billDiscountType: b.discountType as DiscountType,
          billDiscountValue: String(b.discountValue ?? 0),
          taxMode: resolvedTaxMode,
          serviceChargeEnabled: billing.serviceChargeEnabled,
          serviceChargePercent: billing.serviceChargePercent,
          serviceChargeDineInOnly: billing.serviceChargeDineInOnly,
          serviceChargeOverride: b.serviceChargeOverride ?? null,
          serviceChargePercentOverride:
            b.serviceChargePercentOverride === null || b.serviceChargePercentOverride === undefined
              ? null
              : String(b.serviceChargePercentOverride),
          packagingChargeEnabled: billing.packagingChargeEnabled,
          packagingChargeType: billing.packagingChargeType,
          packagingChargeValue: billing.packagingChargeValue,
          packagingChargeApplyTo: billing.packagingChargeApplyTo,
          packagingChargeOverride:
            b.packagingChargeOverride === null || b.packagingChargeOverride === undefined
              ? null
              : String(b.packagingChargeOverride),
          deliveryChargeEnabled: billing.deliveryChargeEnabled,
          deliveryChargeType: billing.deliveryChargeType,
          deliveryChargeValue: billing.deliveryChargeValue,
          deliveryFreeAbove: billing.deliveryChargeFreeAbove,
          deliveryChargeOverride:
            b.deliveryChargeOverride === null || b.deliveryChargeOverride === undefined
              ? null
              : String(b.deliveryChargeOverride),
          enableRoundOff: billing.enableRoundOff
        });

        if (b.discountType !== 'none' && Number(b.discountValue || 0) > 0 && !isOwner) {
          if (!req.auth!.permissions.includes('pos:apply_discount')) {
            throw new ForbiddenError('Missing pos:apply_discount permission');
          }
          validateDiscountLimit(
            req.auth!.maxDiscountPercent,
            req.auth!.maxDiscountAmount,
            b.discountType,
            Number(b.discountValue || 0),
            Number(calc.subtotal || 0)
          );
        }

        const itemsJson = validatedLines.map((ln, idx) => ({
          clientLineId: b.items[idx]?.clientLineId || `draft-line-${idx}`,
          menuItemId: ln.menuItemId,
          variantId: ln.variantId,
          modifierOptionIds: ln.modifierOptionIds,
          quantity: ln.quantity,
          customUnitPrice: ln.priceOverrideInfo ? Number(ln.priceOverrideInfo.overridePrice) : null,
          itemNotes: ln.itemNotes
        }));

        const previewItems = validatedLines.map((ln, idx) => {
          const computed = calc.lines[idx];
          return {
            id: b.items[idx]?.clientLineId || `draft-line-${idx}`,
            _isDraftItem: true,
            menu_item_id: ln.menuItemId,
            variant_id: ln.variantId,
            item_name_snapshot: ln.itemName,
            variant_name_snapshot: ln.variantName,
            kitchen_station_snapshot: ln.kitchenStation,
            quantity: ln.quantity,
            kot_sent_qty: 0,
            prep_status: 'pending',
            unit_price: ln.unitPrice,
            modifiers_unit_total: ln.modifiersUnitTotal,
            tax_rate_percent: ln.taxRatePercent,
            tax_inclusive: ln.taxInclusive,
            item_notes: ln.itemNotes,
            modifiers: ln.modSnapshots.map((ms) => ({
              id: ms.optionId,
              modifier_name: ms.modifierName,
              option_name: ms.optionName,
              price_delta: ms.priceDelta
            })),
            line_total: computed?.lineTotal ?? '0.00'
          };
        });

        const previewJson = {
          items: previewItems,
          customer_tags: b.customerTags?.trim() || null,
          subtotal: calc.subtotal,
          item_discount_total: calc.itemDiscountTotal,
          bill_discount_total: calc.billDiscountTotal,
          discount_amount: calc.discountAmount,
          taxable_amount: calc.taxableAmount,
          cgst_amount: calc.cgstAmount,
          sgst_amount: calc.sgstAmount,
          igst_amount: calc.igstAmount,
          tax_amount: calc.taxAmount,
          service_charge_amount: calc.serviceChargeAmount,
          packaging_charge_amount: calc.packagingChargeAmount,
          delivery_charge_amount: calc.deliveryChargeAmount,
          round_off: calc.roundOff,
          grand_total: calc.grandTotal
        };

        const svcPctOverride =
          b.serviceChargePercentOverride === null || b.serviceChargePercentOverride === undefined
            ? null
            : Number(b.serviceChargePercentOverride).toFixed(2);
        const pkgOverride =
          b.packagingChargeOverride === null || b.packagingChargeOverride === undefined
            ? null
            : Number(b.packagingChargeOverride).toFixed(2);
        const delOverride =
          b.deliveryChargeOverride === null || b.deliveryChargeOverride === undefined
            ? null
            : Number(b.deliveryChargeOverride).toFixed(2);

        let savedRow: any = null;
        if (b.orderType === 'dine_in' && b.tableId) {
          const r = await client.query(
            `INSERT INTO pos_drafts (
              tenant_id, branch_id, order_type, table_id,
              customer_id, customer_name, customer_phone, customer_gstin, delivery_address,
              guest_count, order_notes, tax_mode,
              discount_type, discount_value, discount_reason,
              service_charge_override, service_charge_percent_override,
              packaging_charge_override, delivery_charge_override,
              items_json, preview_json, created_by_user_id, updated_by_user_id
            ) VALUES (
              $1, $2, 'dine_in', $3,
              $4, $5, $6, $7, $8,
              $9, $10, $11,
              $12, $13, $14,
              $15, $16, $17, $18,
              $19::jsonb, $20::jsonb, $21, $21
            )
            ON CONFLICT (tenant_id, table_id) WHERE table_id IS NOT NULL AND order_type = 'dine_in'
            DO UPDATE SET
              branch_id = EXCLUDED.branch_id,
              customer_id = EXCLUDED.customer_id,
              customer_name = EXCLUDED.customer_name,
              customer_phone = EXCLUDED.customer_phone,
              customer_gstin = EXCLUDED.customer_gstin,
              delivery_address = EXCLUDED.delivery_address,
              guest_count = EXCLUDED.guest_count,
              order_notes = EXCLUDED.order_notes,
              tax_mode = EXCLUDED.tax_mode,
              discount_type = EXCLUDED.discount_type,
              discount_value = EXCLUDED.discount_value,
              discount_reason = EXCLUDED.discount_reason,
              service_charge_override = EXCLUDED.service_charge_override,
              service_charge_percent_override = EXCLUDED.service_charge_percent_override,
              packaging_charge_override = EXCLUDED.packaging_charge_override,
              delivery_charge_override = EXCLUDED.delivery_charge_override,
              items_json = EXCLUDED.items_json,
              preview_json = EXCLUDED.preview_json,
              updated_by_user_id = EXCLUDED.updated_by_user_id
            RETURNING *`,
            [
              tenantId,
              branchId,
              b.tableId,
              b.customerId ?? null,
              b.customerName || null,
              b.customerPhone || null,
              b.customerGstin || null,
              b.deliveryAddress || null,
              b.guestCount,
              b.orderNotes || null,
              resolvedTaxMode,
              b.discountType,
              Number(b.discountValue || 0).toFixed(2),
              b.discountReason || null,
              b.serviceChargeOverride ?? null,
              svcPctOverride,
              pkgOverride,
              delOverride,
              JSON.stringify(itemsJson),
              JSON.stringify(previewJson),
              req.auth!.userId
            ]
          );
          savedRow = r.rows[0];
        } else if (b.id) {
          const upd = await client.query(
            `UPDATE pos_drafts
             SET branch_id = $1,
                 order_type = $2,
                 table_id = NULL,
                 customer_id = $3,
                 customer_name = $4,
                 customer_phone = $5,
                 customer_gstin = $6,
                 delivery_address = $7,
                 guest_count = $8,
                 order_notes = $9,
                 tax_mode = $10,
                 discount_type = $11,
                 discount_value = $12,
                 discount_reason = $13,
                 service_charge_override = $14,
                 service_charge_percent_override = $15,
                 packaging_charge_override = $16,
                 delivery_charge_override = $17,
                 items_json = $18::jsonb,
                 preview_json = $19::jsonb,
                 updated_by_user_id = $20
             WHERE id = $21 AND tenant_id = $22
             RETURNING *`,
            [
              branchId,
              b.orderType,
              b.customerId ?? null,
              b.customerName || null,
              b.customerPhone || null,
              b.customerGstin || null,
              b.deliveryAddress || null,
              b.guestCount,
              b.orderNotes || null,
              resolvedTaxMode,
              b.discountType,
              Number(b.discountValue || 0).toFixed(2),
              b.discountReason || null,
              b.serviceChargeOverride ?? null,
              svcPctOverride,
              pkgOverride,
              delOverride,
              JSON.stringify(itemsJson),
              JSON.stringify(previewJson),
              req.auth!.userId,
              b.id,
              tenantId
            ]
          );
          savedRow = upd.rows[0];
        }

        if (!savedRow) {
          const ins = await client.query(
            `INSERT INTO pos_drafts (
              tenant_id, branch_id, order_type, table_id,
              customer_id, customer_name, customer_phone, customer_gstin, delivery_address,
              guest_count, order_notes, tax_mode,
              discount_type, discount_value, discount_reason,
              service_charge_override, service_charge_percent_override,
              packaging_charge_override, delivery_charge_override,
              items_json, preview_json, created_by_user_id, updated_by_user_id
            ) VALUES (
              $1, $2, $3, NULL,
              $4, $5, $6, $7, $8,
              $9, $10, $11,
              $12, $13, $14,
              $15, $16, $17, $18,
              $19::jsonb, $20::jsonb, $21, $21
            ) RETURNING *`,
            [
              tenantId,
              branchId,
              b.orderType,
              b.customerId ?? null,
              b.customerName || null,
              b.customerPhone || null,
              b.customerGstin || null,
              b.deliveryAddress || null,
              b.guestCount,
              b.orderNotes || null,
              resolvedTaxMode,
              b.discountType,
              Number(b.discountValue || 0).toFixed(2),
              b.discountReason || null,
              b.serviceChargeOverride ?? null,
              svcPctOverride,
              pkgOverride,
              delOverride,
              JSON.stringify(itemsJson),
              JSON.stringify(previewJson),
              req.auth!.userId
            ]
          );
          savedRow = ins.rows[0];
        }

        let tableMeta: { table_number: string; floor_section: string } | null = null;
        if (savedRow.table_id) {
          const tRes = await client.query<{ table_number: string; floor_section: string }>(
            `SELECT table_number, floor_section FROM dining_tables WHERE id = $1`,
            [savedRow.table_id]
          );
          tableMeta = tRes.rows[0] ?? null;
        }

        let customerTags: string | null = b.customerTags?.trim() || null;
        if (savedRow.customer_id) {
          const cRes = await client.query<{ tags: string | null }>(
            `SELECT tags FROM customers WHERE id = $1 AND tenant_id = $2`,
            [savedRow.customer_id, tenantId]
          );
          customerTags = cRes.rows[0]?.tags ?? customerTags;
        }

        return formatDraftRow({
          ...savedRow,
          table_number: tableMeta?.table_number ?? null,
          floor_section: tableMeta?.floor_section ?? null,
          customer_tags: customerTags
        });
      });

      res.json({ success: true, data: outcome });
    } catch (err) {
      next(err);
    }
  }
);

posDraftsRouter.delete(
  '/:id',
  requireActiveSubscription,
  requirePermission('pos:create_order', 'pos:update_order', 'pos:cancel_order'),
  async (req, res, next) => {
    try {
      const deleted = await withReqTenant(req, async (client) => {
        const del = await client.query<{ id: string }>(
          `DELETE FROM pos_drafts WHERE id = $1 AND tenant_id = $2 RETURNING id`,
          [req.params.id, req.auth!.tenantId]
        );
        if (!del.rows[0]) throw new NotFoundError('Draft not found');
        return { deleted: true, id: del.rows[0].id };
      });
      res.json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  }
);
