"""Drinking water needs of the region up to 2030, as scenarios.

    python data-acquisition/research/shared/water_needs/build_water_needs.py

Observed: volumes of ONEE (2016, 2017, 2020, 2021) and population of the 2014 and 2024 censuses.
Writes data/lakehouse/gold/water_needs/. Method and limits: README.md.
"""
from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re
import shutil
import sys
import warnings

import duckdb
import numpy as np
import openpyxl
import pandas as pd
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "water_agriculture"))
from build_gold import CENSUS_ALIASES, TANGER, TANGER_DISTRICTS, norm  # noqa: E402
from common import GEO_DIR, GOLD, LAKE, REGION, sha256  # noqa: E402

METHOD_VERSION = "water_needs_v0.1.0"
RUN_ID = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
OUT = GOLD.with_name("water_needs")
HCP = LAKE / "silver/hcp"
INPUTS = {
    "hcp_maroc_regions_2018": HCP / "maroc_regions_2018.xlsx",
    "hcp_annuaire_maroc_2022": HCP / "annuaire_maroc_2022_pdf.pdf",
    "hcp_rgph_2014": HCP / "rgph2014_population_legale_communes.xlsx",
    "hcp_rgph_2024": HCP / "rgph2024_population_legale.xlsx",
    "hcp_bds_i2782": LAKE / "candidates/bds_hcp_api-62f81d0a1a864ff0/hcp_bds_population_projection.parquet",
    "water_agriculture_fact_kpi": GOLD / "fact_kpi.parquet",
}
PROVINCES = {"ma:01.051": "Al Hoceima", "ma:01.151": "Chefchaouen", "ma:01.227": "Fahs-Anjra", "ma:01.331": "Larache", "ma:01.405": "Ouezzane",
             "ma:01.511": "Tanger-Assilah", "ma:01.571": "Tétouan", "ma:01.573": "M’Diq-Fnideq"}
# The water of both prefectures is sold to one distributor and booked under M'Diq-Fnideq, so their use cannot be told apart.
ZONES = {**{g: (g, n) for g, n in PROVINCES.items()}, "ma:01.571": ("zone:tetouan-mdiq", "Tétouan et M’Diq-Fnideq"), "ma:01.573": ("zone:tetouan-mdiq", "Tétouan et M’Diq-Fnideq"),
         REGION: (REGION, "Tanger–Tétouan–Al Hoceïma")}
# Codes of BDS indicator I2782. Each one is checked against the 2014 census of its province before use.
PROJECTION_IDS = dict(zip(["ma:01.051", "ma:01.151", "ma:01.227", "ma:01.331", "ma:01.405", "ma:01.511", "ma:01.571", "ma:01.573"], map(str, range(5405, 5413))))
CENSUS_2014, CENSUS_2024 = 2014 + 8 / 12, 2024 + 8 / 12   # 1 September
BASE_YEAR, LAST_YEAR = 2021, 2030
TARGET_EFFICIENCY = 0.90                                  # hypothesis of the scenario with fewer losses
SCENARIOS = {
    "trend": ("Tendance", "La population augmente chaque année du même nombre d’habitants qu’entre 2014 et 2024. Chaque habitant utilise autant d’eau qu’en 2021."),
    "hcp_growth": ("Croissance prévue par le HCP", "La population part du recensement 2024 et suit la croissance prévue par le HCP. Chaque habitant utilise autant d’eau qu’en 2021."),
    "rising_use": ("Usage en hausse", "Même population que la tendance. L’eau livrée par habitant continue d’augmenter au rythme régional de 2016–2021."),
    "fewer_losses": ("Moins de pertes", "Même besoin que la tendance, mais la part de l’eau produite qui est livrée monte peu à peu à 90 % en 2030. C’est une hypothèse, pas un objectif officiel."),
}
KEYS = {"fact_water_volume": ["zone_id", "year"], "fact_population": ["geo_id", "year", "variant"], "fact_water_need": ["zone_id", "year", "scenario"], "fact_commune": ["geo_id"]}


