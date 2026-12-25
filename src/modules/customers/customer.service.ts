import type { PoolClient } from 'pg';

export interface ResolvedOrderCustomer {
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerGstin: string | null;
  deliveryAddress: string | null;
  customerTags: string | null;
}

/**
 * Resolves an explicit customerId or auto-links/creates a tenant-scoped customer record
 * when a valid phone number (6+ chars) is supplied on an order.
 */
export async function resolveOrUpsertOrderCustomer(
  client: PoolClient,
  input: {
    tenantId: string;
    customerId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    customerGstin?: string | null;
    deliveryAddress?: string | null;
    customerTags?: string | null;
  }
): Promise<ResolvedOrderCustomer> {
  const cleanName = input.customerName?.trim() || null;
  const cleanPhone = input.customerPhone?.trim() || null;
  const cleanGstin = input.customerGstin?.trim().toUpperCase() || null;
  const cleanAddress = input.deliveryAddress?.trim() || null;
  const cleanTags = input.customerTags?.trim() || null;

  if (input.customerId) {
    const res = await client.query<{
      id: string;
      name: string;
      phone: string;
      gstin: string | null;
      address: string | null;
      tags: string | null;
    }>(
      `SELECT id, name, phone, gstin, address, tags
       FROM customers
       WHERE id = $1 AND tenant_id = $2 AND archived_at IS NULL`,
      [input.customerId, input.tenantId]
    );
    if (res.rows[0]) {
      const c = res.rows[0];
      return {
        customerId: c.id,
        customerName: cleanName ?? c.name,
        customerPhone: cleanPhone ?? c.phone,
        customerGstin: cleanGstin ?? c.gstin,
        deliveryAddress: cleanAddress ?? c.address,
        customerTags: c.tags || cleanTags
      };
    }
  }

  if (cleanPhone && cleanPhone.length >= 6) {
    const existing = await client.query<{
      id: string;
      name: string;
      phone: string;
      gstin: string | null;
      address: string | null;
      tags: string | null;
    }>(
      `SELECT id, name, phone, gstin, address, tags
       FROM customers
       WHERE tenant_id = $1 AND LOWER(TRIM(phone)) = LOWER($2) AND archived_at IS NULL
       LIMIT 1`,
      [input.tenantId, cleanPhone]
    );

    if (existing.rows[0]) {
      const c = existing.rows[0];
      // Enrich missing GSTIN/address/name/tags if provided on order
      await client.query(
        `UPDATE customers
         SET name = CASE WHEN COALESCE(TRIM(name), '') = '' OR name LIKE 'Guest %' THEN COALESCE($1, name) ELSE name END,
             gstin = COALESCE(gstin, $2),
             address = COALESCE(address, $3),
             tags = CASE WHEN COALESCE(TRIM(tags), '') = '' THEN COALESCE($4, tags) ELSE tags END
         WHERE id = $5 AND tenant_id = $6`,
        [cleanName, cleanGstin, cleanAddress, cleanTags, c.id, input.tenantId]
      );
      return {
        customerId: c.id,
        customerName: cleanName ?? c.name,
        customerPhone: c.phone,
        customerGstin: cleanGstin ?? c.gstin,
        deliveryAddress: cleanAddress ?? c.address,
        customerTags: c.tags || cleanTags
      };
    }

    const fallbackName = cleanName || `Guest ${cleanPhone.slice(-4)}`;
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO customers (tenant_id, name, phone, gstin, address, tags)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, LOWER(TRIM(phone))) WHERE archived_at IS NULL
       DO UPDATE SET updated_at = NOW()
       RETURNING id`,
      [input.tenantId, fallbackName, cleanPhone, cleanGstin, cleanAddress, cleanTags]
    );

    return {
      customerId: inserted.rows[0].id,
      customerName: cleanName ?? fallbackName,
      customerPhone: cleanPhone,
      customerGstin: cleanGstin,
      deliveryAddress: cleanAddress,
      customerTags: cleanTags
    };
  }

  return {
    customerId: null,
    customerName: cleanName,
    customerPhone: cleanPhone,
    customerGstin: cleanGstin,
    deliveryAddress: cleanAddress,
    customerTags: cleanTags
  };
}
