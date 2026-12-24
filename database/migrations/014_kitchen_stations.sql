-- Migration 014: Configurable Kitchen Stations per Tenant (with Main Kitchen default)

CREATE TABLE IF NOT EXISTS kitchen_stations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(240),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kitchen_stations_tenant_lower_name
  ON kitchen_stations (tenant_id, LOWER(name));

CREATE INDEX IF NOT EXISTS idx_kitchen_stations_tenant
  ON kitchen_stations (tenant_id, is_default DESC, sort_order ASC, name ASC);

DROP TRIGGER IF EXISTS trg_kitchen_stations_updated_at ON kitchen_stations;
CREATE TRIGGER trg_kitchen_stations_updated_at
  BEFORE UPDATE ON kitchen_stations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE kitchen_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE kitchen_stations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON kitchen_stations;
CREATE POLICY tenant_isolation_policy ON kitchen_stations
  USING (tenant_id = app_current_tenant_id() OR app_is_rls_bypass())
  WITH CHECK (tenant_id = app_current_tenant_id() OR app_is_rls_bypass());

-- Backfill 'Main Kitchen' as default for all existing restaurants, plus existing station names
INSERT INTO kitchen_stations (tenant_id, name, description, is_default, is_active, sort_order)
SELECT t.id, 'Main Kitchen', 'Primary default kitchen station', TRUE, TRUE, 0
FROM tenants t
ON CONFLICT (tenant_id, LOWER(name)) DO NOTHING;

INSERT INTO kitchen_stations (tenant_id, name, is_default, is_active, sort_order)
SELECT DISTINCT mi.tenant_id, TRIM(mi.kitchen_station), FALSE, TRUE, 10
FROM menu_items mi
WHERE mi.kitchen_station IS NOT NULL AND TRIM(mi.kitchen_station) <> ''
ON CONFLICT (tenant_id, LOWER(name)) DO NOTHING;
