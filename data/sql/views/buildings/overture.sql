CREATE SCHEMA IF NOT EXISTS buildings;

CREATE OR REPLACE VIEW buildings.footprints AS
SELECT id, subtype, class, sources, geometry
FROM release_input.tta_building;

-- Contact fields (phones, emails, socials, websites) are deliberately not exposed.
CREATE OR REPLACE VIEW buildings.places AS
SELECT id, names.primary AS name, basic_category, confidence, geometry
FROM release_input.tta_place;
