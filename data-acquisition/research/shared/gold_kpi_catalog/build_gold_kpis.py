"""TERRAPULSE AI - candidate Gold KPI layer (research/shared).

Reads the Silver/Gold Parquet files under ``data/lakehouse`` and computes the
KPIs documented in ``KPI_CATALOG_GOLD.md``. Every KPI is written in one long,
contract-like table::

    kpi_id, domain, kpi_name, geo_level, geo_id, geo_name, period, frequency,
    category, value, unit, observation_type, vintage, input_status, sources

Rules inherited from the Silver contracts and enforced here:
  * no imputation: a missing input gives a missing (absent) KPI, never zero;
  * no cross-vintage arithmetic on HCP regional accounts;
  * no implicit geography crosswalk (banking areas, cities, airports and ports
    keep their native perimeter);
  * official, derived and estimated values are labelled in ``observation_type``.

Run from the repository root::

    python data-acquisition/research/shared/gold_kpi_catalog/build_gold_kpis.py

Outputs go to ``output/`` next to this script. Nothing is written to
``data/lakehouse/gold``: publication stays a team decision.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import pandas as pd

METHOD_VERSION = "gold_kpi_v0.1.0"
HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[3]

# --------------------------------------------------------------------------
# Territory dimension
# --------------------------------------------------------------------------
TERRITORIES = {
    "alhoceima": ("TTA-AH", "Al Hoceima"),
    "chefchaouen": ("TTA-CH", "Chefchaouen"),
    "fahsanjra": ("TTA-FA", "Fahs-Anjra"),
    "larache": ("TTA-LA", "Larache"),
    "mdiqfnideq": ("TTA-MF", "M'Diq-Fnideq"),
    "ouezzane": ("TTA-OU", "Ouezzane"),
    "tangerassilah": ("TTA-TA", "Tanger-Assilah"),
    "tetouan": ("TTA-TE", "Tetouan"),
}
TERRITORY_NAME = {tid: name for tid, name in TERRITORIES.values()}
REGION_ID, REGION_NAME = "TTA", "Tanger-Tetouan-Al Hoceima"
NATIONAL_ID, NATIONAL_NAME = "MAR", "Maroc"
IPC_CITIES = {"tanger": ("IPC-TNG", "Tanger"), "tetouan": ("IPC-TET", "Tetouan"),
              "alhoceima": ("IPC-AHU", "Al Hoceima"), "national": (NATIONAL_ID, NATIONAL_NAME)}
# BAM banking area -> IPC city used as deflator (documented proxy, same city name only)
BANK_AREA_DEFLATOR = {"86": "IPC-TNG", "96": "IPC-TET", "12": "IPC-AHU", "55": NATIONAL_ID}

COLS = ["kpi_id", "geo_level", "geo_id", "geo_name", "period", "category", "value", "vintage"]


def norm(text) -> str:
    s = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", s)


def mk(df: pd.DataFrame, kpi_id: str, value_col: str = "value", category=None) -> pd.DataFrame:
    """Shape a frame holding geo_level/geo_id/geo_name/period into the KPI layout."""
    out = pd.DataFrame({
        "kpi_id": kpi_id,
        "geo_level": df["geo_level"].values,
        "geo_id": df["geo_id"].astype(str).values,
        "geo_name": df["geo_name"].values,
        "period": df["period"].astype(str).values,
        "category": (df["category"].astype(str).values if category is None and "category" in df
                     else (category if category is not None else "all")),
        "value": pd.to_numeric(df[value_col], errors="coerce").values,
        "vintage": (df["vintage"].astype(str).values if "vintage" in df else None),
    })
    out = out[np.isfinite(out["value"])]
    return out[COLS]


def with_lag(df: pd.DataFrame, keys: list[str], lag: int, freq: str) -> pd.DataFrame:
    """Attach ``value_lag`` = value ``lag`` periods earlier (exact period match, gap-safe)."""
    d = df.copy()
    d["_p"] = pd.PeriodIndex(d["period"].astype(str), freq=freq)
    prev = d[keys + ["_p", "value"]].rename(columns={"value": "value_lag"})
    prev["_p"] = prev["_p"] + lag
    return d.merge(prev, on=keys + ["_p"], how="left").drop(columns="_p")


def pct(a, b):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where((b != 0) & np.isfinite(b), 100.0 * (a / b - 1.0), np.nan)


def full_months(df: pd.DataFrame, keys: list[str]) -> pd.DataFrame:
    """Reindex each group on a gap-free monthly calendar (gaps stay NaN)."""
    parts = []
    for key, g in df.groupby(keys, sort=False):
        g = g.set_index(pd.PeriodIndex(g["period"].astype(str), freq="M")).sort_index()
        g = g[~g.index.duplicated()]
        idx = pd.period_range(g.index.min(), g.index.max(), freq="M")
        g = g.reindex(idx)
        key = key if isinstance(key, tuple) else (key,)
        for k, v in zip(keys, key):
            g[k] = v
        g["period"] = idx.astype(str)
        parts.append(g.reset_index(drop=True))
    return pd.concat(parts, ignore_index=True) if parts else df.iloc[0:0]


def ols(y: np.ndarray, X: np.ndarray, names: list[str]) -> pd.DataFrame:
    """OLS with HC1 robust standard errors (numpy only)."""
    n, k = X.shape
    xtx_inv = np.linalg.pinv(X.T @ X)
    beta = xtx_inv @ X.T @ y
    resid = y - X @ beta
    meat = (X * resid[:, None]).T @ (X * resid[:, None])
    cov = xtx_inv @ meat @ xtx_inv * n / max(n - k, 1)
    se = np.sqrt(np.diag(cov))
    ss_tot = float(((y - y.mean()) ** 2).sum())
    r2 = 1 - float((resid ** 2).sum()) / ss_tot if ss_tot > 0 else np.nan
    return pd.DataFrame({"term": names, "coef": beta, "se_hc1": se, "t": beta / se, "n": n, "r2": r2})


# --------------------------------------------------------------------------
# Loading
# --------------------------------------------------------------------------
class Lake:
    def __init__(self, root: Path):
        self.root = root
        self.missing: list[str] = []
        self.used: dict[str, str] = {}

    def read(self, rel: str) -> pd.DataFrame | None:
        path = self.root / rel
        if "*" in rel:
            hits = sorted(self.root.glob(rel))
            path = hits[-1] if hits else path
        if not path.exists():
            self.missing.append(rel)
            return None
        self.used[str(path.relative_to(self.root)).replace("\\", "/")] = hashlib.sha256(path.read_bytes()).hexdigest()
        return pd.read_parquet(path)

    def bds_labels(self, dataset: str) -> list[dict]:
        hits = sorted((self.root / "silver/bds_hcp_api").glob("*.manifest.json"))
        if not hits:
            return []
        manifest = json.loads(hits[-1].read_text(encoding="utf-8"))
        dims = manifest["datasets"].get(dataset, {}).get("source_indicator", {}).get("dimensions", [])
        return [{"label": d.get("label"),
                 "labels": {str(m["id"]): m["label"] for m in d["modalites"]},
                 "totals": {str(m["id"]) for m in d["modalites"] if m.get("total")}} for d in dims]


def territory_dim(dims: list[dict]) -> tuple[dict, dict]:
    """Return (id -> territory_id for TTA units incl. region, id -> label) for the geo dimension."""
    for d in dims:
        keys = {i: norm(l) for i, l in d["labels"].items()}
        if "alhoceima" in keys.values():
            mapping = {i: TERRITORIES[k][0] for i, k in keys.items() if k in TERRITORIES}
            mapping.update({i: REGION_ID for i, k in keys.items() if k == "tangertetouanalhoceima"})
            return mapping, d
    return {}, {"labels": {}, "totals": set()}


def other_dim(dims: list[dict], geo_dim: dict) -> dict:
    for d in dims:
        if d is not geo_dim:
            return d
    return {"labels": {}, "totals": set()}


def add_geo(df: pd.DataFrame, id_col: str, mapping: dict) -> pd.DataFrame:
    d = df[df[id_col].astype(str).isin(mapping)].copy()
    d["geo_id"] = d[id_col].astype(str).map(mapping)
    d["geo_level"] = np.where(d["geo_id"] == REGION_ID, "region", "province")
    d["geo_name"] = d["geo_id"].map({**TERRITORY_NAME, REGION_ID: REGION_NAME})
    return d


MILIEU = {"national": "ensemble", "urbain": "urbain", "rural": "rural"}


# --------------------------------------------------------------------------
# 1. Regional accounts (HCP) + national quarterly GDP
# --------------------------------------------------------------------------
def kpi_macro(lake: Lake) -> tuple[list[pd.DataFrame], dict]:
    out, ctx = [], {}
    h = lake.read("silver/hcp_website/hcp_regional/hcp_regional_consolidated.parquet")
    if h is not None:
        h = h.rename(columns={"publication_vintage": "vintage"})
        wide = h.pivot_table(index=["region_key", "region", "year", "vintage"], columns="indicator",
                             values="value", aggfunc="first").reset_index()
        wide["geo_level"] = "region"
        wide["geo_id"] = np.where(wide["region_key"] == "tanger", REGION_ID, "REG-" + wide["region_key"].str.upper().str.replace(" ", "_"))
        wide["geo_name"] = wide["region"]
        wide["period"] = wide["year"].astype(str)
        g = ["year", "vintage"]
        sectors = {"primary": "va_primary", "secondary": "va_secondary", "tertiary": "va_tertiary",
                   "net_taxes": "net_product_taxes"}
        for off, kid in [("gdp_nominal", "ECO_GDP_NOMINAL"), ("gdp_real_growth", "ECO_GDP_REAL_GROWTH"),
                         ("gdp_national_share", "ECO_GDP_NAT_SHARE"), ("gdp_per_capita", "ECO_GDP_PER_CAPITA"),
                         ("household_consumption", "ECO_HH_CONSUMPTION"),
                         ("consumption_per_capita", "ECO_CONS_PER_CAPITA")]:
            if off in wide:
                out.append(mk(wide, kid, off))
        # implied population keeps numerator and denominator in the same vintage
        wide["pop_implied"] = wide["gdp_nominal"] * 1e6 / wide["gdp_per_capita"]
        nat = wide.groupby(g).agg(gdp=("gdp_nominal", "sum"), pop=("pop_implied", "sum"),
                                  cons=("household_consumption", "sum"), n=("geo_id", "nunique")).reset_index()
        nat = nat[nat["n"] == 12]
        w = wide.merge(nat, on=g, how="inner")
        w["gdp_pc_rel"] = 100 * w["gdp_per_capita"] / (w["gdp"] * 1e6 / w["pop"])
        w["cons_pc_rel"] = 100 * w["consumption_per_capita"] / (w["cons"] * 1e6 / w["pop"])
        w["apc"] = 100 * w["household_consumption"] / w["gdp_nominal"]
        out += [mk(w, "ECO_GDP_PC_REL", "gdp_pc_rel"), mk(w, "ECO_CONS_PC_REL", "cons_pc_rel"),
                mk(w, "ECO_CONS_TO_GDP", "apc")]
        # structure, location quotients, concentration
        va_cols = [sectors[s] for s in ("primary", "secondary", "tertiary")]
        w["va_total"] = w[va_cols].sum(axis=1, min_count=3)
        nat_s = w.groupby(g)[va_cols + ["va_total", sectors["net_taxes"]]].sum(min_count=12).add_prefix("nat_").reset_index()
        w = w.merge(nat_s, on=g)
        hhi, krug = 0.0, 0.0
        for s in ("primary", "secondary", "tertiary"):
            c = sectors[s]
            w[f"sh_{s}"] = w[c] / w["va_total"]
            w[f"nsh_{s}"] = w[f"nat_{c}"] / w["nat_va_total"]
            w[f"lq_{s}"] = w[f"sh_{s}"] / w[f"nsh_{s}"]
            hhi = hhi + w[f"sh_{s}"] ** 2
            krug = krug + (w[f"sh_{s}"] - w[f"nsh_{s}"]).abs()
            out.append(mk(w.assign(v=100 * w[c] / w["gdp_nominal"]), "ECO_SECTOR_SHARE_GDP", "v", category=s))
            out.append(mk(w, "ECO_LOCATION_QUOTIENT", f"lq_{s}", category=s))
        out.append(mk(w.assign(v=100 * w[sectors["net_taxes"]] / w["gdp_nominal"]), "ECO_SECTOR_SHARE_GDP", "v", category="net_taxes"))
        out.append(mk(w.assign(v=hhi), "ECO_SECTOR_HHI", "v"))
        out.append(mk(w.assign(v=krug), "ECO_KRUGMAN_INDEX", "v"))
        # accounting identity check (quality KPI)
        w["acc_gap"] = w["gdp_nominal"] - w["va_total"] - w[sectors["net_taxes"]]
        out.append(mk(w, "ECO_ACCOUNTING_GAP", "acc_gap"))
        # sigma convergence across the 12 regions
        sig = w.groupby(g)["gdp_per_capita"].agg(lambda s: s.std(ddof=0) / s.mean()).reset_index(name="v")
        sig = sig.assign(geo_level="national", geo_id=NATIONAL_ID, geo_name=NATIONAL_NAME, period=sig["year"].astype(str))
        out.append(mk(sig, "ECO_SIGMA_CONVERGENCE", "v"))
        # within-vintage dynamics: nominal growth and shift-share
        base = w[["geo_level", "geo_id", "geo_name", "year", "vintage", "gdp_nominal", "va_total",
                  "nat_va_total"] + va_cols + [f"nat_{c}" for c in va_cols]]
        prev = base.copy()
        prev["year"] = prev["year"] + 1
        pair = base.merge(prev, on=["geo_level", "geo_id", "geo_name", "year", "vintage"], suffixes=("", "_0"))
        if len(pair):
            pair["period"] = pair["year"].astype(str)
            pair["v"] = pct(pair["gdp_nominal"], pair["gdp_nominal_0"])
            out.append(mk(pair, "ECO_GDP_NOMINAL_GROWTH", "v"))
            G = pair["nat_va_total"] / pair["nat_va_total_0"] - 1
            ne = se = re_ = 0.0
            for c in va_cols:
                gi = pair[f"nat_{c}"] / pair[f"nat_{c}_0"] - 1
                ri = pair[c] / pair[f"{c}_0"] - 1
                ne = ne + pair[f"{c}_0"] * G
                se = se + pair[f"{c}_0"] * (gi - G)
                re_ = re_ + pair[f"{c}_0"] * (ri - gi)
            for cat, v in [("national_effect", ne), ("structural_effect", se), ("regional_effect", re_)]:
                out.append(mk(pair.assign(v=v), "ECO_SHIFT_SHARE", "v", category=cat))
        # revision between vintages for the same year (quality KPI)
        rev = h[h["indicator"].isin(["gdp_nominal", "household_consumption"])]
        rv = rev.groupby(["region_key", "indicator", "year"]).filter(lambda x: x["vintage"].nunique() > 1)
        if len(rv):
            rv = rv.sort_values("vintage").groupby(["region_key", "region", "indicator", "year"]).agg(
                first=("value", "first"), last=("value", "last"), v0=("vintage", "first"), v1=("vintage", "last")).reset_index()
            rv = rv.assign(geo_level="region", geo_name=rv["region"], period=rv["year"].astype(str),
                           geo_id=np.where(rv["region_key"] == "tanger", REGION_ID, "REG-" + rv["region_key"].str.upper().str.replace(" ", "_")),
                           vintage=rv["v0"].astype(str) + "->" + rv["v1"].astype(str), v=pct(rv["last"], rv["first"]),
                           category=rv["indicator"])
            out.append(mk(rv, "ECO_VINTAGE_REVISION", "v"))
        ctx["regional_wide"] = w
    q = lake.read("silver/bds_hcp_api/hcp_bds_national_gdp/*.parquet")
    if q is not None:
        dims = lake.bds_labels("hcp_bds_national_gdp")
        labels = dims[0]["labels"] if dims else {}
        total_ids = dims[0]["totals"] if dims else set()
        gq = q[q["component_id"].astype(str).isin(total_ids)].copy() if total_ids else q.iloc[0:0]
        if len(gq):
            gq = gq.assign(period=gq["quarter"], geo_level="national", geo_id=NATIONAL_ID, geo_name=NATIONAL_NAME)
            gq = with_lag(gq, ["geo_id"], 4, "Q").rename(columns={"value_lag": "lag4"})
            gq = with_lag(gq, ["geo_id"], 1, "Q").rename(columns={"value_lag": "lag1"})
            out.append(mk(gq.assign(v=pct(gq["value"], gq["lag4"])), "ECO_NAT_GDP_GROWTH_YOY", "v"))
            out.append(mk(gq.assign(v=pct(gq["value"], gq["lag1"])), "ECO_NAT_GDP_GROWTH_QOQ", "v"))
            gq["year"] = gq["quarter"].str[:4].astype(int)
            ann = gq.groupby("year").agg(v=("value", "sum"), n=("value", "size")).reset_index()
            ann = ann[ann["n"] == 4].sort_values("year")
            ann["growth"] = pct(ann["v"], ann["v"].shift(1).where(ann["year"].diff() == 1))
            ctx["nat_growth"] = ann.set_index("year")["growth"]
            if h is not None and "gdp_real_growth" in ctx.get("regional_wide", pd.DataFrame()):
                w = ctx["regional_wide"]
                gap = w[w["gdp_real_growth"].notna()].copy()
                gap["v"] = gap["gdp_real_growth"] - gap["year"].map(ctx["nat_growth"])
                out.append(mk(gap, "ECO_GROWTH_GAP_NAT", "v"))
        # demand structure of national GDP (context for consumption / investment)
        comp = q.assign(label=q["component_id"].astype(str).map(labels))
        gdp_tot = comp[comp["component_id"].astype(str).isin(total_ids)][["quarter", "value"]].rename(columns={"value": "gdp"})
        comp = comp.merge(gdp_tot, on="quarter")
        comp = comp[~comp["component_id"].astype(str).isin(total_ids)]
        comp = comp.assign(period=comp["quarter"], geo_level="national", geo_id=NATIONAL_ID, geo_name=NATIONAL_NAME,
                           category=comp["label"], v=100 * comp["value"] / comp["gdp"])
        out.append(mk(comp, "ECO_NAT_DEMAND_SHARE", "v"))
    return out, ctx


# --------------------------------------------------------------------------
# 2. Prices (IPC)
# --------------------------------------------------------------------------
def kpi_prices(lake: Lake) -> tuple[list[pd.DataFrame], dict]:
    out, ctx = [], {}
    ipc = lake.read("silver/bds_hcp_api/ipc/*.parquet")
    if ipc is None:
        return out, ctx
    dims = lake.bds_labels("ipc")
    city_dim = next((d for d in dims if "national" in {norm(v) for v in d["labels"].values()}), None)
    prod_dim = next((d for d in dims if d is not city_dim), None)
    if city_dim is None or prod_dim is None:
        return out, ctx
    cities = {i: IPC_CITIES[norm(l)] for i, l in city_dim["labels"].items() if norm(l) in IPC_CITIES}
    codes = {}
    for i, l in prod_dim["labels"].items():
        m = re.match(r"^\((\w+)\)", l.strip())
        if m and (m.group(1) == "GR" or re.fullmatch(r"\d{2}", m.group(1))):
            codes[i] = "general" if m.group(1) == "GR" else m.group(1)
    d = ipc[ipc["city_id"].astype(str).isin(cities) & ipc["product_id"].astype(str).isin(codes)].copy()
    d["geo_id"] = d["city_id"].astype(str).map(lambda x: cities[x][0])
    d["geo_name"] = d["city_id"].astype(str).map(lambda x: cities[x][1])
    d["geo_level"] = np.where(d["geo_id"] == NATIONAL_ID, "national", "city")
    d["category"] = d["product_id"].astype(str).map(codes)
    d["period"] = d["month"]
    d = d[["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
    k = ["geo_id", "category"]
    d = with_lag(d, k, 12, "M").rename(columns={"value_lag": "lag12"})
    d = with_lag(d, k, 1, "M").rename(columns={"value_lag": "lag1"})
    d["yoy"] = pct(d["value"], d["lag12"])
    d["mom"] = pct(d["value"], d["lag1"])
    gen = d[d["category"] == "general"]
    out.append(mk(gen, "PRX_CPI_INDEX", "value"))
    out.append(mk(d, "PRX_INFLATION_YOY", "yoy"))
    out.append(mk(gen, "PRX_INFLATION_MOM", "mom"))
    # 12-month average inflation and volatility on a gap-free calendar
    fm = full_months(gen[["geo_level", "geo_id", "geo_name", "period", "value", "mom"]], ["geo_level", "geo_id", "geo_name"])
    grp = fm.groupby("geo_id")
    fm["avg12"] = grp["value"].transform(lambda s: s.rolling(12, min_periods=12).mean())
    fm["avg12_prev"] = fm.groupby("geo_id")["avg12"].shift(12)
    fm["v_avg"] = pct(fm["avg12"], fm["avg12_prev"])
    fm["v_vol"] = grp["mom"].transform(lambda s: s.rolling(12, min_periods=12).std(ddof=1))
    out += [mk(fm, "PRX_INFLATION_AVG12", "v_avg"), mk(fm, "PRX_INFLATION_VOL12", "v_vol")]
    # gap to national, general and food
    nat = d[d["geo_id"] == NATIONAL_ID][["period", "category", "yoy"]].rename(columns={"yoy": "nat"})
    gap = d[d["geo_id"] != NATIONAL_ID].merge(nat, on=["period", "category"])
    gap["v"] = gap["yoy"] - gap["nat"]
    out.append(mk(gap[gap["category"].isin(["general", "01"])], "PRX_INFLATION_GAP_NAT", "v"))
    # core proxy: unweighted median of the 12 division rates
    div = d[d["category"] != "general"]
    med = div.groupby(["geo_level", "geo_id", "geo_name", "period"])["yoy"].agg(lambda s: s.median() if s.notna().sum() >= 10 else np.nan).reset_index(name="v")
    out.append(mk(med, "PRX_CORE_MEDIAN_PROXY", "v"))
    # relative food price
    food = d[d["category"] == "01"][["geo_id", "period", "value"]].rename(columns={"value": "food"})
    rel = gen.merge(food, on=["geo_id", "period"])
    rel["v"] = 100 * rel["food"] / rel["value"]
    out.append(mk(rel, "PRX_FOOD_RELATIVE_PRICE", "v"))
    # dispersion of inflation between the three TTA cities
    c3 = gen[gen["geo_level"] == "city"]
    disp = c3.groupby("period")["yoy"].agg(lambda s: s.max() - s.min() if s.notna().sum() == 3 else np.nan).reset_index(name="v")
    disp = disp.assign(geo_level="region", geo_id=REGION_ID, geo_name=REGION_NAME)
    out.append(mk(disp, "PRX_CITY_DISPERSION", "v"))
    ctx["cpi_yoy"] = gen.set_index(["geo_id", "period"])["yoy"]
    ctx["cpi_index"] = gen.set_index(["geo_id", "period"])["value"]
    return out, ctx


# --------------------------------------------------------------------------
# 3. Demography (population projections)
# --------------------------------------------------------------------------
def kpi_demography(lake: Lake) -> tuple[list[pd.DataFrame], dict]:
    out, ctx = [], {}
    p = lake.read("silver/bds_hcp_api/hcp_bds_population_projection/*.parquet")
    if p is None:
        return out, ctx
    dims = lake.bds_labels("hcp_bds_population_projection")
    mapping, geo_dim = territory_dim(dims)
    res = other_dim(dims, geo_dim)
    p = p.assign(category=p["residence_id"].astype(str).map(lambda x: MILIEU.get(norm(res["labels"].get(x, "")), None)),
                 period=p["year"].astype(str))
    p = p[p["category"].notna()]
    nat = p[~p["territory_id"].astype(str).isin(geo_dim["totals"])].groupby(["period", "category"])["value"].sum().reset_index()
    t = add_geo(p, "territory_id", mapping)[["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
    reg = t.groupby(["period", "category"]).agg(value=("value", "sum"), n=("geo_id", "nunique")).reset_index()
    reg = reg[reg["n"] == 8].drop(columns="n").assign(geo_level="region", geo_id=REGION_ID, geo_name=REGION_NAME)
    allp = pd.concat([t, reg], ignore_index=True)
    out.append(mk(allp, "DEM_POPULATION", "value"))
    tot = allp[allp["category"] == "ensemble"]
    urb = allp[allp["category"] == "urbain"][["geo_id", "period", "value"]].rename(columns={"value": "urb"})
    u = tot.merge(urb, on=["geo_id", "period"])
    u["v"] = 100 * u["urb"] / u["value"]
    out.append(mk(u, "DEM_URBANISATION_RATE", "v", category="all"))
    g = with_lag(tot, ["geo_id"], 1, "Y").rename(columns={"value_lag": "l1"})
    g = with_lag(g, ["geo_id"], 5, "Y").rename(columns={"value_lag": "l5"})
    out.append(mk(g.assign(v=pct(g["value"], g["l1"])), "DEM_POP_GROWTH", "v", category="all"))
    out.append(mk(g.assign(v=100 * ((g["value"] / g["l5"]) ** 0.2 - 1)), "DEM_POP_CAGR_5Y", "v", category="all"))
    regt = reg[reg["category"] == "ensemble"][["period", "value"]].rename(columns={"value": "reg"})
    s = t[t["category"] == "ensemble"].merge(regt, on="period")
    out.append(mk(s.assign(v=100 * s["value"] / s["reg"]), "DEM_SHARE_OF_REGION", "v", category="all"))
    natt = nat[nat["category"] == "ensemble"][["period", "value"]].rename(columns={"value": "nat"})
    sn = reg[reg["category"] == "ensemble"].merge(natt, on="period")
    out.append(mk(sn.assign(v=100 * sn["value"] / sn["nat"]), "DEM_SHARE_OF_NATION", "v", category="all"))
    ctx["pop"] = tot.set_index(["geo_id", "period"])["value"]
    return out, ctx


# --------------------------------------------------------------------------
# 4. Labour market (ENE annual, province x milieu)
# --------------------------------------------------------------------------
def kpi_labour(lake: Lake, pop: pd.Series | None) -> list[pd.DataFrame]:
    out, frames = [], {}
    for name, kid in [("unemployment", "EMP_UNEMPLOYMENT_RATE"), ("activity", "EMP_ACTIVITY_RATE"),
                      ("employment", "EMP_EMPLOYMENT_RATE")]:
        df = lake.read(f"silver/bds_hcp_api/hcp_bds_ene_{name}/*.parquet")
        if df is None:
            continue
        dims = lake.bds_labels(f"hcp_bds_ene_{name}")
        mapping, geo_dim = territory_dim(dims)
        res = other_dim(dims, geo_dim)
        df = df.assign(category=df["residence_id"].astype(str).map(lambda x: MILIEU.get(norm(res["labels"].get(x, "")), None)),
                       period=df["year"].astype(str))
        df = df[df["category"].notna()]
        frames[name] = (df, mapping)
        t = add_geo(df, "territory_id", mapping)[["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
        frames[name + "_tta"] = t
        out.append(mk(t, kid, "value"))
    if "unemployment_tta" in frames:
        t = frames["unemployment_tta"]
        allp, _ = frames["unemployment"]
        med = allp[allp["category"] == "ensemble"].groupby("period")["value"].median().rename("med").reset_index()
        e = t[t["category"] == "ensemble"].merge(med, on="period")
        out.append(mk(e.assign(v=e["value"] - e["med"]), "EMP_UNEMP_GAP_MEDIAN", "v"))
        d = with_lag(t, ["geo_id", "category"], 1, "Y")
        out.append(mk(d.assign(v=d["value"] - d["value_lag"]), "EMP_UNEMP_CHANGE_PP", "v"))
        piv = t.pivot_table(index=["geo_level", "geo_id", "geo_name", "period"], columns="category", values="value").reset_index()
        if {"urbain", "rural"} <= set(piv.columns):
            out.append(mk(piv.assign(v=piv["urbain"] - piv["rural"]), "EMP_URBAN_RURAL_GAP", "v", category="all"))
        if "activity_tta" in frames and "employment_tta" in frames:
            k = ["geo_level", "geo_id", "geo_name", "period", "category"]
            m = t.rename(columns={"value": "u"}).merge(frames["activity_tta"].rename(columns={"value": "a"}), on=k) \
                 .merge(frames["employment_tta"].rename(columns={"value": "e"}), on=k)
            out.append(mk(m.assign(v=m["e"] - m["a"] * (1 - m["u"] / 100)), "EMP_RATE_COHERENCE_GAP", "v"))
            if pop is not None:
                m = m[m["category"] == "ensemble"].copy()
                m["w"] = m.set_index(["geo_id", "period"]).index.map(pop).astype(float) * m["a"].values / 100
                agg = m.groupby("period").apply(lambda x: pd.Series({
                    "v": np.average(x["u"], weights=x["w"]) if x["w"].notna().all() else np.nan,
                    "n": x["geo_id"].nunique()}), include_groups=False).reset_index()
                agg = agg.assign(geo_level="region", geo_id=REGION_ID, geo_name=REGION_NAME,
                                 category="provinces_covered_" + agg["n"].astype(int).astype(str))
                out.append(mk(agg, "EMP_UNEMP_TTA_PROXY", "v"))
    return out


# --------------------------------------------------------------------------
# 5. Agriculture (cereals, NDVI) and 6. Climate / water
# --------------------------------------------------------------------------
def spi(series: pd.Series, months: pd.Series, years: pd.Series, calib=(1991, 2020)) -> pd.Series:
    """Standardised Precipitation Index (gamma fit by calendar month, zero-inflated)."""
    from scipy import stats
    res = pd.Series(np.nan, index=series.index)
    for m in range(1, 13):
        sel = (months == m) & series.notna()
        ref = series[sel & years.between(*calib)]
        if len(ref) < 20:
            continue
        pos = ref[ref > 0]
        q = 1 - len(pos) / len(ref)
        if len(pos) < 10:
            continue
        a, _, scale = stats.gamma.fit(pos, floc=0)
        x = series[sel]
        cdf = q + (1 - q) * stats.gamma.cdf(x, a, loc=0, scale=scale)
        cdf = np.where(x <= 0, q / 2 if q > 0 else 1e-4, cdf)
        res[sel] = np.clip(stats.norm.ppf(np.clip(cdf, 1e-4, 1 - 1e-4)), -3.5, 3.5)
    return res


def kpi_climate(lake: Lake) -> tuple[list[pd.DataFrame], dict]:
    out, ctx = [], {}
    r = lake.read("gold/climate_analytics/fact_monthly_rainfall.parquet")
    n = lake.read("gold/climate_analytics/dim_climate_normals_1991_2020.parquet")
    if r is not None and n is not None:
        r = r[r["qualified"].astype(bool)].merge(n, on=["territory_id", "month"], how="left")
        r = r.assign(geo_level="province", geo_id=r["territory_id"], geo_name=r["territory_id"].map(TERRITORY_NAME),
                     period=pd.to_datetime(r["period_month"]).dt.strftime("%Y-%m")).sort_values(["geo_id", "period"])
        r["anom_pct"] = np.where(r["normal_mean_mm"] >= 5, 100 * (r["rainfall_mm"] - r["normal_mean_mm"]) / r["normal_mean_mm"], np.nan)
        out += [mk(r, "CLI_RAINFALL_MM", "rainfall_mm"), mk(r, "CLI_RAIN_ANOMALY_PCT", "anom_pct")]
        try:
            for kwin, kid in [(3, "CLI_SPI_3"), (12, "CLI_SPI_12")]:
                vals = []
                for _, g in r.groupby("geo_id", sort=False):
                    roll = g["rainfall_mm"].rolling(kwin, min_periods=kwin).sum()
                    vals.append(spi(roll, g["month"], g["year"]))
                r[kid] = pd.concat(vals)
                out.append(mk(r, kid, kid))
        except ImportError:
            lake.missing.append("python:scipy (SPI skipped)")
        # agricultural season (Sep-Aug) cumulative rainfall vs normal cumulative to date
        r["season"] = np.where(r["month"] >= 9, r["year"], r["year"] - 1)
        r["cum"] = r.groupby(["geo_id", "season"])["rainfall_mm"].cumsum()
        r["cum_norm"] = r.groupby(["geo_id", "season"])["normal_mean_mm"].cumsum()
        r["nmonths"] = r.groupby(["geo_id", "season"]).cumcount() + 1
        r["expected"] = np.where(r["month"] >= 9, r["month"] - 8, r["month"] + 4)
        ok = r[r["nmonths"] == r["expected"]]
        out.append(mk(ok.assign(v=100 * (ok["cum"] / ok["cum_norm"] - 1)), "CLI_SEASON_RAIN_CUM_PCT", "v"))
        ctx["rain"] = r
    e = lake.read("silver/ecmwf/era5/era5_2001_2025_candidates.parquet")
    if e is not None:
        e = e.assign(geo_id=e["province_name"].map(lambda x: TERRITORIES.get(norm(x), (None,))[0]))
        e = e[e["geo_id"].notna()].assign(geo_level="province", geo_name=lambda x: x["geo_id"].map(TERRITORY_NAME))
        base = e[e["year"].between(2001, 2020)].groupby(["geo_id", "month"]).agg(
            t_mean=("temperature_mean_c", "mean"), sm_mean=("soil_moisture_7_28cm", "mean"),
            sm_std=("soil_moisture_7_28cm", "std")).reset_index()
        e = e.merge(base, on=["geo_id", "month"])
        e["t_anom"] = e["temperature_mean_c"] - e["t_mean"]
        e["sm_z"] = (e["soil_moisture_7_28cm"] - e["sm_mean"]) / e["sm_std"]
        out += [mk(e, "CLI_TEMP_ANOMALY_C", "t_anom"), mk(e, "CLI_SOIL_MOISTURE_Z", "sm_z")]
        ctx["era5"] = e
    w = lake.read("silver/maadialna/loukkos_water/water_observations_candidates.parquet")
    if w is not None:
        p = w.pivot_table(index=["geography", "period"], columns="indicator", values="value", aggfunc="first").reset_index().sort_values("period")
        p = p.assign(geo_level="hydraulic_basin", geo_id="BASIN-" + p["geography"].str.upper(), geo_name=p["geography"])
        if {"reservoir_stock", "reservoir_capacity"} <= set(p.columns):
            p["fill"] = 100 * p["reservoir_stock"] / p["reservoir_capacity"]
            out += [mk(p, "EAU_RESERVOIR_STOCK", "reservoir_stock"), mk(p, "EAU_FILL_RATE", "fill")]
            if "previous_year_fill_rate" in p:
                out.append(mk(p.assign(v=p["fill"] - p["previous_year_fill_rate"]), "EAU_FILL_YOY_PP", "v"))
            days = pd.to_datetime(p["period"]).diff().dt.days
            out.append(mk(p.assign(v=p["reservoir_stock"].diff() / days), "EAU_STOCK_DAILY_CHANGE", "v"))
    return out, ctx


def kpi_agriculture(lake: Lake, ctx_cli: dict) -> tuple[list[pd.DataFrame], dict]:
    out, models = [], {}
    frames = {}
    for name in ("area", "production"):
        df = lake.read(f"silver/bds_hcp_api/hcp_bds_cereal_{name}/*.parquet")
        if df is None:
            return out, models
        dims = lake.bds_labels(f"hcp_bds_cereal_{name}")
        mapping, geo_dim = territory_dim(dims)
        cer = other_dim(dims, geo_dim)
        cmap = {i: norm(l) for i, l in cer["labels"].items()}
        nat_ids = geo_dim["totals"]
        d = df.assign(category=df["cereal_id"].astype(str).map(cmap), period=df["campaign"])
        nat = d[d["territory_id"].astype(str).isin(nat_ids)].groupby(["period"])["value"].sum().rename(f"nat_{name}")
        t = add_geo(d, "territory_id", mapping)[["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
        tot = t.groupby(["geo_level", "geo_id", "geo_name", "period"])["value"].sum(min_count=1).reset_index().assign(category="total")
        frames[name] = pd.concat([t, tot], ignore_index=True)
        frames["nat_" + name] = nat
    k = ["geo_level", "geo_id", "geo_name", "period", "category"]
    m = frames["area"].rename(columns={"value": "area"}).merge(frames["production"].rename(columns={"value": "prod"}), on=k, how="outer")
    m["yield"] = np.where(m["area"] > 0, m["prod"] / m["area"], np.nan)  # 1000 qx / 1000 ha = qx/ha
    out += [mk(m, "AGR_CEREAL_AREA", "area"), mk(m, "AGR_CEREAL_PRODUCTION", "prod"), mk(m, "AGR_CEREAL_YIELD", "yield")]
    tot = m[m["category"] == "total"].sort_values(["geo_id", "period"]).copy()
    tot["ref5"] = tot.groupby("geo_id")["yield"].transform(lambda s: s.shift(1).rolling(5, min_periods=3).mean())
    out.append(mk(tot.assign(v=pct(tot["yield"], tot["ref5"])), "AGR_YIELD_GAP_5Y", "v"))
    tot["prev"] = tot.groupby("geo_id")["prod"].shift(1)
    out.append(mk(tot.assign(v=pct(tot["prod"], tot["prev"])), "AGR_PRODUCTION_GROWTH", "v"))
    reg = tot[tot["geo_id"] == REGION_ID][["period", "prod"]].rename(columns={"prod": "reg"})
    if reg.empty:
        reg = tot[tot["geo_level"] == "province"].groupby("period")["prod"].sum().rename("reg").reset_index()
    s = tot[tot["geo_level"] == "province"].merge(reg, on="period")
    out.append(mk(s.assign(v=100 * s["prod"] / s["reg"]), "AGR_SHARE_OF_REGION", "v"))
    sn = reg.merge(frames["nat_production"].reset_index(), on="period")
    sn = sn.assign(geo_level="region", geo_id=REGION_ID, geo_name=REGION_NAME, v=100 * sn["reg"] / sn["nat_production"])
    out.append(mk(sn, "AGR_SHARE_OF_NATION", "v", category="total"))
    mix = m[m["category"] != "total"].merge(tot[k[:4] + ["area"]].rename(columns={"area": "area_tot"}), on=k[:4])
    mix["sh"] = mix["area"] / mix["area_tot"]
    hh = mix.groupby(k[:4])["sh"].agg(lambda x: (x ** 2).sum()).reset_index(name="v")
    out.append(mk(hh, "AGR_CEREAL_MIX_HHI", "v", category="total"))
    # instability over the whole window: CV and Cuddy-Della Valle index
    rows = []
    for (gl, gid, gn), g in tot.groupby(["geo_level", "geo_id", "geo_name"]):
        y = g["yield"].dropna().values
        if len(y) < 6 or y.mean() == 0:
            continue
        cv = 100 * y.std(ddof=1) / y.mean()
        x = np.arange(len(y))
        r2 = np.corrcoef(x, y)[0, 1] ** 2
        adj = 1 - (1 - r2) * (len(y) - 1) / (len(y) - 2)
        rows.append((gl, gid, gn, f"{g['period'].min()[:4]}/{g['period'].max()[-4:]}", cv, cv * np.sqrt(max(1 - adj, 0))))
    inst = pd.DataFrame(rows, columns=["geo_level", "geo_id", "geo_name", "period", "cv", "cdv"])
    if len(inst):
        out += [mk(inst, "AGR_YIELD_INSTABILITY", "cv", category="cv"), mk(inst, "AGR_YIELD_INSTABILITY", "cdv", category="cuddy_della_valle")]
    # vegetation
    v = lake.read("silver/nasa/modis/modis_2001_2025_quality_flagged.parquet")
    ndvi = None
    if v is not None:
        v = v.assign(geo_id=v["province_name"].map(lambda x: TERRITORIES.get(norm(x), (None,))[0]))
        v = v[v["geo_id"].notna() & v["feature_eligible_candidate"].astype(bool)]
        v = v.assign(geo_level="province", geo_name=v["geo_id"].map(TERRITORY_NAME))
        base = v[v["year"].between(2001, 2020)].groupby(["geo_id", "month"])["ndvi_mean"].agg(["mean", "std", "min", "max", "count"]).reset_index()
        v = v.merge(base[base["count"] >= 10], on=["geo_id", "month"])
        v["z"] = (v["ndvi_mean"] - v["mean"]) / v["std"]
        v["vci"] = np.clip(100 * (v["ndvi_mean"] - v["min"]) / (v["max"] - v["min"]), 0, 100)
        out += [mk(v, "AGR_NDVI", "ndvi_mean"), mk(v, "AGR_NDVI_ANOMALY_Z", "z"), mk(v, "AGR_VCI", "vci")]
        ndvi = v
    # panel model: log yield ~ log seasonal rain + spring NDVI + province fixed effects
    rain = ctx_cli.get("rain")
    if rain is not None and ndvi is not None:
        y = tot[(tot["geo_level"] == "province") & (tot["yield"] > 0)][["geo_id", "period", "yield"]].copy()
        y["harvest"] = y["period"].str[-4:].astype(int)
        rr = rain[rain["month"].isin([10, 11, 12, 1, 2, 3, 4])].copy()
        rr["harvest"] = np.where(rr["month"] >= 10, rr["year"] + 1, rr["year"])
        rs = rr.groupby(["geo_id", "harvest"]).agg(rain=("rainfall_mm", "sum"), n=("rainfall_mm", "size")).reset_index()
        nv = ndvi[ndvi["month"].isin([2, 3, 4])].groupby(["geo_id", "year"]).agg(ndvi=("ndvi_mean", "mean"), nn=("ndvi_mean", "size")).reset_index().rename(columns={"year": "harvest"})
        p = y.merge(rs[rs["n"] == 7], on=["geo_id", "harvest"]).merge(nv[nv["nn"] >= 2], on=["geo_id", "harvest"])
        if len(p) >= 30:
            fe = pd.get_dummies(p["geo_id"], drop_first=True, dtype=float)
            for spec, cols in [("rain_only", ["log_rain"]), ("rain_ndvi", ["log_rain", "ndvi"])]:
                X = pd.DataFrame({"const": 1.0, "log_rain": np.log(p["rain"]), "ndvi": p["ndvi"]})[["const"] + cols]
                res = ols(np.log(p["yield"].values), np.hstack([X.values, fe.values]), list(X.columns) + [f"fe_{c}" for c in fe.columns])
                models[f"agri_yield_weather_{spec}"] = res.assign(model=spec, dependent="log(cereal_yield_qx_ha)")
    return out, models


# --------------------------------------------------------------------------
# 7. Banking and property (BAM, BAM/ANCFCC)
# --------------------------------------------------------------------------
def kpi_finance(lake: Lake, cpi_yoy: pd.Series | None, pop: pd.Series | None) -> list[pd.DataFrame]:
    out = []
    f = lake.read("silver/bam_ancfcc/finance/finance_consolidated_candidates.parquet")
    if f is None:
        return out
    b = f[f["geo_type"].isin(["banking_area", "banking_locality"])].copy()
    b = b.assign(geo_level=b["geo_type"], geo_id="BAM-" + b["geo_code"].astype(str), geo_name=b["geography"].str.title(),
                 period=b["period"].str[:7])
    w = b.pivot_table(index=["geo_level", "geo_id", "geo_name", "geo_code", "period"], columns="indicator", values="value", aggfunc="first").reset_index()
    area = w[w["geo_level"] == "banking_area"]
    num = [c for c in ("bank_deposits", "bank_credits", "bank_branches") if c in w]
    reg = area.groupby("period")[num].sum(min_count=4).reset_index()
    cnt = area.groupby("period")["geo_id"].nunique().rename("n").reset_index()
    reg = reg.merge(cnt, on="period")
    reg = reg[reg["n"] == 4].assign(geo_level="region_banking_perimeter", geo_id="TTA-BAM4", geo_name="TTA (4 rayons d'action BAM)", geo_code="")
    w = pd.concat([w, reg.drop(columns="n")], ignore_index=True)
    w["dep_mdh"], w["cred_mdh"] = w["bank_deposits"] / 1000, w["bank_credits"] / 1000
    w["ldr"] = np.where(w["bank_deposits"] > 0, 100 * w["bank_credits"] / w["bank_deposits"], np.nan)
    w["dep_per_branch"] = np.where(w["bank_branches"] > 0, w["dep_mdh"] / w["bank_branches"], np.nan)
    out += [mk(w, "FIN_DEPOSITS", "dep_mdh"), mk(w, "FIN_CREDITS", "cred_mdh"), mk(w, "FIN_LOAN_TO_DEPOSIT", "ldr"),
            mk(w, "FIN_BRANCHES", "bank_branches"), mk(w, "FIN_DEPOSITS_PER_BRANCH", "dep_per_branch")]
    for col, kid in [("national_deposit_share", "FIN_NAT_DEPOSIT_SHARE"), ("national_credit_share", "FIN_NAT_CREDIT_SHARE")]:
        if col in w:
            out.append(mk(w, kid, col))
    for col, kid in [("dep_mdh", "FIN_DEPOSITS_YOY"), ("cred_mdh", "FIN_CREDITS_YOY")]:
        d = with_lag(w[["geo_level", "geo_id", "geo_name", "geo_code", "period", col]].rename(columns={col: "value"}), ["geo_id"], 12, "M")
        d["v"] = pct(d["value"], d["value_lag"])
        out.append(mk(d, kid, "v"))
        if cpi_yoy is not None and col == "dep_mdh":
            a = d[d["geo_code"].isin(BANK_AREA_DEFLATOR)].copy()
            a["infl"] = [cpi_yoy.get((BANK_AREA_DEFLATOR[c], p), np.nan) for c, p in zip(a["geo_code"], a["period"])]
            a["v"] = 100 * ((1 + a["v"] / 100) / (1 + a["infl"] / 100) - 1)
            out.append(mk(a, "FIN_DEPOSITS_REAL_YOY", "v"))
    sh = area.merge(reg[["period", "bank_deposits"]].rename(columns={"bank_deposits": "tot"}), on="period")
    sh["s"] = sh["bank_deposits"] / sh["tot"]
    hh = sh.groupby("period")["s"].agg(lambda x: (x ** 2).sum()).reset_index(name="v")
    hh = hh.assign(geo_level="region_banking_perimeter", geo_id="TTA-BAM4", geo_name="TTA (4 rayons d'action BAM)")
    out.append(mk(hh, "FIN_DEPOSIT_CONCENTRATION_HHI", "v"))
    if pop is not None:
        r = w[(w["geo_id"] == "TTA-BAM4") & w["period"].str.endswith("-12")].copy()
        r["pop"] = [pop.get((REGION_ID, p[:4]), np.nan) for p in r["period"]]
        r["period"] = r["period"].str[:4]
        out.append(mk(r.assign(v=r["dep_mdh"] * 1e6 / r["pop"]), "FIN_DEPOSITS_PER_CAPITA", "v"))
        out.append(mk(r.assign(v=r["bank_branches"] * 1e4 / r["pop"]), "FIN_BRANCH_DENSITY", "v"))
    # property (Tanger city, quarterly q/q changes as published)
    p = f[f["geo_type"] == "city"].copy()
    if len(p):
        p = p.assign(geo_level="city", geo_id="IPAI-" + p["geo_code"].astype(str), geo_name=p["geography"])
        for ind, kid, kid4 in [("property_price_qoq", "IMMO_PRICE_QOQ", "IMMO_PRICE_4Q_COMPOUND"),
                               ("property_transactions_qoq", "IMMO_TRANSACTIONS_QOQ", None)]:
            d = p[p["indicator"] == ind][["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
            out.append(mk(d, kid, "value"))
            if kid4:
                d = d.copy()
                d["f"] = 1 + d["value"] / 100
                for lag in (1, 2, 3):
                    d = with_lag(d.rename(columns={"value": "keep", "f": "value"}), ["geo_id", "category"], lag, "Q") \
                        .rename(columns={"value": "f", "keep": "value", "value_lag": f"f{lag}"})
                d["v"] = 100 * (d["f"] * d["f1"] * d["f2"] * d["f3"] - 1)
                out.append(mk(d, kid4, "v"))
    return out


# --------------------------------------------------------------------------
# 8. Business demography (OMPIC)
# --------------------------------------------------------------------------
def kpi_business(lake: Lake, pop: pd.Series | None) -> list[pd.DataFrame]:
    out = []
    geo = dict(geo_level="region", geo_id=REGION_ID, geo_name=REGION_NAME)
    cat = {"new_businesses_total": "total", "new_legal_entities": "legal_entities", "new_natural_person_businesses": "natural_persons"}
    m = lake.read("silver/ompic/business_registrations/ompic_monthly_derived_candidates.parquet")
    if m is not None:
        m = m.assign(category=m["indicator"].map(cat), **geo)[["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
        m = m[m["value"] >= 0]
        out.append(mk(m, "ENT_CREATIONS_MONTHLY", "value"))
        d = with_lag(m, ["geo_id", "category"], 12, "M")
        out.append(mk(d.assign(v=pct(d["value"], d["value_lag"])), "ENT_CREATIONS_YOY", "v"))
        fm = full_months(m, ["geo_level", "geo_id", "geo_name", "category"])
        fm["ma3"] = fm.groupby("category")["value"].transform(lambda s: s.rolling(3, min_periods=3).mean())
        fm["s12"] = fm.groupby("category")["value"].transform(lambda s: s.rolling(12, min_periods=12).sum())
        out.append(mk(fm, "ENT_CREATIONS_MA3", "ma3"))
        piv = m.pivot_table(index=["geo_level", "geo_id", "geo_name", "period"], columns="category", values="value").reset_index()
        if {"legal_entities", "total"} <= set(piv.columns):
            out.append(mk(piv.assign(v=100 * piv["legal_entities"] / piv["total"]), "ENT_LEGAL_ENTITY_SHARE", "v", category="all"))
        if pop is not None:
            t = fm[fm["category"] == "total"].copy()
            t["pop"] = [pop.get((REGION_ID, p[:4]), np.nan) for p in t["period"]]
            out.append(mk(t.assign(v=t["s12"] * 1e4 / t["pop"]), "ENT_CREATION_RATE_10K", "v"))
    y = lake.read("silver/ompic/business_registrations/ompic_ytd_candidates.parquet")
    if y is not None:
        y = y.assign(category=y["indicator"].map(cat), period=y["period_end"].str[:7], **geo)[["geo_level", "geo_id", "geo_name", "period", "category", "value"]]
        out.append(mk(y, "ENT_CREATIONS_YTD", "value"))
        d = with_lag(y, ["geo_id", "category"], 12, "M")
        out.append(mk(d.assign(v=pct(d["value"], d["value_lag"])), "ENT_CREATIONS_YTD_YOY", "v"))
    return out


# --------------------------------------------------------------------------
# 9. Transport and logistics (airports, Tanger Med)
# --------------------------------------------------------------------------
def kpi_transport(lake: Lake) -> list[pd.DataFrame]:
    out = []
    a = lake.read("silver/airport_workbook/air_traffic/air_traffic_candidates.parquet")
    if a is not None:
        a = a.assign(geo_level="airport", geo_id="APT-" + a["airport_code"], geo_name=a["airport_name"],
                     period=np.where(a["aggregation"] == "ytd", a["period_start"].str[:7] + "/" + a["period_end"].str[:7], a["period_end"].str[:7]))
        k = ["geo_level", "geo_id", "geo_name", "period", "aggregation"]
        for ind, kid in [("air_passengers", "AIR_PASSENGERS"), ("aircraft_movements", "AIR_MOVEMENTS"), ("air_freight", "AIR_FREIGHT"),
                         ("air_passengers_yoy", "AIR_PASSENGERS_YOY")]:
            d = a[a["indicator"] == ind]
            out.append(mk(d.assign(category=d["aggregation"] + ":" + d["category"]), kid, "value"))
        px = a[a["indicator"] == "air_passengers"].pivot_table(index=k, columns="category", values="value").reset_index()
        if {"all", "international"} <= set(px.columns):
            out.append(mk(px.assign(v=100 * px["international"] / px["all"], category=px["aggregation"]), "AIR_INTERNATIONAL_SHARE", "v"))
        mv = a[(a["indicator"] == "aircraft_movements") & (a["category"] == "all")][k + ["value"]].rename(columns={"value": "mov"})
        if "all" in px:
            pm = px.merge(mv, on=k)
            out.append(mk(pm.assign(v=pm["all"] / pm["mov"], category=pm["aggregation"]), "AIR_PAX_PER_MOVEMENT", "v"))
        mk_ = a[a["indicator"] == "international_market_passengers"].pivot_table(index=k, columns="category", values="value").reset_index()
        if {"EUROPE", "international_total"} <= set(mk_.columns):
            out.append(mk(mk_.assign(v=100 * mk_["EUROPE"] / mk_["international_total"], category=mk_["aggregation"]), "AIR_EUROPE_MARKET_SHARE", "v"))
        rt = a[a["indicator"] == "route_passenger_share"].groupby(k)["value"].agg(["sum", "size"]).reset_index()
        if len(rt):
            out.append(mk(rt.assign(category="top" + rt["size"].astype(str) + "_routes"), "AIR_ROUTE_CONCENTRATION", "sum"))
    t = lake.read("silver/tangermed/tangermed_port/tangermed_observations_candidates.parquet")
    if t is not None:
        t = t[t["aggregation"] == "annual"].assign(geo_level=t["geo_type"], geo_id="PORT-" + t["geo_code"], geo_name=t["entity"],
                                                   period=t["year"].astype(str), category=t["indicator"])
        out.append(mk(t, "PORT_ACTIVITY", "value"))
        rows = []
        for (gl, gid, gn, ind), g in t.sort_values("year").groupby(["geo_level", "geo_id", "geo_name", "indicator"]):
            for (y0, v0), (y1, v1) in zip(zip(g["year"], g["value"]), zip(g["year"].iloc[1:], g["value"].iloc[1:])):
                if v0 > 0 and y1 > y0:
                    rows.append((gl, gid, gn, f"{y0}/{y1}", ind, 100 * ((v1 / v0) ** (1 / (y1 - y0)) - 1)))
        if rows:
            out.append(mk(pd.DataFrame(rows, columns=["geo_level", "geo_id", "geo_name", "period", "category", "v"]), "PORT_ACTIVITY_CAGR", "v"))
        pv = t.pivot_table(index=["period"], columns="indicator", values="value").reset_index()
        pc = dict(geo_level="port_complex", geo_id="PORT-TANGER_MED", geo_name="Tanger Med Port Complex")
        if {"container_throughput", "ship_calls"} <= set(pv.columns):
            out.append(mk(pv.assign(v=pv["container_throughput"] / pv["ship_calls"], **pc), "PORT_TEU_PER_CALL", "v"))
        ce = dict(geo_level="corporate_entity", geo_id="PORT-TMPA", geo_name="Tanger Med Port Authority")
        if {"realized_investment", "revenue"} <= set(pv.columns):
            out.append(mk(pv.assign(v=100 * pv["realized_investment"] / pv["revenue"], **ce), "PORT_INVESTMENT_RATE", "v"))
        if {"financial_debt", "revenue"} <= set(pv.columns):
            out.append(mk(pv.assign(v=pv["financial_debt"] / pv["revenue"], **ce), "PORT_DEBT_TO_REVENUE", "v"))
    return out


# --------------------------------------------------------------------------
# 10. Public investment (MEF)
# --------------------------------------------------------------------------
def kpi_investment(lake: Lake, pop: pd.Series | None) -> list[pd.DataFrame]:
    out = []
    i = lake.read("silver/mef/public_investment/investment_projects_candidates.parquet")
    if i is None:
        return out
    geo = dict(geo_level="region", geo_id=REGION_ID, geo_name=REGION_NAME)
    period = str(int(i["budget_vintage"].iloc[0]))
    total = i["total_cost_mdh"].sum()
    one = lambda v, cat="all": pd.DataFrame([{**geo, "period": period, "category": cat, "v": v}])
    out.append(mk(one(total), "INV_PORTFOLIO_COST", "v"))
    sec = i.groupby("sector")["total_cost_mdh"].sum()
    out.append(mk(pd.DataFrame({**geo, "period": period, "category": sec.index, "v": 100 * sec.values / total}), "INV_SECTOR_SHARE", "v"))
    out.append(mk(one(float(((sec / total) ** 2).sum())), "INV_SECTOR_HHI", "v"))
    out.append(mk(one(100 * i["total_cost_mdh"].nlargest(3).sum() / total, "top3_projects"), "INV_PROJECT_CONCENTRATION", "v"))
    for y in (2026, 2027, 2028, 2029):
        c = f"cp_{y}_mdh"
        if c in i and i[c].notna().any():
            out.append(mk(one(i[c].sum(min_count=1), f"cp_{y}:projects_{int(i[c].notna().sum())}"), "INV_PROGRAMMED_CREDITS", "v"))
    ex = i[i["tefc_pct"].notna() & i["tepc_pct"].notna()]
    if len(ex):
        wsum = ex["total_cost_mdh"].sum()
        fin = float((ex["tefc_pct"] * ex["total_cost_mdh"]).sum() / wsum)
        phy = float((ex["tepc_pct"] * ex["total_cost_mdh"]).sum() / wsum)
        tag = f"projects_{len(ex)}"
        out += [mk(one(fin, "financial:" + tag), "INV_EXECUTION_RATE", "v"), mk(one(phy, "physical:" + tag), "INV_EXECUTION_RATE", "v"),
                mk(one(phy - fin, tag), "INV_EXECUTION_GAP", "v")]
    if pop is not None and np.isfinite(pop.get((REGION_ID, period), np.nan)):
        out.append(mk(one(total * 1e6 / pop[(REGION_ID, period)]), "INV_COST_PER_CAPITA", "v"))
    return out


# --------------------------------------------------------------------------
# 11. Night-time lights (activity proxy)
# --------------------------------------------------------------------------
def kpi_nightlights(lake: Lake) -> list[pd.DataFrame]:
    out = []
    n = lake.read("gold/nightlights_analytics/fact_monthly_nightlights.parquet")
    if n is None:
        return out
    n = n.assign(geo_level="province", geo_id=n["territory_id"], geo_name=n["territory_id"].map(TERRITORY_NAME),
                 period=pd.to_datetime(n["period_month"]).dt.strftime("%Y-%m"))
    out.append(mk(n, "ACT_NTL_RADIANCE", "ntl_mean_screened"))
    a = n[n["ntl_mean_screened"].notna()].groupby(["geo_level", "geo_id", "geo_name", "year"]).agg(v=("ntl_mean_screened", "mean"), m=("month", "nunique")).reset_index()
    a = a[a["m"] >= 6].assign(period=lambda x: x["year"].astype(str), value=lambda x: x["v"])
    b = a[a["year"] == 2019][["geo_id", "v"]].rename(columns={"v": "base"})
    a = a.merge(b, on="geo_id", how="left")
    out.append(mk(a.assign(idx=100 * a["v"] / a["base"]), "ACT_NTL_INDEX_2019", "idx"))
    d = with_lag(a, ["geo_id"], 1, "Y")
    out.append(mk(d.assign(g=pct(d["value"], d["value_lag"])), "ACT_NTL_GROWTH", "g"))
    return out


# --------------------------------------------------------------------------
# 12. Tourism (expected Silver schema, not yet delivered)
# --------------------------------------------------------------------------
TOURISM_INPUT = "silver/observatoire_tourisme/tourism/tourism_observations_candidates.parquet"
TOURISM_SCHEMA = ["geo_type", "geo_code", "geography", "indicator", "period", "aggregation", "value", "unit"]


def kpi_tourism(lake: Lake, df: pd.DataFrame | None = None) -> list[pd.DataFrame]:
    """Expected long input: indicator in {nights, arrivals, border_arrivals, occupancy_rate,
    average_stay}; period YYYY-MM; aggregation == 'monthly'; national rows use geo_code 'MAR'."""
    out = []
    t = df if df is not None else (lake.read(TOURISM_INPUT) if (lake.root / TOURISM_INPUT).exists() else None)
    if t is None:
        lake.missing.append(TOURISM_INPUT)
        return out
    t = t[t["aggregation"] == "monthly"].assign(geo_level=t["geo_type"], geo_id="TOU-" + t["geo_code"].astype(str), geo_name=t["geography"])
    base = ["geo_level", "geo_id", "geo_name", "period", "value"]
    for ind, kid in [("nights", "TOU_NIGHTS"), ("arrivals", "TOU_ARRIVALS"), ("border_arrivals", "TOU_BORDER_ARRIVALS"),
                     ("occupancy_rate", "TOU_OCCUPANCY_RATE"), ("average_stay", "TOU_AVERAGE_STAY")]:
        out.append(mk(t[t["indicator"] == ind][base], kid, "value"))
    for ind, kid in [("nights", "TOU_NIGHTS_YOY"), ("border_arrivals", "TOU_BORDER_ARRIVALS_YOY")]:
        d = with_lag(t[t["indicator"] == ind][base], ["geo_id"], 12, "M")
        out.append(mk(d.assign(v=pct(d["value"], d["value_lag"])), kid, "v"))
    n = t[t["indicator"] == "nights"][base].copy()
    n["m"] = n["period"].str[5:7]
    ref = n[n["period"].str[:4] == "2019"][["geo_id", "m", "value"]].rename(columns={"value": "ref"})
    r = n.merge(ref, on=["geo_id", "m"])
    out.append(mk(r.assign(v=100 * r["value"] / r["ref"]), "TOU_RECOVERY_VS_2019", "v"))
    nat = n[n["geo_id"] == "TOU-MAR"][["period", "value"]].rename(columns={"value": "nat"})
    s = n[n["geo_id"] != "TOU-MAR"].merge(nat, on="period")
    out.append(mk(s.assign(v=100 * s["value"] / s["nat"]), "TOU_NIGHTS_NAT_SHARE", "v"))
    n["year"] = n["period"].str[:4]
    rows = []
    for (gl, gid, gn, y), g in n.groupby(["geo_level", "geo_id", "geo_name", "year"]):
        if len(g) == 12 and g["value"].sum() > 0:
            x = np.sort(g["value"].values.astype(float))
            gini = (2 * (np.arange(1, 13) * x).sum() / (12 * x.sum())) - 13 / 12
            rows.append((gl, gid, gn, y, gini))
    if rows:
        out.append(mk(pd.DataFrame(rows, columns=["geo_level", "geo_id", "geo_name", "period", "v"]), "TOU_SEASONALITY_GINI", "v"))
    a = t[t["indicator"] == "arrivals"][["geo_id", "period", "value"]].rename(columns={"value": "arr"})
    d = n.merge(a, on=["geo_id", "period"])
    out.append(mk(d.assign(v=np.where(d["arr"] > 0, d["value"] / d["arr"], np.nan)), "TOU_STAY_DERIVED", "v"))
    return out


# --------------------------------------------------------------------------
# Registry: kpi_id -> (domain, name, unit, frequency, observation_type, input_status, sources)
# --------------------------------------------------------------------------
C, A = "candidate_inputs_pending_homologation", "approved_silver_inputs"
REGISTRY = {
    # macro
    "ECO_GDP_NOMINAL": ("economie", "PIB regional aux prix courants", "MDH", "annual", "official", C, "hcp_regional"),
    "ECO_GDP_REAL_GROWTH": ("economie", "Croissance reelle du PIB regional", "%", "annual", "official", C, "hcp_regional"),
    "ECO_GDP_NOMINAL_GROWTH": ("economie", "Croissance nominale du PIB (meme millesime)", "%", "annual", "derived", C, "hcp_regional"),
    "ECO_GROWTH_GAP_NAT": ("economie", "Ecart de croissance reelle region - Maroc", "pp", "annual", "derived", C, "hcp_regional;hcp_bds_national_gdp"),
    "ECO_GDP_NAT_SHARE": ("economie", "Part de la region dans le PIB national", "%", "annual", "official", C, "hcp_regional"),
    "ECO_GDP_PER_CAPITA": ("economie", "PIB par habitant", "DH/hab", "annual", "official", C, "hcp_regional"),
    "ECO_GDP_PC_REL": ("economie", "PIB par habitant relatif (Maroc = 100)", "indice", "annual", "derived", C, "hcp_regional"),
    "ECO_SECTOR_SHARE_GDP": ("economie", "Structure sectorielle du PIB", "%", "annual", "derived", C, "hcp_regional"),
    "ECO_LOCATION_QUOTIENT": ("economie", "Quotient de localisation sectoriel", "ratio", "annual", "derived", C, "hcp_regional"),
    "ECO_SECTOR_HHI": ("economie", "Concentration sectorielle (Herfindahl)", "0-1", "annual", "derived", C, "hcp_regional"),
    "ECO_KRUGMAN_INDEX": ("economie", "Indice de specialisation de Krugman", "0-2", "annual", "derived", C, "hcp_regional"),
    "ECO_SHIFT_SHARE": ("economie", "Decomposition shift-share de la valeur ajoutee", "MDH", "annual", "derived", C, "hcp_regional"),
    "ECO_SIGMA_CONVERGENCE": ("economie", "Sigma-convergence du PIB/hab entre regions", "CV", "annual", "derived", C, "hcp_regional"),
    "ECO_ACCOUNTING_GAP": ("economie", "Ecart comptable PIB - (VA + impots nets)", "MDH", "annual", "quality_check", C, "hcp_regional"),
    "ECO_VINTAGE_REVISION": ("economie", "Revision entre millesimes", "%", "annual", "quality_check", C, "hcp_regional"),
    "ECO_NAT_GDP_GROWTH_YOY": ("economie", "Croissance du PIB national en volume (glissement annuel)", "%", "quarterly", "derived", A, "hcp_bds_national_gdp"),
    "ECO_NAT_GDP_GROWTH_QOQ": ("economie", "Croissance du PIB national en volume (t/t-1, CVS)", "%", "quarterly", "derived", A, "hcp_bds_national_gdp"),
    "ECO_NAT_DEMAND_SHARE": ("consommation", "Poids des composantes de la demande dans le PIB national", "%", "quarterly", "derived", A, "hcp_bds_national_gdp"),
    # consumption
    "ECO_HH_CONSUMPTION": ("consommation", "Depenses de consommation finale des menages (DCFM)", "MDH", "annual", "official", C, "hcp_regional"),
    "ECO_CONS_PER_CAPITA": ("consommation", "DCFM par habitant", "DH/hab", "annual", "official", C, "hcp_regional"),
    "ECO_CONS_PC_REL": ("consommation", "DCFM par habitant relative (Maroc = 100)", "indice", "annual", "derived", C, "hcp_regional"),
    "ECO_CONS_TO_GDP": ("consommation", "Ratio DCFM / PIB (propension moyenne apparente)", "%", "annual", "derived", C, "hcp_regional"),
    # prices
    "PRX_CPI_INDEX": ("prix", "Indice des prix a la consommation (base 2017)", "indice", "monthly", "official", A, "ipc"),
    "PRX_INFLATION_YOY": ("prix", "Inflation en glissement annuel (general et 12 divisions)", "%", "monthly", "derived", A, "ipc"),
    "PRX_INFLATION_MOM": ("prix", "Variation mensuelle de l'IPC", "%", "monthly", "derived", A, "ipc"),
    "PRX_INFLATION_AVG12": ("prix", "Inflation en moyenne annuelle glissante", "%", "monthly", "derived", A, "ipc"),
    "PRX_INFLATION_GAP_NAT": ("prix", "Ecart d'inflation ville - Maroc", "pp", "monthly", "derived", A, "ipc"),
    "PRX_CORE_MEDIAN_PROXY": ("prix", "Inflation mediane des divisions (proxy sous-jacent)", "%", "monthly", "estimate", A, "ipc"),
    "PRX_INFLATION_VOL12": ("prix", "Volatilite de l'inflation mensuelle (12 mois)", "pp", "monthly", "derived", A, "ipc"),
    "PRX_FOOD_RELATIVE_PRICE": ("prix", "Prix relatif de l'alimentation", "indice", "monthly", "derived", A, "ipc"),
    "PRX_CITY_DISPERSION": ("prix", "Dispersion de l'inflation entre les 3 villes", "pp", "monthly", "derived", A, "ipc"),
    # demography
    "DEM_POPULATION": ("population", "Population projetee", "habitants", "annual", "official_projection", A, "hcp_bds_population_projection"),
    "DEM_URBANISATION_RATE": ("population", "Taux d'urbanisation", "%", "annual", "derived", A, "hcp_bds_population_projection"),
    "DEM_POP_GROWTH": ("population", "Croissance demographique annuelle", "%", "annual", "derived", A, "hcp_bds_population_projection"),
    "DEM_POP_CAGR_5Y": ("population", "Taux d'accroissement annuel moyen sur 5 ans", "%", "annual", "derived", A, "hcp_bds_population_projection"),
    "DEM_SHARE_OF_REGION": ("population", "Poids demographique dans la region", "%", "annual", "derived", A, "hcp_bds_population_projection"),
    "DEM_SHARE_OF_NATION": ("population", "Poids demographique de la region dans le Maroc", "%", "annual", "derived", A, "hcp_bds_population_projection"),
    # labour
    "EMP_UNEMPLOYMENT_RATE": ("emploi", "Taux de chomage (ENE)", "%", "annual", "official", A, "hcp_bds_ene_unemployment"),
    "EMP_ACTIVITY_RATE": ("emploi", "Taux d'activite (ENE)", "%", "annual", "official", A, "hcp_bds_ene_activity"),
    "EMP_EMPLOYMENT_RATE": ("emploi", "Taux d'emploi (ENE)", "%", "annual", "official", A, "hcp_bds_ene_employment"),
    "EMP_UNEMP_GAP_MEDIAN": ("emploi", "Ecart de chomage a la mediane des provinces du Maroc", "pp", "annual", "derived", A, "hcp_bds_ene_unemployment"),
    "EMP_UNEMP_CHANGE_PP": ("emploi", "Variation annuelle du taux de chomage", "pp", "annual", "derived", A, "hcp_bds_ene_unemployment"),
    "EMP_URBAN_RURAL_GAP": ("emploi", "Ecart de chomage urbain - rural", "pp", "annual", "derived", A, "hcp_bds_ene_unemployment"),
    "EMP_RATE_COHERENCE_GAP": ("emploi", "Controle de coherence emploi = activite x (1 - chomage)", "pp", "annual", "quality_check", A, "hcp_bds_ene_*"),
    "EMP_UNEMP_TTA_PROXY": ("emploi", "Taux de chomage regional reconstitue (proxy)", "%", "annual", "estimate", A, "hcp_bds_ene_*;hcp_bds_population_projection"),
    # agriculture
    "AGR_CEREAL_AREA": ("agriculture", "Superficie cerealiere", "1000 ha", "campaign", "official", A, "hcp_bds_cereal_area"),
    "AGR_CEREAL_PRODUCTION": ("agriculture", "Production cerealiere", "1000 qx", "campaign", "official", A, "hcp_bds_cereal_production"),
    "AGR_CEREAL_YIELD": ("agriculture", "Rendement cerealier", "qx/ha", "campaign", "derived", A, "hcp_bds_cereal_area;hcp_bds_cereal_production"),
    "AGR_YIELD_GAP_5Y": ("agriculture", "Ecart du rendement a la moyenne des 5 campagnes precedentes", "%", "campaign", "derived", A, "hcp_bds_cereal_*"),
    "AGR_PRODUCTION_GROWTH": ("agriculture", "Variation de la production cerealiere", "%", "campaign", "derived", A, "hcp_bds_cereal_production"),
    "AGR_SHARE_OF_REGION": ("agriculture", "Part de la province dans la production regionale", "%", "campaign", "derived", A, "hcp_bds_cereal_production"),
    "AGR_SHARE_OF_NATION": ("agriculture", "Part de la region dans la production nationale", "%", "campaign", "derived", A, "hcp_bds_cereal_production"),
    "AGR_CEREAL_MIX_HHI": ("agriculture", "Concentration de l'assolement cerealier", "0-1", "campaign", "derived", A, "hcp_bds_cereal_area"),
    "AGR_YIELD_INSTABILITY": ("agriculture", "Instabilite du rendement (CV et Cuddy-Della Valle)", "%", "window", "derived", A, "hcp_bds_cereal_*"),
    "AGR_NDVI": ("agriculture", "NDVI moyen (pixels valides)", "indice", "monthly", "derived", C, "modis"),
    "AGR_NDVI_ANOMALY_Z": ("agriculture", "Anomalie standardisee du NDVI", "z-score", "monthly", "derived", C, "modis"),
    "AGR_VCI": ("agriculture", "Vegetation Condition Index", "0-100", "monthly", "derived", C, "modis"),
    # climate / water
    "CLI_RAINFALL_MM": ("climat_eau", "Pluviometrie mensuelle", "mm", "monthly", "derived", A, "fact_monthly_rainfall"),
    "CLI_RAIN_ANOMALY_PCT": ("climat_eau", "Ecart de pluie a la normale 1991-2020", "%", "monthly", "derived", A, "fact_monthly_rainfall;dim_climate_normals_1991_2020"),
    "CLI_SPI_3": ("climat_eau", "Indice standardise de precipitation 3 mois", "z-score", "monthly", "derived", A, "fact_monthly_rainfall"),
    "CLI_SPI_12": ("climat_eau", "Indice standardise de precipitation 12 mois", "z-score", "monthly", "derived", A, "fact_monthly_rainfall"),
    "CLI_SEASON_RAIN_CUM_PCT": ("climat_eau", "Cumul pluviometrique de campagne vs normale", "%", "monthly", "derived", A, "fact_monthly_rainfall;dim_climate_normals_1991_2020"),
    "CLI_TEMP_ANOMALY_C": ("climat_eau", "Anomalie de temperature moyenne (ref. 2001-2020)", "degC", "monthly", "derived", C, "era5"),
    "CLI_SOIL_MOISTURE_Z": ("climat_eau", "Anomalie standardisee d'humidite du sol 7-28 cm", "z-score", "monthly", "derived", C, "era5"),
    "EAU_RESERVOIR_STOCK": ("climat_eau", "Reserve des barrages du bassin", "Mm3", "daily", "official_ocr", C, "loukkos_water"),
    "EAU_FILL_RATE": ("climat_eau", "Taux de remplissage des barrages", "%", "daily", "derived", C, "loukkos_water"),
    "EAU_FILL_YOY_PP": ("climat_eau", "Ecart du taux de remplissage a la meme date N-1", "pp", "daily", "derived", C, "loukkos_water"),
    "EAU_STOCK_DAILY_CHANGE": ("climat_eau", "Variation journaliere moyenne de la reserve", "Mm3/jour", "daily", "derived", C, "loukkos_water"),
    # finance
    "FIN_DEPOSITS": ("finance", "Encours des depots bancaires", "MDH", "monthly", "official", C, "bam_banking"),
    "FIN_CREDITS": ("finance", "Encours des credits bancaires", "MDH", "monthly", "official", C, "bam_banking"),
    "FIN_DEPOSITS_YOY": ("finance", "Croissance annuelle des depots", "%", "monthly", "derived", C, "bam_banking"),
    "FIN_CREDITS_YOY": ("finance", "Croissance annuelle des credits", "%", "monthly", "derived", C, "bam_banking"),
    "FIN_DEPOSITS_REAL_YOY": ("finance", "Croissance reelle des depots (deflatee par l'IPC)", "%", "monthly", "derived", C, "bam_banking;ipc"),
    "FIN_LOAN_TO_DEPOSIT": ("finance", "Ratio credits / depots", "%", "monthly", "derived", C, "bam_banking"),
    "FIN_BRANCHES": ("finance", "Nombre de guichets bancaires", "nombre", "monthly", "official", C, "bam_banking"),
    "FIN_DEPOSITS_PER_BRANCH": ("finance", "Depots par guichet", "MDH/guichet", "monthly", "derived", C, "bam_banking"),
    "FIN_NAT_DEPOSIT_SHARE": ("finance", "Part nationale des depots", "%", "monthly", "official", C, "bam_banking"),
    "FIN_NAT_CREDIT_SHARE": ("finance", "Part nationale des credits", "%", "monthly", "official", C, "bam_banking"),
    "FIN_DEPOSIT_CONCENTRATION_HHI": ("finance", "Concentration spatiale des depots (Herfindahl)", "0-1", "monthly", "derived", C, "bam_banking"),
    "FIN_DEPOSITS_PER_CAPITA": ("finance", "Depots par habitant (perimetre bancaire TTA)", "DH/hab", "annual", "estimate", C, "bam_banking;hcp_bds_population_projection"),
    "FIN_BRANCH_DENSITY": ("finance", "Densite bancaire (guichets pour 10 000 hab.)", "pour 10 000", "annual", "estimate", C, "bam_banking;hcp_bds_population_projection"),
    "IMMO_PRICE_QOQ": ("immobilier", "Variation trimestrielle des prix immobiliers (IPAI)", "%", "quarterly", "official", C, "ipai_property"),
    "IMMO_PRICE_4Q_COMPOUND": ("immobilier", "Variation des prix composee sur 4 trimestres", "%", "quarterly", "derived", C, "ipai_property"),
    "IMMO_TRANSACTIONS_QOQ": ("immobilier", "Variation trimestrielle des transactions", "%", "quarterly", "official", C, "ipai_property"),
    # business
    "ENT_CREATIONS_MONTHLY": ("entreprises", "Creations d'entreprises mensuelles", "nombre", "monthly", "derived", C, "ompic_monthly"),
    "ENT_CREATIONS_YOY": ("entreprises", "Glissement annuel des creations mensuelles", "%", "monthly", "derived", C, "ompic_monthly"),
    "ENT_CREATIONS_MA3": ("entreprises", "Creations, moyenne mobile 3 mois", "nombre", "monthly", "derived", C, "ompic_monthly"),
    "ENT_LEGAL_ENTITY_SHARE": ("entreprises", "Part des personnes morales dans les creations", "%", "monthly", "derived", C, "ompic_monthly"),
    "ENT_CREATION_RATE_10K": ("entreprises", "Creations sur 12 mois pour 10 000 habitants", "pour 10 000", "monthly", "estimate", C, "ompic_monthly;hcp_bds_population_projection"),
    "ENT_CREATIONS_YTD": ("entreprises", "Creations cumulees depuis janvier", "nombre", "ytd", "official", C, "ompic_ytd"),
    "ENT_CREATIONS_YTD_YOY": ("entreprises", "Variation du cumul annuel vs meme mois N-1", "%", "ytd", "derived", C, "ompic_ytd"),
    # transport
    "AIR_PASSENGERS": ("transport_logistique", "Passagers aeriens", "nombre", "monthly/ytd", "official", C, "air_traffic"),
    "AIR_PASSENGERS_YOY": ("transport_logistique", "Variation annuelle des passagers (publiee)", "%", "monthly/ytd", "official", C, "air_traffic"),
    "AIR_MOVEMENTS": ("transport_logistique", "Mouvements d'avions", "nombre", "monthly/ytd", "official", C, "air_traffic"),
    "AIR_FREIGHT": ("transport_logistique", "Fret aerien", "tonnes", "monthly/ytd", "official", C, "air_traffic"),
    "AIR_INTERNATIONAL_SHARE": ("transport_logistique", "Part du trafic international", "%", "monthly/ytd", "derived", C, "air_traffic"),
    "AIR_PAX_PER_MOVEMENT": ("transport_logistique", "Emport moyen (passagers par mouvement)", "pax/mvt", "monthly/ytd", "derived", C, "air_traffic"),
    "AIR_EUROPE_MARKET_SHARE": ("transport_logistique", "Part de l'Europe dans l'international", "%", "monthly/ytd", "derived", C, "air_traffic"),
    "AIR_ROUTE_CONCENTRATION": ("transport_logistique", "Concentration des routes (part des premieres lignes)", "%", "monthly", "derived", C, "air_traffic"),
    "PORT_ACTIVITY": ("transport_logistique", "Activite du complexe Tanger Med (par indicateur)", "unite native", "annual", "official", C, "tangermed_port"),
    "PORT_ACTIVITY_CAGR": ("transport_logistique", "Croissance annuelle moyenne de l'activite portuaire", "%", "window", "derived", C, "tangermed_port"),
    "PORT_TEU_PER_CALL": ("transport_logistique", "EVP par escale", "EVP/escale", "annual", "derived", C, "tangermed_port"),
    "PORT_INVESTMENT_RATE": ("transport_logistique", "Taux d'investissement de TMPA (investissement / CA)", "%", "annual", "derived", C, "tangermed_port"),
    "PORT_DEBT_TO_REVENUE": ("transport_logistique", "Dette financiere / chiffre d'affaires (TMPA)", "ratio", "annual", "derived", C, "tangermed_port"),
    # investment
    "INV_PORTFOLIO_COST": ("investissement_public", "Cout total du portefeuille de projets recenses", "MDH", "budget_vintage", "derived", C, "public_investment"),
    "INV_SECTOR_SHARE": ("investissement_public", "Repartition sectorielle du portefeuille", "%", "budget_vintage", "derived", C, "public_investment"),
    "INV_SECTOR_HHI": ("investissement_public", "Concentration sectorielle du portefeuille", "0-1", "budget_vintage", "derived", C, "public_investment"),
    "INV_PROJECT_CONCENTRATION": ("investissement_public", "Poids des 3 plus grands projets", "%", "budget_vintage", "derived", C, "public_investment"),
    "INV_PROGRAMMED_CREDITS": ("investissement_public", "Credits de paiement programmes", "MDH", "budget_vintage", "derived", C, "public_investment"),
    "INV_EXECUTION_RATE": ("investissement_public", "Taux d'execution moyen pondere par le cout", "%", "budget_vintage", "derived", C, "public_investment"),
    "INV_EXECUTION_GAP": ("investissement_public", "Ecart execution physique - financiere", "pp", "budget_vintage", "derived", C, "public_investment"),
    "INV_COST_PER_CAPITA": ("investissement_public", "Cout du portefeuille par habitant", "DH/hab", "budget_vintage", "estimate", C, "public_investment;hcp_bds_population_projection"),
    # activity proxy
    "ACT_NTL_RADIANCE": ("activite_industrie", "Radiance nocturne moyenne (mois qualifies)", "nW/cm2/sr", "monthly", "derived", A, "fact_monthly_nightlights"),
    "ACT_NTL_INDEX_2019": ("activite_industrie", "Indice de luminosite nocturne (2019 = 100)", "indice", "annual", "derived", A, "fact_monthly_nightlights"),
    "ACT_NTL_GROWTH": ("activite_industrie", "Croissance annuelle de la luminosite nocturne", "%", "annual", "derived", A, "fact_monthly_nightlights"),
    # tourism (inputs not delivered yet)
    "TOU_NIGHTS": ("tourisme", "Nuitees dans les EHTC", "nombre", "monthly", "official", "awaiting_silver_input", "tourism_observations"),
    "TOU_ARRIVALS": ("tourisme", "Arrivees dans les EHTC", "nombre", "monthly", "official", "awaiting_silver_input", "tourism_observations"),
    "TOU_BORDER_ARRIVALS": ("tourisme", "Arrivees aux postes frontieres", "nombre", "monthly", "official", "awaiting_silver_input", "tourism_observations"),
    "TOU_OCCUPANCY_RATE": ("tourisme", "Taux d'occupation des chambres", "%", "monthly", "official", "awaiting_silver_input", "tourism_observations"),
    "TOU_AVERAGE_STAY": ("tourisme", "Duree moyenne de sejour publiee", "nuits", "monthly", "official", "awaiting_silver_input", "tourism_observations"),
    "TOU_NIGHTS_YOY": ("tourisme", "Glissement annuel des nuitees", "%", "monthly", "derived", "awaiting_silver_input", "tourism_observations"),
    "TOU_BORDER_ARRIVALS_YOY": ("tourisme", "Glissement annuel des arrivees aux frontieres", "%", "monthly", "derived", "awaiting_silver_input", "tourism_observations"),
    "TOU_RECOVERY_VS_2019": ("tourisme", "Indice de recuperation vs meme mois 2019", "indice", "monthly", "derived", "awaiting_silver_input", "tourism_observations"),
    "TOU_NIGHTS_NAT_SHARE": ("tourisme", "Part de la destination dans les nuitees nationales", "%", "monthly", "derived", "awaiting_silver_input", "tourism_observations"),
    "TOU_SEASONALITY_GINI": ("tourisme", "Saisonnalite des nuitees (Gini mensuel)", "0-1", "annual", "derived", "awaiting_silver_input", "tourism_observations"),
    "TOU_STAY_DERIVED": ("tourisme", "Duree de sejour derivee (nuitees / arrivees)", "nuits", "monthly", "derived", "awaiting_silver_input", "tourism_observations"),
}
REG_COLS = ["domain", "kpi_name", "unit", "frequency", "observation_type", "input_status", "sources"]


def build(lakehouse: Path) -> tuple[pd.DataFrame, dict, Lake]:
    lake = Lake(lakehouse)
    frames: list[pd.DataFrame] = []
    macro, _ = kpi_macro(lake)
    prices, pctx = kpi_prices(lake)
    demo, dctx = kpi_demography(lake)
    clim, cctx = kpi_climate(lake)
    agri, models = kpi_agriculture(lake, cctx)
    pop = dctx.get("pop")
    frames += macro + prices + demo + clim + agri
    frames += kpi_labour(lake, pop)
    frames += kpi_finance(lake, pctx.get("cpi_yoy"), pop)
    frames += kpi_business(lake, pop)
    frames += kpi_transport(lake)
    frames += kpi_investment(lake, pop)
    frames += kpi_nightlights(lake)
    frames += kpi_tourism(lake)
    obs = pd.concat([f for f in frames if len(f)], ignore_index=True)
    unknown = sorted(set(obs["kpi_id"]) - set(REGISTRY))
    if unknown:
        raise ValueError(f"KPI ids missing from REGISTRY: {unknown}")
    reg = pd.DataFrame.from_dict(REGISTRY, orient="index", columns=REG_COLS).rename_axis("kpi_id").reset_index()
    obs = obs.merge(reg, on="kpi_id", how="left")
    obs["method_version"] = METHOD_VERSION
    key = ["kpi_id", "geo_id", "period", "category", "vintage"]
    dup = obs.duplicated(key, keep=False)
    if dup.any():
        raise ValueError(f"Duplicate business keys:\n{obs.loc[dup, key].head(20)}")
    cols = ["kpi_id", "domain", "kpi_name", "geo_level", "geo_id", "geo_name", "period", "frequency", "category",
            "value", "unit", "observation_type", "vintage", "input_status", "sources", "method_version"]
    obs = obs[cols].sort_values(key, na_position="last").reset_index(drop=True)
    return obs, models, lake


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--lakehouse", type=Path, default=REPO_ROOT / "data" / "lakehouse")
    ap.add_argument("--out", type=Path, default=HERE / "output")
    args = ap.parse_args(argv)
    obs, models, lake = build(args.lakehouse)
    args.out.mkdir(parents=True, exist_ok=True)
    obs.to_parquet(args.out / "gold_kpi_observations_candidates.parquet", index=False)
    reg = pd.DataFrame.from_dict(REGISTRY, orient="index", columns=REG_COLS).rename_axis("kpi_id").reset_index()
    cov = obs.groupby("kpi_id").agg(rows=("value", "size"), geographies=("geo_id", "nunique"),
                                    period_min=("period", "min"), period_max=("period", "max")).reset_index()
    reg = reg.merge(cov, on="kpi_id", how="left")
    reg["rows"] = reg["rows"].fillna(0).astype(int)
    reg["status"] = np.where(reg["rows"] > 0, "computed", "not_computed_input_missing")
    reg.to_csv(args.out / "kpi_registry.csv", index=False, encoding="utf-8")
    if models:
        pd.concat(models.values(), ignore_index=True).to_csv(args.out / "model_agri_yield_weather.csv", index=False, encoding="utf-8")
    manifest = {"method_version": METHOD_VERSION, "status": "research_candidate", "publication_allowed": False,
                "rows": int(len(obs)), "kpis_defined": len(REGISTRY), "kpis_computed": int((reg["rows"] > 0).sum()),
                "inputs_sha256": lake.used, "inputs_missing": sorted(set(lake.missing))}
    (args.out / "run_manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"{len(obs)} observations | {manifest['kpis_computed']}/{len(REGISTRY)} KPIs computed | missing inputs: {manifest['inputs_missing']}")
    print(reg.groupby(["domain", "status"]).size().to_string())
    return 0


if __name__ == "__main__":
    sys.exit(main())
