# Backend

Run FastAPI with Uvicorn from the repository root with Python 3.11 or later.

```powershell
python -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\backend\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --port 8000
```

Open <http://127.0.0.1:8000/docs> for the interactive API reference. `GET /api/health` returns `{"status": "ok"}`. Start the frontend separately using its [development instructions](../frontend/README.md).

## Administrative geography

- `GET /api/geography/areas` returns the administrative hierarchy as JSON.
- `GET /api/geography/boundaries` returns GeoJSON and defaults to the province and prefecture layer.

Both accept `level` and `parent_geo_id`. Levels are `region`, `territory`
(province and prefecture together), `province`, `prefecture`, `commune`, and
`arrondissement`. For example, use `?level=commune&parent_geo_id=ma:01.511`
for the communes of Tanger-Assilah.

The API opens the current local Silver geography release at startup and runs
the [shared views](../data/sql/README.md). Set `TERRAPULSE_GEOGRAPHY_RELEASE`
to the directory containing both Parquets to select another release, then
restart the API. Geography endpoints return 503 if that release cannot be
loaded. Responses carry the geography vintage and stable `geo_id` values.

## Calibrated population map

The population drill-down pilot uses
`GET /api/population/experimental/{geo_id}/metadata`,
`/overlay.png`, and `/raster.tif` under the same territory prefix.
`ma:01` returns the regional 1 km raster. The eight province and prefecture
IDs return their 100 m rasters. The local experimental release lives in
`data/lakehouse/candidates/regional_population_calibration/`.
It uses WorldPop 2024 constrained population calibrated to RGPH 2024.
The settlement adjustment uses official douars in Tanger-Assilah and OSM
presence elsewhere. The 1 km raster sums source cells by their centres.
Metadata gives the total residents, resolution and legend breaks. PNG overlays
are reprojected to Web Mercator with transparent zero and missing cells.
The downloadable GeoTIFF preserves the native grid and values.
Missing files and unsupported geographies return 404.

## Health facilities map layer

`GET /api/health/facilities` returns GeoJSON from
`health.ministry_health_facilities`. The default Ministry candidate release is
`tta-74a81fc5ef9ccd29`. The response reports total and unmapped records. Set
`TERRAPULSE_HEALTH_FACILITIES_RELEASE` to another directory containing
`ministry_health_facilities.geoparquet` compatible with the shared SQL view and
restart the API to change it. If an existing override points to
`tta-1648316d7581b1c4`, unset it to use the current default.

`GET /api/health/facility-details` takes `source_facility_id` and
`source_release_id` from a marker and returns its services, equipment, mobility
resources, and staffing from the same Ministry view.

The regional health access release uses all eight calibrated 100 m
WorldPop/RGPH 2024 grids. Build health and education together with
`python data-acquisition/research/shared/access_analytics/build_regional_calibrated_access.py`.
`GET /api/health/calibrated-access/summary` and `/overlay.png` accept
`layer=primary_walk` (RESSP on foot at 4.5 km/h), `layer=hospital_car`
(any general hospital by car), or hospital subsets `hospital_regional`
(HIR/HR), `hospital_provincial` (HP), and `hospital_proximity` (HPr).
Available thresholds are 15, 30, 45 and 60 minutes.
The driving model uses OSM road classes, directional edges, and walking
connectors at the origin and destination. Results are theoretical and report
unresolved population separately. The region-wide facilities layer remains
independent of the calibrated access release.

## Schools map layer

`GET /api/education/schools` serves the candidate `education.school_roster`
view as GeoJSON. It accepts `commune_geo_id`, `territory_geo_id`,
`geography_vintage`, `level` and `sector`. Territory filtering uses the
hierarchical project commune IDs. Counts include matching roster listings
without coordinates. Set
`TERRAPULSE_SCHOOL_ROSTER_RELEASE` to select another compatible release directory.

### Calibrated access release

Run `python data-acquisition/research/shared/access_analytics/build_regional_calibrated_access.py`
from the repository root with NumPy, pandas, PyArrow, Rasterio, SciPy, Shapely,
and PyOsmium available. The build uses the locally calibrated WorldPop/RGPH
2024 provincial 100 m rasters, the July 2026 school roster candidate, the March
2025 Ministry health registry candidate, and the December 1, 2026 Morocco
OpenStreetMap extract. Routes can cross territory borders. Artifacts are stored
under the lakehouse calibration directory in `calibrated_access/`.
The Tanger-Assilah fallback artifacts live in its `tanger_assilah_pilot/` subdirectory.

