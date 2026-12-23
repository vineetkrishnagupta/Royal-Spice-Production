-- Migration 012: Business-day timing reset + daily & 0-based lifetime sequences for Orders & KOTs
-- Notice: Invoices (next_invoice_seq / invoice_number) are strictly untouched.

ALTER TABLE restaurant_settings
  ADD COLUMN IF NOT EXISTS kot_seq_business_date DATE,
  ADD COLUMN IF NOT EXISTS kot_daily_seq INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS next_kot_serial INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS order_seq_business_date DATE,
  ADD COLUMN IF NOT EXISTS order_daily_seq INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS next_order_serial INT NOT NULL DEFAULT 0;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS business_date DATE,
  ADD COLUMN IF NOT EXISTS daily_order_number INT,
  ADD COLUMN IF NOT EXISTS order_serial_number INT;

ALTER TABLE kot_tickets
  ADD COLUMN IF NOT EXISTS business_date DATE,
  ADD COLUMN IF NOT EXISTS daily_kot_number INT,
  ADD COLUMN IF NOT EXISTS kot_serial_number INT;

-- Backfill orders with IST business date, 1-based daily sequence, and 0-based lifetime serial
WITH ranked_orders AS (
  SELECT
    o.id,
    (o.created_at AT TIME ZONE COALESCE(NULLIF(rs.timezone, ''), 'Asia/Kolkata'))::date AS calc_bdate,
    ROW_NUMBER() OVER (
      PARTITION BY o.tenant_id, (o.created_at AT TIME ZONE COALESCE(NULLIF(rs.timezone, ''), 'Asia/Kolkata'))::date
      ORDER BY o.created_at ASC, o.id ASC
    )::int AS calc_daily,
    (ROW_NUMBER() OVER (
      PARTITION BY o.tenant_id
      ORDER BY o.created_at ASC, o.id ASC
    ) - 1)::int AS calc_serial
  FROM orders o
  LEFT JOIN restaurant_settings rs ON rs.tenant_id = o.tenant_id
)
UPDATE orders o
SET
  business_date = COALESCE(o.business_date, r.calc_bdate),
  daily_order_number = COALESCE(o.daily_order_number, r.calc_daily),
  order_serial_number = COALESCE(o.order_serial_number, r.calc_serial)
FROM ranked_orders r
WHERE o.id = r.id
  AND (o.business_date IS NULL OR o.daily_order_number IS NULL OR o.order_serial_number IS NULL);

-- Backfill kot_tickets with IST business date, 1-based daily sequence, and 0-based lifetime serial
WITH ranked_kots AS (
  SELECT
    kt.id,
    (kt.created_at AT TIME ZONE COALESCE(NULLIF(rs.timezone, ''), 'Asia/Kolkata'))::date AS calc_bdate,
    ROW_NUMBER() OVER (
      PARTITION BY kt.tenant_id, (kt.created_at AT TIME ZONE COALESCE(NULLIF(rs.timezone, ''), 'Asia/Kolkata'))::date
      ORDER BY kt.created_at ASC, kt.id ASC
    )::int AS calc_daily,
    (ROW_NUMBER() OVER (
      PARTITION BY kt.tenant_id
      ORDER BY kt.created_at ASC, kt.id ASC
    ) - 1)::int AS calc_serial
  FROM kot_tickets kt
  LEFT JOIN restaurant_settings rs ON rs.tenant_id = kt.tenant_id
)
UPDATE kot_tickets kt
SET
  business_date = COALESCE(kt.business_date, r.calc_bdate),
  daily_kot_number = COALESCE(kt.daily_kot_number, r.calc_daily),
  kot_serial_number = COALESCE(kt.kot_serial_number, r.calc_serial)
FROM ranked_kots r
WHERE kt.id = r.id
  AND (kt.business_date IS NULL OR kt.daily_kot_number IS NULL OR kt.kot_serial_number IS NULL);

-- Sync restaurant_settings sequence pointers from backfilled rows
UPDATE restaurant_settings rs
SET
  next_order_serial = COALESCE((SELECT MAX(o.order_serial_number) + 1 FROM orders o WHERE o.tenant_id = rs.tenant_id), 0),
  order_seq_business_date = (SELECT MAX(o.business_date) FROM orders o WHERE o.tenant_id = rs.tenant_id),
  order_daily_seq = COALESCE((
    SELECT MAX(o.daily_order_number) + 1
    FROM orders o
    WHERE o.tenant_id = rs.tenant_id
      AND o.business_date = (SELECT MAX(o2.business_date) FROM orders o2 WHERE o2.tenant_id = rs.tenant_id)
  ), 1),
  next_kot_serial = COALESCE((SELECT MAX(kt.kot_serial_number) + 1 FROM kot_tickets kt WHERE kt.tenant_id = rs.tenant_id), 0),
  kot_seq_business_date = (SELECT MAX(kt.business_date) FROM kot_tickets kt WHERE kt.tenant_id = rs.tenant_id),
  kot_daily_seq = COALESCE((
    SELECT MAX(kt.daily_kot_number) + 1
    FROM kot_tickets kt
    WHERE kt.tenant_id = rs.tenant_id
      AND kt.business_date = (SELECT MAX(kt2.business_date) FROM kot_tickets kt2 WHERE kt2.tenant_id = rs.tenant_id)
  ), 1);

ALTER TABLE orders
  ALTER COLUMN business_date SET NOT NULL,
  ALTER COLUMN daily_order_number SET NOT NULL,
  ALTER COLUMN order_serial_number SET NOT NULL;

ALTER TABLE kot_tickets
  ALTER COLUMN business_date SET NOT NULL,
  ALTER COLUMN daily_kot_number SET NOT NULL,
  ALTER COLUMN kot_serial_number SET NOT NULL;

-- Replace global (tenant_id, order_number) uniqueness with business-day uniqueness + global 0-based serial uniqueness
DO $$
DECLARE
  cname TEXT;
BEGIN
  SELECT conname INTO cname
  FROM pg_constraint
  WHERE conrelid = 'orders'::regclass
    AND contype = 'u'
    AND array_length(conkey, 1) = 2
    AND (
      SELECT array_agg(attname::text ORDER BY attname::text)
      FROM pg_attribute
      WHERE attrelid = 'orders'::regclass AND attnum = ANY(conkey)
    ) = ARRAY['order_number', 'tenant_id'];
  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE orders DROP CONSTRAINT %I', cname);
  END IF;
END $$;

DO $$
DECLARE
  cname TEXT;
BEGIN
  SELECT conname INTO cname
  FROM pg_constraint
  WHERE conrelid = 'kot_tickets'::regclass
    AND contype = 'u'
    AND array_length(conkey, 1) = 2
    AND (
      SELECT array_agg(attname::text ORDER BY attname::text)
      FROM pg_attribute
      WHERE attrelid = 'kot_tickets'::regclass AND attnum = ANY(conkey)
    ) = ARRAY['kot_number', 'tenant_id'];
  IF cname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE kot_tickets DROP CONSTRAINT %I', cname);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_tenant_bdate_order_num
  ON orders (tenant_id, business_date, order_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_tenant_serial
  ON orders (tenant_id, order_serial_number);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_bdate
  ON orders (tenant_id, business_date DESC, daily_order_number DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kot_tickets_tenant_bdate_kot_num
  ON kot_tickets (tenant_id, business_date, kot_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kot_tickets_tenant_serial
  ON kot_tickets (tenant_id, kot_serial_number);

CREATE INDEX IF NOT EXISTS idx_kot_tickets_tenant_bdate
  ON kot_tickets (tenant_id, business_date DESC, daily_kot_number DESC);
