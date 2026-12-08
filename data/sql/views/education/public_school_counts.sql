CREATE SCHEMA IF NOT EXISTS education;

CREATE OR REPLACE VIEW education.public_school_counts AS
SELECT
    source_dataset,
    source_release_id,
    source_row_ref,
    source_region_code,
    source_province_code,
    source_province_name,
    school_level,
    geo_match_method,
    reference_year,
    school_count,
    geo_id,
    geography_vintage
FROM release_input.public_school_counts;