`GET /api/education/calibrated-access/summary` returns territory totals and
commune GeoJSON. `/overlay.png` under the same prefix returns the 100 m
threshold map for populated cells. For both education and health, use
`geo_id=ma:01` for the regional summary or one of the eight territory IDs
for its summary or overlay. Requests omitting `geo_id` use Tanger-Assilah.
The education endpoints accept `layer` (`all`,
`primary`, `middle`, or `secondary`) and `threshold` (15, 20, 30 or 45
minutes). The model routes to the nearest located school on the walkable OSM
network at 4.5 km/h, with a 1.3Ã— multiplier for the connectors at both ends.
`all` combines primary, middle and secondary schools across roster sectors.
Percentages use the entire calibrated resident population, including residents
whose routes are unresolved. The response reports unresolved population and
local roster coordinate coverage separately. These are experimental modeled
estimates. The endpoints return 503 when the requested local artifact is missing.

The fallback reroutes unresolved cells with trunk and trunk-link roads added
to the graph. Motorways and roads with explicit access or pedestrian
restrictions are excluded. Purple cells indicate a fallback result that
requires pedestrian verification. The summary reports fallback population
and its threshold split separately, within the unresolved population of the
primary model.

## Access analytics (Gold)

These endpoints serve the Gold tables of `data/lakehouse/gold/access_analytics`
through the [shared views](../data/sql/views/access/access_analytics.sql). Set
`TERRAPULSE_ACCESS_ANALYTICS_RELEASE` to another directory holding the same
five files and `manifest.json`, then restart the API. They return 503 if the
release cannot be loaded. Every response carries the method version, the
population source (WorldPop 2025) and the geography vintage.

- `GET /api/access/indicators` lists the commune indicators that can colour a
  map, with unit and reading direction, plus the travel-time assumptions.
- `GET /api/access/communes` returns GeoJSON polygons with the indicators. It
  accepts `province_geo_id`, `geography_vintage`, `indicators` (comma-separated
  names, to keep the payload small) and `geometry=false` for plain rows.
- `GET /api/access/territories` returns province, prefecture and region rollups.
  It accepts `geo_type` (`province` or `region`).
- `GET /api/access/facilities` returns GeoJSON points with the population for
  which each facility is the nearest. It accepts `layer` and `commune_geo_id`.
- `GET /api/access/grid` returns 1 km cells with population and travel time for
  one `layer` (default `hospital`). It accepts `commune_geo_id` and
  `min_population`. With `format=table` it returns every layer at once as
  compact rows with the cell centre, which is what the map draws.
- `GET /api/access/models` returns the regression estimates and index weights.
  It accepts `model` (`outcome_weights`, `index_weight` or `expected_access`).
- `GET /api/access/siting-scenarios` returns the proposed sites. It accepts
  `scenario`.

Layers are `health_primary`, `health_primary_walk`, `hospital`, `school_any`,
`school_primary`, `school_lower_secondary` and `school_upper_secondary`. School
distance fields are null for communes where most schools have no coordinates
(`school_distance_reliable` is false). Travel times are theoretical.

Check the endpoints with `python -m pytest tests/test_access_api.py -q`.

## Urban expansion (Gold)

These endpoints serve `data/lakehouse/gold/urban_expansion` (GHSL 1975â€“2030)
through the [shared views](../data/sql/views/expansion/urban_expansion.sql).
Set `TERRAPULSE_URBAN_EXPANSION_RELEASE` to select another release directory.
Responses name the source and list the projected epochs (2025 and 2030).

- `GET /api/expansion/communes` returns GeoJSON polygons with the expansion
  indicators. It accepts `province_geo_id`, `geography_vintage`, `indicators`
  and `geometry=false`.
- `GET /api/expansion/territories` returns province, prefecture and region
  indicators. It accepts `geo_type`.
- `GET /api/expansion/series` returns built-up surface, volume, population and
  urban cells by epoch for one `geo_id` (commune, province or region; default
  the region). Population is null for 1995, 2015 and 2020.
- `GET /api/expansion/grid` returns the 1 km cells as compact rows with their
  bounding box, the epoch at which each was first built, built-up share,
  population and urban class. It accepts `commune_geo_id`.

Check the endpoints with `python -m pytest tests/test_expansion_api.py -q`.

## Buildings and places (Overture)

These endpoints serve the manual Overture snapshot `manual-ee16f00e790dc5db`
through the [shared views](../data/sql/views/buildings/overture.sql). The API
reads the Silver copy, or its byte-identical Bronze archive when Silver is not
present. Set `TERRAPULSE_OVERTURE_RELEASE` to another directory holding
`tta_building.parquet` and `tta_place.parquet` to change it. The footprints are
held in memory, which adds about two seconds to startup.

- `GET /api/buildings/tiles/{z}/{x}/{y}` returns the buildings of one web map
  tile (zoom 11 to 19) in tile pixels: `points`, one centroid per building,
  below zoom 15, and `footprints`, unclipped polygon rings, from zoom 15.
- `GET /api/buildings/overview` counts detected building centroids in 1 km
  Web Mercator display cells for regional views below zoom 11.
