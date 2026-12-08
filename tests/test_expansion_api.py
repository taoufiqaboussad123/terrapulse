"""API and data checks for the Gold urban expansion analytics.

Run from the repository root:
    python -m pytest tests/test_expansion_api.py -q
"""
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.expansion import expansion_lifespan, router


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=expansion_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_communes_geojson(client):
    body = client.get("/api/expansion/communes").json()
    assert body["total_records"] == 146 and body["projected_epochs"] == [2025, 2030]
    json.dumps(body, allow_nan=False)
    props = body["features"][0]["properties"]
    assert {"built_km2_2020", "lcrpgr_2010_2025", "expansion_profile", "population_ghsl_2025"} <= set(props)
    profiles = {f["properties"]["expansion_profile"] for f in body["features"]}
    assert profiles <= {"stable", "building_without_population_growth", "sprawl", "densification", "balanced"}
    assert client.get("/api/expansion/communes", params={"indicators": "nope"}).status_code == 422


def test_region_series_is_complete_and_consistent(client):
    body = client.get("/api/expansion/series").json()
    years = [row["year"] for row in body["series"]]
    assert years == list(range(1975, 2031, 5))
    built = [row["built_surface_km2"] for row in body["series"]]
    assert built == sorted(built)                                   # GHSL built-up surface never decreases
    assert [row["year"] for row in body["series"] if row["is_projection"]] == [2025, 2030]
    missing = [row["year"] for row in body["series"] if row["population"] is None]
    assert missing == [1995, 2015, 2020]                            # epochs absent from the GHS-POP download
    assert client.get("/api/expansion/series", params={"geo_id": "nope"}).status_code == 404


def test_communes_sum_to_the_region(client):
    communes = client.get("/api/expansion/communes", params={"geometry": False}).json()["communes"]
    region = client.get("/api/expansion/territories", params={"geo_type": "region"}).json()["territories"][0]
    assert sum(c["built_km2_2020"] for c in communes) == pytest.approx(region["built_km2_2020"], rel=1e-9)
    assert sum(c["population_ghsl_2025"] for c in communes) == pytest.approx(region["population_ghsl_2025"], rel=1e-9)
    assert 3.8e6 < region["population_ghsl_2025"] < 4.6e6            # same order as the 2024 census (4.03 million)
    assert len(client.get("/api/expansion/territories", params={"geo_type": "province"}).json()["territories"]) == 8


def test_grid_table(client):
    body = client.get("/api/expansion/grid").json()
    assert body["columns"][:5] == ["lon_min", "lat_min", "lon_max", "lat_max", "commune_geo_id"]
    first = body["columns"].index("first_built_year")
    years = {row[first] for row in body["rows"] if row[first] is not None}
    assert years <= set(range(1975, 2031, 5)) and 1975 in years
    for row in body["rows"][:200]:
        assert row[0] < row[2] and row[1] < row[3]
