-- Allow automatic OS system theme preference ('system') alongside 'light' and 'dark'
ALTER TABLE restaurant_settings
  DROP CONSTRAINT IF EXISTS restaurant_settings_ui_theme_mode_check;

ALTER TABLE restaurant_settings
  ADD CONSTRAINT restaurant_settings_ui_theme_mode_check
  CHECK (ui_theme_mode IN ('light', 'dark', 'system'));