- `GET /api/buildings/places` returns the points of interest as compact rows
  (position, name, category, confidence) and the snapshot totals. Contact
  details in the source are not served.

Most footprints are model detections (Microsoft ML Buildings), the rest mainly
OpenStreetMap. They are not an official building count, an area without
footprints is not proven empty, and the Overture release is unknown.

Check the endpoints with `python -m pytest tests/test_buildings_api.py -q`.

## Urban growth outlook (Gold)

These endpoints serve `data/lakehouse/gold/urban_growth_outlook` through the
[shared views](../data/sql/views/expansion/urban_growth_outlook.sql). Set
`TERRAPULSE_URBAN_GROWTH_RELEASE` to select another release directory. The
tables are read at startup: restart the API after a rebuild. See the
[method and limits](../data-acquisition/research/shared/urban_expansion/GROWTH_OUTLOOK.md).

- `GET /api/growth/directions` returns, for each urban core of 2000, the
  hectares urbanised by 2020 per compass sector and the arrow to draw.
  `arrows_only=false` adds the minor sectors.
- `GET /api/growth/cells` returns the 100 m cells that become urban in one
  `scenario` (`trend_2030`, `trend_2040` or `ghsl_2030`) as four corners.
  Cells that already hold buildings today are left out.
- `GET /api/growth/outlook` returns future urban land and green land at risk by
  commune, province and region, with the model validation. It accepts
  `geo_type` and `scenario`.

Check the endpoints with `python -m pytest tests/test_growth_api.py -q`.

Owns the platform API and serving logic. Read the published datasets from [data acquisition](../data-acquisition/README.md). DuckDB is the starting query engine for the Parquet handoff.

Use this component for request-time analytical queries and for exposing validated, precomputed results. Calculate expensive or scheduled outputs before serving them. Keep model experiments in a research workspace and document their inputs and results before integrating them. Promote a validated model with an explicit input contract, version, target, and uncertainty.

Return values with units, geographic level, observation period, source, method, and freshness. Represent missing observations explicitly. The API contract is the frontendâ€™s entry point.

## Water and agriculture (Gold)

Facts built by [water_agriculture](../data-acquisition/research/shared/water_agriculture/README.md): rain, drought, temperature, soil moisture, vegetation, cereals, dam stock, simulated flow and household access to water.

- `GET /api/water-agriculture/indicators`: the 55 definitions, with the levels, sources, masks, categories and periods each one is published for.
- `GET /api/water-agriculture/territories?level=` and `/hydrology?level=basin|river_point`: region, provinces, communes, level 8 river basins and flow points. Outlines of administrative areas come from `/api/geography/boundaries`.
- `GET /api/water-agriculture/latest?geo_id=ma:01&as_of=`: last value of every indicator, each with its own period and `age_days`.
- `GET /api/water-agriculture/map?kpi_id=CLI_SPI_3&level=commune&period_end=`: one indicator for all territories of a level. Territories without a value are listed with `null`. If `frequency`, `category` or `source_id` leave more than one series, the answer is 422 with the choices.
- `GET /api/water-agriculture/series?geo_id=&kpi_id=CLI_SPI_3,CLI_SPI_12`: full history, missing periods included.
- `GET /api/water-agriculture/season?geo_id=`: rain since September against the 1991â€“2020 normal.
- `GET /api/water-agriculture/dams`: Loukkos basin stock and 12 dams. Figures were read by OCR and await visual review.
- `GET /api/water-agriculture/discharge?geo_id=`: GloFAS simulation, historical only.
- `GET /api/water-agriculture/daily?geo_id=&days=365`: daily values. The table is outside Git; without it this endpoint answers 503 and the others work.
- `GET /api/water-agriculture/sources`: period, age and state of each source.

`period_start` is inclusive and `period_end` exclusive. `as_of` keeps the periods that had ended by that day, with the data known today, not the data published at the time. `map`, `series` and `dams` accept `format=csv`.
Set `TERRAPULSE_WATER_AGRICULTURE_RELEASE` to use another release folder.

## Drinking water needs (Gold)

Scenarios built by [water_needs](../data-acquisition/research/shared/water_needs/README.md) from ONEE volumes and the 2014 and 2024 censuses. They are not official forecasts.

- `GET /api/water-needs/scenarios?geo_id=ma:01.511`: observed volumes, needs per year and scenario until 2030, and a comparison of zones. A commune gets the zone it belongs to; TÃ©touan and M'Diq-Fnideq share one zone.
- `GET /api/water-needs/communes`: census population, inhabitants added by 2030 and household access in 2014. No volume is published for communes.

Both accept `format=csv`. Set `TERRAPULSE_WATER_NEEDS_RELEASE` to use another release folder.

## Maritime activity (Gold)

