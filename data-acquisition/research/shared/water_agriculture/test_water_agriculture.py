"""python -m pytest data-acquisition/research/shared/water_agriculture -q"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from scipy import sparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_gold as b  # noqa: E402
from common import GOLD, area_mean, sha256  # noqa: E402
from extract_wapor import period  # noqa: E402


def frame(values, start="2001-01-01", freq="D"):
    v = np.asarray(values, float)
    return pd.DataFrame({"a": v}, index=pd.date_range(start, periods=len(v), freq=freq))


def test_area_mean_ignores_missing_cells_and_keeps_no_data_null():
    W = sparse.csr_matrix([[1., 3.], [0., 2.]])
    mean, area = area_mean(W, np.array([[2., 6.], [2., np.nan], [np.nan, np.nan]]))
    assert mean[0].tolist() == [5, 6]
    assert mean[1, 0] == 2 and np.isnan(mean[1, 1]) and np.isnan(mean[2]).all()
    assert area.tolist() == [[4, 2], [1, 0], [0, 0]]


def test_one_missing_day_leaves_the_month_and_the_year_null():
    d = frame(np.ones(365))
    d.iloc[40] = np.nan
    m = b.monthly(d, "sum")["a"]
    assert m["2001-01"] == 31 and np.isnan(m["2001-02"]) and m["2001-03"] == 31
    assert b.yearly_max(d)["a"].isna().all()
    assert np.isnan(b.monthly(frame(np.ones(20)), "sum")["a"].iloc[0])           # a started month is not a month


def test_run_length_restarts_after_a_break():
    assert b.run_length(np.array([[1], [1], [0], [1]], bool))[:, 0].tolist() == [1, 2, 0, 1]


def test_percentile_rank():
    ref = np.arange(1, 101)
    assert b.percentile_rank(ref, np.array([0, 50, 200])).tolist() == [0, 49.5, 100]
    assert b.percentile_rank(np.zeros(10), np.array([0.]))[0] == 50              # all ties: the middle, not an extreme


def test_seasonal_percentile_compares_with_the_same_season_only():
    idx = pd.date_range("2001-01-01", "2021-12-31")
    d = pd.DataFrame({"a": np.where(idx.month.isin((6, 7, 8)), 0., 100.) + idx.year / 1e4}, index=idx)
    p = b.seasonal_percentile(d, (2001, 2020))["a"]
    assert p["2021-07-15"] == 100 and p["2001-07-15"] < 10 and p["2021-01-15"] == 100


@pytest.mark.parametrize("name, start, end, freq", [
    ("X.2020-02-D3.tif", "2020-02-21", "2020-03-01", "dekadal"), ("X.2021-12-D1.tif", "2021-12-01", "2021-12-11", "dekadal"),
    ("X.2021-12.tif", "2021-12-01", "2022-01-01", "monthly"), ("X.2021.tif", "2021-01-01", "2022-01-01", "annual")])
def test_wapor_periods(name, start, end, freq):
    assert period(name) == (pd.Timestamp(start), pd.Timestamp(end), freq)


def test_low_coverage_value_is_withheld():
    k = b.Kpis()
    d = pd.DataFrame({"geo_id": list("xyz"), "period_start": "2020-01-01", "period_end": "2020-02-01", "value": [1, 2, 3], "coverage": [.3, .7, 1]})
    k.add("CLI_RAINFALL_MM", "s", "monthly", d)
    r = k.parts[0]
    assert r["quality_status"].tolist() == ["insufficient_coverage", "partial_coverage", "valid"]
    assert np.isnan(r["value"].iloc[0]) and r["value"].iloc[1] == 2


# ---- the published release ----
needs_gold = pytest.mark.skipif(not (GOLD / "manifest.json").exists(), reason="release not built")


@pytest.fixture(scope="module")
def kpi():
    return pd.read_parquet(GOLD / "fact_kpi.parquet")


def val(kpi, kid, geo, start, freq=None, **kw):
    s = kpi[(kpi["kpi_id"] == kid) & (kpi["geo_id"] == geo) & (kpi["period_start"].astype(str) == start)]
    if freq:
        s = s[s["frequency"] == freq]
    for c, v in kw.items():
        s = s[s[c] == v]
    assert len(s) == 1
    return s["value"].iloc[0]


@needs_gold
def test_manifest_matches_the_files():
    m = json.loads((GOLD / "manifest.json").read_text(encoding="utf-8"))
    for t in m["tables"].values():
        for rel, h in t["sha256"].items():
            if (GOLD / rel).exists():                        # the daily table may be absent: it is outside Git
                assert sha256(GOLD / rel) == h, rel


@needs_gold
def test_keys_are_unique_and_every_indicator_is_defined(kpi):
    assert not kpi.duplicated(b.KEYS["fact_kpi"]).any()
    assert set(kpi["kpi_id"]) == set(pd.read_parquet(GOLD / "dim_indicator.parquet")["kpi_id"])
    assert set(kpi["geo_id"]) <= set(pd.read_parquet(GOLD / "dim_territory.parquet")["geo_id"])


@needs_gold
def test_campaign_total_is_the_sum_of_its_months(kpi):
    r = kpi[(kpi["kpi_id"] == "CLI_RAINFALL_MM") & (kpi["geo_id"] == "ma:01") & (kpi["source_id"] == "chirps_v3_rnl") & (kpi["frequency"] == "monthly")]
    d = pd.to_datetime(r["period_start"])
    months = r.loc[(d >= "2023-09-01") & (d < "2024-09-01"), "value"]
    assert len(months) == 12
    assert val(kpi, "CLI_RAINFALL_MM", "ma:01", "2023-09-01", "campaign") == pytest.approx(months.sum(), abs=1e-3)


@needs_gold
def test_spi_is_centred_on_its_baseline(kpi):
    s = kpi[(kpi["kpi_id"] == "CLI_SPI_12") & (kpi["geo_id"] == "ma:01")]
    v = s[pd.to_datetime(s["period_start"]).dt.year.between(1991, 2020)]["value"]
    assert abs(v.mean()) < .05 and .9 < v.std() < 1.1


@needs_gold
def test_yield_units_agree(kpi):
    q = val(kpi, "AGR_CEREAL_YIELD", "ma:01", "2023-09-01", category="total")
    assert val(kpi, "AGR_CEREAL_YIELD_T_HA", "ma:01", "2023-09-01", category="total") == pytest.approx(q / 10, abs=1e-4)


@needs_gold
def test_no_flow_is_reported_after_the_simulation_ends():
    q = pd.read_parquet(GOLD / "fact_discharge_daily.parquet")
    assert str(q["date"].max()) == "2025-05-31"
    h = pd.read_parquet(GOLD / "fact_source_health.parquet").set_index("source_id")
    assert h.loc["glofas_v4_open_meteo", "freshness"] == "historical_only"
