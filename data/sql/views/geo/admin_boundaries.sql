CREATE SCHEMA IF NOT EXISTS geo;

CREATE OR REPLACE VIEW geo.admin_boundaries AS
SELECT
    geo_id,
    boundary_version,
    source_ref,
    source_sha256,
    source_feature_code,
    boundary_method,
    geometry
FROM release_input.admin_boundaries;
