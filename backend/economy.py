"""Serve curated economic indicators and their provenance from the lakehouse."""
from contextlib import asynccontextmanager
import logging
import math
import os
from pathlib import Path
from typing import Any

import duckdb
from fastapi import APIRouter, FastAPI, HTTPException, Query, Request

DATA = Path(os.environ.get("TERRAPULSE_DATA_DIR", Path(__file__).resolve().parents[1] / "data")).resolve()
router = APIRouter(prefix="/api/economy", tags=["economy"])
logger = logging.getLogger(__name__)

# Explicit allowlist; candidate datasets retain their research status in every response.
DATASETS = {
    "hcp_employment": ("lakehouse/silver/bds_hcp_api/hcp_bds_ene_employment/hcp_bds_ene_employment_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "annual", "ENE employment rate", "percent"),
    "hcp_unemployment": ("lakehouse/silver/bds_hcp_api/hcp_bds_ene_unemployment/hcp_bds_ene_unemployment_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "annual", "ENE unemployment rate", "percent"),
    "hcp_activity": ("lakehouse/silver/bds_hcp_api/hcp_bds_ene_activity/hcp_bds_ene_activity_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "annual", "ENE activity rate", "percent"),
    "hcp_national_gdp": ("lakehouse/silver/bds_hcp_api/hcp_bds_national_gdp/hcp_bds_national_gdp_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "quarterly", "National GDP components", "unit retained in source contract"),
    "hcp_population_projection": ("lakehouse/silver/bds_hcp_api/hcp_bds_population_projection/hcp_bds_population_projection_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "annual_projection", "Population projections", "persons"),
    "hcp_cereal_production": ("lakehouse/silver/bds_hcp_api/hcp_bds_cereal_production/hcp_bds_cereal_production_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "campaign", "Cereal production", "unit retained in source contract"),
    "hcp_cereal_area": ("lakehouse/silver/bds_hcp_api/hcp_bds_cereal_area/hcp_bds_cereal_area_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "campaign", "Cereal cultivation area", "unit retained in source contract"),
    "hcp_ipc": ("lakehouse/silver/bds_hcp_api/ipc/ipc_bds_hcp_api-62f81d0a1a864ff0.parquet", "HCP BDS", "published_official", "monthly", "Consumer price index observations", "index as published"),
    "nightlights": ("lakehouse/gold/nightlights_analytics/fact_monthly_nightlights.parquet", "NASA Black Marble / World Bank Space2Stats", "published_derived", "monthly", "Monthly nighttime lights", "source_unit column"),
    "nightlights_quality": ("lakehouse/gold/nightlights_analytics/quality_summary_by_territory.parquet", "NASA Black Marble / World Bank Space2Stats", "published_derived", "summary", "Nightlights quality summary", "share / count"),
    "rainfall": ("lakehouse/gold/climate_analytics/fact_monthly_rainfall.parquet", "CHIRPS", "published_derived", "monthly", "Monthly rainfall", "mm"),
    "hcp_regional_accounts": ("lakehouse/silver/hcp_website/hcp_regional/hcp_regional_consolidated.parquet", "HCP regional accounts", "research_candidate", "annual", "Regional accounts and economic indicators", "unit column"),
    "tangermed_port": ("lakehouse/silver/tangermed/tangermed_port/tangermed_observations_candidates.parquet", "Tanger Med", "research_candidate", "annual_or_quarterly", "Port and logistics indicators", "unit column"),
    "anp_port_passengers": ("lakehouse/silver/anp/anp_port_passengers/anp_complement_candidates.parquet", "ANP", "research_candidate", "varies", "Port passenger and cruise indicators", "unit column"),
    "ompic_monthly": ("lakehouse/silver/ompic/business_registrations/ompic_monthly_derived_candidates.parquet", "OMPIC", "research_candidate", "monthly_derived", "Monthly business registrations (derived)", "unit column"),
    "ompic_ytd": ("lakehouse/silver/ompic/business_registrations/ompic_ytd_candidates.parquet", "OMPIC", "research_candidate", "year_to_date", "Cumulative business registrations", "unit column"),
    "ompic_annual": ("lakehouse/silver/ompic/business_registrations/ompic_annual_candidates.parquet", "OMPIC", "research_candidate", "annual", "Annual business registrations", "unit column"),
    "bam_finance": ("lakehouse/silver/bam_ancfcc/finance/finance_consolidated_candidates.parquet", "Bank Al-Maghrib / ANCFCC", "research_candidate", "varies", "Banking, credit and investment indicators", "unit column"),
    "tourism": ("lakehouse/silver/observatoire_du_tourisme/tourism_accommodation/tourism_complement_candidates.parquet", "Observatoire du Tourisme", "research_candidate", "varies", "Tourism accommodation indicators", "unit column"),
    "airport_traffic": ("lakehouse/silver/airport_workbook/air_traffic/air_traffic_candidates.parquet", "Airport workbook", "research_candidate", "varies", "Airport traffic indicators", "unit column"),
    "public_investment": ("lakehouse/silver/mef/public_investment/investment_projects_candidates.parquet", "Ministry of Economy and Finance", "research_candidate", "varies", "Public investment projects", "unit column"),
}
PAGE_DATASETS = {
    "ipcDemoSnapshot": "ipc_demo_snapshot.parquet",
    "economyForecasts": "economy_forecasts.parquet",
    "economyResults": "economy_results.parquet",
    "employeeFlows": "employee_flows.parquet",
    "industryPortDiagnostics": "industry_port_diagnostics.parquet",
    "economyAcquiredSignals": "economy_acquired_signals.parquet",
    "economicEngine": "economic_engine.parquet",
    "nightlightsRegimes": "nightlights_regimes.parquet",
    "economicRegimes": "economic_regimes.parquet",
    "economicRegimesMultivariate": "economic_regimes_multivariate.parquet",
    "mobilityCostIndex": "mobility_cost_index.parquet",
    "sadiqiFuelSnapshot": "sadiqi_fuel_snapshot.parquet",
    "costOfLivingData": "cost_of_living_data.parquet",
    "territorialEconomyData": "territorial_economy_data.parquet",
    "ipcShockInputs": "ipc_shock_inputs.parquet",
}
PAGE_DATA_DIR = "lakehouse/gold/economy_page"
FILTER_COLUMNS = ("territory_id", "year", "month", "quarter", "city_id", "indicator", "geo_code", "geo_type")
PERIOD_COLUMNS = ("period_month", "month", "period", "period_start", "quarter", "year", "campaign", "source_period")


def _json_safe(value: Any) -> Any:
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {key: _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    return value


@asynccontextmanager
async def economy_lifespan(app: FastAPI):
    catalog = duckdb.connect()
    available = {}
    for dataset_id, (relative_path, *_metadata) in DATASETS.items():
        path = (DATA / relative_path).resolve()
        if not path.is_relative_to(DATA) or not path.is_file():
            logger.warning("Economic dataset unavailable: %s", path)
            continue
        try:
            escaped = path.as_posix().replace("'", "''")
            view = "economy_" + dataset_id
            catalog.execute(f"CREATE VIEW {view} AS SELECT * FROM read_parquet('{escaped}')")
            schema = [row[0] for row in catalog.execute(f"DESCRIBE SELECT * FROM {view}").fetchall()]
            count = catalog.execute(f"SELECT count(*) FROM {view}").fetchone()[0]
            available[dataset_id] = {"view": view, "columns": schema, "rows": count}
        except (duckdb.Error, OSError):
            logger.exception("Could not load economic dataset %s", dataset_id)
    page_available = {}
    for public_id, filename in PAGE_DATASETS.items():
        path = (DATA / PAGE_DATA_DIR / filename).resolve()
        if not path.is_relative_to(DATA) or not path.is_file():
            logger.warning("Economy page Parquet unavailable: %s", path)
            continue
        try:
            escaped = path.as_posix().replace("'", "''")
            view = "economy_page_" + public_id
            catalog.execute(f"CREATE VIEW {view} AS SELECT * FROM read_parquet('{escaped}')")
            page_available[public_id] = view
        except (duckdb.Error, OSError):
            logger.exception("Could not load economy page dataset %s", public_id)
    app.state.economy = (catalog, available, page_available)
    try:
        yield
    finally:
        catalog.close()


@router.get("/frontend-data")
def frontend_data(request: Request):
    state = getattr(request.app.state, "economy", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Economic data catalog is unavailable")
    catalog, _available, page_available = state
    missing = [dataset_id for dataset_id in PAGE_DATASETS if dataset_id not in page_available]
    if missing:
        raise HTTPException(status_code=503, detail={"message": "Economy page Parquet bundle is incomplete", "missing": missing})
    data = {}
    with catalog.cursor() as cursor:
        for dataset_id in PAGE_DATASETS:
            cursor.execute(f"SELECT * FROM {page_available[dataset_id]} LIMIT 1")
            names = [column[0] for column in cursor.description]
            row = cursor.fetchone()
            if row is None:
                raise HTTPException(status_code=503, detail=f"Economy page dataset '{dataset_id}' is empty")
            data[dataset_id] = dict(zip(names, row))
    return _json_safe({"data": data, "metadata": {"storage": "Parquet", "dataset_count": len(data)}})


@router.get("/datasets")
def datasets(request: Request):
    state = getattr(request.app.state, "economy", None)
    if state is None:
        raise HTTPException(status_code=503, detail="Economic data catalog is unavailable")
    _, available, _page_available = state
    items = []
    for dataset_id, info in available.items():
        _, source, status, frequency, label, unit = DATASETS[dataset_id]
        items.append({"dataset_id": dataset_id, "label": label, "source": source,
                      "status": status, "frequency": frequency, "unit": unit,
                      "row_count": info["rows"], "columns": info["columns"]})
    return {"dataset_count": len(items), "datasets": items}


@router.get("/datasets/{dataset_id}")
def dataset_rows(
    request: Request, dataset_id: str,
    territory_id: str | None = None, year: str | None = None, month: str | None = None,
    quarter: str | None = None, city_id: str | None = None, indicator: str | None = None,
    geo_code: str | None = None, geo_type: str | None = None,
    period_from: str | None = None, period_to: str | None = None,
    limit: int = Query(default=1000, ge=1, le=10000), offset: int = Query(default=0, ge=0),
):
    state = getattr(request.app.state, "economy", None)
    if state is None or dataset_id not in DATASETS:
        raise HTTPException(status_code=404, detail="Unknown economic dataset")
    catalog, available, _page_available = state
    info = available.get(dataset_id)
    if info is None:
        raise HTTPException(status_code=503, detail=f"Dataset '{dataset_id}' is not available")
    _, source, status, frequency, label, unit = DATASETS[dataset_id]
    conditions, parameters = [], []
    requested = {"territory_id": territory_id, "year": year, "month": month,
                 "quarter": quarter, "city_id": city_id, "indicator": indicator,
                 "geo_code": geo_code, "geo_type": geo_type}
    for column, value in requested.items():
        if value is not None:
            if column not in info["columns"]:
                raise HTTPException(status_code=422, detail=f"Filter '{column}' is not available for this dataset")
            conditions.append(f'CAST("{column}" AS VARCHAR) = ?')
            parameters.append(value)
    period_column = next((column for column in PERIOD_COLUMNS if column in info["columns"]), None)
    if period_from is not None or period_to is not None:
        if period_column is None:
            raise HTTPException(status_code=422, detail="This dataset has no supported period column")
        if period_from is not None:
            conditions.append(f'CAST("{period_column}" AS VARCHAR) >= ?')
            parameters.append(period_from)
        if period_to is not None:
            conditions.append(f'CAST("{period_column}" AS VARCHAR) <= ?')
            parameters.append(period_to)
    where = " WHERE " + " AND ".join(conditions) if conditions else ""
    view = info["view"]
    with catalog.cursor() as cursor:
        cursor.execute(f"SELECT count(*) FROM {view}{where}", parameters)
        total = cursor.fetchone()[0]
        order = f' ORDER BY "{period_column}" DESC' if period_column else ""
        cursor.execute(f"SELECT * FROM {view}{where}{order} LIMIT ? OFFSET ?", [*parameters, limit, offset])
        names = [column[0] for column in cursor.description]
        rows = [dict(zip(names, row)) for row in cursor.fetchall()]
    return _json_safe({"dataset_id": dataset_id, "label": label, "source": source,
                       "status": status, "frequency": frequency, "unit": unit,
                       "total_rows": total, "limit": limit, "offset": offset, "rows": rows})
