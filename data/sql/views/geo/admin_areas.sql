CREATE SCHEMA IF NOT EXISTS geo;

CREATE OR REPLACE VIEW geo.admin_areas AS
SELECT
    geography_vintage,
    geo_id,
    geo_type,
    official_code,
    name,
    name_ar,
    commune_type,
    parent_geo_id,
    parent_status,
    source_ref
FROM release_input.admin_areas;
