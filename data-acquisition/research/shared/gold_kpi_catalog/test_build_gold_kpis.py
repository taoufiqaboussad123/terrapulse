"""Checks for the candidate Gold KPI layer.

Run from the repository root:
    python -m pytest data-acquisition/research/shared/gold_kpi_catalog -q
"""
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_gold_kpis as g  # noqa: E402

LAKEHOUSE = g.REPO_ROOT / "data" / "lakehouse"


@pytest.fixture(scope="module")
def built():
    obs, models, lake = g.build(LAKEHOUSE)
    return obs, models, lake


def test_keys_are_unique_and_values_finite(built):
    obs, _, _ = built
    key = ["kpi_id", "geo_id", "period", "category", "vintage"]
    assert not obs.duplicated(key).any()
    assert np.isfinite(obs["value"]).all()
    assert set(obs["kpi_id"]) <= set(g.REGISTRY)


def test_every_registry_kpi_is_documented_in_the_catalog():
    catalog = (HERE / "KPI_CATALOG_GOLD.md").read_text(encoding="utf-8")
    documented = set(re.findall(r"`([A-Z]{3,4}_[A-Z0-9_]+)`", catalog))
    assert set(g.REGISTRY) <= documented, sorted(set(g.REGISTRY) - documented)


def test_official_values_are_passed_through_unchanged(built):
    obs, _, _ = built
    tta = obs[(obs["kpi_id"] == "ECO_GDP_REAL_GROWTH") & (obs["geo_id"] == "TTA") & (obs["period"] == "2024")]
    assert tta["value"].tolist() == [4.9]  # HCP comptes regionaux 2024


def test_shift_share_effects_sum_to_the_change_in_value_added(built):
    obs, _, _ = built
    ss = obs[(obs["kpi_id"] == "ECO_SHIFT_SHARE") & (obs["geo_id"] == "TTA") & (obs["period"] == "2024")]
    va = pd.read_parquet(LAKEHOUSE / "silver/hcp_website/hcp_regional/hcp_regional_consolidated.parquet")
    va = va[(va["region_key"] == "tanger") & (va["publication_vintage"] == 2024) & va["indicator"].str.startswith("va_")]
    delta = va[va["year"] == 2024]["value"].sum() - va[va["year"] == 2023]["value"].sum()
    assert ss["value"].sum() == pytest.approx(delta, abs=1e-6)


def test_employment_identity_holds_within_rounding(built):
    obs, _, _ = built
    gap = obs[obs["kpi_id"] == "EMP_RATE_COHERENCE_GAP"]["value"]
    assert gap.abs().max() < 0.15  # rates are published with one decimal


def test_spi_is_standardised(built):
    obs, _, _ = built
    spi = obs[obs["kpi_id"] == "CLI_SPI_12"]["value"]
    if spi.empty:
        pytest.skip("scipy not installed")
    assert abs(spi.mean()) < 0.3 and 0.7 < spi.std() < 1.3


def test_tourism_kpis_on_the_expected_schema():
    months = pd.period_range("2019-01", "2020-12", freq="M").astype(str)
    rows = []
    for geo, name, scale in [("TANGER", "Tanger", 1.0), ("MAR", "Maroc", 20.0)]:
        for i, p in enumerate(months):
            nights = scale * (100 + 10 * (i % 12)) * (1.1 if p.startswith("2020") else 1.0)
            rows.append(("destination", geo, name, "nights", p, "monthly", nights, "count"))
            rows.append(("destination", geo, name, "arrivals", p, "monthly", nights / 2, "count"))
    df = pd.DataFrame(rows, columns=g.TOURISM_SCHEMA)
    out = pd.concat(g.kpi_tourism(g.Lake(LAKEHOUSE), df), ignore_index=True)
    pick = lambda k, p: out[(out["kpi_id"] == k) & (out["geo_id"] == "TOU-TANGER") & (out["period"] == p)]["value"].iloc[0]
    assert pick("TOU_NIGHTS_YOY", "2020-03") == pytest.approx(10.0)
    assert pick("TOU_RECOVERY_VS_2019", "2020-03") == pytest.approx(110.0)
    assert pick("TOU_NIGHTS_NAT_SHARE", "2019-06") == pytest.approx(5.0)
    assert pick("TOU_STAY_DERIVED", "2019-06") == pytest.approx(2.0)
    assert 0 < pick("TOU_SEASONALITY_GINI", "2019") < 0.2
