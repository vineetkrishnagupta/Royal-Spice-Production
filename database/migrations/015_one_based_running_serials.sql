-- Migration 015: Switch KOT & Order continuous running serials to start at 1 (instead of 0)

ALTER TABLE restaurant_settings
  ALTER COLUMN next_kot_serial SET DEFAULT 1,
  ALTER COLUMN next_order_serial SET DEFAULT 1;

UPDATE restaurant_settings
SET
  next_order_serial = GREATEST(1, next_order_serial),
  next_kot_serial = GREATEST(1, next_kot_serial),
  pos_settings = (
    CASE
      WHEN pos_settings IS NULL OR jsonb_typeof(pos_settings) <> 'object' THEN pos_settings
      ELSE
        jsonb_set(
          jsonb_set(
            pos_settings,
            '{orderRunningStartNumber}',
            to_jsonb(
              CASE
                WHEN (pos_settings->>'orderRunningStartNumber') ~ '^[0-9]+$'
                  THEN GREATEST(1, (pos_settings->>'orderRunningStartNumber')::int)
                ELSE 1
              END
            ),
            true
          ),
          '{kotRunningStartNumber}',
          to_jsonb(
            CASE
              WHEN (pos_settings->>'kotRunningStartNumber') ~ '^[0-9]+$'
                THEN GREATEST(1, (pos_settings->>'kotRunningStartNumber')::int)
              ELSE 1
            END
          ),
          true
        )
    END
  );
