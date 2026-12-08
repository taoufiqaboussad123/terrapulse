CREATE SCHEMA IF NOT EXISTS growth;

-- Gold urban growth outlook. The release loader registers the three Gold files of
-- data/lakehouse/gold/urban_growth_outlook as release_input.* before running this file.

CREATE OR REPLACE VIEW growth.directions AS
SELECT * FROM release_input.growth_directions;

CREATE OR REPLACE VIEW growth.future_cells AS
SELECT * FROM release_input.growth_cells_100m;

CREATE OR REPLACE VIEW growth.outlook AS
SELECT * FROM release_input.growth_outlook;
