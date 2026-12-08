"""Checks on the published Gold access analytics.

Run from the repository root (after build_access_gold.py):
    python -m pytest data-acquisition/research/shared/access_analytics -q
"""
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_access_gold as b  # noqa: E402

GOLD = b.GOLD
pytestmark = pytest.mark.skipif(not (GOLD / "manifest.json").exists(), reason="Gold access analytics not built")
LAYERS = ["health_primary", "health_primary_walk", "hospital", "school_any", "school_primary",
          "school_lower_secondary", "school_upper_secondary"]


@pytest.fixture(scope="module")
def communes():
    return gpd.read_parquet(GOLD / "commune_access_indicators.geoparquet")


def test_one_row_per_commune_with_geometry(communes):
    assert len(communes) == 146 and communes["geo_id"].is_unique
    assert communes.geometry.notna().all()
    assert communes["geography_vintage"].nunique() == 1


def test_population_is_conserved(communes):
    manifest = json.loads((GOLD / "manifest.json").read_text(encoding="utf-8"))
    assert communes["population_worldpop_2025"].sum() == pytest.approx(manifest["population_total"], rel=1e-9)
    region = pd.read_parquet(GOLD / "territory_access_indicators.parquet").query("geo_type == 'region'")
    assert region["population_worldpop_2025"].iloc[0] == pytest.approx(manifest["population_total"], rel=1e-9)
    grid = pd.read_parquet(GOLD / "access_grid_1km.parquet")
    assert grid["population"].sum() == pytest.approx(manifest["population_total"], rel=1e-9)


def test_coverage_shares_are_valid_and_nested(communes):
    for layer in LAYERS:
        ok = communes[f"{layer}_pop_share_within_30min"].notna()      # school distances are null where schools lack coordinates
        s15, s30, s60 = (communes.loc[ok, f"{layer}_pop_share_within_{t}min"] for t in (15, 30, 60))
        assert ((s15 >= -1e-9) & (s60 <= 100 + 1e-9)).all()
        assert (s15 <= s30 + 1e-9).all() and (s30 <= s60 + 1e-9).all()


def test_walking_is_never_faster_than_driving(communes):
    assert (communes["health_primary_walk_time_mean_min"] >= communes["health_primary_time_mean_min"] - 1e-6).all()


def test_facility_counts_match_inputs(communes):
    health = b.load_health()
    assert communes["health_facilities"].sum() <= len(health)
    assert communes["health_facilities"].sum() >= len(health) - 5      # points falling outside commune polygons
    roster, _ = b.load_schools()
    pub = roster[(roster["secteur"] == "public") & (roster["niveau"] == "primaire")]
    assert communes["public_primary_schools"].sum() == len(pub)


def test_indices_and_priority_classes(communes):
    assert communes["health_access_index"].between(0, 100).all() and communes["access_index"].between(0, 100).all()
    assert communes.loc[communes["school_access_index"].notna(), "school_access_index"].between(0, 100).all()
    assert sorted(communes["priority_class"].unique()) == [1, 2, 3, 4, 5]
    assert communes.groupby("priority_class")["access_index"].mean().is_monotonic_increasing


def test_index_weights_are_estimated_and_sum_to_one():
    est = pd.read_parquet(GOLD / "access_model_estimates.parquet")
    weights = est[est["model"] == "index_weight"]
    for _, g in weights.groupby("name"):
        assert g["coefficient"].sum() == pytest.approx(1.0) and (g["coefficient"] >= 0).all()
    kept = weights[(weights["sample"] == "retained") & (weights["name"] != "overall")]
    fits = est[est["model"] == "outcome_weights"]
    for _, row in kept.iterrows():      # every retained measure is significant with the expected sign for some outcome
        t = fits[(fits["name"] == row["name"]) & (fits["term"] == row["term"])]["t_value"]
        assert t.max() >= 1.64


def test_index_is_associated_with_deprivation(communes):
    rho = communes[["access_index", "mpi_poverty_rate_2024"]].corr(method="spearman").iloc[0, 1]
    assert rho > 0.4


def test_expected_access_profiles(communes):
    assert set(communes["hospital_access_profile"].dropna()) <= {"under_served", "remote_by_geography", "as_expected", "better_than_expected"}
    assert communes["hospital_access_profile"].notna().all()
    under = communes[communes["hospital_access_profile"] == "under_served"]
    assert (under["hospital_time_gap_pct"] >= 25 - 1e-9).all() and (under["hospital_time_gap_min"] >= 5 - 1e-9).all()
    gap = communes["hospital_time_median_min"] - communes["hospital_time_expected_min"]
    assert np.allclose(gap, communes["hospital_time_gap_min"])
    assert communes.loc[~communes["school_distance_reliable"], "school_access_profile"].isna().all()


def test_catchments_sum_to_population():
    fac = pd.read_parquet(GOLD / "facility_catchments.geoparquet")
    total = json.loads((GOLD / "manifest.json").read_text(encoding="utf-8"))["population_total"]
    for layer, g in fac.groupby("layer"):
        assert g["catchment_population"].sum() == pytest.approx(total, rel=0.01), layer


def test_siting_gains_decrease():
    sites = pd.read_parquet(GOLD / "siting_scenarios.parquet")
    for _, g in sites.groupby("scenario"):
        gains = g.sort_values("rank")["newly_covered_population"].values
        assert (np.diff(gains) <= 1e-6).all()
        assert g["cumulative_covered_population"].max() <= g["uncovered_population_before"].iloc[0] + 1e-6


def test_school_distances_are_missing_where_schools_lack_coordinates(communes):
    bad = communes[~communes["school_distance_reliable"]]
    assert len(bad) > 0 and bad["school_any_pop_share_within_30min"].isna().all()
    assert (bad["access_index_basis"] == "health_only").all() and bad["school_access_index"].isna().all()