def volumes_2021() -> pd.DataFrame:
    """Table 5-20 of the 2022 yearbook, read from the PDF. Each province must add up to the published regional total."""
    doc = pymupdf.open(INPUTS["hcp_annuaire_maroc_2022"])
    page = next(p.get_text() for p in doc if "20 Activité de l" in p.get_text() and "Année 2021" in p.get_text())
    return parse_yearbook(page)


def parse_yearbook(page: str) -> pd.DataFrame:
    names = {norm(n): g for g, n in PROVINCES.items()} | {norm("Tanger - Tétouan - Al Hoceima"): REGION}
    rows, current = {}, None
    for line in page[page.index("Année 2021"):].splitlines():
        if norm(line) in ("loriental", "oriental"):
            break
        if norm(line) in names:
            current = rows.setdefault(names[norm(line)], [])
        elif current is not None and len(current) < 4 and (m := re.match(r"\s*(-|\d[\d   ]*)", line)):
            current.append(0 if m[1] == "-" else int(re.sub(r"\D", "", m[1])))
    d = pd.DataFrame.from_dict(rows, orient="index", columns=["subscribers", "sales", "utilities", "production"])
    parts = d.drop(REGION).sum()
    if len(d) != 9 or ((parts - d.loc[REGION]).abs() > 2).any():
        raise ValueError(f"2021 yearbook: provinces do not add up to the region\n{d}")
    return d


def observed_volumes() -> pd.DataFrame:
    """Water produced and delivered in m3. Delivered = sold by ONEE to its customers and to the distributors."""
    rows = []
    for geo_id, r in volumes_2021().iterrows():
        rows.append((geo_id, 2021, r["production"] * 1e3, (r["sales"] + r["utilities"]) * 1e3, "hcp_annuaire_maroc_2022"))
    k = duckdb.sql(f"""SELECT geo_id, kpi_id, value FROM '{INPUTS["water_agriculture_fact_kpi"].as_posix()}'
                       WHERE kpi_id IN ('EAU_ONEE_PRODUCTION_M3', 'EAU_ONEE_SALES_SUBSCRIBERS_M3', 'EAU_ONEE_SALES_UTILITIES_M3')""").df().pivot(index="geo_id", columns="kpi_id", values="value").fillna(0)
    for geo_id, r in k.iterrows():
        rows.append((geo_id, 2020, r["EAU_ONEE_PRODUCTION_M3"], r["EAU_ONEE_SALES_SUBSCRIBERS_M3"] + r["EAU_ONEE_SALES_UTILITIES_M3"], "hcp_annuaire_regions_2021"))
    sheet = openpyxl.load_workbook(INPUTS["hcp_maroc_regions_2018"], read_only=True, data_only=True)["p19--26écoR1"]
    lines = [[x for x in r if x is not None and str(x).strip()] for r in sheet.iter_rows(values_only=True)]
    i = next(i for i, r in enumerate(lines) if r and "ventes (en 1000 m3)" in " ".join(map(str, r)).lower())
    if [int(x) for x in next(r for r in lines[i:] if len(r) == 8)] != [2017, 2016] * 4:
        raise ValueError("maroc_regions_2018.xlsx: unexpected years")
    v = [x for x in next(r for r in lines[i:] if str(r[:1]).find("Activité de l") >= 0) if isinstance(x, (int, float))]
    for j, year in enumerate((2017, 2016)):
        rows.append((REGION, year, v[6 + j] * 1e3, (v[2 + j] + v[4 + j]) * 1e3, "hcp_maroc_regions_2018"))
    d = pd.DataFrame(rows, columns=["geo_id", "year", "produced_m3", "delivered_m3", "source_id"])
    d["zone_id"] = d["geo_id"].map(lambda g: ZONES[g][0])
    return d.groupby(["zone_id", "year", "source_id"], as_index=False)[["produced_m3", "delivered_m3"]].sum()


