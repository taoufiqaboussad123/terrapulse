"""Build transparent, experimental employee-flow estimates for the TerraPulse TTA UI.

Inputs are official HCP employment/commuting tables, HCP CEE formal jobs,
WorldPop residential weights, CNER traffic, OSM stations and acquired context
indicators. OD flows are a gravity-model allocation, not observed GPS journeys.
"""
from __future__ import annotations

import csv
import json
import math
import re
import unicodedata
from collections import defaultdict
from datetime import date
from pathlib import Path

import numpy as np
import openpyxl
import rasterio
from pyproj import Geod
from rasterio.features import geometry_mask
from rasterio.windows import from_bounds
from shapely.geometry import shape
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
FRONT = ROOT / "terrapulse-front" / "src" / "data" / "employeeFlows.json"
INDUSTRY_FRONT = ROOT / "terrapulse-front" / "src" / "data" / "industryPortDiagnostics.json"
PROVINCE_CODES = {"051": "Al Hoceima", "151": "Chefchaouen", "227": "Fahs-Anjra", "331": "Larache", "573": "M’diq-Fnideq", "405": "Ouezzane", "511": "Tanger-Assilah", "571": "Tétouan"}

PROVINCES = {
    "alhoceima": (35.245, -3.936), "chefchaouen": (35.168, -5.263),
    "fahsanjra": (35.770, -5.550),
    "larache": (35.193, -6.156), "mdiqfnideq": (35.849, -5.357),
    "ouezzane": (34.797, -5.578), "tangerassilah": (35.777, -5.803),
    "tetouan": (35.571, -5.369),
}
MODES = [
    ("À pied", 3), ("Moto / vélo", 4), ("Voiture privée", 5),
    ("Bus", 6), ("Taxi", 7), ("Transport employeur", 8),
    ("Train", 9), ("Tram", 10), ("Transport informel", 11),
    ("Animaux", 12), ("Autre", 13), ("Sans déplacement", 14),
]


def norm(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"^(commune|municipalite|municipalite|commune rurale|centre urbain|province|prefecture)\s+(de|d')?\s*", "", text)
    return re.sub(r"[^a-z0-9]", "", text)


def read_csv(path: Path, delimiter: str = ";"):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter=delimiter))


def pop_weighted_centroid(feature, dataset):
    geom = shape(feature["geometry"])
    minx, miny, maxx, maxy = geom.bounds
    window = from_bounds(minx, miny, maxx, maxy, dataset.transform).round_offsets().round_lengths()
    arr = dataset.read(1, window=window, masked=True).astype("float64")
    transform = dataset.window_transform(window)
    inside = geometry_mask([feature["geometry"]], out_shape=arr.shape, transform=transform, invert=True)
    vals = np.asarray(arr.filled(0))
    good = inside & np.isfinite(vals) & (vals > 0)
    if not good.any():
        p = geom.representative_point()
        return p.y, p.x, 0.0
    rows, cols = np.where(good)
    weights = vals[rows, cols]
    xs, ys = rasterio.transform.xy(transform, rows, cols, offset="center")
    return float(np.average(ys, weights=weights)), float(np.average(xs, weights=weights)), float(weights.sum())


