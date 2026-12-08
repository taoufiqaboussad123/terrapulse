"""python -m pytest data-acquisition/research/shared/water_needs -q"""
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_water_needs as w  # noqa: E402

PROVINCES = ["Al Hoceima", "Chefchaouen", "Fahs-Anjra", "Larache", "Ouezzane", "Tanger-Assilah", "Tétouan", "M’Diq-Fnideq"]


def page(last="1 000"):
    blocks = "\n".join(f"{name}\n10\n1 000\n -\n{last if name == 'Ouezzane' else '1 000'}الحسيمة" for name in PROVINCES)
    return f"Année 2021\nTanger - Tétouan - Al Hoceima\n80\n8 000\n -\n8 000  الحسيمة\n{blocks}\nL’Oriental\n1\n2\n3\n4"


def test_yearbook_page_is_read_and_checked():
    d = w.parse_yearbook(page())
    assert d.loc["ma:01"].tolist() == [80, 8000, 0, 8000] and d.loc["ma:01.573", "production"] == 1000
    with pytest.raises(ValueError, match="do not add up"):
        w.parse_yearbook(page(last="7 000"))


def test_population_passes_through_both_censuses_and_never_goes_below_zero():
    c = pd.DataFrame({2014: [100, 100], 2024: [200, 10]}, index=["up", "down"])
    assert w.people_at(c, w.CENSUS_2014).tolist() == [100, 100] and w.people_at(c, w.CENSUS_2024).tolist() == pytest.approx([200, 10])
    assert w.people_at(c, w.CENSUS_2024 + 5).tolist() == pytest.approx([250, 0])


def test_release():
    if not w.OUT.exists():
        pytest.skip("water needs release not built")
    need = pd.read_parquet(w.OUT / "fact_water_need.parquet")
    volume = pd.read_parquet(w.OUT / "fact_water_volume.parquet").set_index(["zone_id", "year"])["delivered_m3"]
    assert (need["observation_type"] == "scenario").all() and not need["is_official"].any()
    start = need[need["year"] == w.BASE_YEAR].set_index("zone_id")
    for zone, row in start.iterrows():                 # every scenario starts from the observed volume
        assert row["delivered_need_m3"] == pytest.approx(volume[zone, w.BASE_YEAR], rel=1e-4)
    end = need[(need["year"] == 2030) & (need["zone_id"] == "ma:01")].set_index("scenario")
    assert end.loc["fewer_losses", "production_need_m3"] == pytest.approx(end.loc["trend", "delivered_need_m3"] / w.TARGET_EFFICIENCY)
    assert end.loc["rising_use", "delivered_need_m3"] > end.loc["trend", "delivered_need_m3"]
