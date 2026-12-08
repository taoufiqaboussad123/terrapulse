"""Econometric layer of the access analytics.

(a) Outcome-weighted access indices. HCP publishes, per commune, the share of people deprived in
    each dimension of multidimensional poverty (2024). Standardised deprivations are regressed on
    standardised access measures plus structural controls. An access measure enters an index only
    if it has the expected sign and |t| >= 1.64 for at least one outcome; its weight is its mean
    positive standardised coefficient. Weights are therefore estimated, not chosen.

(b) Gap to expected access. Log travel time is regressed on structure only (rural status, density,
    area, distance to the provincial seat). The fitted value is the access a commune of that kind
    normally has; the residual separates communes that are far because of geography from communes
    that are worse served than comparable ones.

Everything here is cross-sectional on 146 communes: coefficients are associations, not causal effects.
"""
from __future__ import annotations

import re
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import statsmodels.api as sm
import xlrd

T_MIN = 1.64                      # one-sided 5% threshold to keep an access measure in an index
GAP_RATIO, GAP_MIN = 1.25, 5.0    # "under served": at least +25% and +5 minutes above expected, and at least half the "far" threshold
PROVINCE_SEATS = {"Al Hoceima": "Al Hoceima", "Chefchaouen": "Chefchaouen", "Fahs-Anjra": "Anjra", "Larache": "Larache",
                  "M'diq-Fnideq": "M'diq", "Ouezzane": "Ouezzane", "Tanger-Assilah": "Tanger", "Tétouan": "Tétouan"}
OUTCOMES = {  # column -> (position in the HCP sheet, French label)
    "mpi_poverty_rate_2024": (5, "Taux de pauvreté multidimensionnelle"),
    "mpi_infant_mortality_deprivation_2024": (8, "Privation : mortalité infantile"),
    "mpi_child_schooling_deprivation_2024": (10, "Privation : scolarisation des enfants"),
    "mpi_years_of_schooling_deprivation_2024": (11, "Privation : années de scolarité"),
}
CONTROLS = ["is_rural", "log_density", "log_distance_to_seat"]
DOMAINS = {
    "health": {
        "measures": {"x_hospital_time": "Temps médian vers un hôpital (log)",
                     "x_primary_care_walk_time": "Temps médian à pied vers un centre de soins (log)",
                     "x_doctors_scarcity": "Rareté des médecins accessibles en 30 min (2SFCA, inversé)"},
        "outcomes": ["mpi_infant_mortality_deprivation_2024", "mpi_poverty_rate_2024"],
    },
    "school": {
        "measures": {"x_school_walk_time": "Temps médian à pied vers une école (log)",
                     "x_people_per_primary_school": "Habitants par école primaire publique (log)",
                     "x_lower_secondary_scarcity": "Rareté des collèges publics (pour 10 000 hab., inversé)"},
        "outcomes": ["mpi_child_schooling_deprivation_2024", "mpi_poverty_rate_2024"],
    },
}
GAPS = {  # prefix -> (observed column, threshold in minutes that defines "far")
    "hospital": ("hospital_time_median_min", 60.0),
    "school": ("school_any_time_median_min", 30.0),
}
PROFILES = ("under_served", "remote_by_geography", "as_expected", "better_than_expected")


def geo_key(code) -> str:
    text = str(code)
    if re.fullmatch(r"\d+\.0", text):
        text = text[:-2]
    return re.sub(r"\D", "", text).lstrip("0")


def z(s: pd.Series) -> pd.Series:
    return (s - s.mean()) / s.std()


def load_outcomes(path: Path) -> pd.DataFrame:
    sheet = xlrd.open_workbook(path).sheet_by_name("Ensemble")
    rows = [sheet.row_values(i) for i in range(6, sheet.nrows)]
    d = pd.DataFrame({"key": [geo_key(r[1]) for r in rows], "year": [r[3] for r in rows],
                      **{name: [r[pos] for r in rows] for name, (pos, _) in OUTCOMES.items()}})
    d = d[d["year"] == 2024].drop_duplicates("key").set_index("key").drop(columns="year")
    return d.apply(pd.to_numeric, errors="coerce")


def queen_weights(geometry: gpd.GeoSeries) -> np.ndarray:
    g = gpd.GeoDataFrame({"i": np.arange(len(geometry))}, geometry=geometry.to_crs(32630).buffer(50).values, crs=32630)
    j = gpd.sjoin(g, g, predicate="intersects")
    w = np.zeros((len(g), len(g)))
    w[j["i_left"].values, j["i_right"].values] = 1.0
    np.fill_diagonal(w, 0.0)
    return w


def moran(values: np.ndarray, w: np.ndarray, permutations: int = 999, seed: int = 0) -> tuple[float, float]:
    """Moran's I with row-standardised contiguity weights and a permutation p-value."""
    ok = np.isfinite(values)
    e, w = values[ok] - values[ok].mean(), w[np.ix_(ok, ok)]
    rows = w.sum(axis=1, keepdims=True)
    w = np.divide(w, rows, out=np.zeros_like(w), where=rows > 0)
    stat = lambda v: float(v @ w @ v) / float(v @ v)
    observed = stat(e)
    rng = np.random.default_rng(seed)
    sims = np.array([stat(rng.permutation(e)) for _ in range(permutations)])
    return observed, float((1 + (sims >= observed).sum()) / (permutations + 1))