def haversine(a, b):
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2-lat1, lon2-lon1
    h = math.sin(dlat/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(dlon/2)**2
    return 6371 * 2 * math.asin(math.sqrt(h))


def load_optional_series(path: Path, date_col: str, value_col: str, delimiter=","):
    rows = read_csv(path, delimiter)
    rows = [r for r in rows if r.get(value_col) not in (None, "")]
    if not rows:
        return None
    r = max(rows, key=lambda x: x.get(date_col, ""))
    try:
        value = float(r[value_col])
    except ValueError:
        return None
    return {"date": r.get(date_col), "value": value}


def spatial_autocorrelation(communes, geometries, permutations=999):
    """Global and local Moran diagnostics on HCP resident-worker density (not jobs)."""
    tree = STRtree(geometries)
    pairs = tree.query(np.asarray(geometries, dtype=object), predicate="touches")
    neighbors = [[] for _ in geometries]
    for i, j in zip(pairs[0].tolist(), pairs[1].tolist()):
        if i != j:
            neighbors[int(i)].append(int(j))
    valid = [i for i, row in enumerate(neighbors) if row]
    if len(valid) < 10:
        return {"status": "not_computed", "reason": "Too few communes with contiguous neighbors."}, {}
    pos = {old: new for new, old in enumerate(valid)}
    x = np.log1p(np.array([communes[i]["residentWorkerDensityPerKm2"] for i in valid], dtype=float))
    z = x - x.mean()
    n = len(valid)
    w = np.zeros((n, n), dtype=float)
    for old_i in valid:
        i = pos[old_i]
        mapped = [pos[j] for j in neighbors[old_i] if j in pos]
        if mapped:
            w[i, mapped] = 1.0 / len(mapped)
    denominator = float(np.dot(z, z))
    if denominator <= 0:
        return {"status": "not_computed", "reason": "No variance in the measured density."}, {}
    observed = float((n / w.sum()) * (z @ w @ z) / denominator)
    rng = np.random.default_rng(20261208)
    global_perm = np.empty(permutations)
    for b in range(permutations):
        zp = rng.permutation(z)
        global_perm[b] = (n / w.sum()) * (zp @ w @ zp) / denominator
    global_p = float((1 + np.sum(global_perm >= observed)) / (permutations + 1))
    m2 = denominator / n
    local_i, local_p, local_lag = {}, {}, {}
    for old_i in valid:
        i = pos[old_i]
        ns = np.flatnonzero(w[i])
        lag = float(np.mean(z[ns])) if len(ns) else 0.0
        obs_i = float(z[i] * lag / m2)
        others = np.delete(z, i)
        picked = np.array([rng.choice(len(others), size=len(ns), replace=False) for _ in range(permutations)])
        perm_i = z[i] * np.mean(others[picked], axis=1) / m2
        p_i = float((1 + np.sum(np.abs(perm_i) >= abs(obs_i))) / (permutations + 1))
        local_i[old_i], local_p[old_i], local_lag[old_i] = obs_i, p_i, lag
    # Benjamini–Hochberg adjustment controls the false discovery rate across local tests.
    ordered = sorted(local_p, key=local_p.get)
    cutoff = 0.05
    largest = -1
    for rank, i in enumerate(ordered, start=1):
        if local_p[i] <= 0.05 * rank / len(ordered):
            largest = rank
    selected = set(ordered[:largest]) if largest > 0 else set()
    clusters = {}
    for old_i in valid:
        i = pos[old_i]
        if old_i not in selected:
            continue
        zi, lag = z[i], local_lag[old_i]
        if zi > 0 and lag > 0: kind = "high-high"
        elif zi < 0 and lag < 0: kind = "low-low"
        elif zi > 0 and lag < 0: kind = "high-low"
        else: kind = "low-high"
        clusters[old_i] = {"type": kind, "localI": round(local_i[old_i], 4), "pFdr": round(local_p[old_i], 4)}
    return {
        "status": "computed", "measure": "log(1 + active employed residents per km²)",
        "weights": "Queen contiguity on commune polygons, row-standardized",
        "communesWithNeighbors": n, "permutations": permutations, "seed": 20261208,
        "globalMoranI": round(observed, 4), "globalPUpperTail": round(global_p, 4),
        "localTest": "conditional randomization, two-sided p; Benjamini–Hochberg FDR 5%",
        "significantLocalClusters": len(clusters),
        "interpretationLimit": "Clusters describe residents who are employed, not workplace locations or industrial jobs. Exploratory ecological statistic; it does not identify causes.",
    }, clusters


def build_industry_diagnostics(cee_rows, portwatch_rows, anp_ports, output_path):
    sector_cols = {
        "industry": ("Emploi industriel", "emplois_industrie", "etablissements_industrie"),
        "construction": ("Construction", "emplois_construction", "etablissements_construction"),
        "commerce": ("Commerce", "emplois_commerce", "etablissements_commerce"),
        "services": ("Services", "emplois_services", "etablissements_services"),
    }
    region = next(r for r in cee_rows if norm(r["province_prefecture"]).startswith("regiontta"))
    region_jobs = int(region["emplois_permanents_total"])
    province_rows = [r for r in cee_rows if norm(r["province_prefecture"]) in PROVINCES]
    provinces = []
    for row in province_rows:
        total = int(row["emplois_permanents_total"])
        sectors = []
        shares = []
        for key, (label, jobs_col, establishments_col) in sector_cols.items():
            count = int(row[jobs_col])
            regional_count = int(region[jobs_col])
            share = count / total if total else 0
            regional_share = regional_count / region_jobs if region_jobs else 0
            lq = share / regional_share if regional_share else None
            sectors.append({"key": key, "label": label, "jobs": count, "sharePct": round(100 * share, 2),
                            "regionalSharePct": round(100 * regional_share, 2),
                            "locationQuotient": round(lq, 3) if lq is not None else None,
                            "establishments": int(row[establishments_col])})
            shares.append(share)
        entropy = -sum(p * math.log(p) for p in shares if p > 0) / math.log(len(shares))
        industry = sectors[0]
        provinces.append({
            "province": row["province_prefecture"], "permanentJobs": total,
            "regionalPermanentJobsSharePct": round(100 * total / region_jobs, 2),
            "industrialJobs": industry["jobs"],
            "regionalIndustrialJobsSharePct": round(100 * industry["jobs"] / int(region["emplois_industrie"]), 2),
            "industrialEstablishments": industry["establishments"],
            "jobsPerIndustrialEstablishment": round(industry["jobs"] / max(1, industry["establishments"]), 2),
            "industryLq": industry["locationQuotient"],
            "sectorMixHhi": round(sum(p*p for p in shares), 4),
            "sectorDiversityEntropy": round(entropy, 4),
            "sectors": sectors,
        })
    provinces.sort(key=lambda x: x["industrialJobs"], reverse=True)
    industrial_total = int(region["emplois_industrie"])
    sorted_industry = sorted(provinces, key=lambda x: x["industrialJobs"], reverse=True)
    monthly = defaultdict(lambda: {"calls": 0, "tonnes": 0, "daysObserved": 0})
    latest_date = max((r.get("date", "") for r in portwatch_rows), default="")
    for row in portwatch_rows:
        month = row.get("date", "")[:7]
        if not month: continue
        monthly[month]["calls"] += int(float(row.get("port_calls") or 0))
        monthly[month]["tonnes"] += int(float(row.get("shipment_tonnes_estimated") or 0))
        monthly[month]["daysObserved"] += 1
    port_series = [{"month": month, **v, "partial": month == latest_date[:7]}
                   for month, v in sorted(monthly.items())]
    portwatch_sum = {
        "months": len(port_series), "firstMonth": port_series[0]["month"] if port_series else None,
        "latestDate": latest_date,
        "lastCompleteMonth": next((x["month"] for x in reversed(port_series) if not x["partial"]), None),
    }
    payload = {
        "generatedAt": date.today().isoformat(),
        "universe": "HCP CEE permanent employment, 2023–2024; four mutually exhaustive sectors in the provided table.",
        "regional": {"permanentJobs": region_jobs, "industrialJobs": industrial_total,
                     "industrialEstablishments": int(region["etablissements_industrie"]),
                     "topTwoProvincesIndustrySharePct": round(100 * sum(x["industrialJobs"] for x in sorted_industry[:2]) / industrial_total, 2)},
        "provinces": provinces,
        "ports": {
            "anp": {"period": "S1 2026", "tonnes": anp_ports.get("tangerMedTrafficTonnes"),
                    "yoyPct": anp_ports.get("tangerMedGrowthPct"),
                    "nationalGlobalSharePct": anp_ports.get("nationalGlobalSharePct"),
                    "nationalDomesticSharePct": anp_ports.get("nationalDomesticSharePct"),
                    "status": "observation officielle ANP; la part globale comprend le transbordement"},
            "portWatchMonthly": port_series,
            "portWatchCoverage": portwatch_sum,
        },
        "metadata": [
            {"key": "industrialJobs", "label": "Emplois industriels permanents", "definition": "Effectifs permanents des établissements de l’industrie recensés dans le CEE.", "interpretation": "Mesure la taille de l’emploi industriel enregistré, pas la production, la productivité ni l’emploi informel.", "source": "HCP, CEE TTA 2023–2024, tableau emploi par province et secteur", "date": "2023–2024", "method": "Valeur publiée", "status": "Observation officielle", "reliability": "Élevée pour le champ couvert par le CEE"},
            {"key": "industryLq", "label": "Quotient de localisation industriel", "definition": "(emplois industriels provinciaux / emplois CEE provinciaux) ÷ (emplois industriels TTA / emplois CEE TTA).", "interpretation": "> 1 signifie que l’industrie pèse plus dans l’emploi CEE provincial que dans le profil CEE régional.", "source": "HCP CEE 2023–2024, mêmes univers sectoriels", "date": "2023–2024", "method": "Calcul dérivé; référence = TTA", "status": "Calcul dérivé", "reliability": "Élevée pour la comparaison régionale; ne vaut pas comparaison nationale"},
            {"key": "sectorMixHhi", "label": "Concentration du mix sectoriel (HHI)", "definition": "Somme des carrés des parts d’emploi des quatre secteurs CEE : industrie, construction, commerce, services.", "interpretation": "Valeur plus élevée = emploi CEE réparti sur moins de secteurs; périmètre limité aux quatre secteurs du tableau.", "source": "HCP CEE 2023–2024", "date": "2023–2024", "method": "Calcul dérivé, HHI non normalisé", "status": "Calcul dérivé", "reliability": "Élevée pour ce périmètre"},
            {"key": "sectorDiversityEntropy", "label": "Diversification sectorielle", "definition": "Entropie de Shannon normalisée des parts d’emploi des quatre secteurs CEE, entre 0 et 1.", "interpretation": "Proche de 1 = parts plus équilibrées; ne mesure pas la diversité des activités à l’intérieur de chaque secteur.", "source": "HCP CEE 2023–2024", "date": "2023–2024", "method": "Calcul dérivé, normalisé par ln(4)", "status": "Calcul dérivé", "reliability": "Élevée pour ce périmètre"},
            {"key": "portWatchMonthly", "label": "Escales PortWatch", "definition": "Somme mensuelle des mouvements de navires estimés par AIS pour Tanger Med.", "interpretation": "Signal de connectivité maritime; les mouvements ne sont pas des tonnes produites dans la région.", "source": "IMF PortWatch, AIS estimate, port1265", "date": portwatch_sum["latestDate"], "method": "Agrégation mensuelle des observations quotidiennes; dernier mois signalé incomplet", "status": "Estimation statistique AIS", "reliability": "Moyenne; couverture et classification AIS dépendantes de la source"},
            {"key": "anpPort", "label": "Trafic portuaire ANP", "definition": "Tonnage Tanger Med et parts publiées du trafic portuaire national.", "interpretation": "La part globale inclut le transbordement et ne constitue pas une part de valeur ajoutée TTA.", "source": "ANP, fin juin 2026", "date": "S1 2026", "method": "Valeurs publiées", "status": "Observation officielle", "reliability": "Élevée pour les volumes portuaires"},
        ],
    }
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def main():
    boundary_path = ROOT / "raw" / "manual" / "boundaries" / "01.geojson"
    boundary = json.loads(boundary_path.read_text(encoding="utf-8"))
    features_by_name = {norm(f.get("properties", {}).get("name_fr")): f for f in boundary["features"]}

    workbook_path = ROOT / "raw" / "social_acquisition" / "hcp" / "rgph2024_mobilite_tta.xlsx"
    sheet = openpyxl.load_workbook(workbook_path, data_only=True)["Ensemble"]
    raster_path = ROOT / "silver" / "silver" / "wordpop" / "mar_pop_2025_CN_100m_R2025A_v1_tta.tif"
    communes = []
    commune_geometries = []
    geod = Geod(ellps="WGS84")
    mode_counts = {name: 0.0 for name, _ in MODES}
    region_employed = int(sheet.cell(6, 3).value)
    for name, col in MODES:
        mode_counts[name] = float(sheet.cell(6, col + 1).value or 0)

    with rasterio.open(raster_path) as ds:
        for row in range(7, sheet.max_row + 1):
            raw_name = str(sheet.cell(row, 2).value or "")
            employed = sheet.cell(row, 3).value
            if not employed or not any(raw_name.lower().startswith(x) for x in ("commune ", "municipalite ", "municipalité ")):
                continue
            key = norm(raw_name)
            feature = features_by_name.get(key)
            if feature is None:
                # RGPH names sometimes include an apostrophe or an official prefix.
                feature = next((f for n, f in features_by_name.items() if n and (n in key or key in n)), None)
            if feature is None:
                continue
            geom = shape(feature["geometry"])
            lat, lon, pop_weight = pop_weighted_centroid(feature, ds)
            area_km2 = abs(geod.geometry_area_perimeter(geom)[0]) / 1e6
            code = str(feature.get("properties", {}).get("code", ""))
            code_parts = code.split(".")
            province = PROVINCE_CODES.get(code_parts[1], "") if len(code_parts) > 1 else ""
            mode_shares = {mode: float(sheet.cell(row, col + 1).value or 0) for mode, col in MODES}
            communes.append({
                "name": raw_name.replace("Commune de ", "").replace("Municipalité de ", ""),
                "code": code, "province": province,
                "lat": round(lat, 5), "lon": round(lon, 5),
                "areaKm2": round(area_km2, 3),
                "employedResidents": int(employed),
                "residentWorkerDensityPerKm2": round(int(employed) / max(area_km2, 1e-9), 2),
                "worldPopWeight": round(pop_weight, 1), "modeSharesPct": mode_shares,
            })
            commune_geometries.append(geom)

    spatial_summary, spatial_clusters = spatial_autocorrelation(communes, commune_geometries)
    for idx, commune in enumerate(communes):
        commune["spatialCluster"] = spatial_clusters.get(idx)

    # CEE margins are official permanent jobs at province level.
    cee = read_csv(ROOT / "processed" / "acquisitions_p0_hcp" / "cee_tta_etablissements_emploi_par_secteur_2023_2024.csv", ",")
    jobs = []
    for r in cee:
        p = norm(r["province_prefecture"])
        if p in PROVINCES:
            jobs.append({
                "province": r["province_prefecture"], "lat": PROVINCES[p][0], "lon": PROVINCES[p][1],
                "permanentJobs": int(r["emplois_permanents_total"]),
                "industrialJobs": int(r["emplois_industrie"]),
                "establishments": int(r["etablissements_industrie"]),
            })
    job_total = sum(r["permanentJobs"] for r in jobs)
    origin_total = sum(c["employedResidents"] for c in communes)
    origin_totals = defaultdict(float)
    origin_mode_workers = defaultdict(lambda: defaultdict(float))
    for c in communes:
        origin_totals[c["province"]] += c["employedResidents"]
        for mode, share in c["modeSharesPct"].items():
            origin_mode_workers[c["province"]][mode] += c["employedResidents"] * share / 100

    # Commune-to-province gravity model, balanced to CEE formal jobs and RGPH origins.
    # Distances use WorldPop-weighted commune centroids and approximate province centres.
    row_targets = np.array([c["employedResidents"] for c in communes], dtype=float)
    row_targets *= job_total / max(1, row_targets.sum())
    col_targets = np.array([j["permanentJobs"] for j in jobs], dtype=float)
    dist = np.array([[max(5, haversine((c["lat"], c["lon"]), (j["lat"], j["lon"]))) for j in jobs] for c in communes])
    attraction = np.array([max(1, j["permanentJobs"]) for j in jobs], dtype=float)
    matrix = (dist ** -1.35) * attraction[None, :]
    matrix = np.maximum(matrix, 1e-12)
    for _ in range(120):
        matrix *= (row_targets / np.maximum(matrix.sum(axis=1), 1e-12))[:, None]
        matrix *= (col_targets / np.maximum(matrix.sum(axis=0), 1e-12))[None, :]
    od_totals = defaultdict(float)
    for i, origin in enumerate(communes):
        for j, destination in enumerate(jobs):
            od_totals[(origin["province"], destination["province"])] += float(matrix[i, j])
    # Largest-remainder integerization preserves the overall CEE total exactly.
    od_cells = sorted(od_totals.items())
    od_floors = [math.floor(value) for _, value in od_cells]
    residual = max(0, int(round(sum(od_totals.values()))) - sum(od_floors))
    remainder_order = sorted(range(len(od_cells)), key=lambda i: od_cells[i][1] - od_floors[i], reverse=True)
    for i in remainder_order[:residual]:
        od_floors[i] += 1
    od_matrix = [{"originProvince": origin, "destinationProvince": destination, "workers": od_floors[i]}
                 for i, ((origin, destination), _) in enumerate(od_cells)]
    origin_by_province = []
    for province in PROVINCES:
        name = next((c["province"] for c in communes if norm(c["province"]) == province), None)
        if not name:
            continue
        total = origin_totals[name]
        origin_by_province.append({
            "province": name, "employedResidents": round(total),
            "modeSharesPct": {mode: round(100 * value / total, 1) for mode, value in origin_mode_workers[name].items()} if total else {},
        })
    origin_prov = []
    for i, c in enumerate(communes):
        origin_prov.append((i, c))
    flows = []
    # Aggregate to the 8 destination provinces, preserving commune origins; retain strongest flows for readable map.
    for i, c in enumerate(communes):
        for j, dest in enumerate(jobs):
            val = int(round(matrix[i, j]))
            if val >= 100:
                flows.append({"origin": c["name"], "destination": dest["province"], "workers": val,
                              "from": [c["lat"], c["lon"]], "to": [dest["lat"], dest["lon"]],
                              "distanceKm": round(float(dist[i, j]), 1)})
    flows.sort(key=lambda f: f["workers"], reverse=True)
    map_flows = flows[:65]

    traffic = read_csv(ROOT / "processed" / "acquisitions_mobility_cner" / "cner_tmja_troncons_tta_2024.csv")
    tmja_vals = [float(r["tmja_veh_jour"]) for r in traffic if r.get("tmja_veh_jour")]
    cner_profile = read_csv(ROOT / "processed" / "acquisitions_mobility_cner" / "cner_profil_mois_jours_semaine_rn2_tta_2024.csv")
    weekday_columns = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]
    weekday_profile = {day: round(float(np.mean([float(r[day]) for r in cner_profile if r.get(day)]))) for day in weekday_columns}
    stations = json.loads((ROOT / "raw" / "acquisitions_mobility_osm" / "stations_service_tta_2026-12-07.geojson").read_text(encoding="utf-8"))
    accidents = read_csv(ROOT / "processed" / "acquisitions_mobility_cner" / "accidents_routiers_provinces_tta_2024.csv")
    accidents_region = next((r for r in accidents if norm(r.get("province")) in ("tta", "tanger tetouan al hoceima") and norm(r.get("zone")) == "ensemble"), None)
    if accidents_region is None:
        accidents_region = next((r for r in accidents if norm(r.get("zone")) == "ensemble" and norm(r.get("province")) in PROVINCES), None)
    accidents_total = sum(int(r.get("accidents_total") or 0) for r in accidents if norm(r.get("zone")) == "ensemble")
    deaths_total = sum(int(r.get("tues") or 0) for r in accidents if norm(r.get("zone")) == "ensemble")
    no2 = load_optional_series(ROOT / "processed" / "sentinel5p_no2_tta" / "no2_tta_daily.csv", "date_utc", "no2_median_mol_m2", ",")
    viirs = load_optional_series(ROOT / "processed" / "nightlights_vnp46a2" / "tta_daily_nightlights_2026.csv", "date", "ntl_mean_qa0_nw_cm2_sr", ",")
    economy = json.loads((ROOT / "terrapulse-front" / "src" / "data" / "economyResults.json").read_text(encoding="utf-8"))
    industry_sites = economy["industryPort"]["sites"]
    sadiqi = json.loads((ROOT / "terrapulse-front" / "src" / "data" / "sadiqiFuelSnapshot.json").read_text(encoding="utf-8"))
    latest_fuel = max(sadiqi.get("revisions", []), key=lambda r: r.get("effectiveDate", ""), default={})
    trend_rows = read_csv(ROOT / "processed" / "google_trends" / "google_trends_offre_emploi_legacy_regions_weekly.csv", ",")
    tanger_trends = [r for r in trend_rows if norm(r.get("region_label_as_exported", "")).startswith("tangert")]
    latest_trend = max(tanger_trends, key=lambda r: r.get("week_start", ""), default=None)
    trend_quality = read_csv(ROOT / "processed" / "google_trends" / "google_trends_source_quality_summary.csv", ",")
    trend_quality_row = next((r for r in trend_quality if norm(r.get("region_label_as_exported", "")).startswith("tangert")), {})
    portwatch_rows = read_csv(ROOT / "processed" / "acquisitions_p0_tangermed_t3" / "portwatch_tanger_med_daily_2019_2026.csv", ",")
    latest_portwatch = max(portwatch_rows, key=lambda r: r.get("date", ""), default={})
    build_industry_diagnostics(cee, portwatch_rows, economy["industryPort"]["ports"], INDUSTRY_FRONT)

    worker_km_one_way = float(np.sum(matrix * dist))
    fuel_features = stations.get("features", [])
    fuel_points = []
    for f in fuel_features:
        geom = f.get("geometry", {})
        if geom.get("type") == "Point":
            lon, lat = geom.get("coordinates", [None, None])[:2]
            if lat is not None and lon is not None:
                fuel_points.append({"lat": lat, "lon": lon, "name": f.get("properties", {}).get("name") or f.get("properties", {}).get("brand") or "Station-service"})

    payload = {
        "method": "gravity_commute_experiment_v1",
        "generatedAt": date.today().isoformat(),
        "observed": {
            "rgphEmployedResidents": region_employed,
            "ceePermanentJobs": job_total,
            "ceeIndustrialJobs": sum(j["industrialJobs"] for j in jobs),
            "modeSharesPct": {k: round(v, 1) for k, v in mode_counts.items()},
            "cnerRoadSections": len(traffic), "cnerTmjaMean": round(float(np.mean(tmja_vals)), 0) if tmja_vals else None,
            "cnerTmjaMax": round(max(tmja_vals), 0) if tmja_vals else None,
            "osmFuelStations": len(stations.get("features", [])),
            "roadAccidents2024": accidents_total, "roadDeaths2024": deaths_total,
            "no2Latest": no2, "viirsLatest": viirs,
            "unemploymentPct": economy["officialKpis"].get("unemployment_pct"),
            "unemploymentPeriod": economy["officialKpis"].get("unemployment_period"),
            "fuelCpiLatest": economy["fuelCpi"].get("latestMonth"),
            "fuelCpiSeries": [{"city": x["city"], "month": x["series"][-1]["month"], "value": x["series"][-1]["value"]} for x in economy["fuelCpi"]["cities"] if x.get("series")],
            "portTonnesS1": economy["industryPort"]["ports"].get("tangerMedTrafficTonnes"),
            "portGrowthPct": economy["industryPort"]["ports"].get("tangerMedGrowthPct"),
            "dieselRetailSnapshot": {"date": latest_fuel.get("effectiveDate"), "min": (latest_fuel.get("diesel") or [None, None])[0], "max": (latest_fuel.get("diesel") or [None, None])[1], "source": sadiqi.get("provider")},
            "googleTrendsOffer": {"week": latest_trend.get("week_start"), "index": float(latest_trend["interest_index"]) if latest_trend and latest_trend.get("interest_index") else None, "legacyRegion": latest_trend.get("region_label_as_exported") if latest_trend else None, "zeroShare": float(trend_quality_row.get("zero_share") or 0), "observations": int(trend_quality_row.get("observations") or 0)},
            "cnerWeekdayProfile": weekday_profile,
            "portWatchLatest": {"date": latest_portwatch.get("date"), "calls": int(float(latest_portwatch.get("port_calls") or 0)), "tonnes": int(float(latest_portwatch.get("shipment_tonnes_estimated") or 0)), "source": "IMF PortWatch / AIS"},
            "modeledWorkerKmOneWay": round(worker_km_one_way),
            "modeledAvgDistanceKm": round(worker_km_one_way / max(job_total, 1), 1),
            "modeledCarCommuters": round(job_total * mode_counts["Voiture privée"] / 100),
            "modeledCarVehicleKmDay": round(worker_km_one_way * mode_counts["Voiture privée"] / 100 / 1.3 * 2),
            "modeledCarLitresDay": round(worker_km_one_way * mode_counts["Voiture privée"] / 100 / 1.3 * 2 * 0.07),
        },
        "communes": communes,
        "originByProvince": origin_by_province,
        "workplaces": jobs,
        "gravityMatrix": od_matrix,
        "gravityFlows": map_flows,
        "fuelStations": fuel_points,
        "industrialSites": industry_sites,
        "spatialDiagnostics": spatial_summary,
        "model": {
            "originUniverse": "RGPH 2024 actifs occupés résidents; recalé proportionnellement au total des emplois permanents CEE 2023-2024.",
            "allocation": "Modèle gravitaire distance^-1,35 × emplois CEE, équilibré par ajustement itératif aux marges communales et provinciales.",
            "worldPop": "WorldPop 2025 à 100 m fournit les poids résidentiels et centroïdes pondérés dans chaque commune; le nombre d'actifs vient du RGPH.",
            "limits": "Les trajets individuels, GPS navettes, horaires d'équipe et ventes de carburant ne sont pas observés. CNER est annuel et les stations OSM sont des points sans fréquentation.",
            "communeMatchCount": len(communes), "rgphSourceTotal": region_employed, "matchedWorkerTotal": origin_total,
            "fuelScenario": "Aller-retour journalier, 7 L/100 km et 1,3 personne/voiture; scénario construit à partir des parts modales RGPH et distances en ligne droite du modèle.",
            "gravityDefinition": "Matrice communale équilibrée sur marges RGPH/CEE; distance entre centroïdes WorldPop et chef-lieux provinciaux, attractivité proportionnelle aux emplois CEE.",
            "distanceDefinition": "Distance géodésique en ligne droite; aucun réseau routier ni temps de trajet observé.",
        },
    }
    FRONT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Écrit {FRONT}; {len(communes)} communes, {len(map_flows)} flux cartographiés; {origin_total:,} actifs RGPH rattachés.")


if __name__ == "__main__":
    main()
