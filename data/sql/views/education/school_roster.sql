CREATE SCHEMA IF NOT EXISTS education;

CREATE OR REPLACE VIEW education.school_roster AS
SELECT
    source_file,
    source_sheet,
    niveau,
    secteur,
    LL_REG,
    geography_vintage,
    commune_geo_id,
    commune,
    commune_province,
    commune_match_status,
    coordinate_match_status,
    source_row,
    NOM_ETABL,
    NOM_ETABA,
    AdresseL,
    AdresseA,
    LL_COM,
    LL_PROV,
    arrondissement_geo_id,
    arrondissement,
    osm_id,
    osm_coordinate_method,
    latitude,
    longitude,
    geometry
FROM release_input.school_roster;
