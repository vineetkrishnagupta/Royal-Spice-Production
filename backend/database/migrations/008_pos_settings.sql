-- Migration 008: Per-restaurant POS & Kitchen Display customization settings

ALTER TABLE restaurant_settings
  ADD COLUMN IF NOT EXISTS pos_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
