"""API and data checks for the Gold urban growth outlook, and the green land computation on synthetic land cover.

Run from the repository root:
    python -m pytest tests/test_growth_api.py -q
"""
import json
from pathlib import Path
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.growth import growth_lifespan, router

SCENARIOS = ("ghsl_2030", "trend_2030", "trend_2040")


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=growth_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_directions(client):
    body = client.get("/api/growth/directions", params={"arrows_only": False}).json()
    json.dumps(body, allow_nan=False)
    towns = {}
    for row in body["directions"]:
        towns.setdefault(row["town"], []).append(row)
    for rows in towns.values():
        assert len(rows) == 8 and sum(r["new_urban_ha"] for r in rows) == rows[0]["town_new_urban_ha"]
    # Tangier has the sea to its north: its growth has to point inland or along the coast.
    tangier = {r["sector"]: r["new_urban_ha"] for r in towns["Tanger"]}
    assert tangier["nord"] < tangier["sud"] and tangier["nord"] < tangier["ouest"]
    for row in client.get("/api/growth/directions").json()["directions"]:
        north = row["end_latitude"] - row["start_latitude"]
        assert north > 0 if row["sector"] == "nord" else north < 0 if row["sector"] == "sud" else True


@pytest.mark.parametrize("scenario", SCENARIOS)
def test_cells_match_the_outlook(client, scenario):
    cells = client.get("/api/growth/cells", params={"scenario": scenario}).json()
    by_type = {t: client.get("/api/growth/outlook", params={"geo_type": t, "scenario": scenario}).json()["outlook"]
               for t in ("commune", "province", "region")}
    assert [len(by_type[t]) for t in by_type] == [146, 8, 1] and cells["is_projection"]
    for rows in by_type.values():
        assert sum(r["new_urban_ha"] for r in rows) == cells["total_records"] == len(cells["rows"])


def test_later_horizon_contains_the_earlier_one(client):
    early, late = ({tuple(r) for r in client.get("/api/growth/cells", params={"scenario": s}).json()["rows"]}
                   for s in ("trend_2030", "trend_2040"))
    assert early < late


def test_model_beats_the_baselines(client):
    checks = client.get("/api/growth/outlook", params={"geo_type": "region"}).json()["validation"]
    baselines = [v["hits"] for k, v in checks.items() if k.startswith("baseline")]
    assert len(baselines) == 2 and checks["model"]["hits"] > 2 * max(baselines)


def test_green_fields_follow_the_land_cover(client):
    body = client.get("/api/growth/outlook", params={"geo_type": "region"}).json()
    for row in body["outlook"]:
        if body["land_cover"] is None:
            assert row["green_at_risk_ha"] is None
        else:
            assert 0 < row["green_sealed_low_ha"] < row["green_at_risk_ha"] <= row["new_urban_ha"]


def test_trend_cells_avoid_steep_land(client):
    import duckdb
    from backend.growth import DEFAULT_RELEASE
    limit = json.loads((DEFAULT_RELEASE / "manifest.json").read_text(encoding="utf-8"))["slope"]["limit_deg"]
    steepest = duckdb.sql(f"""SELECT max(slope_deg) FROM read_parquet('{(DEFAULT_RELEASE / "growth_cells_100m.parquet").as_posix()}')
                              WHERE trend_2040""").fetchone()[0]
    assert 5 < limit < 30 and steepest <= limit


def test_unknown_scenario(client):
    assert client.get("/api/growth/cells", params={"scenario": "nope"}).status_code == 422


def test_green_per_cell_on_synthetic_land_cover(tmp_path):
    """West half cropland, east half built-up, on the WorldCover grid: hectares must land in the right 100 m cells."""
    pytest.importorskip("sklearn")
    np, rasterio = pytest.importorskip("numpy"), pytest.importorskip("rasterio")
    from pyproj import Transformer
    sys.path.insert(0, str(Path(__file__).parents[1] / "data-acquisition/research/shared/urban_expansion"))
    from build_growth_outlook import MOLLWEIDE, green_per_cell

    res = 1 / 12_000                                                  # WorldCover pixel size in degrees
    codes = np.full((600, 600), 40, "uint8")
    codes[:, 300:] = 50
    path = tmp_path / "ESA_WorldCover_10m_2021_v200_TEST_Map.tif"
    with rasterio.open(path, "w", driver="GTiff", width=600, height=600, count=1, dtype="uint8", crs="EPSG:4326", nodata=0,
                       transform=rasterio.Affine(res, 0, -5.4, 0, -res, 35.5)) as target:
        target.write(codes, 1)
    to_moll = Transformer.from_crs(4326, MOLLWEIDE, always_xy=True)
    x, y = to_moll.transform(-5.4 + 300 * res, 35.5 - 300 * res)      # middle of the tile, on the cropland limit
    transform = rasterio.Affine(100, 0, round(x, -2) - 500, 0, -100, round(y, -2) + 500)
    green = green_per_cell([path], transform, (10, 10), block=4)
    assert green["covered"].min() == 1
    assert (green["cropland"][:, :2] == 1).all() and (green["cropland"][:, -2:] == 0).all()
    assert green["cropland"].sum() == pytest.approx(50, abs=6)
    assert all(green[name].sum() == 0 for name in ("trees", "shrubland", "grassland", "wetland"))


def test_slope_on_a_synthetic_plane(tmp_path):
    """Ground rising 10 m every 100 m eastwards is a slope of 5.71 degrees, whatever the Mollweide distortion."""
    pytest.importorskip("sklearn")
    np, rasterio = pytest.importorskip("numpy"), pytest.importorskip("rasterio")
    from pyproj import Transformer
    sys.path.insert(0, str(Path(__file__).parents[1] / "data-acquisition/research/shared/urban_expansion"))
    from build_growth_outlook import MOLLWEIDE, slope_per_cell

    res, size = 1 / 3600, 400
    lon = -5.4 + (np.arange(size) + 0.5) * res
    lat = 35.5 - (np.arange(size) + 0.5) * res
    east, _ = Transformer.from_crs(4326, 32630, always_xy=True).transform(*np.meshgrid(lon, lat))
    path = tmp_path / "Copernicus_DSM_COG_10_TEST_DEM.tif"
    with rasterio.open(path, "w", driver="GTiff", width=size, height=size, count=1, dtype="float32", crs="EPSG:4326",
                       transform=rasterio.Affine(res, 0, -5.4, 0, -res, 35.5)) as target:
        target.write((0.1 * (east - east.min())).astype("float32"), 1)
    x, y = Transformer.from_crs(4326, MOLLWEIDE, always_xy=True).transform(lon[size // 2], lat[size // 2])
    slope = slope_per_cell([path], rasterio.Affine(100, 0, round(x, -2) - 500, 0, -100, round(y, -2) + 500), (10, 10))
    # Resampling 25 m longitude pixels to 30 m scatters single cells by about 0.1 degree, without bias.
    assert slope.mean() == pytest.approx(5.71, abs=0.03) and np.abs(slope - 5.71).max() < 0.2
