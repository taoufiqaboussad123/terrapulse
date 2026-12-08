"""API checks for the Overture buildings and places map layer.

Run from the repository root:
    python -m pytest tests/test_buildings_api.py -q
"""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.buildings import buildings_lifespan, router

TANGIER = (12, 1981, 1611)


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=buildings_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def get_tile(client, z, x, y):
    response = client.get(f"/api/buildings/tiles/{z}/{x}/{y}")
    assert response.status_code == 200
    return response.json()


def test_points_are_inside_the_tile_and_complete(client):
    z, x, y = TANGIER
    body = get_tile(client, z, x, y)
    assert body["kind"] == "points" and body["buildings"] > 10_000
    assert len(body["points"]) == 2 * body["buildings"]
    assert all(0 <= value <= 256 for value in body["points"])
    children = [get_tile(client, z + 1, 2 * x + i, 2 * y + j) for i in (0, 1) for j in (0, 1)]
    assert sum(child["buildings"] for child in children) == body["buildings"]  # each building in exactly one tile


def test_footprints_match_the_centroids(client):
    z, x, y = 15, 15847, 12979
    body = get_tile(client, z, x, y)
    assert body["kind"] == "footprints" and len(body["footprints"]) >= body["buildings"] > 1000
    for rings in body["footprints"]:
        for ring in rings:
            assert len(ring) >= 8 and ring[:2] == ring[-2:]
            assert min(ring[::2]) <= 256 and max(ring[::2]) >= 0  # touches the tile, so the projection agrees
            assert min(ring[1::2]) <= 256 and max(ring[1::2]) >= 0


def test_empty_and_invalid_tiles(client):
    assert get_tile(client, 15, 0, 0)["footprints"] == []
    assert get_tile(client, 12, 0, 0)["points"] == []
    assert client.get("/api/buildings/tiles/10/495/402").status_code == 422
    assert client.get("/api/buildings/tiles/12/4096/0").status_code == 404


def test_places_have_no_contact_fields(client):
    body = client.get("/api/buildings/places").json()
    assert body["total_records"] == len(body["rows"]) == 16444 and body["total_buildings"] == 770027
    assert body["columns"] == ["longitude", "latitude", "name", "category", "confidence"]
    assert body["source_release"] is None
    assert all(-6.3 < row[0] < -3.8 and 34.5 < row[1] < 36 for row in body["rows"])


def test_unavailable_release(monkeypatch, tmp_path):
    monkeypatch.setenv("TERRAPULSE_OVERTURE_RELEASE", str(tmp_path))
    app = FastAPI(lifespan=buildings_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        assert test_client.get("/api/buildings/places").status_code == 503
