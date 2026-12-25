-- Migration 017: Persist cancellation reason on order_items and kot_items
-- Enables KDS, KOT History, Order Details, and printed KOT slips to display
-- cancelled items with strikethrough text alongside the cancellation reason.

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

ALTER TABLE kot_items
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;
