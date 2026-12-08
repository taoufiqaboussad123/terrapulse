CREATE SCHEMA IF NOT EXISTS expansion;

-- Gold urban expansion analytics (GHSL 1975-2030). The release loader registers the five Gold files
-- of data/lakehouse/gold/urban_expansion as release_input.* before running this file.

CREATE OR REPLACE VIEW expansion.commune_indicators AS
SELECT * FROM release_input.commune_expansion_indicators;

CREATE OR REPLACE VIEW expansion.territory_indicators AS
SELECT * FROM release_input.territory_expansion_indicators;

-- One series per commune, province, prefecture and region.
CREATE OR REPLACE VIEW expansion.series AS
SELECT geo_id, name, year, is_projection, built_surface_km2, built_volume_mm3, population, mean_building_height_m,
       built_m2_per_capita, urban_cells, urban_centre_cells, urban_cells_share_pct, cells
FROM release_input.commune_expansion_series
UNION ALL
SELECT geo_id, name, year, is_projection, built_surface_km2, built_volume_mm3, population, mean_building_height_m,
       built_m2_per_capita, urban_cells, urban_centre_cells, urban_cells_share_pct, cells
FROM release_input.territory_expansion_series;

CREATE OR REPLACE VIEW expansion.grid_1km AS
SELECT * FROM release_input.expansion_grid_1km;
