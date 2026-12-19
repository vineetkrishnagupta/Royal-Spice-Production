-- Migration 003: Per-restaurant UI theme customization (accent color, light/dark mode, sidebar style)

ALTER TABLE restaurant_settings
  ADD COLUMN IF NOT EXISTS ui_theme_mode VARCHAR(15) NOT NULL DEFAULT 'light',
  ADD COLUMN IF NOT EXISTS ui_theme_accent VARCHAR(30) NOT NULL DEFAULT 'orange',
  ADD COLUMN IF NOT EXISTS ui_theme_sidebar VARCHAR(20) NOT NULL DEFAULT 'dark';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'restaurant_settings_ui_theme_mode_check'
  ) THEN
    ALTER TABLE restaurant_settings
      ADD CONSTRAINT restaurant_settings_ui_theme_mode_check
      CHECK (ui_theme_mode IN ('light', 'dark'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'restaurant_settings_ui_theme_sidebar_check'
  ) THEN
    ALTER TABLE restaurant_settings
      ADD CONSTRAINT restaurant_settings_ui_theme_sidebar_check
      CHECK (ui_theme_sidebar IN ('dark', 'light', 'brand'));
  END IF;
END $$;
