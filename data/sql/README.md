# Shared DuckDB views

Run the view files in the same DuckDB catalog where the release loader registers
the selected Parquets as `release_input.admin_areas` and
`release_input.admin_boundaries`. Both inputs must come from the same release.

For a local SQL session, replace the two example paths with the files from your
release directory. Then execute the two files under `views/geo/` in that session.

```sql
CREATE SCHEMA IF NOT EXISTS release_input;

CREATE OR REPLACE VIEW release_input.admin_areas AS
SELECT * FROM read_parquet('path/to/release/admin_areas.parquet');

CREATE OR REPLACE VIEW release_input.admin_boundaries AS
SELECT * FROM read_parquet('path/to/release/admin_boundaries.geoparquet');
```

Query the shared views by their `geo` names. To match a boundary to its area,
join on both `geo_id` and `boundary_version = geography_vintage`.
The boundary view passes through the geometry column as exposed by DuckDB.