def census() -> pd.DataFrame:
    """Population of the 2014 and 2024 censuses for the region, its provinces and communes."""
    areas = pd.read_parquet(GEO_DIR / "admin_areas.parquet")
    communes = areas[areas["geo_type"] == "commune"]
    known = {}
    for geo_id, code, name in zip(communes["geo_id"], communes["official_code"], communes["name"]):
        known[code[:6], norm(name)] = geo_id
        if (code[:6], norm(name)) in CENSUS_ALIASES:
            known[code[:6], CENSUS_ALIASES[code[:6], norm(name)]] = geo_id
    rows = []
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        old = pd.read_excel(INPUTS["hcp_rgph_2014"], header=None, dtype=str)
        new = pd.read_excel(INPUTS["hcp_rgph_2024"], header=None, dtype=str)
    for code, name, people in zip(old[0].fillna(""), old[1], old[3]):
        parts = code.strip(".").split(".")
        if not code.startswith("01."):
            continue
        if len(parts) <= 2:
            rows.append(("ma:" + code.strip("."), 2014, int(people)))
        elif code in TANGER_DISTRICTS:
            rows.append((TANGER, 2014, int(people)))
        elif len(parts) == 4 and (geo_id := known.get((code[:6], norm(name)))):
            rows.append((geo_id, 2014, int(people)))
    seen = set()
    for name, people, code in zip(new[0].fillna(""), new[3], new[6].fillna("")):
        if "milieu" in name or not re.match(r"1($|051|151|227|331|405|511|571|573)", code):
            continue
        if code == "1":
            geo_id = REGION
        elif len(code) == 4:
            geo_id = f"ma:01.{code[1:]}"
        elif m := re.match(r"Commune d(?:e |')(.*)", name):
            geo_id = known.get((f"01.{code[1:4]}", norm(m[1])))
        else:
            continue                                       # district of Tangier, circle or urban centre: inside a commune
        if geo_id is None:
            raise ValueError(f"2024 census: {name} ({code}) has no commune")
        if geo_id not in seen:                             # the region and provinces are listed twice
            seen.add(geo_id)
            rows.append((geo_id, 2024, int(people)))
    d = pd.DataFrame(rows, columns=["geo_id", "census", "people"]).groupby(["geo_id", "census"])["people"].sum().unstack()
    lost = set(communes["geo_id"]) ^ {g for g in d.dropna().index if g.count(".") > 1}
    if lost:
        raise ValueError(f"Communes without both censuses: {sorted(lost)}")
    for year in (2014, 2024):
        total = d.loc[REGION, year]
        if d.loc[list(PROVINCES), year].sum() != total or d.loc[communes["geo_id"], year].sum() != total:
            raise ValueError(f"{year} census: communes or provinces do not add up to the region")
    return d.astype("int64")


def people_at(c: pd.DataFrame, when: float) -> pd.Series:
    """Same number of inhabitants added (or lost) every year as between the two censuses."""
    return (c[2014] + (c[2024] - c[2014]) * (when - CENSUS_2014) / (CENSUS_2024 - CENSUS_2014)).clip(lower=0)


def hcp_projection(c: pd.DataFrame) -> pd.DataFrame:
    """Published HCP projection of each province, made before the 2024 census."""
    p = pd.read_parquet(INPUTS["hcp_bds_i2782"])
    p = p[p["residence_id"] == "5402"].assign(year=lambda d: d["year"].astype(int)).pivot(index="territory_id", columns="year", values="value")
    p = p.loc[list(PROJECTION_IDS.values())].set_axis(list(PROJECTION_IDS), axis=0).astype(float)
    if ((p[2014] / c.loc[p.index, 2014] - 1).abs() > 0.01).any():
        raise ValueError("HCP projection: a code does not match its province")
    return p


def population(c: pd.DataFrame, p: pd.DataFrame) -> pd.DataFrame:
    """Mid-year population of each territory and zone. The HCP variant keeps its growth and starts from the 2024 census."""
    parts = []
    for year in range(2016, LAST_YEAR + 1):
        trend = people_at(c, year + 0.5)
        parts.append(pd.DataFrame({"geo_id": trend.index, "year": year, "variant": "trend", "population": trend.to_numpy()}))
        if year > 2024:
            base = p[2024] + (p[2025] - p[2024]) * (CENSUS_2024 - 2024.5)      # projections are for mid-year
            h = c.loc[p.index, 2024] * p[year] / base
            h[REGION] = h.sum()
            parts.append(pd.DataFrame({"geo_id": h.index, "year": year, "variant": "hcp_growth", "population": h.to_numpy()}))
        parts.append(pd.DataFrame({"geo_id": p.index, "year": year, "variant": "hcp_published", "population": p[year].to_numpy()}))
    return pd.concat(parts, ignore_index=True)


