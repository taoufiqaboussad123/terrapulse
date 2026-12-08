"""python -m pytest tests/test_water_needs_api.py -q"""
import csv
import io

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.water_needs import router, water_needs_lifespan

ROOT = "/api/water-needs"


def application():
    app = FastAPI(lifespan=water_needs_lifespan)
    app.include_router(router)
    return app


@pytest.fixture(scope="module")
def client():
    with TestClient(application()) as test_client:
        yield test_client


def test_region_is_the_sum_of_its_zones(client):
    body = client.get(f"{ROOT}/scenarios").json()
    assert body["observation_type"] == "scenario" and body["is_official"] is False and len(body["scenarios"]) == 4
    assert [row["year"] for row in body["observed"]] == [2016, 2017, 2020, 2021]
    summary = body["summary"]
    assert summary["low"]["delivered_need_m3"] <= summary["trend"]["delivered_need_m3"] <= summary["high"]["delivered_need_m3"]
    assert summary["production_saved_m3"] == pytest.approx(summary["trend"]["production_need_m3"] - summary["production_fewer_losses_m3"])
    for scenario in ("trend", "hcp_growth", "rising_use", "fewer_losses"):
        zones = [row for row in body["zones"] if row["scenario"] == scenario]
        region = next(row for row in body["needs"] if row["scenario"] == scenario and row["year"] == 2030)
        assert len(zones) == 7 and sum(row["delivered_need_m3"] for row in zones) == pytest.approx(region["delivered_need_m3"])
        assert region["production_need_m3"] > region["delivered_need_m3"] and all(row["production_need_m3"] is None for row in zones)


def test_tetouan_and_mdiq_share_one_zone(client):
    one, other = (client.get(f"{ROOT}/scenarios", params={"geo_id": g}).json() for g in ("ma:01.571", "ma:01.573"))
    assert one["zone"] == other["zone"] and one["needs"] == other["needs"]


def test_a_commune_gets_its_zone_and_no_volume_of_its_own(client):
    body = client.get(f"{ROOT}/scenarios", params={"geo_id": "ma:01.511.01.09"}).json()
    assert body["zone"]["zone_id"] == "ma:01.511" and body["commune"]["population_2024"] == 88676
    assert not any(key.endswith("_m3") for key in body["commune"])
    rows = client.get(f"{ROOT}/communes").json()["communes"]
    assert len(rows) == 146 and sum(row["population_2024"] for row in rows) == 4030222


def test_csv_and_errors(client):
    text = client.get(f"{ROOT}/scenarios", params={"geo_id": "ma:01.511", "format": "csv"}).content.decode("utf-8-sig")
    assert len(list(csv.DictReader(io.StringIO(text)))) == 40
    assert client.get(f"{ROOT}/scenarios", params={"geo_id": "hybas:1"}).status_code == 404


def test_missing_release_answers_503(tmp_path, monkeypatch):
    monkeypatch.setenv("TERRAPULSE_WATER_NEEDS_RELEASE", str(tmp_path))
    with TestClient(application()) as empty:
        assert empty.get(f"{ROOT}/communes").status_code == 503
