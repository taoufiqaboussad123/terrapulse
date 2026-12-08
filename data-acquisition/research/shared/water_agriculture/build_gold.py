"""Gold P0 tables for water and agriculture (TERRAPULSE_WATER_AGRICULTURE_GOLD_SPECIFICATION).

    python data-acquisition/research/shared/water_agriculture/extract_daily.py
    python data-acquisition/research/shared/water_agriculture/extract_wapor.py
    python data-acquisition/research/shared/water_agriculture/build_gold.py

Writes data/lakehouse/gold/water_agriculture/. The folder is replaced only when every check passes, so a failed run
leaves the previous release in place. Method, limits and what is not built: README.md.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import shutil
import sys
import unicodedata
import warnings
import zipfile
from pathlib import Path

import geopandas as gpd
import numpy as np
import openpyxl
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "gold_kpi_catalog")]
import build_gold_kpis as legacy  # noqa: E402
from common import BASIN_VINTAGE, GEOGRAPHY_VINTAGE, GOLD, LAKE, RAW, REGION, SILVER, hydro_layer, sha256, territories  # noqa: E402
from indicators import INDICATORS, table  # noqa: E402

METHOD_VERSION = "water_agriculture_v0.1.0"
NOW = pd.Timestamp.now(tz="UTC").floor("s")
RUN_ID = NOW.strftime("%Y%m%dT%H%M%SZ")
MIN_COVERAGE, GOOD_COVERAGE = .5, .9
WET_DAY_MM, MIN_NORMAL_MM = 1.0, 5.0
STALE_DAYS = 62                  # provisional: the real delay of each provider has not been measured
ERA5_PROVISIONAL_DAYS = 92
LEGACY_GEO = {"TTA": REGION, "TTA-AH": "ma:01.051", "TTA-CH": "ma:01.151", "TTA-FA": "ma:01.227", "TTA-LA": "ma:01.331",
              "TTA-OU": "ma:01.405", "TTA-TA": "ma:01.511", "TTA-TE": "ma:01.571", "TTA-MF": "ma:01.573"}
PROVINCES = list(LEGACY_GEO.values())[1:]
LOUKKOS = "basin_agency:loukkos"                             # area of the Loukkos bulletin; not one HydroBASINS polygon
DAM_ALIASES = {"nakhla": "Nakhla", "nakhia": "Nakhla", "ben abdlekrim khattabi": "Ben Abdelkrim Khattabi",
               "ben abdiekrim khattabi": "Ben Abdelkrim Khattabi"}
# (province code, name in our geography) -> name in the 2014 census
CENSUS_ALIASES = {("01.051", "bniabdellah"): "bniabdallah", ("01.405", "moqrissat"): "moqrisset",
                  ("01.405", "ouannana"): "ounnana"}
TANGER, TANGER_DISTRICTS = "ma:01.511.01.0", ("01.511.01.03.", "01.511.01.05.", "01.511.01.06.", "01.511.01.07.")
HYDRO_GEO = "data/lakehouse/gold/water_agriculture/geo_hydrology.geoparquet"


def norm(s) -> str:
    s = unicodedata.normalize("NFKD", re.sub(r"\(.*?\)", "", str(s))).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", s)


def coverage_status(cov):
    return np.select([cov < MIN_COVERAGE, cov < GOOD_COVERAGE], ["insufficient_coverage", "partial_coverage"], "valid")


class Kpis:
    """Collects KPI rows in one layout and applies the coverage rule once."""

    def __init__(self):
        self.parts = []

    def add(self, kpi_id, source, freq, df, category="all", mask="all_land", quality=None, maturity="unknown"):
        """df: geo_id, period_start, period_end, value and optionally coverage, category, maturity."""
        d = df.dropna(subset=["value"])
        cov = d["coverage"] if "coverage" in d else pd.Series(np.nan, index=d.index)
        q = coverage_status(cov)
        self.parts.append(pd.DataFrame({
            "kpi_id": kpi_id, "geo_id": d["geo_id"], "period_start": pd.to_datetime(d["period_start"]),
            "period_end": pd.to_datetime(d["period_end"]), "frequency": freq,
            "category": d["category"] if "category" in d else category, "source_id": source, "mask_id": mask,
            "value": d["value"].astype("float64").where(q != "insufficient_coverage"), "unit": INDICATORS[kpi_id][2],
            "coverage": cov, "quality_status": quality or q,
            "maturity": d["maturity"] if "maturity" in d else maturity, "observation_type": INDICATORS[kpi_id][4]}))

    def wide(self, kpi_id, source, freq, w, coverage=None, **kw):
        """w: one row per period (PeriodIndex or (start, end) MultiIndex), one column per territory."""
        start, end = span(w.index)
        n, k = w.shape
        cov = np.full(n * k, np.nan) if coverage is None else np.tile(coverage.reindex(w.columns).values, n)
        self.add(kpi_id, source, freq, pd.DataFrame({
            "geo_id": np.tile(w.columns.values, n), "period_start": np.repeat(start.values, k),
            "period_end": np.repeat(end.values, k), "value": w.values.ravel(), "coverage": cov}), **kw)


def span(idx):
    if isinstance(idx, pd.MultiIndex):
        return pd.DatetimeIndex(idx.get_level_values(0)), pd.DatetimeIndex(idx.get_level_values(1))
    return idx.start_time, (idx + 1).start_time


def spans(pairs):
    return pd.MultiIndex.from_tuples([(pd.Timestamp(*a), pd.Timestamp(*b)) for a, b in pairs])


def monthly(w, how):
    """Complete months only: one missing day leaves the month null."""
    g = w.groupby(w.index.to_period("M"))
    count = g.count()
    return getattr(g, how)().where(count.eq(pd.Series(count.index.days_in_month, count.index), axis=0))


def yearly_max(w):
    """Maximum of complete calendar years."""
    g = w.groupby(w.index.to_period("Y"))
    count = g.count()
    days = pd.Series([366 if y.is_leap_year else 365 for y in count.index], count.index)
    return g.max().where(count.eq(days, axis=0))


def run_length(mask: np.ndarray) -> np.ndarray:
    """Length of the current run of True at each day (rows), per territory (columns)."""
    out = np.zeros(mask.shape)
    for i in range(len(mask)):
        out[i] = np.where(mask[i], (out[i - 1] if i else 0) + 1, 0)
    return out


def percentile_rank(ref, v):
    """Percentile of v in ref (1-D, finite); ties count for half."""
    s = np.sort(ref)
    return 50 * (np.searchsorted(s, v, "left") + np.searchsorted(s, v, "right")) / len(s)


def seasonal_percentile(w, years, half=15):
    """Percentile of each day among the days within +-15 days of the same date in the reference years."""
    doy = np.minimum(w.index.dayofyear.values, 365)
    ref = (w.index.year >= years[0]) & (w.index.year <= years[1])
    x, out = w.values, np.full(w.shape, np.nan)
    for d in range(1, 366):
        gap = np.abs(doy - d)
        r = x[ref & (np.minimum(gap, 365 - gap) <= half)]
        rows = np.flatnonzero(doy == d)
        for j in range(x.shape[1]):
            base, v = r[np.isfinite(r[:, j]), j], x[rows, j]
            ok = np.isfinite(v)
            if len(base) >= 100 and ok.any():
                out[rows[ok], j] = percentile_rank(base, v[ok])
    return pd.DataFrame(out, w.index, w.columns)


def load(name):
    return pd.read_parquet(SILVER / f"{name}_daily.parquet")


def pivot(d, col):
    return d.pivot(index="date", columns="geo_id", values=col).sort_index()


def unpivot(w, name):
    return pd.Series(w.values.ravel(), index=pd.MultiIndex.from_product([w.index, w.columns], names=["date", "geo_id"]), name=name)


def rain_kpis(k: Kpis, d):
    src = "chirps_v3_rnl"
    rain, cov = pivot(d, "rain_mm"), d.groupby("geo_id")["coverage"].max()
    m = monthly(rain, "sum")
    k.wide("CLI_RAINFALL_MM", src, "monthly", m, cov)
    base = m[(m.index.year >= 1991) & (m.index.year <= 2020)]
    g = base.groupby(base.index.month)
    normal = g.mean().where(g.count() >= 30)
    nm = pd.DataFrame(normal.loc[m.index.month].values, m.index, m.columns)
    k.wide("CLI_RAIN_ANOMALY_PCT", src, "monthly", (100 * (m - nm) / nm).where(nm >= MIN_NORMAL_MM), cov)

    c, cn = (x[x.index >= pd.Period("1981-09", "M")] for x in (m, nm))
    season = np.where(c.index.month >= 9, c.index.year, c.index.year - 1)
    cum = c.groupby(season).cumsum(skipna=False)
    to_date = 100 * cum / cn.groupby(season).cumsum()
    to_date.index = spans([((y, 9, 1), (p + 1).start_time.timetuple()[:3]) for y, p in zip(season, c.index)])
    k.wide("CLI_SEASON_RAIN_CUM_PCT", src, "campaign_to_date", to_date, cov)
    total = cum[c.index.month == 8]
    total.index = spans([((p.year - 1, 9, 1), (p.year, 9, 1)) for p in total.index])
    k.wide("CLI_RAINFALL_MM", src, "campaign", total, cov)

    months, years = pd.Series(m.index.month, m.index), pd.Series(m.index.year, m.index)
    for n in (1, 3, 6, 12):
        roll = m.rolling(n, min_periods=n).sum()
        k.wide(f"CLI_SPI_{n}", src, "monthly", roll.apply(lambda s: legacy.spi(s, months, years)), cov)

    x, ok = rain.fillna(0).values, rain.notna().values
    dry, wet = ok & (x < WET_DAY_MM), ok & (x >= WET_DAY_MM)
    cool = np.isin(rain.index.month, (10, 11, 12, 1, 2, 3, 4))
    for kid, mask in (("CLI_DRY_SPELL_MAX_DAYS", dry), ("CLI_WET_SPELL_MAX_DAYS", wet)):
        k.wide(kid, src, "annual", yearly_max(pd.DataFrame(run_length(mask), rain.index, rain.columns).where(ok)), cov, category="calendar_year")
        s = pd.DataFrame(run_length(mask & cool[:, None]), rain.index, rain.columns).where(ok)[cool]
        g = s.groupby(np.where(s.index.month >= 10, s.index.year + 1, s.index.year))
        days = pd.Series({y: 212 + pd.Timestamp(y, 1, 1).is_leap_year for y in g.groups})
        best = g.max().where(g.count().eq(days, axis=0))
        best.index = spans([((y - 1, 10, 1), (y, 5, 1)) for y in best.index])
        k.wide(kid, src, "season", best, cov, category="october_april")
    k.wide("CLI_RX1DAY_MM", src, "annual", yearly_max(rain), cov)
    # 1981 has no RX5DAY: its first four days have no complete window.
    k.wide("CLI_RX5DAY_MM", src, "annual", yearly_max(rain.rolling(5, min_periods=5).sum()), cov)

    cols = [unpivot(rain.round(3), "rain_mm")]
    cols += [unpivot(rain.rolling(n, min_periods=n).sum().round(2), f"rain_{n}d_mm") for n in (7, 30, 90)]
    cols += [unpivot(pd.DataFrame(run_length(a), rain.index, rain.columns).where(ok), n)
             for a, n in ((dry, "dry_spell_days"), (wet, "wet_spell_days"))]
    daily = pd.concat(cols, axis=1).reset_index().merge(d[["geo_id", "date", "coverage"]], on=["geo_id", "date"])
    return daily.assign(source_id=src), m


def imerg_kpis(k: Kpis, d):
    cov, src = d.groupby("geo_id")["coverage"].max(), "imerg_v07"
    m = monthly(pivot(d, "rain_mm"), "sum")
    k.wide("CLI_RAINFALL_MM", src, "monthly", m, cov)
    for col, kid in (("peak_30min_mmh", "CLI_RAIN_PEAK_30MIN_MMH"), ("peak_1h_mm", "CLI_RAIN_PEAK_1H_MM"),
                     ("peak_3h_mm", "CLI_RAIN_PEAK_3H_MM"), ("peak_6h_mm", "CLI_RAIN_PEAK_6H_MM")):
        k.wide(kid, src, "monthly", monthly(pivot(d, col), "max"), cov)
    return d.assign(source_id=src, temporal_coverage=d["valid_slots"] / 48).drop(columns="valid_slots").round(4), m


def era5_kpis(k: Kpis, d):
    cov, src, last = d.groupby("geo_id")["coverage"].max(), "era5_land_arco", d["date"].max()

    def put(kid, w):
        k.wide(kid, src, "monthly", w, cov)
        p = k.parts[-1]
        p["maturity"] = np.where(p["period_end"] > last - pd.Timedelta(days=ERA5_PROVISIONAL_DAYS), "provisional", "final")

    def ref(w):
        b = w[(w.index.year >= 2001) & (w.index.year <= 2020)]
        g = b.groupby(b.index.month)
        return tuple(pd.DataFrame(s.loc[w.index.month].values, w.index, w.columns) for s in (g.mean(), g.std()))

    t, s2, root = (monthly(pivot(d, c), "mean") for c in ("t_mean_c", "soil_7_28cm_m3m3", "soil_0_100cm_m3m3"))
    put("CLI_TEMP_MEAN_C", t)
    put("CLI_TEMP_ANOMALY_C", t - ref(t)[0])
    mean, std = ref(s2)
    put("CLI_SOIL_MOISTURE_Z", (s2 - mean) / std)
    put("CLI_ROOTZONE_SOIL_M3M3", root)
    pct = pd.DataFrame(np.nan, root.index, root.columns)
    for mo in range(1, 13):
        sel = root.index.month == mo
        for geo, v in root[sel].items():
            base = v[(v.index.year >= 2001) & (v.index.year <= 2020)].dropna()
            if len(base) >= 20:
                pct.loc[sel, geo] = np.where(v.notna(), percentile_rank(base.values, v.values), np.nan)
    put("CLI_ROOTZONE_SOIL_PCTL", pct)
    p = unpivot(seasonal_percentile(pivot(d, "soil_0_100cm_m3m3"), (2001, 2020)).round(1), "soil_0_100cm_percentile").reset_index()
    return (d.merge(p, on=["geo_id", "date"], how="left").round(4).assign(source_id=src),
            {"t": t, "soil2": s2, "rain": monthly(pivot(d, "rain_mm"), "sum")})


def wapor(k: Kpis):
    w = pd.read_parquet(SILVER / "wapor_period.parquet")
    src, key = "wapor_v3", ["geo_id", "period_start", "period_end"]
    for mask in ("all_land", "cropland"):
        m = w[w["mask_id"] == mask]
        get = lambda p: m[m["product_id"] == p]              # noqa: E731,B023
        for prod, kid, freq in (("L2-AETI-M", "AGR_AETI_MM", "monthly"), ("L2-AETI-A", "AGR_AETI_MM", "annual"),
                                ("L2-NPP-M", "AGR_NPP_GC_M2", "monthly"), ("L2-TBP-A", "AGR_TBP_KG_HA", "annual")):
            k.add(kid, src, freq, get(prod), mask=mask)
        a = get("L2-AETI-A")
        k.add("AGR_AETI_VOLUME_M3", src, "annual", a.assign(value=a["value"] * a["valid_area_m2"] / 1000), mask=mask)
        j = a.merge(get("L2-T-A")[key + ["value"]], on=key, suffixes=("", "_t"))
        k.add("AGR_TRANSPIRATION_SHARE_PCT", src, "annual", j.assign(value=(100 * j["value_t"] / j["value"]).where(j["value"] > 0)), mask=mask)
        n = get("L2-NPP-M")
        n = n.assign(mo=n["period_start"].dt.month)
        b = n[n["period_start"].dt.year.between(2018, 2025)].groupby(["geo_id", "mo"])["value"].agg(["mean", "count"]).reset_index()
        n = n.merge(b[b["count"] == 8], on=["geo_id", "mo"])
        k.add("AGR_NPP_ANOMALY_PCT", src, "monthly", n.assign(value=(100 * (n["value"] / n["mean"] - 1)).where(n["mean"] > 0)), mask=mask)
    f = w.rename(columns={"product_id": "indicator_id", "frequency": "period_type", "source_updated": "published_at"})
    f = f.assign(source_id=src, crop="not_crop_specific", volume_m3=(f["value"] * f["valid_area_m2"] / 1000).where(f["unit"] == "mm"),
                 quality_status=coverage_status(f["coverage"].fillna(0)))
    f.loc[f["quality_status"] == "insufficient_coverage", ["value", "volume_m3"]] = np.nan
    return f, w


def official(k: Kpis, used):
    """Cereals, MODIS and the Loukkos bulletin, with the formulas already written for the KPI catalogue."""
    lake = legacy.Lake(LAKE)
    agri = pd.concat(legacy.kpi_agriculture(lake, {})[0])
    water = pd.concat(legacy.kpi_climate(lake)[0])
    if lake.missing:
        raise FileNotFoundError(f"Missing inputs: {lake.missing}")
    used.update({v: LAKE / v for v in lake.used if "climate_analytics" not in v and "ecmwf" not in v})
    d = pd.concat([agri, water[water["kpi_id"].str.startswith("EAU_")]])
    d["geo_id"] = d["geo_id"].map(LEGACY_GEO).fillna(LOUKKOS)
    y = d[d["kpi_id"] == "AGR_CEREAL_YIELD"]
    d = pd.concat([d, y.assign(kpi_id="AGR_CEREAL_YIELD_T_HA", value=y["value"] / 10)], ignore_index=True)
    for kid, g in d.groupby("kpi_id"):
        p = g["period"]
        if re.match(r"\d{4}[-/]\d{4}$", p.iloc[0]):          # campaign 2022-2023, or a window of campaigns 2014/2024
            start, end = pd.to_datetime(p.str[:4] + "-09-01"), pd.to_datetime(p.str[-4:] + "-09-01")
            freq, src = "multi_campaign" if "/" in p.iloc[0] else "campaign", "hcp_bds_cereals"
        elif len(p.iloc[0]) == 7:
            start = pd.to_datetime(p + "-01")
            end, freq, src = start + pd.offsets.MonthBegin(1), "monthly", "modis_mod13q1"
        else:
            start = pd.to_datetime(p)
            end, freq, src = start + pd.Timedelta("1D"), "daily", "maadialna_loukkos"
        k.add(kid, src, freq, g.assign(period_start=start, period_end=end),
              quality="pending_visual_review" if src == "maadialna_loukkos" else None,
              maturity="final" if src == "hcp_bds_cereals" else "unknown")
    return d


def census(k: Kpis, t, used):
    rel = "silver/hcp/rgph2014_menages.xlsx"
    used[rel] = LAKE / rel
    rows = []
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(LAKE / rel, read_only=True, data_only=True)
        head = next(wb["Indic.Ensemble"].iter_rows(min_row=2, max_row=2, values_only=True))
        if [str(head[i]).strip() for i in (10, 30, 31, 32)] != ["Ménage", "Eau courante", "Réseau public", "Fosse septique"]:
            raise ValueError("rgph2014_menages.xlsx: unexpected columns")
        for sheet, cat in (("Indic.Ensemble", "ensemble"), ("Indic.Urbain", "urbain"), ("Indic.Rural", "rural")):
            for r in wb[sheet].iter_rows(min_row=3, values_only=True):
                if str(r[6]).startswith("01.") and not r[5]:
                    rows.append((cat, str(r[6]), r[7], *(pd.to_numeric(r[c], errors="coerce") for c in (10, 30, 31, 32))))
    c = pd.DataFrame(rows, columns=["category", "code", "name", "households", "water", "sewer", "septic"])
    communes = t[t["level"] == "commune"]
    by_name = {}
    for g, code, name in zip(communes["geo_id"], communes["official_code"], communes["name"]):
        key = (code[:6], norm(name))
        by_name[(key[0], CENSUS_ALIASES.get(key, key[1]))] = g

    def locate(code, name):
        parts = code.strip(".").count(".") + 1
        if code in TANGER_DISTRICTS:
            return TANGER                                    # the city is the household-weighted mean of its four districts
        if parts <= 2:
            return "ma:" + code.strip(".")
        return by_name.get((code[:6], norm(name))) if parts >= 4 else None

    c["geo_id"] = [locate(a, b) for a, b in zip(c["code"], c["name"])]
    c = c[c["geo_id"].notna() & (c["households"] > 0)]
    cols = ["water", "sewer", "septic"]
    c = pd.DataFrame([{"geo_id": g, "category": cat, "households": x["households"].sum(),
                       **{v: np.average(x[v], weights=x["households"]) for v in cols}} for (g, cat), x in c.groupby(["geo_id", "category"])])
    when = dict(period_start="2014-01-01", period_end="2015-01-01")
    for v, kid in zip(cols, ("EAU_HOUSEHOLD_PIPED_WATER_PCT", "EAU_HOUSEHOLD_SEWER_PCT", "EAU_HOUSEHOLD_SEPTIC_PCT")):
        k.add(kid, "hcp_rgph_2014", "census", c.assign(value=c[v], **when), maturity="final")
    p = c.pivot(index="geo_id", columns="category", values="water")
    k.add("EAU_PIPED_WATER_GAP_PP", "hcp_rgph_2014", "census",
          (p["urbain"] - p["rural"]).dropna().rename("value").reset_index().assign(**when), maturity="final")
    return c


def onee(k: Kpis, used):
    rel, src = "silver/hcp/annuaire_regions_2021.zip", "hcp_annuaire_regions_2021"
    used[rel] = LAKE / rel
    with zipfile.ZipFile(LAKE / rel) as z:
        wb = openpyxl.load_workbook(io.BytesIO(z.read("5 Energie et Eau 2021_reg.xlsx")), data_only=True)

    def lines(sheet):
        """Non-empty cells of the rows between the region's title and the next region's."""
        on = False
        for r in wb[sheet].iter_rows(values_only=True):
            v = [x for x in r if x is not None and str(x).strip()]
            first = norm(v[0]) if v else ""
            if first == "tangertetouanalhoceima":
                on = True
            elif on and first in ("oriental", "loriental"):
                return
            if on and v:
                yield v

    def num(x):
        return float(x) if isinstance(x, (int, float)) else np.nan       # "-" is "no value", not zero

    prov = {norm(n): g for g, n in (
        ("ma:01.051", "Al Hoceima"), ("ma:01.151", "Chefchaouen"), ("ma:01.227", "Fahs-Anjra"), ("ma:01.331", "Larache"), ("ma:01.405", "Ouezzane"),
        ("ma:01.511", "Tanger-Assilah"), ("ma:01.571", "Tétouan"), ("ma:01.573", "M'Diq-Fnideq"), (REGION, "Tanger - Tétouan - Al Hoceima"))}
    a = pd.DataFrame([(prov[norm(v[0])], *(num(x) for x in v[1:5])) for v in lines("20-20suite")],
                     columns=["geo_id", "subscribers", "sales", "utilities", "production"])
    for col, kid, f in (("production", "EAU_ONEE_PRODUCTION_M3", 1000), ("sales", "EAU_ONEE_SALES_SUBSCRIBERS_M3", 1000),
                        ("utilities", "EAU_ONEE_SALES_UTILITIES_M3", 1000), ("subscribers", "EAU_ONEE_SUBSCRIBERS", 1)):
        k.add(kid, src, "annual", a.assign(value=a[col] * f, period_start="2020-01-01", period_end="2021-01-01"), maturity="final")
    s = []
    for v in lines("19"):
        i = next((i for i, x in enumerate(v) if isinstance(x, (int, float))), None)
        if i:
            s += [(re.sub(r"\s+", " ", str(v[i - 1])).strip(), y, num(x)) for y, x in zip((2020, 2019, 2018), v[i:i + 3])]
    s = pd.DataFrame(s, columns=["category", "year", "value"])
    k.add("EAU_ONEE_SURFACE_PRODUCTION_M3", src, "annual", s.assign(
        geo_id=REGION, period_start=s["year"].astype(str) + "-01-01", period_end=(s["year"] + 1).astype(str) + "-01-01",
        maturity=s["year"].map({2020: "final", 2019: "provisional", 2018: "revised"})))
    return a, s


def discharge(k: Kpis, t, used):
    src, path = "glofas_v4_open_meteo", RAW / "hydroclimate/glofas/open_meteo/glofas_daily.csv"
    used["glofas_daily.csv"] = path
    d = pd.read_csv(path, parse_dates=["date"])
    d["geo_id"] = "glofas:" + d["point_id"]
    r = hydro_layer("hydrorivers", "HydroRIVERS_v10_af_shp.zip", "HydroRIVERS_v10_af_shp/HydroRIVERS_v10_af.shp")
    r = pd.DataFrame(r[r["HYRIV_ID"].isin(d["hyriv_id"].unique())][["HYRIV_ID", "UPLAND_SKM", "DIS_AV_CMS"]])
    pts = d.groupby(["geo_id", "point_id"]).agg(hyriv_id=("hyriv_id", "first"), latitude=("returned_lat", "first"), longitude=("returned_lon", "first"),
                                                valid_days=("discharge_m3s", "count"), mean_m3s=("discharge_m3s", "mean")).reset_index()
    pts = pts.merge(r.rename(columns={"HYRIV_ID": "hyriv_id", "UPLAND_SKM": "upstream_area_km2", "DIS_AV_CMS": "reference_m3s"}), on="hyriv_id", how="left")
    # The 5 km model cell can sit on another stream than the chosen reach: compare its mean flow with HydroRIVERS.
    pts["match_ratio"] = pts["mean_m3s"] / pts["reference_m3s"]
    pts["match_status"] = np.select([pts["valid_days"] == 0, pts["match_ratio"].between(.5, 2)], ["no_data", "plausible"], "doubtful")
    g = gpd.GeoDataFrame(pts, geometry=gpd.points_from_xy(pts["longitude"], pts["latitude"]), crs=4326)
    basin = gpd.sjoin(g, t.loc[t["level"] == "basin", ["geo_id", "geometry"]].rename(columns={"geo_id": "basin_geo_id"}), how="left", predicate="within")
    g["located_in_basin"] = basin[~basin.index.duplicated()]["basin_geo_id"]
    d = d[d["date"] <= d.loc[d["discharge_m3s"].notna(), "date"].max()]      # nothing was delivered after this day
    w = pivot(d, "discharge_m3s")
    q = pd.concat([unpivot(w, "discharge_m3s"), unpivot(w.rolling(7, min_periods=7).mean().round(4), "discharge_7d_mean_m3s"),
                   unpivot(seasonal_percentile(w, (2018, 2024)).round(1), "seasonal_percentile")], axis=1).reset_index()
    q = q.merge(g[["geo_id", "match_status"]], on="geo_id").assign(
        source_id=src, model_version="consolidated_v4", observation_type="simulation", percentile_baseline="2018-2024")
    w = w[w.columns[w.notna().any()]]
    k.wide("HYD_DISCHARGE_MEAN_M3S", src, "monthly", monthly(w, "mean"))
    k.wide("HYD_ZERO_FLOW_DAYS", src, "monthly", monthly(w.eq(0).astype(float).where(w.notna()), "sum"))
    for pc in (10, 50, 90):
        v = w.quantile(1 - pc / 100).rename("value").rename_axis("geo_id").reset_index()
        k.add("HYD_FLOW_DURATION_M3S", src, "whole_record", v.assign(period_start=w.index[0], period_end=w.index[-1] + pd.Timedelta("1D")), category=f"q{pc}")
    return q, g


def stock(used):
    rel = "silver/maadialna/loukkos_dam_stock/dam_stock_complement_candidates.parquet"
    used[rel] = LAKE / rel
    b = pd.read_parquet(LAKE / "silver/maadialna/loukkos_water/water_observations_candidates.parquet")
    d = pd.read_parquet(LAKE / rel)
    p = b.pivot(index="period", columns="indicator", values="value").reset_index()
    basin = pd.DataFrame({
        "scope_type": "basin_agency", "scope_id": LOUKKOS, "scope_name": "Loukkos", "date": p["period"], "stock_mm3": p["reservoir_stock"],
        "capacity_mm3": p["reservoir_capacity"], "fill_rate_pct": 100 * p["reservoir_stock"] / p["reservoir_capacity"],
        "previous_year_fill_rate_pct": p["previous_year_fill_rate"], "fill_rate_origin": "derived", "quality_status": "pending_visual_review"})
    basin = basin.merge(b.groupby("period").agg(source_url=("source_url", "first"), source_sha256=("sha256", "first")), left_on="date", right_index=True)
    name = d["geography"].str.lower().map(DAM_ALIASES).fillna(d["geography"].str.title())
    dam = pd.DataFrame({
        "scope_type": "dam", "scope_id": "dam:" + name.map(norm), "scope_name": name, "date": d["period"], "stock_mm3": d["value"],
        "quality_status": d["quality_status"], "source_url": d["source_url"], "source_sha256": d["sha256"]})
    s = pd.concat([basin, dam], ignore_index=True)
    s["date"] = pd.to_datetime(s["date"])
    return s.assign(source_id="maadialna_loukkos", observation_type="official_candidate").sort_values(["scope_type", "scope_id", "date"])


def agri_official(d):
    """Cereal area, production and yield, and monthly NDVI, in the layout and SI units of fact_agri_period."""
    spec = {"AGR_CEREAL_AREA": (1000, "ha"), "AGR_CEREAL_PRODUCTION": (100, "t"), "AGR_CEREAL_YIELD": (.1, "t/ha"), "AGR_NDVI": (1, "1")}
    x = d[d["kpi_id"].isin(spec)]
    m, p = x["kpi_id"] == "AGR_NDVI", x["period"]
    start = pd.Series(pd.to_datetime(np.where(m, p.str[:7] + "-01", p.str[:4] + "-09-01")), x.index)
    return pd.DataFrame({
        "geo_id": x["geo_id"], "indicator_id": x["kpi_id"], "crop": np.where(m, "not_crop_specific", x["category"]), "mask_id": "all_land",
        "period_start": start, "period_end": (start + pd.DateOffset(months=1)).where(m, start + pd.DateOffset(years=1)),
        "period_type": np.where(m, "monthly", "campaign"), "unit": x["kpi_id"].map({i: u for i, (_, u) in spec.items()}),
        "value": x["value"] * x["kpi_id"].map({i: f for i, (f, _) in spec.items()}),
        "source_id": np.where(m, "modis_mod13q1", "hcp_bds_cereals"), "quality_status": "valid"})


def digest(paths):
    """One hash for a group of files: sha256 of the sorted 'sha256  path' lines."""
    lines = sorted(f"{sha256(p)}  {p.relative_to(LAKE).as_posix()}" for p in paths)
    return hashlib.sha256("\n".join(lines).encode()).hexdigest(), len(lines), sum(p.stat().st_size for p in paths)


def lineage(used):
    hydro, products = RAW / "hydroclimate", pd.read_parquet(SILVER / "wapor_period.parquet", columns=["product_id"])["product_id"].unique()
    groups = {
        "chirps_v3_rnl": list((hydro / "chirps_v3/rnl").glob("*/*.tif")),
        "imerg_v07": list((hydro / "imerg_v07").rglob("*.tif")),
        "era5_land_arco": [p for f in ("temperature", "soil_water", "pressure_precipitation") for p in (hydro / "era5_land/arco" / f).glob("*.nc")
                           if int(p.stem.split("_")[-1]) > 271_728],         # 1981-01-01, in hours since 1950-01-02
        "wapor_v3": [p for f in products for p in (RAW / "wapor/history" / f).rglob("*.tif")],
        "glofas_v4_open_meteo": [used["glofas_daily.csv"]],
        "hydrosheds_v1": [RAW / "hydrography/hydrobasins/hybas_af_lev01-12_v1c.zip", RAW / "hydrography/hydrorivers/HydroRIVERS_v10_af_shp.zip"],
        "esa_worldcover_2021": list((LAKE / "bronze/worldcover").glob("ESA_WorldCover_10m_2021_v200_*_Map.tif"))}
    for key, src in (("cereal", "hcp_bds_cereals"), ("modis", "modis_mod13q1"), ("maadialna", "maadialna_loukkos"),
                     ("rgph2014", "hcp_rgph_2014"), ("annuaire", "hcp_annuaire_regions_2021")):
        groups[src] = [p for n, p in used.items() if key in n]
    return pd.DataFrame([(s, *digest(p), sorted(p)[0].parent.relative_to(LAKE).as_posix()) for s, p in groups.items()],
                        columns=["source_id", "source_release_id", "files", "bytes", "first_folder"])


TABLE_SOURCES = {
    "fact_hydroclimate_daily": ["chirps_v3_rnl", "imerg_v07", "era5_land_arco"],
    "fact_agri_period": ["wapor_v3", "esa_worldcover_2021", "hcp_bds_cereals", "modis_mod13q1"],
    "fact_discharge_daily": ["glofas_v4_open_meteo", "hydrosheds_v1"], "fact_water_stock": ["maadialna_loukkos"]}
CHECKS = {"chirps_v3_rnl": "daily", "imerg_v07": "hourly", "era5_land_arco": "daily", "wapor_v3": "daily", "maadialna_loukkos": "daily",
          "modis_mod13q1": "monthly", "hcp_bds_cereals": "on_publication", "hcp_rgph_2014": "on_publication", "hcp_annuaire_regions_2021": "on_publication"}


def source_health(kpi, daily, agri, water, lin):
    day = pd.Timedelta("1D")
    ends = [kpi.groupby("source_id").agg(observation_start=("period_start", "min"), observation_end=("period_end", "max")),
            agri.groupby("source_id").agg(observation_start=("period_start", "min"), observation_end=("period_end", "max"))]
    for d in (daily, water):
        ends.append(d.groupby("source_id").agg(observation_start=("date", "min"), observation_end=("date", lambda s: s.max() + day)))
    h = pd.concat(ends).groupby(level=0).agg({"observation_start": "min", "observation_end": "max"}).reset_index()
    h = h.merge(lin[["source_id", "source_release_id", "files", "bytes"]], on="source_id", how="left")
    h["age_days"] = (NOW.tz_localize(None).normalize() - h["observation_end"]).dt.days
    h["proposed_check"] = h["source_id"].map(CHECKS).fillna("none")
    live = ~h["proposed_check"].isin(["none", "on_publication"])
    h["freshness"] = np.select([~live, h["age_days"] > STALE_DAYS], ["historical_only", "stale"], "latest_available")
    h["stale_after_days"] = pd.Series(STALE_DAYS, h.index, dtype="Int64").where(live)
    gaps = daily[(daily["geo_id"] == REGION) & daily["rain_mm"].isna()].groupby("source_id").size()
    h["missing_rain_days"] = h["source_id"].map(gaps).astype("Int64").where(~h["source_id"].isin(set(daily["source_id"]) - set(gaps.index)), 0)
    return h.assign(processed_at=NOW, run_id=RUN_ID)


def compare(a, b):
    """Bias, mean absolute difference and correlation of b against a, on shared periods and territories."""
    i, c = a.index.intersection(b.index), a.columns.intersection(b.columns)
    x, y = a.loc[i, c].values.ravel(), b.loc[i, c].values.ravel()
    ok = np.isfinite(x) & np.isfinite(y)
    x, y = x[ok], y[ok]
    return {"pairs": int(ok.sum()), "mean_reference": round(float(x.mean()), 3), "bias": round(float((y - x).mean()), 3),
            "mae": round(float(np.abs(y - x).mean()), 3), "correlation": round(float(np.corrcoef(x, y)[0, 1]), 4)}


KEYS = {
    "dim_territory": ["geo_id"], "dim_indicator": ["kpi_id"],
    "fact_kpi": ["kpi_id", "geo_id", "period_start", "period_end", "frequency", "category", "source_id", "mask_id"],
    "fact_hydroclimate_daily": ["geo_id", "date", "source_id", "mask_id"],
    "fact_agri_period": ["geo_id", "indicator_id", "crop", "mask_id", "period_start", "period_type", "source_id"],
    "fact_discharge_daily": ["geo_id", "date", "model_version"], "fact_water_stock": ["scope_id", "date"],
    "fact_source_health": ["source_id"], "bridge_lineage": ["table_name", "source_id"]}
LIMITS = {
    "CLI_RAINFALL_MM": (0, 3000), "CLI_TEMP_MEAN_C": (-15, 45), "CLI_ROOTZONE_SOIL_M3M3": (0, .8), "CLI_ROOTZONE_SOIL_PCTL": (0, 100), "EAU_FILL_RATE": (0, 110),
    "EAU_HOUSEHOLD_PIPED_WATER_PCT": (0, 100), "AGR_VCI": (0, 100), "AGR_NDVI": (-.2, 1), "AGR_AETI_MM": (0, 2500), "AGR_TRANSPIRATION_SHARE_PCT": (0, 100.5),
    "AGR_CEREAL_MIX_HHI": (0, 1.0001), "AGR_CEREAL_YIELD_T_HA": (0, 12)}


def check_integrity(out):
    """Blocking checks: nothing is published when one fails."""
    kpi = out["fact_kpi"]
    bad = [n for n, k in KEYS.items() if out[n].duplicated(k).any()]
    if bad:
        raise ValueError(f"Duplicate keys: {bad}")
    for kid, (lo, hi) in LIMITS.items():
        v = kpi.loc[kpi["kpi_id"] == kid, "value"].dropna()
        if v.empty or not v.between(lo, hi).all():
            raise ValueError(f"{kid} outside {lo}..{hi} (min {v.min()}, max {v.max()}, n {len(v)})")
    known = set(out["dim_territory"]["geo_id"])
    for n in ("fact_kpi", "fact_hydroclimate_daily", "fact_agri_period", "fact_discharge_daily"):
        if set(out[n]["geo_id"]) - known:
            raise ValueError(f"{n}: unknown territories {set(out[n]['geo_id']) - known}")
    if set(INDICATORS) != set(kpi["kpi_id"]):
        raise ValueError(f"Indicators without rows: {set(INDICATORS) ^ set(kpi['kpi_id'])}")
    if not np.isfinite(kpi["value"].dropna()).all() or kpi["coverage"].dropna().gt(1).any() or not (kpi["period_end"] > kpi["period_start"]).all():
        raise ValueError("Infinite value, coverage above 1 or period out of order")


def cross_checks(out, ctx):
    """Measured differences between sources; published in the manifest, none is hidden by a correction."""
    chk, t = {}, out["dim_territory"].set_index("geo_id")
    m = ctx["chirps"]
    old = pd.read_parquet(LAKE / "gold/climate_analytics/fact_monthly_rainfall.parquet")
    old = old.assign(geo_id=old["territory_id"].map(LEGACY_GEO), m=pd.PeriodIndex(pd.to_datetime(old["period_month"]), freq="M"))
    chk["chirps_against_earlier_monthly_table_mm"] = compare(old.pivot(index="m", columns="geo_id", values="rainfall_mm"), m)
    e = pd.read_parquet(LAKE / "silver/ecmwf/era5/era5_2001_2025_candidates.parquet")
    e["geo_id"] = e["province_name"].map(lambda x: LEGACY_GEO.get(legacy.TERRITORIES.get(legacy.norm(x), (None,))[0]))
    e["m"] = pd.PeriodIndex(e["period"], freq="M")
    for col, key in (("temperature_mean_c", "t"), ("soil_moisture_7_28cm", "soil2"), ("precipitation_mm", "rain")):
        chk[f"era5_against_earlier_monthly_table_{col}"] = compare(e.pivot(index="m", columns="geo_id", values=col), ctx["era5"][key])
    w = ctx["wapor"]
    g = w[w["product_id"] == "L1-PCP-D"].assign(m=lambda x: x["period_start"].dt.to_period("M")).groupby(["m", "geo_id"])["value"].agg(["sum", "count"])
    since = m.loc["2018-01":, PROVINCES]
    chk["monthly_rain_mm_against_chirps_provinces_since_2018"] = {
        "imerg_v07": compare(since, ctx["imerg"]), "era5_land": compare(since, ctx["era5"]["rain"]), "wapor_pcp": compare(since, g["sum"].where(g["count"] == 3).unstack())}
    c = w[w["geo_id"] == REGION].pivot_table(index=["mask_id", "period_start"], columns="product_id", values="value")
    a = c.dropna(subset=["L2-AETI-A"])
    chk["aeti_closure_annual_region_pct"] = (100 * ((a["L2-E-A"] + a["L2-T-A"] + a["L2-I-A"]) / a["L2-AETI-A"] - 1)).groupby(level=0).agg(["min", "max"]).round(3).to_dict("index")
    d = c.dropna(subset=["L2-AETI-D"]).groupby(level=0)[["L2-AETI-D", "L2-E-D", "L2-T-D", "L2-I-D"]].sum()
    chk["aeti_closure_dekads_region_pct"] = (100 * (d[["L2-E-D", "L2-T-D", "L2-I-D"]].sum(axis=1) / d["L2-AETI-D"] - 1)).round(3).to_dict()
    area = t.loc[PROVINCES, "area_km2"]
    chk["region_rain_minus_weighted_provinces_max_mm"] = round(float((m[REGION] - (m[PROVINCES] * area).sum(axis=1, min_count=8) / area.sum()).abs().max()), 3)
    s = out["fact_water_stock"]
    dams = s[s["scope_type"] == "dam"].pivot(index="date", columns="scope_name", values="stock_mm3")
    rest = s[s["scope_type"] == "basin_agency"].set_index("date")["stock_mm3"] - dams.interpolate(limit_direction="both").sum(axis=1)
    chk["loukkos_basin_minus_listed_dams_mm3"] = {
        "days": len(rest), "dams": dams.shape[1], "min": round(float(rest.min()), 2), "max": round(float(rest.max()), 2),
        "reading": "A stable remainder (dams the OCR does not list) supports the scanned figures. Days a dam is missing are interpolated for this check only."}
    cen = ctx["census"][ctx["census"]["category"] == "ensemble"]
    com, reg = cen[cen["geo_id"].str.count(r"\.") >= 2], cen[cen["geo_id"] == REGION].iloc[0]
    if len(com) != 146:
        raise ValueError(f"Census 2014: {len(com)} of 146 communes matched")
    chk["census_2014"] = {
        "communes_matched": len(com), "households_communes": int(com["households"].sum()), "households_region": int(reg["households"]),
        "piped_water_pct_from_communes": round(float(np.average(com["water"], weights=com["households"])), 3), "piped_water_pct_region": round(float(reg["water"]), 3)}
    o = ctx["onee"].set_index("geo_id")
    chk["onee_2020_region_minus_provinces"] = (o.loc[REGION] - o.drop(REGION).sum()).round(1).to_dict()
    return chk


def territory_table(t, points):
    dim = pd.DataFrame(t.drop(columns=["geometry", "geography_vintage", "source_ref", "commune_type"])).rename(columns={"name": "name_fr"})
    for name, deg in (("chirps", .05), ("era5", .1)):
        dim[f"cells_{name}"] = (dim["area_km2"] / ((111.32 * deg) ** 2 * np.cos(np.radians(35.2)))).round(2)
    dim["climate_support"] = np.select([dim["cells_chirps"] < 1, dim["cells_era5"] < 1], ["smaller_than_chirps_cell", "smaller_than_era5_cell"], "resolved")
    dim["geometry_ref"] = np.where(dim["level"] == "basin", HYDRO_GEO, f"data/lakehouse/silver/administrative_geography/{GEOGRAPHY_VINTAGE}/admin_boundaries.geoparquet")
    dim["kpi_catalog_geo_id"] = dim["geo_id"].map({v: g for g, v in LEGACY_GEO.items()})
    pts = pd.DataFrame({"geo_id": points["geo_id"], "geo_type": "glofas_point", "level": "river_point", "name_fr": "Point " + points["point_id"],
                        "parent_geo_id": points["located_in_basin"], "parent_status": "location_only", "upstream_area_km2": points["upstream_area_km2"],
                        "geometry_version": BASIN_VINTAGE, "geometry_ref": HYDRO_GEO})
    agency = pd.DataFrame([{"geo_id": LOUKKOS, "geo_type": "basin_agency", "level": "basin_agency", "name_fr": "Agence du bassin hydraulique du Loukkos",
                            "kpi_catalog_geo_id": "BASIN-LOUKKOS", "geometry_version": "none"}])
    return pd.concat([dim, pts, agency], ignore_index=True).assign(method_version=METHOD_VERSION)


def write(out, points, t, lin, chk):
    tmp, old = GOLD.with_name(GOLD.name + ".tmp"), GOLD.with_name(GOLD.name + ".old")
    for p in (tmp, old):
        shutil.rmtree(p, ignore_errors=True)
    tmp.mkdir(parents=True)
    tables = {}
    for name, d in out.items():
        d = d.reset_index(drop=True)
        dates = [c for c in ("date", "period_start", "period_end", "observation_start", "observation_end") if c in d]
        year = pd.to_datetime(d["date"]).dt.year if name == "fact_hydroclimate_daily" else None
        bounds = (str(d[dates[0]].min())[:10], str(d[dates[-1]].max())[:10]) if dates else (None, None)
        for c in dates:
            d[c] = pd.to_datetime(d[c]).dt.date              # Date32 in Parquet
        if year is None:
            files = {tmp / f"{name}.parquet": d}
        else:
            files = {tmp / name / f"year={y}" / "part.parquet": g for y, g in d.groupby(year)}
        for f, g in files.items():
            f.parent.mkdir(parents=True, exist_ok=True)
            g.to_parquet(f, index=False, compression="zstd")
        tables[name] = {"rows": len(d), "key": KEYS[name], "first_date": bounds[0], "last_date": bounds[1], "bytes": sum(f.stat().st_size for f in files),
                        "quality": d["quality_status"].value_counts().to_dict() if "quality_status" in d else None,
                        "columns": {c: str(x) for c, x in d.dtypes.items()}, "sha256": {f.relative_to(tmp).as_posix(): sha256(f) for f in files}}
    geo = pd.concat([t.loc[t["level"] == "basin", ["geo_id", "geo_type", "name", "area_km2", "share_in_region", "upstream_area_km2", "downstream_geo_id", "geometry"]],
                     points.assign(geo_type="glofas_point", name="Point " + points["point_id"]).drop(columns=["latitude", "longitude", "point_id"])], ignore_index=True)
    gpd.GeoDataFrame(geo, crs=4326).to_parquet(tmp / "geo_hydrology.geoparquet", index=False)
    manifest = {
        "method_version": METHOD_VERSION, "run_id": RUN_ID, "status": "research_candidate", "geography_vintage": GEOGRAPHY_VINTAGE, "basin_vintage": BASIN_VINTAGE,
        "rules": {"min_coverage": MIN_COVERAGE, "good_coverage": GOOD_COVERAGE, "wet_day_mm": WET_DAY_MM, "min_normal_mm": MIN_NORMAL_MM, "rain_baseline": "1991-2020",
                  "temperature_soil_ndvi_baseline": "2001-2020", "campaign": "September to August", "time_zone": "UTC", "periods": "start inclusive, end exclusive",
                  "cropland_mask": "share of ESA WorldCover 2021 class 40 in each 100 m cell", "stale_after_days": STALE_DAYS},
        "not_built": ["fact_event", "fact_prediction", "fact_scenario"],
        "withheld": ["WaPOR L2-RSM-D (unit)", "WaPOR QUAL layers", "ERA5-Land ssrd and sde", "ERA5-Land hydrological (1981-1984 and 2025 only)"],
        "sources": json.loads(lin.to_json(orient="records")), "validation": chk, "tables": tables}
    (tmp / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    if GOLD.exists():
        GOLD.rename(old)
    tmp.rename(GOLD)
    shutil.rmtree(old, ignore_errors=True)
    return tables


def main() -> int:
    warnings.simplefilter("ignore", FutureWarning)
    k, used, ctx = Kpis(), {}, {}
    t = territories()
    chirps, ctx["chirps"] = rain_kpis(k, load("chirps"))
    imerg, ctx["imerg"] = imerg_kpis(k, load("imerg"))
    era5, ctx["era5"] = era5_kpis(k, load("era5"))
    daily = pd.concat([chirps, imerg, era5], ignore_index=True)
    agri, ctx["wapor"] = wapor(k)
    agri = pd.concat([agri, agri_official(official(k, used))], ignore_index=True)
    ctx["census"] = census(k, t, used)
    ctx["onee"], _ = onee(k, used)
    flow, points = discharge(k, t, used)
    water = stock(used)
    lin = lineage(used)
    release = lin.set_index("source_id")["source_release_id"]
    meta = dict(method_version=METHOD_VERSION, run_id=RUN_ID)

    dim = territory_table(t, points)
    kpi = pd.concat(k.parts, ignore_index=True)
    kpi["value"], kpi["coverage"] = kpi["value"].round(5), kpi["coverage"].round(4)
    kpi = kpi.assign(geometry_version=kpi["geo_id"].map(dim.set_index("geo_id")["geometry_version"]), source_release_id=kpi["source_id"].map(release), is_current=True, **meta)
    out = {
        "dim_territory": dim, "dim_indicator": table(METHOD_VERSION),
        "fact_kpi": kpi.sort_values(["kpi_id", "source_id", "geo_id", "period_start"]),
        "fact_hydroclimate_daily": daily.assign(mask_id="all_land", source_release_id=daily["source_id"].map(release), **meta).sort_values(["source_id", "geo_id", "date"]),
        "fact_agri_period": agri.assign(source_release_id=agri["source_id"].map(release), **meta).sort_values(["indicator_id", "mask_id", "geo_id", "period_start"]),
        "fact_discharge_daily": flow.assign(source_release_id=release["glofas_v4_open_meteo"], **meta).sort_values(["geo_id", "date"]),
        "fact_water_stock": water.assign(source_release_id=release["maadialna_loukkos"], **meta),
        "fact_source_health": source_health(kpi, daily, agri, water, lin)}
    links = [("fact_kpi", s) for s in sorted(kpi["source_id"].unique())] + [(n, s) for n, ss in TABLE_SOURCES.items() for s in ss]
    out["bridge_lineage"] = pd.DataFrame(links, columns=["table_name", "source_id"]).merge(lin, on="source_id", how="left").assign(**meta)
    check_integrity(out)
    chk = cross_checks(out, ctx)
    tables = write(out, points, t, lin, chk)
    print(json.dumps(chk, ensure_ascii=False, indent=1, default=str))
    print({n: (v["rows"], round(v["bytes"] / 1e6, 2)) for n, v in tables.items()})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