def zone_population(pop: pd.DataFrame) -> pd.Series:
    z = pop[pop["geo_id"].isin(ZONES)].assign(zone_id=lambda d: d["geo_id"].map(lambda g: ZONES[g][0]))
    return z.groupby(["variant", "zone_id", "year"])["population"].sum()


def use_growth(v: pd.DataFrame, people: pd.Series) -> float:
    """Yearly growth of the water delivered per inhabitant in the region, from 2016-2017 to 2020-2021."""
    r = v[v["zone_id"] == REGION].set_index("year")["delivered_m3"] / people["trend"][REGION]
    return float((r.loc[[2020, 2021]].mean() / r.loc[[2016, 2017]].mean()) ** (1 / 4) - 1)


def needs(v: pd.DataFrame, people: pd.Series) -> tuple[pd.DataFrame, dict]:
    base = v[v["year"] == BASE_YEAR].set_index("zone_id")
    growth = use_growth(v, people)
    region = v[v["zone_id"] == REGION].set_index("year")
    efficiency = float(region.loc[BASE_YEAR, "delivered_m3"] / region.loc[BASE_YEAR, "produced_m3"])
    rows = []
    for zone in base.index.drop(REGION):
        use = base.loc[zone, "delivered_m3"] / people["trend"][zone][BASE_YEAR]
        for scenario in SCENARIOS:
            for year in range(BASE_YEAR, LAST_YEAR + 1):
                inhabitants = people["hcp_growth" if scenario == "hcp_growth" and year > 2024 else "trend"][zone][year]
                per_person = use * (1 + growth) ** (year - BASE_YEAR) if scenario == "rising_use" else use
                share = efficiency
                if scenario == "fewer_losses":
                    share += (TARGET_EFFICIENCY - efficiency) * max(0, year - 2026) / (LAST_YEAR - 2026)
                rows.append((zone, year, scenario, inhabitants, inhabitants * per_person, inhabitants * per_person / share))
    d = pd.DataFrame(rows, columns=["zone_id", "year", "scenario", "population", "delivered_need_m3", "production_need_m3"])
    total = d.groupby(["year", "scenario"], as_index=False)[["population", "delivered_need_m3", "production_need_m3"]].sum().assign(zone_id=REGION)
    d = pd.concat([d, total], ignore_index=True)
    d["litres_per_person_day"] = d["delivered_need_m3"] * 1000 / d["population"] / 365.25
    # Zones exchange water: production is only meaningful for the region.
    d.loc[d["zone_id"] != REGION, "production_need_m3"] = np.nan
    start = d[(d["year"] == BASE_YEAR) & (d["scenario"] == "trend")].set_index("zone_id")["delivered_need_m3"]
    d["extra_delivered_m3"] = d["delivered_need_m3"] - d["zone_id"].map(start)
    d["extra_delivered_pct"] = 100 * d["extra_delivered_m3"] / d["zone_id"].map(start)
    return d, {"use_growth_pct_per_year": 100 * growth, "efficiency_2021_pct": 100 * efficiency}


def past_test(v: pd.DataFrame, people: pd.Series, c: pd.DataFrame, p: pd.DataFrame) -> dict:
    """What the two rules would have given: volumes of 2020-2021 from those of 2016-2017, and the HCP projection for the 2024 census."""
    r = v[v["zone_id"] == REGION].set_index("year")["delivered_m3"]
    n = people["trend"][REGION]
    use = (r[2016] / n[2016] + r[2017] / n[2017]) / 2
    at_census = p[2024] + (p[2025] - p[2024]) * (CENSUS_2024 - 2024.5)
    gap = 100 * (at_census / c.loc[p.index, 2024] - 1)
    return {"constant_use_error_pct": {str(y): float(100 * (use * n[y] / r[y] - 1)) for y in (2020, 2021)},
            "hcp_projection_vs_census_2024_pct": {g: round(float(x), 1) for g, x in gap.items()},
            "hcp_projection_vs_census_2024_region_pct": float(100 * (at_census.sum() / c.loc[REGION, 2024] - 1))}


