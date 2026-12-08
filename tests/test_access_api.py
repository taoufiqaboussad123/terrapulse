"""API checks for the Gold access analytics.

Run from the repository root:
    python -m pytest tests/test_access_api.py -q
"""
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.access import LAYERS, access_lifespan, router


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=access_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_indicator_catalog(client):
    body = client.get("/api/access/indicators").json()
    names = {item["indicator"] for item in body["indicators"]}
    assert {"access_index", "hospital_time_gap_pct", "hospital_access_profile", "doctors_2sfca_per_10k"} <= names
    assert body["population_source"].startswith("WorldPop") and body["layers"] == list(LAYERS)


def test_communes_geojson_and_filters(client):
    response = client.get("/api/access/communes")
    assert response.headers["content-type"].startswith("application/geo+json")
    body = response.json()
    assert body["total_records"] == 146 and body["features"][0]["geometry"]["type"] in ("Polygon", "MultiPolygon")
    json.dumps(body, allow_nan=False)                      # no NaN leaks into the payload
    some = client.get("/api/access/communes", params={"province_geo_id": "ma:01.151", "indicators": "access_index", "geometry": False}).json()
    assert 0 < some["total_records"] < 146
    assert {"geo_id", "name", "access_index", "priority_class"} <= set(some["communes"][0])
    assert "hospital_time_mean_min" not in some["communes"][0]


def test_unreliable_school_distances_are_null(client):
    rows = client.get("/api/access/communes", params={"geometry": False}).json()["communes"]
    bad = [r for r in rows if not r["school_distance_reliable"]]
    assert bad and all(r["school_any_pop_share_within_30min"] is None for r in bad)


def test_bad_parameters_are_rejected(client):
    assert client.get("/api/access/communes", params={"indicators": "nope"}).status_code == 422
    assert client.get("/api/access/communes", params={"geography_vintage": "other"}).status_code == 409
    assert client.get("/api/access/grid", params={"layer": "nope"}).status_code == 422
    assert client.get("/api/access/facilities", params={"layer": "x; DROP"}).status_code == 422
    assert client.get("/api/access/siting-scenarios", params={"scenario": "nope"}).status_code == 422
    assert client.get("/api/access/territories", params={"geo_type": "commune"}).status_code == 422


def test_territories_facilities_grid_and_scenarios(client):
    terr = client.get("/api/access/territories").json()
    assert terr["total_records"] == 9
    assert len(client.get("/api/access/territories", params={"geo_type": "province"}).json()["territories"]) == 8
    hosp = client.get("/api/access/facilities", params={"layer": "hospital"}).json()
    assert hosp["total_records"] == 20 and hosp["features"][0]["geometry"]["type"] == "Point"
    region = [t for t in terr["territories"] if t["geo_type"] == "region"][0]
    served = sum(f["properties"]["catchment_population"] for f in hosp["features"])
    assert served == pytest.approx(region["population_worldpop_2025"], rel=1e-6)
    grid = client.get("/api/access/grid", params={"layer": "hospital"}).json()
    assert grid["total_records"] > 10000 and "travel_time_min" in grid["features"][0]["properties"]
    sites = client.get("/api/access/siting-scenarios", params={"scenario": "hospital_60min_car"}).json()
    assert [f["properties"]["rank"] for f in sites["features"]] == [1, 2, 3, 4, 5]


def test_models_endpoint(client):
    body = client.get("/api/access/models", params={"model": "index_weight"}).json()
    weights = {(e["name"], e["term"]): e["coefficient"] for e in body["estimates"]}
    assert weights[("school", "x_school_walk_time")] == pytest.approx(1.0)
    assert sum(v for (name, _), v in weights.items() if name == "health") == pytest.approx(1.0)
    assert client.get("/api/access/models", params={"model": "nope"}).status_code == 422


def test_grid_table_has_every_layer_and_cell_centres(client):
    body = client.get("/api/access/grid", params={"format": "table"}).json()
    assert body["columns"][:4] == ["cell_longitude", "cell_latitude", "population", "commune_geo_id"]
    assert body["columns"][4:] == list(LAYERS) and body["total_records"] == len(body["rows"]) > 10000
    region = client.get("/api/access/territories", params={"geo_type": "region"}).json()["territories"][0]
    assert body["total_population"] == pytest.approx(region["population_worldpop_2025"], rel=1e-3)
    school = body["columns"].index("school_any")
    assert any(row[school] is None for row in body["rows"]) and any(row[school] is not None for row in body["rows"])
    assert client.get("/api/access/grid", params={"format": "xml"}).status_code == 422
