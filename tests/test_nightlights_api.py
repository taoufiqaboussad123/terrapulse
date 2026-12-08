"""API and data checks for the NASA Black Marble nightlights endpoints.

Run from the repository root:
    python -m pytest tests/test_nightlights_api.py -q
"""
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.nightlights import TERRITORY_CROSSWALK, nightlights_lifespan, router


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=nightlights_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_summary_covers_all_eight_territories(client):
    response = client.get("/api/nightlights/summary")
    assert response.status_code == 200
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["observation_type"] == "derived"
    assert body["is_official"] is False
    assert body["unit"] == "nW/cm2/sr"
    assert body["period_start"] == "2012-01-01"
    assert body["period_end"] == "2025-12-01"
    assert body["latest_valid_period"] == "2025-10-01"
    assert len(body["available_periods"]) == 168
    assert len(body["territories"]) == 8
    for row in body["territories"]:
        assert row["observations"] == 168
        assert row["accepted"] + row["rejected"] == row["observations"]
        assert 0.0 <= row["mean_good_share"] <= 1.0
        assert row["geo_id"] == TERRITORY_CROSSWALK[row["territory_id"]][0]


def test_monthly_defaults_to_latest_and_preserves_screened_nulls(client):
    body = client.get("/api/nightlights/monthly").json()
    json.dumps(body, allow_nan=False)
    assert body["period_month"] == "2025-12-01"
    assert len(body["territories"]) == 8
    for row in body["territories"]:
        if row["quality_screen"]:
            assert row["ntl_mean_screened"] == pytest.approx(row["ntl_mean"])
            assert row["ntl_quality_prop_0_good"] >= body["quality_threshold"]
        else:
            assert row["ntl_mean_screened"] is None
            assert row["ntl_quality_prop_0_good"] < body["quality_threshold"]


def test_monthly_accepts_short_period_and_geo_filter(client):
    response = client.get("/api/nightlights/monthly", params={"period_month": "2012-01", "geo_id": "ma:01.051"})
    assert response.status_code == 200
    body = response.json()
    assert body["period_month"] == "2012-01-01"
    assert len(body["territories"]) == 1
    row = body["territories"][0]
    assert row["territory_id"] == "TTA-AH"
    assert row["quality_screen"] is False
    assert row["ntl_mean_screened"] is None
    assert row["ntl_mean"] == pytest.approx(0.4781408906)


def test_series_returns_full_history_for_territory(client):
    response = client.get("/api/nightlights/series", params={"geo_id": "ma:01.511", "start_month": "2024-01", "end_month": "2025-12"})
    assert response.status_code == 200
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["territory"]["territory_id"] == "TTA-TA"
    assert len(body["series"]) == 24
    assert body["series"][0]["period_month"] == "2024-01-01"
    assert body["series"][-1]["period_month"] == "2025-12-01"


def test_bad_requests(client):
    assert client.get("/api/nightlights/monthly", params={"period_month": "2026-01"}).status_code == 404
    assert client.get("/api/nightlights/monthly", params={"period_month": "bad"}).status_code == 422
    assert client.get("/api/nightlights/series", params={"geo_id": "ma:99.999"}).status_code == 404


def test_missing_release(monkeypatch, tmp_path):
    monkeypatch.setenv("TERRAPULSE_NIGHTLIGHTS_RELEASE", str(tmp_path))
    app = FastAPI(lifespan=nightlights_lifespan)
    app.include_router(router)
    with TestClient(app) as broken:
        assert broken.get("/api/nightlights/monthly").status_code == 503
