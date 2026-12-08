"""Move the validated 2025 WorldPop grid to Silver and install its SQL and YAML."""

from pathlib import Path

import duckdb
import pyarrow.parquet as pq

ROOT = Path(__file__).resolve().parents[4]
NAME = "mar_pop_2025_CN_1km_R2025A_UA_v1.parquet"
DATASET = "worldpop_population_grid"
SOURCE = ROOT / "data-acquisition/research/local/new/data/interim" / NAME
SILVER = ROOT / "data/lakehouse/silver/worldpop/population_grid" / NAME
CONTRACT = ROOT / "data/contracts-new" / f"{DATASET}.yaml"
VIEW = ROOT / "data/sql/views/geo" / f"{DATASET}.sql"

SQL = """CREATE SCHEMA IF NOT EXISTS geo;

CREATE OR REPLACE VIEW geo.worldpop_population_grid AS
SELECT
    2025 AS observation_year,
    "row",
    "column",
    longitude,
    latitude,
    population
FROM release_input.worldpop_population_grid;
"""


def contract_text(metadata):
    return f"""dataset: {DATASET}
status: draft
file: {NAME}
path: {SILVER.relative_to(ROOT).as_posix()}
grain: One pixel in the Morocco WorldPop 2025 raster extent.
key: [row, column]

provenance:
  publisher: WorldPop
  coverage: Morocco source raster extent
  source: {metadata[b"source_url"].decode()}
  source_sha256: {metadata[b"source_sha256"].decode()}
  observation_period: "2025"
  release: R2025A v1 constrained
  release_date: null
  statistical_method: WorldPop constrained gridded population estimate

grid:
  crs: EPSG:4326
  coordinate_order: [longitude, latitude]
  width: {metadata[b"width"].decode()}
  height: {metadata[b"height"].decode()}
  affine_transform: {metadata[b"affine_transform"].decode()}

columns:
  row: {{type: int32, description: Zero-based source raster row.}}
  column: {{type: int32, description: Zero-based source raster column.}}
  longitude: {{type: float64, unit: decimal degrees, description: Cell center longitude.}}
  latitude: {{type: float64, unit: decimal degrees, description: Cell center latitude.}}
  population: {{type: float32, nullable: true, unit: estimated people per cell, description: Original WorldPop estimate. Null represents source NoData.}}

checks:
  - Require 1447851 unique pixel keys within the source dimensions.
  - Preserve 1308287 NoData pixels as null and preserve valid zeros.
  - Require nonnegative finite population values and valid WGS84 coordinates.
"""


def main():
    if SOURCE.exists() and SILVER.exists():
        raise FileExistsError("Both staging and Silver Parquets exist. Resolve the duplicate before rerunning.")
    active = SOURCE if SOURCE.exists() else SILVER
    schema = pq.read_schema(active)
    expected = {"row": "int32", "column": "int32", "longitude": "double",
                "latitude": "double", "population": "float"}
    if {field.name: str(field.type) for field in schema} != expected:
        raise ValueError(f"Unexpected Parquet schema: {schema}")
    metadata = schema.metadata
    if metadata[b"observation_year"] != b"2025" or metadata[b"crs"] != b"EPSG:4326":
        raise ValueError("Expected the 2025 WGS84 WorldPop grid")

    yaml = contract_text(metadata)
    for path, content in ((CONTRACT, yaml), (VIEW, SQL)):
        if path.exists() and path.read_text(encoding="utf-8") != content:
            raise FileExistsError(f"Existing file differs from generated output: {path}")

    with duckdb.connect() as db:
        db.execute("CREATE SCHEMA release_input")
        parquet_path = active.as_posix().replace("'", "''")
        db.execute(f"CREATE VIEW release_input.{DATASET} AS SELECT * FROM read_parquet('{parquet_path}')")
        db.execute(SQL)
        width, height = int(metadata[b"width"]), int(metadata[b"height"])
        result = db.execute(f"""
            SELECT count(*), count(DISTINCT ("row", "column")), count(population),
                   count(*) FILTER (WHERE (
                       "row" BETWEEN 0 AND {height - 1} AND "column" BETWEEN 0 AND {width - 1}
                       AND longitude BETWEEN -180 AND 180 AND latitude BETWEEN -90 AND 90
                       AND (population IS NULL OR (isfinite(population) AND population >= 0))
                   ) IS NOT TRUE), sum(population)
            FROM geo.worldpop_population_grid
        """).fetchone()
        if result[:4] != (1447851, 1447851, 139564, 0) or width * height != result[0]:
            raise ValueError(f"Unexpected grid validation results: {result}")

    SILVER.parent.mkdir(parents=True, exist_ok=True)
    for path, content in ((CONTRACT, yaml), (VIEW, SQL)):
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.exists():
            path.write_text(content, encoding="utf-8")
    if active == SOURCE:
        SOURCE.rename(SILVER)
    print(f"Verified {result[0]:,} unique cells, {result[2]:,} populated rows, "
          f"{result[0] - result[2]:,} NoData rows; population sum {result[4]:,.2f}")
    for path in (SILVER, CONTRACT, VIEW):
        print(path.relative_to(ROOT))


if __name__ == "__main__":
    main()
