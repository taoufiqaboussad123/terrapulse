"""Serve the TERRAPULSE WA MVP (P1-P9) handover registry, tabular views, and GeoJSON layers."""

from contextlib import asynccontextmanager
import csv
import gzip
import json
import logging
import os
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException, Query, Request


REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_HANDOVER_DIR = REPO_ROOT / "data/lakehouse/candidates/wa_mvp_handover"

router = APIRouter(prefix="/api/wa-mvp", tags=["wa-mvp"])
logger = logging.getLogger(__name__)


def _clean_cell(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if stripped == "" or stripped.lower() in {"nan", "na", "null", "none"}:
        return None
    return stripped


def _safe_resolve(root: Path, rel_path: str) -> Path | None:
    candidate = (root / rel_path).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        return None
    if candidate.suffix.lower() == ".joblib":
        return None
    return candidate


@asynccontextmanager
async def wa_mvp_lifespan(app: FastAPI):
    handover_dir = Path(os.environ.get("TERRAPULSE_WA_MVP_DIR", DEFAULT_HANDOVER_DIR)).resolve()
    app.state.wa_mvp = None
    try:
        modules_path = handover_dir / "module_registry.json"
        views_path = handover_dir / "frontend_views.json"
        if not modules_path.is_file() or not views_path.is_file():
            raise FileNotFoundError("Missing module_registry.json or frontend_views.json")
        modules = json.loads(modules_path.read_text(encoding="utf-8"))
        views = json.loads(views_path.read_text(encoding="utf-8"))
        views_by_id: dict[str, dict] = {}
        enriched_views: list[dict] = []
        for view in views:
            resolved = _safe_resolve(handover_dir, view.get("path", ""))
            available = bool(resolved is not None and resolved.is_file())
            item = {**view, "available": available}
            enriched_views.append(item)
            views_by_id[view["view_id"]] = item
        app.state.wa_mvp = (handover_dir, modules, enriched_views, views_by_id)
    except (OSError, ValueError, json.JSONDecodeError):
        logger.exception("Could not load WA MVP handover at %s", handover_dir)
    yield


def _opened(request: Request):
    state = getattr(request.app.state, "wa_mvp", None)
    if state is None:
        raise HTTPException(status_code=503, detail="WA MVP handover is unavailable")
    return state


@router.get("/registry")
def registry(request: Request):
    """Return all 9 modules (P1-P9) with their limitations and the 48 registered views."""
    _, modules, views, _ = _opened(request)
    return {
        "operational_validation": False,
        "modules": modules,
        "views": views,
    }


@router.get("/views/{view_id}")
def view_data(
    request: Request,
    view_id: str,
    limit: int = Query(200, ge=1, le=2000),
    offset: int = Query(0, ge=0),
    territory_id: str | None = Query(None),
    point_id: str | None = Query(None),
):
    """Return paginated rows (preserving string IDs and nulls) or GeoJSON for one WA MVP view."""
    handover_dir, _, _, views_by_id = _opened(request)
    view = views_by_id.get(view_id)
    if view is None:
        raise HTTPException(status_code=404, detail=f"Unknown WA MVP view: {view_id}")

    file_path = _safe_resolve(handover_dir, view["path"])
    if file_path is None or not file_path.is_file():
        raise HTTPException(status_code=404, detail=f"Source file unavailable for view: {view_id}")

    if file_path.suffix.lower() == ".geojson":
        geojson = json.loads(file_path.read_text(encoding="utf-8"))
        return {
            "view_id": view_id,
            "module": view["module"],
            "visualization": view["visualization"],
            "status": view["status"],
            "geojson": geojson,
        }

    opener = gzip.open if file_path.name.endswith(".gz") else open
    rows: list[dict[str, str | None]] = []
    matched = 0
    columns: list[str] = []
    with opener(file_path, "rt", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.DictReader(handle)
        columns = list(reader.fieldnames or view.get("columns", []))
        for raw_row in reader:
            if territory_id is not None and raw_row.get("territory_id") != territory_id:
                continue
            if point_id is not None and raw_row.get("point_id") != point_id:
                continue
            if matched >= offset and len(rows) < limit:
                rows.append({col: _clean_cell(raw_row.get(col)) for col in columns})
            matched += 1

    return {
        "view_id": view_id,
        "module": view["module"],
        "visualization": view["visualization"],
        "status": view["status"],
        "columns": columns,
        "total_rows": matched,
        "offset": offset,
        "limit": limit,
        "rows": rows,
    }