def commune_table(c: pd.DataFrame) -> pd.DataFrame:
    """Population change and household access to piped water. Volumes do not exist at this level."""
    access = duckdb.sql(f"""SELECT geo_id, value AS piped_water_2014_pct FROM '{INPUTS["water_agriculture_fact_kpi"].as_posix()}'
                            WHERE kpi_id = 'EAU_HOUSEHOLD_PIPED_WATER_PCT' AND category = 'ensemble'""").df().set_index("geo_id")["piped_water_2014_pct"]
    d = c[[g.count(".") > 1 for g in c.index]]
    now, then = people_at(d, 2024.5), people_at(d, LAST_YEAR + 0.5)
    names = pd.read_parquet(GOLD / "dim_territory.parquet").set_index("geo_id")["name_fr"]
    return pd.DataFrame({"geo_id": d.index, "name_fr": names.reindex(d.index).to_numpy(), "zone_id": [ZONES[g[:9]][0] for g in d.index], "population_2014": d[2014].to_numpy(), "population_2024": d[2024].to_numpy(),
                         "change_2014_2024_pct": (100 * (d[2024] / d[2014] - 1)).to_numpy(), "extra_people_2030": (then - now).to_numpy(),
                         "piped_water_2014_pct": access.reindex(d.index).to_numpy()})


def main() -> int:
    c = census()
    p = hcp_projection(c)
    pop = population(c, p)
    people = zone_population(pop)
    v = observed_volumes()
    v["population"] = [people["trend"][z][y] for z, y in zip(v["zone_id"], v["year"])]
    v["litres_per_person_day"] = v["delivered_m3"] * 1000 / v["population"] / 365.25
    need, derived = needs(v, people)
    test = past_test(v, people, c, p)
    out = {"fact_water_volume": v.assign(observation_type="official"), "fact_population": pop, "fact_commune": commune_table(c),
           "fact_water_need": need.assign(observation_type="scenario", quality_status="experimental", is_official=False)}
    zones = pd.DataFrame([(g, z, n) for g, (z, n) in ZONES.items()], columns=["geo_id", "zone_id", "zone_name"])
    tmp = OUT.with_name(OUT.name + ".tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    tables = {}
    for name, d in {**out, "dim_zone": zones}.items():
        key = KEYS.get(name, ["geo_id"])
        if d.duplicated(key).any() or d.drop(columns="production_need_m3", errors="ignore").isna().any().any():
            raise ValueError(f"{name}: duplicate key or missing value")
        d = d.sort_values(key).assign(method_version=METHOD_VERSION, run_id=RUN_ID)
        d.to_parquet(tmp / f"{name}.parquet", index=False, compression="zstd")
        tables[name] = {"rows": len(d), "key": key, "sha256": sha256(tmp / f"{name}.parquet")}
    manifest = {
        "method_version": METHOD_VERSION, "run_id": RUN_ID, "status": "experimental", "base_year": BASE_YEAR, "last_year": LAST_YEAR,
        "scenarios": [{"id": k, "label_fr": a, "definition_fr": b} for k, (a, b) in SCENARIOS.items()],
        "derived": {**derived, "target_efficiency_pct": 100 * TARGET_EFFICIENCY}, "past_test": test,
        "inputs": {k: {"path": f.relative_to(LAKE).as_posix(), "sha256": sha256(f)} for k, f in INPUTS.items()}, "tables": tables}
    (tmp / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    shutil.rmtree(OUT, ignore_errors=True)
    tmp.rename(OUT)
    with pd.option_context("display.width", 220, "display.max_columns", 30, "display.float_format", "{:,.1f}".format):
        print(v.drop(columns="source_id").to_string())
        print(need[need["year"] == LAST_YEAR].to_string())
        print(json.dumps({**derived, **test}, indent=1))
        print(out["fact_commune"].sort_values("extra_people_2030").iloc[[0, 1, 2, -4, -3, -2, -1]].to_string())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
