"""API and data checks for the maritime activity layers.

Run from the repository root:
    python -m pytest tests/test_maritime_api.py -q
"""
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.maritime import maritime_lifespan, router


@pytest.fixture(scope="module")
def client():
    app = FastAPI(lifespan=maritime_lifespan)
    app.include_router(router)
    with TestClient(app) as test_client:
        yield test_client


def test_latest_year_by_default(client):
    body = client.get("/api/maritime/activity").json()
    json.dumps(body, allow_nan=False)
    assert [row["months"] for row in body["years"]] == [12, 12, 12, 10]
    assert body["year"] == 2026 and body["flag"] == "all" and not body["is_official"]


@pytest.mark.parametrize("year", [2023, 2024, 2025, 2026])
def test_ports(client, year):
    ports = client.get("/api/maritime/activity", params={"year": year}).json()["ports"]
    groups = {}
    for row in ports:
        groups.setdefault(row["port_id"], {})[row["vessel_group"]] = row
        assert 34.5 <= row["latitude"] <= 36.5 and -7 <= row["longitude"] <= -3
        assert row["visits_per_month"] == pytest.approx(row["visits"] / row["months"])
    assert {"mar-tangermed", "mar-tangier", "esp-algeciras"} <= set(groups)
    for rows in groups.values():
        assert rows["all"]["visits"] == sum(row["visits"] for name, row in rows.items() if name != "all")


@pytest.mark.parametrize("flag", ["all", "MAR", "ESP"])
def test_fishing_cells_never_point_to_one_or_two_ships(client, flag):
    body = client.get("/api/maritime/activity", params={"year": 2025, "flag": flag}).json()
    cells = body["fishing_cells"]
    assert cells and len({(row["south"], row["west"]) for row in cells}) == len(cells)
    assert all(row["vessels"] >= body["min_vessels"] == 3 and row["hours"] > 0 for row in cells)


def test_only_totals_are_served(client):
    text = client.get("/api/maritime/activity").text.lower()
    assert not any(word in text for word in ("mmsi", "vessel_id", "shipname", "callsign", "event_id"))


def test_strait_total_is_the_sum_of_ship_types(client):
    rows = {row["vessel_group"]: row for row in client.get("/api/maritime/activity", params={"year": 2025}).json()["strait"]}
    total = rows.pop("all")
    assert total["days"] == 365 and len(rows) == 5
    assert total["transits"] == sum(row["transits"] for row in rows.values())


def test_bad_requests(client):
    assert client.get("/api/maritime/activity", params={"year": 2019}).status_code == 404
    assert client.get("/api/maritime/activity", params={"flag": "FRA"}).status_code == 422


def test_missing_release(monkeypatch, tmp_path):
    monkeypatch.setenv("TERRAPULSE_MARITIME_RELEASE", str(tmp_path))
    app = FastAPI(lifespan=maritime_lifespan)
    app.include_router(router)
    with TestClient(app) as broken:
        assert broken.get("/api/maritime/activity").status_code == 503
