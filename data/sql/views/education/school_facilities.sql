CREATE SCHEMA IF NOT EXISTS education;

CREATE OR REPLACE VIEW education.school_facilities AS
SELECT
    source_dataset,
    source_release_id,
    source_facility_id,
    source_row_ref,
    source_tag_key,
    source_tag_value,
    facility_type,
    classification,
    coordinate_method,
    geo_match_method,
    observed_at,
    facility_name,
    name_fr,
    name_ar,
    source_city,
    source_street,
    candidate_province_code,
    geo_id,
    geography_vintage,
    longitude,
    latitude,
    geometry
FROM release_input.school_facilities;