def add_models(T: pd.DataFrame, communes: gpd.GeoDataFrame, poverty_xls: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return the commune table with model-based columns, and a tidy table of every estimate."""
    T = T.copy()
    geo = communes.set_index("geo_id").reindex(T.index)
    w = queen_weights(geo.geometry)
    T = T.join(load_outcomes(poverty_xls).reindex(geo["official_code"].map(geo_key).values).set_axis(T.index))

    centroid = geo.geometry.to_crs(32630).centroid
    seat = {p: T.index[(T["province_name"] == p) & (T["name"] == n)][0] for p, n in PROVINCE_SEATS.items()}
    T["distance_to_province_seat_km"] = [centroid[g].distance(centroid[seat[p]]) / 1000 for g, p in zip(T.index, T["province_name"])]
    X = pd.DataFrame({
        "is_rural": (T["commune_type"] == "rural").astype(float),
        "log_density": np.log(T["population_density_km2"]),
        "log_area": np.log(T["area_km2"]),
        "log_distance_to_seat": np.log1p(T["distance_to_province_seat_km"]),
        "x_hospital_time": z(np.log(T["hospital_time_median_min"].clip(lower=1))),
        "x_primary_care_walk_time": z(np.log(T["health_primary_walk_time_median_min"].clip(lower=1))),
        "x_doctors_scarcity": z(-np.log1p(T["doctors_2sfca_per_10k"])),
        "x_school_walk_time": z(np.log(T["school_any_time_median_min"].clip(lower=1))),
        "x_people_per_primary_school": z(np.log(T["population_per_public_primary_school"].fillna(T["population_per_public_primary_school"].max()))),
        "x_lower_secondary_scarcity": z(-np.log1p(T["public_lower_secondary_schools_per_10k"])),
    }, index=T.index)
    est = []

    def record(model, name, outcome, fit, terms, labels, sample, resid):
        i, p = moran(resid.reindex(T.index).values, w)
        for term in terms:
            est.append({"model": model, "name": name, "outcome": outcome, "term": term, "term_label": labels.get(term, term),
                        "coefficient": fit.params[term], "std_error_hc3": fit.bse[term], "t_value": fit.tvalues[term],
                        "n_communes": int(fit.nobs), "r_squared": fit.rsquared, "residual_moran_i": i, "residual_moran_p": p, "sample": sample})

    # ---- (a) outcome-weighted indices
    weights = {}
    for domain, spec in DOMAINS.items():
        measures = list(spec["measures"])
        betas, kept = pd.DataFrame(index=measures), set()
        for outcome in spec["outcomes"]:
            d = X[measures + CONTROLS].join(T[outcome]).dropna()
            fit = sm.OLS(z(d[outcome]), sm.add_constant(d[measures + CONTROLS])).fit(cov_type="HC3")
            record("outcome_weights", domain, outcome, fit, measures + CONTROLS, spec["measures"], "communes with every measure available", fit.resid)
            betas[outcome] = fit.params[measures]
            kept |= {m for m in measures if fit.params[m] > 0 and fit.tvalues[m] >= T_MIN}
        raw = betas.clip(lower=0).mean(axis=1).where(betas.index.isin(kept), 0.0)
        weights[domain] = raw / raw.sum() if raw.sum() > 0 else raw
        for m in measures:
            est.append({"model": "index_weight", "name": domain, "outcome": "+".join(spec["outcomes"]), "term": m,
                        "term_label": spec["measures"][m], "coefficient": float(weights[domain][m]), "sample": "retained" if m in kept else "dropped"})
        used = [m for m in measures if weights[domain][m] > 0]
        score = sum(weights[domain][m] * X[m] for m in used) if used else pd.Series(np.nan, index=T.index)
        T[f"{domain}_access_index"] = 100 * score.rank(pct=True)          # 0 best served, 100 worst served; NaN where a measure is missing

    # The two domains are validated on different outcomes, so the data cannot rank them: the overall index is their mean.
    dom = pd.Series({"health": 0.5, "school": 0.5})
    for k in ("health", "school"):
        est.append({"model": "index_weight", "name": "overall", "outcome": "equal weights by design", "term": k, "coefficient": 0.5, "sample": "retained"})
    both = T["school_access_index"].notna()
    T["access_index"] = np.where(both, dom["health"] * T["health_access_index"] + dom["school"] * T["school_access_index"].fillna(0), T["health_access_index"])
    T["access_index_basis"] = np.where(both, "health_and_school", "health_only")
    T["priority_class"] = pd.qcut(T["access_index"].rank(method="first"), 5, labels=[1, 2, 3, 4, 5]).astype(int)
    T["priority_label"] = T["priority_class"].map({1: "very_low", 2: "low", 3: "medium", 4: "high", 5: "very_high"})

    # ---- (b) gap to expected access
    structure = ["is_rural", "log_density", "log_area", "log_distance_to_seat"]
    for prefix, (column, far) in GAPS.items():
        d = X[structure].join(T[column]).dropna()
        fit = sm.OLS(np.log(d[column].clip(lower=1)), sm.add_constant(d[structure])).fit(cov_type="HC3")
        record("expected_access", prefix, f"log({column})", fit, structure, {}, "communes with the travel time available", fit.resid)
        expected = np.exp(fit.fittedvalues) * np.exp(fit.resid).mean()          # Duan smearing retransformation
        gap, ratio = d[column] - expected, d[column] / expected
        profile = np.select([(ratio >= GAP_RATIO) & (gap >= GAP_MIN) & (d[column] >= far / 2), d[column] > far, (ratio <= 1 / GAP_RATIO) & (gap <= -GAP_MIN)],
                            ["under_served", "remote_by_geography", "better_than_expected"], "as_expected")
        T[f"{prefix}_time_expected_min"] = expected.reindex(T.index)
        T[f"{prefix}_time_gap_min"] = gap.reindex(T.index)
        T[f"{prefix}_time_gap_pct"] = (100 * (ratio - 1)).reindex(T.index)
        T[f"{prefix}_access_profile"] = pd.Series(profile, index=d.index).reindex(T.index)
    return T, pd.DataFrame(est)
