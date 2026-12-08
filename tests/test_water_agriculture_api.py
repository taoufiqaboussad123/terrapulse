"""API and data checks for the Gold water and agriculture release.

Run from the repository root:
    python -m pytest tests/test_water_agriculture_api.py -q
"""
import csv
import io
import json
import shutil

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.water_agriculture import DEFAULT_RELEASE, TABLES, router, water_agriculture_lifespan

ROOT = "/api/water-agriculture"


def application():
    app = FastAPI(lifespan=water_agriculture_lifespan)
    app.include_router(router)
    return app


@pytest.fixture(scope="module")
def client():
    with TestClient(application()) as test_client:
        yield test_client


def get(client, path, **params):
    response = client.get(f"{ROOT}/{path}", params=params)
    assert response.status_code == 200, response.text
    body = response.json()
    json.dumps(body, allow_nan=False)
    assert body["method_version"] and body["status"]
    return body


def test_every_indicator_is_defined_and_has_values(client):
    rows = get(client, "indicators")["indicators"]
    assert len(rows) == len({row["kpi_id"] for row in rows}) == 55
    for row in rows:
        assert row["label_fr"] and row["unit"] and row["definition_fr"] and row["levels"] and row["sources"]


def test_hydrology_outlines(client):
    for level, kind in (("basin", ("Polygon", "MultiPolygon")), ("river_point", ("Point",))):
        body = get(client, "hydrology", level=level)
        assert body["total_records"] == 30 and {f["geometry"]["type"] for f in body["features"]} <= set(kind)
    assert get(client, "territories", level="commune")["total_records"] == 146


def test_latest_respects_the_as_of_date(client):
    now = get(client, "latest", geo_id="ma:01")
    past = get(client, "latest", geo_id="ma:01", as_of="2024-03-15")
    assert all(row["value"] is not None and row["age_days"] >= 0 for row in now["values"])
    assert all(row["period_end"] <= "2024-03-15" for row in past["values"])
    spi = [row for row in past["values"] if row["kpi_id"] == "CLI_SPI_3"]
    assert [(row["period_start"], row["age_days"]) for row in spi] == [("2024-02-01", 14)]
    # Dam bulletins start in October 2026: nothing is invented before.
    assert not any(row["kpi_id"] == "EAU_FILL_RATE" for row in get(client, "latest", geo_id="basin_agency:loukkos", as_of="2024-03-15")["values"])


def test_map_keeps_territories_without_a_value(client):
    body = get(client, "map", kpi_id="CLI_SPI_3", level="commune")
    assert body["total_records"] == 146 and {"start": body["period_start"], "end": body["period_end"]} == body["periods"][-1]
    ndvi = get(client, "map", kpi_id="AGR_NDVI", level="commune")
    assert ndvi["missing_records"] == 146 and ndvi["period_start"] is None
    old = get(client, "map", kpi_id="CLI_SPI_3", level="province", period_end="1995-04-01")
    assert old["period_start"] == "1995-03-01" and len(old["values"]) == 8
    assert get(client, "map", kpi_id="CLI_SPI_3", as_of="1995-03-31")["period_start"] == "1995-02-01"


def test_campaign_to_date_uses_the_last_month(client):
    """Every campaign-to-date period starts on 1 September: the most recent one is the one that ends last."""
    last = get(client, "series", geo_id="ma:01", kpi_id="CLI_SEASON_RAIN_CUM_PCT")["values"][-1]
    shown = next(row for row in get(client, "latest", geo_id="ma:01")["values"] if row["kpi_id"] == "CLI_SEASON_RAIN_CUM_PCT")
    mapped = get(client, "map", kpi_id="CLI_SEASON_RAIN_CUM_PCT", level="region")
    assert shown["value"] == last["value"] == mapped["values"][0]["value"]
    assert shown["period_end"] == last["period_end"] == mapped["period_end"] == "2026-11-01"
    assert mapped["total_records"] == 1


def test_map_refuses_to_mix_two_series(client):
    response = client.get(f"{ROOT}/map", params={"kpi_id": "CLI_RAINFALL_MM", "frequency": "monthly"})
    assert response.status_code == 422 and len(response.json()["detail"]["available"]) == 2
    body = get(client, "map", kpi_id="CLI_RAINFALL_MM", frequency="monthly", source_id="imerg_v07")
    assert body["source_id"] == "imerg_v07"


def test_season_progress_matches_the_published_indicator(client):
    for geo_id in ("ma:01", "ma:01.051"):
        season = {row["period_end"]: row["pct_of_normal"] for row in get(client, "season", geo_id=geo_id)["months"]}
        published = {row["period_end"]: row["value"] for row in get(client, "series", geo_id=geo_id, kpi_id="CLI_SEASON_RAIN_CUM_PCT")["values"]}
        assert len(season) > 12
        for end, value in season.items():
            assert value == pytest.approx(published[end], abs=1e-3)
    normal = get(client, "season", geo_id="ma:01")["normal"]
    assert [row["month"] for row in normal] == [9, 10, 11, 12, *range(1, 9)]
    assert normal[-1]["normal_cumulative_mm"] == pytest.approx(sum(row["normal_mm"] for row in normal))