Totals built by [maritime_activity](../data-acquisition/research/shared/maritime_activity/README.md) from ship tracking (AIS) data, January 2023 to October 2026. They are estimates, not official port statistics, and contain no single ship.

- `GET /api/maritime/activity?year=2025&flag=MAR`: port visits by group of ships, fishing cells of 0.05 degree for one flag (`all`, `MAR` or `ESP`), and passages through the Strait of Gibraltar. The latest year is the default. Values are also given per month, because 2026 stops in October.

Set `TERRAPULSE_MARITIME_RELEASE` to use another release folder.

## Nightlights analytics (Gold)

Monthly radiance aggregates from NASA Black Marble / World Bank Space2Stats (`data/lakehouse/gold/nightlights_analytics`), January 2012 to December 2025 across the 8 TTA territories (`nW/cm2/sr`). Values are derived aggregates mapped via World Bank ADM2 label crosswalk.

- `GET /api/nightlights/summary`: quality summary (`observations`, `accepted`, `rejected`, `mean_good_share`) and latest-month values for all 8 territories, plus `available_periods` and `scale`.
- `GET /api/nightlights/monthly?period_month=2025-12&geo_id=`: monthly radiance (`ntl_mean`, `ntl_mean_screened`, `quality_screen`, `ntl_quality_prop_0_good`, `ntl_yoy_diff`, `ntl_3m_trailing_mean`, `ntl_screened_yoy_diff`) for one month (defaults to the latest available month).
- `GET /api/nightlights/series?geo_id=ma:01.511`: full 2012â€“2025 monthly series and quality summary for one territory (`ma:01.*` or `TTA-*`).

Check the endpoints with `python -m pytest tests/test_nightlights_api.py -q`. Set `TERRAPULSE_NIGHTLIGHTS_RELEASE` to use another release folder.

## CHIRPS v3.0 rainfall (Research / Gold)

Daily CHIRPS v3.0 RNL GeoTIFFs under `data/lakehouse/bronze/chirps_v3/rnl/` provide rainfall maps from November 2017 through October 2026. Territory history comes from the Gold `water_agriculture` monthly KPIs (`CLI_RAINFALL_MM`, `CLI_RAIN_ANOMALY_PCT`, `CLI_SPI_3`).

- `GET /api/chirps/monthly?period_month=2026-10`: monthly grid stats, Web Mercator bounds, overlay PNG URL, and territory rollups (`mm`).
- `GET /api/chirps/overlay.png?period_month=2026-10`: Web Mercator transparent PNG of monthly accumulated precipitation (`> 0.5 mm`).
- `GET /api/chirps/series?geo_id=ma:01.511`: monthly rainfall, 1991â€“2020 anomaly %, and SPI-3 history for one territory or the region (`ma:01`).

Check the endpoints with `python -m pytest tests/test_chirps_api.py -q`. Set `TERRAPULSE_CHIRPS_DIR` to point to another CHIRPS `rnl` directory.

## WA MVP handover (P1â€“P9)

Serves the 9-module (`P1`â€“`P9`), 48-view Water & Agriculture MVP handover (`data/lakehouse/candidates/wa_mvp_handover`).

- `GET /api/wa-mvp/registry`: all 9 modules with their limitations and all registered views with availability.
- `GET /api/wa-mvp/views/{view_id}?limit=200&offset=0&territory_id=&point_id=`: paginated rows (`.csv` / `.csv.gz`) or GeoJSON (`.geojson`) for one view.

Check the endpoints with `python -m pytest tests/test_wa_mvp_api.py -q`. Set `TERRAPULSE_WA_MVP_DIR` to use another handover directory.
## Economic data API

- `GET /api/economy/datasets` lists available lakehouse datasets, row counts, source and validation status.
- `GET /api/economy/datasets/{dataset_id}?limit=1000&offset=0` returns Parquet rows from the allowlist.
- Optional filters: `territory_id`, `year`, `month`, `quarter`, `city_id`, `indicator`, `geo_code`, `geo_type`, `period_from`, `period_to`. Unsupported filters return 422.
- Responses retain source fields and provenance; page size is limited to 10,000 rows.
- HCP BDS rows are official published data; Gold nightlights and rainfall are published derived data. Initiative 03 extracts retain candidate status. National GDP is explicitly national, not provincial.

The API reads versioned Parquet under `data/lakehouse/`. Set `TERRAPULSE_DATA_DIR` to use another data folder.

## Economy page bundle

`GET /api/economy/frontend-data` returns the serialized economy-page bundle used by the separate `terrapulse-front` repository. The source snapshots and static economic inputs are stored as nested Parquet files under `data/lakehouse/gold/economy_page/`; the endpoint reconstructs their JSON-shaped objects for React. Build or refresh the bundle from the research workspace with `python scripts/build_economy_parquets.py`. The API returns 503 with the missing dataset IDs until all 15 Parquet files are present.
