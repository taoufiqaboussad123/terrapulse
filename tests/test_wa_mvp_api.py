"""API checks for the TERRAPULSE WA MVP (P1-P9) handover endpoints.

Run from the repository root:
    python -m pytest tests/test_wa_mvp_api.py -q
"""
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.wa_mvp import router, wa_mvp_lifespan


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=wa_mvp_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_registry_lists_nine_modules_and_views(client):
    response = client.get("/api/wa-mvp/registry")
    assert response.status_code == 200
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["operational_validation"] is False
    assert len(body["modules"]) == 9
    assert [m["id"] for m in body["modules"]] == [f"P{i}" for i in range(1, 10)]
    assert len(body["views"]) >= 40


def test_csv_view_pagination_and_null_preservation(client):
    response = client.get("/api/wa-mvp/views/climate_trends", params={"limit": 10, "offset": 0})
    assert response.status_code == 200
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["module"] == "P1"
    assert body["visualization"] == "table"
    assert len(body["rows"]) <= 10
    assert body["total_rows"] >= len(body["rows"])


def test_gzip_csv_view(client):
    response = client.get("/api/wa-mvp/views/efas_history", params={"limit": 5})
    assert response.status_code == 200
    body = response.json()
    assert body["module"] == "P1"
    assert len(body["rows"]) == 5


def test_geojson_view(client):
    response = client.get("/api/wa-mvp/views/hydro_points")
    assert response.status_code == 200
    body = response.json()
    assert body["visualization"] == "map"
    assert body["geojson"]["type"] == "FeatureCollection"


def test_unknown_view_and_missing_dir(client, monkeypatch, tmp_path):
    assert client.get("/api/wa-mvp/views/does_not_exist").status_code == 404
    monkeypatch.setenv("TERRAPULSE_WA_MVP_DIR", str(tmp_path))
    app = FastAPI(lifespan=wa_mvp_lifespan)
    app.include_router(router)
    with TestClient(app) as broken:
        assert broken.get("/api/wa-mvp/registry").status_code == 503
