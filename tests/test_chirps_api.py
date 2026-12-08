"""API and raster checks for the CHIRPS v3.0 RNL rainfall layer.

Run from the repository root:
    python -m pytest tests/test_chirps_api.py -q
"""
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.chirps import chirps_lifespan, router


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=chirps_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_monthly_defaults_to_latest_and_reports_grid(client):
    response = client.get("/api/chirps/monthly")
    assert response.status_code == 200
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["observation_type"] == "satellite_estimate"
    assert body["is_official"] is False
    assert body["unit"] == "mm"
    assert body["period_start"] == "2017-11-01"
    assert body["period_end"] == "2026-10-01"
    assert body["period_month"] == "2026-10-01"
    assert len(body["available_periods"]) == 108
    assert body["grid_stats"]["day_count"] == 31
    assert body["grid_stats"]["valid_pixels"] == 848
    assert len(body["territories"]) == 8
    assert len(body["bounds"]) == 2


def test_overlay_returns_png(client):
    response = client.get("/api/chirps/overlay.png", params={"period_month": "2026-10"})
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    assert response.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_series_returns_territory_history(client):
    response = client.get("/api/chirps/series", params={"geo_id": "ma:01.511", "start_month": "2024-01", "end_month": "2026-10"})
    assert response.status_code == 200
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["territory"]["geo_id"] == "ma:01.511"
    assert len(body["series"]) == 34
    assert body["series"][0]["period_month"] == "2024-01-01"
    assert body["series"][-1]["period_month"] == "2026-10-01"


def test_bad_requests(client):
    assert client.get("/api/chirps/monthly", params={"period_month": "2017-10"}).status_code == 404
    assert client.get("/api/chirps/monthly", params={"period_month": "2027-01"}).status_code == 404
    assert client.get("/api/chirps/monthly", params={"period_month": "bad"}).status_code == 422
    assert client.get("/api/chirps/series", params={"geo_id": "ma:99.999"}).status_code == 404


def test_missing_release(monkeypatch, tmp_path):
    monkeypatch.setenv("TERRAPULSE_CHIRPS_DIR", str(tmp_path))
    app = FastAPI(lifespan=chirps_lifespan)
    app.include_router(router)
    with TestClient(app) as broken:
        assert broken.get("/api/chirps/monthly").status_code == 503
