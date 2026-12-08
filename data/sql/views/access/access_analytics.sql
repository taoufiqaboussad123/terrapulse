CREATE SCHEMA IF NOT EXISTS access;

-- Gold access analytics (issue 8). The release loader registers the six Gold files
-- of data/lakehouse/gold/access_analytics as release_input.* before running this file.

CREATE OR REPLACE VIEW access.commune_indicators AS
SELECT * FROM release_input.commune_access_indicators;

CREATE OR REPLACE VIEW access.territory_indicators AS
SELECT * FROM release_input.territory_access_indicators;

CREATE OR REPLACE VIEW access.facility_catchments AS
SELECT * EXCLUDE (geometry) FROM release_input.facility_catchments;

CREATE OR REPLACE VIEW access.grid_1km AS
SELECT * FROM release_input.access_grid_1km;

CREATE OR REPLACE VIEW access.siting_scenarios AS
SELECT * FROM release_input.siting_scenarios;

CREATE OR REPLACE VIEW access.model_estimates AS
SELECT * FROM release_input.access_model_estimates;