def test_series_filters_and_csv(client):
    body = get(client, "series", geo_id="ma:01.511", kpi_id="CLI_SPI_1,CLI_SPI_12", start="2020-01-01", end="2021-01-01")
    assert body["total_records"] == 24
    response = client.get(f"{ROOT}/series", params={"geo_id": "ma:01.511", "kpi_id": "CLI_SPI_1", "start": "2020-01-01", "end": "2021-01-01", "format": "csv"})
    rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert len(rows) == 12 and rows[0]["unit"] == "indice" and rows[0]["quality_status"] == "valid"
    assert "attachment" in response.headers["content-disposition"]


def test_dams_never_exceed_the_basin(client):
    body = get(client, "dams")
    assert len(body["dams"]) == 12 and body["quality_status"] == "pending_visual_review"
    assert sum(row["last_stock_mm3"] for row in body["dams"]) < body["basin"]["last_stock_mm3"] < body["basin"]["capacity_mm3"]
    assert body["basin"]["change_mm3"] == pytest.approx(body["basin"]["last_stock_mm3"] - body["basin"]["first_stock_mm3"])
    early = get(client, "dams", as_of="2026-11-05")
    assert early["basin"]["last_date"] == "2026-11-05" and max(row["date"] for row in early["readings"]) == "2026-11-05"


def test_discharge_is_a_simulation_that_stops(client):
    body = get(client, "discharge", geo_id="glofas:GLOFAS_TTA_001", start="2025-05-01")
    assert body["observation_type"] == "simulation" and body["values"][-1]["date"] == "2025-05-31"
    assert client.get(f"{ROOT}/discharge", params={"geo_id": "ma:01"}).status_code == 404


def test_sources_report_their_age(client):
    rows = {row["source_id"]: row for row in get(client, "sources")["sources"]}
    assert len(rows) == 10 and all(row["label_fr"] and row["publisher"] for row in rows.values())
    assert rows["glofas_v4_open_meteo"]["freshness"] == "historical_only" and rows["modis_mod13q1"]["freshness"] == "stale"


def test_daily_values(client):
    response = client.get(f"{ROOT}/daily", params={"geo_id": "ma:01", "end": "2026-10-31", "days": 31})
    if not any((DEFAULT_RELEASE / "fact_hydroclimate_daily").glob("year=*/*.parquet")):
        assert response.status_code == 503
        return
    sources = response.json()["sources"]
    assert {len(rows) for rows in sources.values()} == {31}
    month = get(client, "map", kpi_id="CLI_RAINFALL_MM", level="region", frequency="monthly", source_id="chirps_v3_rnl", period_end="2026-11-01")
    assert sum(row["rain_mm"] for row in sources["chirps_v3_rnl"]) == pytest.approx(month["values"][0]["value"], abs=0.01)
    assert "vpd_kpa" in sources["era5_land_arco"][0] and "vpd_kpa" not in sources["imerg_v07"][0]


def test_errors(client):
    for path, params, status in (("latest", {"geo_id": "nope"}, 404), ("map", {"kpi_id": "NOPE"}, 404), ("map", {"kpi_id": "a;b"}, 422),
                                 ("map", {"kpi_id": "CLI_SPI_3", "period_end": "1900-01-01"}, 404), ("map", {"kpi_id": "CLI_SPI_3", "level": "nope"}, 422)):
        assert client.get(f"{ROOT}/{path}", params=params).status_code == status


def test_works_without_the_daily_table(tmp_path, monkeypatch):
    """The daily table is not in Git: a fresh clone must serve everything else."""
    for name in (*(f"{table}.parquet" for table in (*TABLES, "fact_kpi")), "geo_hydrology.geoparquet", "manifest.json"):
        shutil.copy(DEFAULT_RELEASE / name, tmp_path / name)
    monkeypatch.setenv("TERRAPULSE_WATER_AGRICULTURE_RELEASE", str(tmp_path))
    with TestClient(application()) as fresh:
        assert fresh.get(f"{ROOT}/latest", params={"geo_id": "ma:01"}).status_code == 200
        assert fresh.get(f"{ROOT}/daily", params={"geo_id": "ma:01"}).status_code == 503


def test_missing_release_answers_503(tmp_path, monkeypatch):
    monkeypatch.setenv("TERRAPULSE_WATER_AGRICULTURE_RELEASE", str(tmp_path))
    with TestClient(application()) as empty:
        assert empty.get(f"{ROOT}/sources").status_code == 503
