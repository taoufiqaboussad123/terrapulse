CREATE SCHEMA IF NOT EXISTS water;

-- Gold water and agriculture release. The loader registers the files of
-- data/lakehouse/gold/water_agriculture as release_input.* before running this file.

CREATE OR REPLACE VIEW water.territories AS
SELECT geo_id, level, geo_type, name_fr, name_ar, official_code, parent_geo_id, parent_status, area_km2,
       share_in_region, upstream_area_km2, climate_support
FROM release_input.dim_territory;

-- Publisher and French name of each source, with its age counted from the last observed day.
CREATE OR REPLACE VIEW water.sources AS
SELECT h.source_id, l.label_fr, l.publisher, l.kind_fr, h.observation_start, h.observation_end,
       date_diff('day', h.observation_end::DATE, current_date) AS age_days,
       CASE WHEN h.freshness = 'historical_only' THEN h.freshness
            WHEN date_diff('day', h.observation_end::DATE, current_date) > h.stale_after_days THEN 'stale'
            ELSE 'latest_available' END AS freshness,
       h.stale_after_days, h.proposed_check, h.missing_rain_days, h.files, h.source_release_id
FROM release_input.fact_source_health h
LEFT JOIN (VALUES
    ('chirps_v3_rnl', 'CHIRPS v3', 'Climate Hazards Center, UC Santa Barbara', 'Pluie estimée par satellite et stations, 0,05°'),
    ('imerg_v07', 'IMERG v07', 'NASA GPM', 'Pluie estimée par satellite toutes les 30 min, 0,1°'),
    ('era5_land_arco', 'ERA5-Land', 'Copernicus, ECMWF', 'Réanalyse météorologique, 0,1°'),
    ('wapor_v3', 'WaPOR v3', 'FAO', 'Eau et biomasse estimées par satellite, 100 m'),
    ('glofas_v4_open_meteo', 'GloFAS v4', 'Copernicus, diffusé par Open-Meteo', 'Débits simulés'),
    ('hcp_bds_cereals', 'BDS, céréales', 'Haut-Commissariat au Plan', 'Statistique officielle par campagne'),
    ('modis_mod13q1', 'MODIS MOD13Q1', 'NASA', 'Indice de végétation par satellite, 250 m'),
    ('maadialna_loukkos', 'Maa Dialna, Loukkos', 'Ministère de l’Équipement et de l’Eau', 'Bulletin officiel lu par OCR, en attente de revue visuelle'),
    ('hcp_rgph_2014', 'RGPH 2014', 'Haut-Commissariat au Plan', 'Recensement'),
    ('hcp_annuaire_regions_2021', 'Annuaire statistique des régions 2021', 'Haut-Commissariat au Plan, données ONEE', 'Statistique officielle')
) AS l(source_id, label_fr, publisher, kind_fr) USING (source_id);

CREATE OR REPLACE VIEW water.kpi AS
SELECT * FROM release_input.fact_kpi;

-- Rain since September against the 1991-2020 mean for the same months. Same rule as CLI_SEASON_RAIN_CUM_PCT.
-- A missing month leaves the total to date null until the next campaign.
CREATE OR REPLACE VIEW water.season_progress AS
WITH months AS (
    SELECT geo_id, period_start, period_end, value AS rain_mm, year(period_start) - (month(period_start) < 9)::INT AS campaign_start
    FROM water.kpi
    WHERE kpi_id = 'CLI_RAINFALL_MM' AND frequency = 'monthly' AND source_id = 'chirps_v3_rnl' AND period_start >= DATE '1981-09-01'
), normals AS (
    SELECT geo_id, month(period_start) AS month, avg(value) AS normal_mm
    FROM water.kpi
    WHERE kpi_id = 'CLI_RAINFALL_MM' AND frequency = 'monthly' AND source_id = 'chirps_v3_rnl' AND year(period_start) BETWEEN 1991 AND 2020
    GROUP BY ALL HAVING count(value) = 30
), totals AS (
    SELECT m.geo_id, m.campaign_start, m.period_start, m.period_end, m.rain_mm, n.normal_mm,
           CASE WHEN count(m.rain_mm) OVER w = count(*) OVER w THEN sum(m.rain_mm) OVER w END AS cumulative_mm,
           sum(n.normal_mm) OVER w AS normal_cumulative_mm
    FROM months m LEFT JOIN normals n ON n.geo_id = m.geo_id AND n.month = month(m.period_start)
    WINDOW w AS (PARTITION BY m.geo_id, m.campaign_start ORDER BY m.period_start)
)
SELECT *, 100 * cumulative_mm / normal_cumulative_mm AS pct_of_normal FROM totals;

CREATE OR REPLACE VIEW water.stock AS
SELECT scope_type, scope_id, scope_name, date, stock_mm3, capacity_mm3, fill_rate_pct, previous_year_fill_rate_pct,
       quality_status, source_url
FROM release_input.fact_water_stock;

-- One line per dam and for the basin: first and last bulletin where the figure could be read, and the change between them.
-- as_of null means all bulletins.
CREATE OR REPLACE MACRO water.stock_summary(as_of) AS TABLE
SELECT scope_type, scope_id, any_value(scope_name) AS scope_name, count(stock_mm3) AS readings,
       min(date) AS first_date, arg_min(stock_mm3, date) AS first_stock_mm3,
       max(date) AS last_date, arg_max(stock_mm3, date) AS last_stock_mm3,
       arg_max(stock_mm3, date) - arg_min(stock_mm3, date) AS change_mm3,
       100 * (arg_max(stock_mm3, date) - arg_min(stock_mm3, date)) / arg_min(stock_mm3, date) AS change_pct,
       arg_max(capacity_mm3, date) AS capacity_mm3, arg_max(fill_rate_pct, date) AS fill_rate_pct,
       arg_max(previous_year_fill_rate_pct, date) AS previous_year_fill_rate_pct
FROM water.stock WHERE stock_mm3 IS NOT NULL AND date <= coalesce(as_of::DATE, date)
GROUP BY scope_type, scope_id;

CREATE OR REPLACE VIEW water.discharge AS
SELECT geo_id, date, discharge_m3s, discharge_7d_mean_m3s, seasonal_percentile, match_status
FROM release_input.fact_discharge_daily;
