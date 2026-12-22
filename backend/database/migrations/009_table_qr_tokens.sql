-- Migration 009: Add unique encrypted/opaque QR token identifier per dining table

ALTER TABLE dining_tables
  ADD COLUMN IF NOT EXISTS qr_token VARCHAR(140);

UPDATE dining_tables
SET qr_token = 'etbl_' || encode(gen_random_bytes(16), 'hex')
WHERE qr_token IS NULL OR qr_token = '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_dining_tables_qr_token
  ON dining_tables (qr_token)
  WHERE qr_token IS NOT NULL;
