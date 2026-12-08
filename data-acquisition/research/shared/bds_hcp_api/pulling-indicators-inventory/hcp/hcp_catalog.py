"""Fetch and inventory the HCP BDS indicator catalog."""
from __future__ import annotations

import argparse
import csv
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import email.utils
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import tempfile
import threading
import time
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[1]
CATALOG_PATH = SCRIPT_DIR / "indicators_overview.json"
FIXTURE_PATH = SCRIPT_DIR / "output_I4166.json"
DEFAULT_ARCHIVE_DIR = SCRIPT_DIR / "archive"
DEFAULT_INVENTORY_JSON = SCRIPT_DIR / "inventory.json"
DEFAULT_INVENTORY_TSV = SCRIPT_DIR / "inventory.tsv"
API_TEMPLATE = "https://bds.hcp.ma/api/v1/indicators/{code}"
TRANSIENT_HTTP_STATUSES = {408, 425, 429, 500, 502, 503, 504}
ARCHIVED_OUTCOMES = {
    "downloaded",
    "downloaded_empty_data",
    "downloaded_unexpected_shape",
}


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def json_bytes(value: Any, *, indent: Optional[int] = None) -> bytes:
    return json.dumps(value, ensure_ascii=False, indent=indent).encode("utf-8")


def atomic_write(path: Path, contents: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: Optional[Path] = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb", prefix=path.name + ".", suffix=".tmp",
            dir=str(path.parent), delete=False
        ) as temporary:
            temporary.write(contents)
            temporary_path = Path(temporary.name)
        os.replace(str(temporary_path), str(path))
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()


def relative_path(path: Path) -> str:
    try:
        return path.resolve().relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return str(path.resolve())


def load_catalog(path: Path = CATALOG_PATH) -> Tuple[Dict[str, Dict[str, Any]], int]:
    catalog = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(catalog, list):
        raise ValueError("The HCP catalog root must be a list of themes.")

    indicators: Dict[str, Dict[str, Any]] = {}
    entry_count = 0
    for theme in catalog:
        for subject in theme.get("subjects", []):
            for sub_subject in subject.get("subSubjects", []):
                for indicator in sub_subject.get("indicators", []):
                    code = indicator.get("code")
                    if not isinstance(code, str) or not code:
                        raise ValueError("Catalog indicator has a missing or invalid code.")
                    entry_count += 1
                    item = indicators.setdefault(
                        code, {"code": code, "catalog_names": [], "catalog_paths": []}
                    )
                    label = indicator.get("label")
                    if label not in item["catalog_names"]:
                        item["catalog_names"].append(label)
                    item["catalog_paths"].append(
                        {
                            "theme": {
                                "code": theme.get("code"),
                                "label": theme.get("label"),
                            },
                            "subject": {
                                "code": subject.get("code"),
                                "label": subject.get("label"),
                            },
                            "sub_subject": {
                                "code": sub_subject.get("code"),
                                "label": sub_subject.get("label"),
                            },
                            "indicator": {"code": code, "label": label},
                        }
                    )
    return indicators, entry_count


def load_manifest(path: Path) -> Dict[str, Any]:
    if not path.exists():
        return {"schema_version": 1, "records": {}}
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or not isinstance(manifest.get("records"), dict):
        raise ValueError("Fetch manifest must be an object with a records map.")
    manifest.setdefault("schema_version", 1)
    return manifest


def save_manifest(path: Path, manifest: Dict[str, Any]) -> None:
    atomic_write(path, json_bytes(manifest, indent=2) + b"\n")


def response_outcome(code: str, body: bytes) -> Tuple[Optional[Dict[str, Any]], str]:
    if not body.strip():
        return None, "empty_response"
    try:
        payload = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None, "invalid_json"
    if not isinstance(payload, dict):
        return None, "unexpected_payload"
    if payload.get("code") != code:
        return payload, "code_mismatch"
    data = payload.get("data")
    if not isinstance(data, dict):
        return payload, "downloaded_unexpected_shape"
    if not data:
        return payload, "downloaded_empty_data"
    return payload, "downloaded"


def hash_bytes(contents: bytes) -> str:
    return hashlib.sha256(contents).hexdigest()


def archive_info(
    code: str, path: Path
) -> Tuple[Optional[Dict[str, Any]], Optional[bytes], Optional[str]]:
    if not path.is_file():
        return None, None, None
    contents = path.read_bytes()
    payload, outcome = response_outcome(code, contents)
    if payload is None or outcome == "code_mismatch" or outcome in {
        "empty_response", "invalid_json", "unexpected_payload"
    }:
        return None, contents, outcome
    return payload, contents, outcome


def load_fixture(
    path: Path,
) -> Tuple[Optional[str], Optional[Dict[str, Any]], Optional[bytes], Optional[str]]:
    if not path.is_file():
        return None, None, None, None
    contents = path.read_bytes()
    try:
        candidate = json.loads(contents)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None, None, contents, "invalid_json"
    if not isinstance(candidate, dict) or not isinstance(candidate.get("code"), str):
        return None, None, contents, "unexpected_payload"
    code = candidate["code"]
    payload, outcome = response_outcome(code, contents)
    if payload is None or outcome in {
        "code_mismatch", "empty_response", "invalid_json", "unexpected_payload"
    }:
        return code, None, contents, outcome
    return code, payload, contents, None


def retry_after_seconds(value: Optional[str], now: datetime) -> Optional[float]:
    if not value:
        return None
    try:
        return max(0.0, float(value.strip()))
    except ValueError:
        try:
            retry_at = email.utils.parsedate_to_datetime(value)
        except (TypeError, ValueError, OverflowError):
            return None
        if retry_at.tzinfo is None:
            retry_at = retry_at.replace(tzinfo=timezone.utc)
        return max(0.0, (retry_at - now).total_seconds())


def unexpected_body_path(code: str, archive_dir: Path, timestamp: datetime) -> Path:
    name = timestamp.strftime("%Y%m%dT%H%M%S%fZ")
    return archive_dir / "unexpected" / (code + "-" + name + ".bin")


def append_history(record: Dict[str, Any], event: Dict[str, Any]) -> None:
    history = record.setdefault("history", [])
    if not isinstance(history, list):
        raise ValueError("Manifest record history must be a list.")
    history.append(event)


def fetch_one(
    code: str,
    archive_dir: Path,
    manifest_path: Path,
    manifest: Dict[str, Any],
    timeout: float,
    attempts: int,
    retry_delay: float,
    refresh: bool,
    manifest_lock: Optional[Any] = None,
) -> Dict[str, Any]:
    archive_path = archive_dir / (code + ".json")
    lock = manifest_lock if manifest_lock is not None else threading.Lock()
    records = manifest["records"]
    with lock:
        record = records.setdefault(code, {"code": code, "history": []})
        record["code"] = code
        record.setdefault("history", [])

    existing_payload, existing_bytes, existing_problem = archive_info(code, archive_path)
    with lock:
        if existing_payload is not None and existing_bytes is not None:
            record.setdefault(
                "archive",
                {
                    "path": relative_path(archive_path),
                    "sha256": hash_bytes(existing_bytes),
                    "bytes": len(existing_bytes),
                    "retrieved_at_utc": None,
                },
            )
    if existing_payload is not None and existing_bytes is not None and not refresh:
        with lock:
            record["outcome"] = "reused_archive"
            record["last_checked_at_utc"] = utc_now()
            record["archive_available"] = True
            record["archive"] = {
                "path": relative_path(archive_path),
                "sha256": hash_bytes(existing_bytes),
                "bytes": len(existing_bytes),
                "retrieved_at_utc": record.get("archive", {}).get("retrieved_at_utc"),
            }
            record["response_sha256"] = hash_bytes(existing_bytes)
            append_history(
                record,
                {
                    "at_utc": record["last_checked_at_utc"],
                    "outcome": "reused_archive",
                    "archive_path": relative_path(archive_path),
                },
            )
            save_manifest(manifest_path, manifest)
            return record

    url = API_TEMPLATE.format(code=quote(code, safe=""))
    request = Request(url, headers={"Accept": "application/json"}, method="GET")
    last_error = None
    for attempt in range(1, attempts + 1):
        requested_at = datetime.now(timezone.utc)
        http_status: Optional[int] = None
        try:
            with urlopen(request, timeout=timeout) as response:
                http_status = response.getcode()
                body = response.read()
                received_at = utc_now()
        except HTTPError as exc:
            http_status = exc.code
            body = exc.read()
            received_at = utc_now()
            if http_status in TRANSIENT_HTTP_STATUSES and attempt < attempts:
                delay = retry_after_seconds(
                    exc.headers.get("Retry-After"), requested_at
                )
                if delay is None:
                    delay = retry_delay * attempt
                with lock:
                    append_history(
                        record,
                        {
                            "at_utc": received_at,
                            "attempt": attempt,
                            "outcome": "retrying_http_error",
                            "http_status": http_status,
                            "response_bytes": len(body),
                            "response_sha256": hash_bytes(body),
                            "retry_after_seconds": delay,
                        },
                    )
                    save_manifest(manifest_path, manifest)
                time.sleep(delay)
                continue
            last_error = "HTTP {}".format(http_status)
        except (URLError, TimeoutError, socket.timeout, ConnectionError) as exc:
            last_error = str(exc)
            if attempt < attempts:
                with lock:
                    append_history(
                        record,
                        {
                            "at_utc": utc_now(),
                            "attempt": attempt,
                            "outcome": "retrying_request_error",
                            "error": last_error[:500],
                            "retry_after_seconds": retry_delay * attempt,
                        },
                    )
                    save_manifest(manifest_path, manifest)
                time.sleep(retry_delay * attempt)
                continue
            received_at = utc_now()
            event = {
                "at_utc": received_at,
                "attempt": attempt,
                "outcome": "failed",
                "url": url,
                "error": last_error[:500],
            }
            with lock:
                append_history(record, event)
                record.update(
                    outcome="failed",
                    url=url,
                    last_checked_at_utc=received_at,
                    error=last_error[:500],
                    archive_available=existing_payload is not None,
                    response_bytes=None,
                    response_sha256=None,
                )
                if existing_problem:
                    record["invalid_existing_archive"] = existing_problem
                save_manifest(manifest_path, manifest)
                return record

        if http_status is not None and http_status >= 400:
            timestamp = datetime.now(timezone.utc)
            body_path = unexpected_body_path(code, archive_dir, timestamp)
            atomic_write(body_path, body)
            event = {
                "at_utc": received_at,
                "attempt": attempt,
                "outcome": "http_error",
                "url": url,
                "http_status": http_status,
                "response_bytes": len(body),
                "response_sha256": hash_bytes(body),
                "unexpected_response_path": relative_path(body_path),
            }
            with lock:
                append_history(record, event)
                record.update(
                    outcome="http_error",
                    url=url,
                    last_checked_at_utc=received_at,
                    retrieved_at_utc=received_at,
                    http_status=http_status,
                    error="HTTP {}".format(http_status),
                    archive_available=existing_payload is not None,
                    unexpected_response_path=relative_path(body_path),
                    response_bytes=len(body),
                    response_sha256=hash_bytes(body),
                )
                if existing_problem:
                    record["invalid_existing_archive"] = existing_problem
                save_manifest(manifest_path, manifest)
                return record

        payload, outcome = response_outcome(code, body)
        if outcome in ARCHIVED_OUTCOMES:
            atomic_write(archive_path, body)
        else:
            body_path = unexpected_body_path(
                code, archive_dir, datetime.now(timezone.utc)
            )
            atomic_write(body_path, body)
        event = {
            "at_utc": received_at,
            "attempt": attempt,
            "outcome": outcome,
            "url": url,
            "http_status": http_status,
            "response_bytes": len(body),
            "response_sha256": hash_bytes(body),
        }
        with lock:
            record.update(
                url=url,
                last_checked_at_utc=received_at,
                retrieved_at_utc=received_at,
                http_status=http_status,
                response_bytes=len(body),
                response_sha256=hash_bytes(body),
                archive_available=existing_payload is not None,
            )
            if outcome in ARCHIVED_OUTCOMES:
                record["archive_available"] = True
                record["archive"] = {
                    "path": relative_path(archive_path),
                    "sha256": hash_bytes(body),
                    "bytes": len(body),
                    "retrieved_at_utc": received_at,
                    "http_status": http_status,
                }
                record.pop("error", None)
                record.pop("unexpected_response_path", None)
            else:
                record["unexpected_response_path"] = relative_path(body_path)
                record["archive_available"] = existing_payload is not None
                record["error"] = outcome
                event["unexpected_response_path"] = record["unexpected_response_path"]
            append_history(record, event)
            record["outcome"] = outcome
            save_manifest(manifest_path, manifest)
            return record

    raise RuntimeError("Fetch loop exited without a result for " + code)


def flatten_codes(values: Optional[Sequence[str]]) -> Optional[List[str]]:
    if values is None:
        return None
    codes: List[str] = []
    for value in values:
        codes.extend(part.strip() for part in value.split(",") if part.strip())
    return codes


def run_fetch(args: argparse.Namespace) -> int:
    catalog, _ = load_catalog()
    requested_codes = flatten_codes(args.codes)
    codes = list(catalog) if requested_codes is None else list(dict.fromkeys(requested_codes))
    unknown_codes = [code for code in codes if code not in catalog]
    if unknown_codes:
        raise ValueError("Codes not in the catalog: " + ", ".join(unknown_codes))

    archive_dir = args.archive_dir.resolve()
    manifest_path = archive_dir / "manifest.json"
    manifest = load_manifest(manifest_path)
    manifest["source"] = {
        "publisher": "Haut-Commissariat au Plan du Maroc",
        "api_template": API_TEMPLATE,
    }
    results: List[Dict[str, Any]] = []
    manifest_lock = threading.Lock()
    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        pending = {
            executor.submit(
                fetch_one,
                code=code,
                archive_dir=archive_dir,
                manifest_path=manifest_path,
                manifest=manifest,
                timeout=args.timeout,
                attempts=args.attempts,
                retry_delay=args.retry_delay,
                refresh=args.refresh,
                manifest_lock=manifest_lock,
            ): code
            for code in codes
        }
        for position, future in enumerate(as_completed(pending), start=1):
            code = pending[future]
            result = future.result()
            results.append(result)
            size = result.get("response_bytes")
            if size is None:
                size = result.get("archive", {}).get("bytes")
            print(
                "{}/{} {} {}{}".format(
                    position,
                    len(codes),
                    code,
                    result["outcome"],
                    " {} bytes".format(size) if size is not None else "",
                ),
                flush=True,
            )
    problem_outcomes = {
        "failed", "http_error", "empty_response", "invalid_json",
        "code_mismatch", "unexpected_payload",
    }
    failures = sum(result.get("outcome") in problem_outcomes for result in results)
    print(
        "Fetch complete: {} indicators, {} requiring inspection. Manifest: {}".format(
            len(results), failures, relative_path(manifest_path)
        )
    )
    return 1 if failures else 0


def compact_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def option_lookup(dimensions: Sequence[Any]) -> List[Dict[str, Any]]:
    result: List[Dict[str, Any]] = []
    for dimension in dimensions:
        options = {}
        if isinstance(dimension, dict):
            for option in dimension.get("modalites", []):
                if isinstance(option, dict) and "id" in option:
                    options[str(option["id"])] = option
        result.append(options)
    return result


def key_parts(
    key: Any, listed_periods: Sequence[Any]
) -> Optional[Tuple[List[str], str]]:
    if not isinstance(key, str):
        return None
    for period in sorted(
        (str(value) for value in listed_periods if value is not None),
        key=len,
        reverse=True,
    ):
        if key == period:
            return [], period
        suffix = "_" + period
        if key.endswith(suffix):
            prefix = key[: -len(suffix)]
            identifiers = prefix.split(".") if prefix else []
            if all(re.fullmatch(r"\d+", value) for value in identifiers):
                return identifiers, period
    match = re.fullmatch(r"(?P<ids>\d+(?:\.\d+)*)_(?P<period>[^_]+)", key)
    if match:
        return match.group("ids").split("."), match.group("period")
    if not listed_periods and re.fullmatch(r"\d{4}(?:[-A-Za-z0-9]+)?", key):
        return [], key
    return None


def make_coverage(payload: Dict[str, Any]) -> Dict[str, Any]:
    listed_periods_value = payload.get("periods")
    listed_periods = (
        listed_periods_value if isinstance(listed_periods_value, list) else []
    )
    dimensions_value = payload.get("dimensions")
    dimensions = (
        dimensions_value if isinstance(dimensions_value, list) else []
    )
    data = payload.get("data")
    if not isinstance(data, dict):
        return {
            "data_entry_count": None,
            "interpreted_entry_count": 0,
            "uninterpreted_entry_count": None,
            "listed_period_count": len(listed_periods),
            "observed_period_count": 0,
            "observed_periods": [],
            "unlisted_observed_periods": [],
            "observed_key_pattern_counts": {},
            "observed_dimensions": [],
            "value_null_count": None,
            "value_missing_count": None,
            "footnote_field_count": None,
            "non_null_footnote_count": None,
            "distinct_footnotes": [],
        }

    lookups = option_lookup(dimensions)
    observed_periods = set()
    observed_by_dimension: List[Dict[str, Dict[str, Any]]] = [
        {} for _ in dimensions
    ]
    key_pattern_counts: Dict[str, int] = {}
    interpreted_count = 0
    value_null_count = 0
    value_missing_count = 0
    footnote_field_count = 0
    non_null_footnote_count = 0
    distinct_footnotes: Dict[str, Any] = {}
    for key, entry in data.items():
        parsed = key_parts(key, listed_periods)
        if parsed is None:
            if isinstance(entry, dict):
                if "value" not in entry:
                    value_missing_count += 1
                elif entry["value"] is None:
                    value_null_count += 1
                if "footNote" in entry:
                    footnote_field_count += 1
                    footnote = entry["footNote"]
                    if footnote is not None:
                        non_null_footnote_count += 1
                    distinct_footnotes.setdefault(compact_json(footnote), footnote)
            continue

        identifiers, period = parsed
        observed_periods.add(period)
        if len(identifiers) == len(dimensions):
            interpreted_count += 1
            pattern = "dimension_ids_and_period" if identifiers else "period_only"
            key_pattern_counts[pattern] = key_pattern_counts.get(pattern, 0) + 1
            for index, option_id in enumerate(identifiers):
                option = lookups[index].get(option_id)
                observed_by_dimension[index].setdefault(
                    option_id,
                    {
                        "id": option_id,
                        "label": option.get("label") if option else None,
                        "catalog_option": option is not None,
                    },
                )
        if isinstance(entry, dict):
            if "value" not in entry:
                value_missing_count += 1
            elif entry["value"] is None:
                value_null_count += 1
            if "footNote" in entry:
                footnote_field_count += 1
                footnote = entry["footNote"]
                if footnote is not None:
                    non_null_footnote_count += 1
                distinct_footnotes.setdefault(compact_json(footnote), footnote)

    listed_period_strings = {str(value) for value in listed_periods}
    observed_sorted = sorted(observed_periods)
    observed_dimensions = []
    for index, dimension in enumerate(dimensions):
        descriptor = dimension if isinstance(dimension, dict) else {}
        options = list(observed_by_dimension[index].values())
        options.sort(key=lambda option: option["id"])
        observed_dimensions.append(
            {
                "id": descriptor.get("id"),
                "label": descriptor.get("label"),
                "observed_option_count": len(options),
                "observed_options": options,
            }
        )
    return {
        "data_entry_count": len(data),
        "interpreted_entry_count": interpreted_count,
        "uninterpreted_entry_count": len(data) - interpreted_count,
        "listed_period_count": len(listed_periods),
        "observed_period_count": len(observed_periods),
        "observed_periods": observed_sorted,
        "unlisted_observed_periods": [
            period for period in observed_sorted if period not in listed_period_strings
        ],
        "observed_key_pattern_counts": key_pattern_counts,
        "observed_dimensions": observed_dimensions,
        "value_null_count": value_null_count,
        "value_missing_count": value_missing_count,
        "footnote_field_count": footnote_field_count,
        "non_null_footnote_count": non_null_footnote_count,
        "distinct_footnotes": list(distinct_footnotes.values()),
    }


def example_data(payload: Dict[str, Any]) -> Dict[str, Any]:
    data = payload.get("data")
    if isinstance(data, dict) and data:
        first_key = next(iter(data))
        return {"key": first_key, "entry": data[first_key]}
    return {}


def output_format(payload: Dict[str, Any], coverage: Dict[str, Any]) -> Dict[str, Any]:
    data = payload.get("data")
    if not isinstance(data, dict):
        return {
            "status": "uninterpreted",
            "description": "The response does not contain a data object that can be interpreted as a keyed observation map.",
            "example": example_data(payload),
        }
    if not data:
        return {
            "status": "empty",
            "description": "The response contains an empty data object.",
            "example": {},
        }
    if coverage["interpreted_entry_count"] == len(data):
        patterns = coverage.get("observed_key_pattern_counts", {})
        if set(patterns) == {"period_only"}:
            description = (
                "The response data object is keyed by period; its entries retain the source value and footnote fields."
            )
        elif set(patterns) == {"dimension_ids_and_period"}:
            description = (
                "The response data object is keyed by dimension option ID(s) and period; "
                "its entries retain the source value and footnote fields."
            )
        else:
            description = (
                "The response data object uses both period-only keys and dimension option ID(s) followed by a period; "
                "its entries retain the source value and footnote fields."
            )
        status = "interpreted_keyed_data_map"
    elif coverage["interpreted_entry_count"]:
        description = (
            "Some data-map keys match the observed dimension-ID/period pattern; "
            "other keys remain uninterpreted and are preserved in the archive."
        )
        status = "partially_interpreted"
    else:
        description = (
            "The response data object is present, but its key/value format is not interpreted; "
            "the original payload remains in the archive."
        )
        status = "uninterpreted"
    return {
        "status": status,
        "description": description,
        "example": example_data(payload),
    }


def available_filters(payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    filters: List[Dict[str, Any]] = []
    periods = payload.get("periods")
    if isinstance(periods, list):
        filters.append(
            {"type": "period", "name": "Period", "options": periods}
        )

    dimensions = payload.get("dimensions")
    if isinstance(dimensions, list):
        for dimension in dimensions:
            if not isinstance(dimension, dict):
                continue
            options = dimension.get("modalites")
            filters.append(
                {
                    "type": "dimension",
                    "name": dimension.get("label"),
                    "dimension_id": dimension.get("id"),
                    "options": [
                        {"id": option.get("id"), "label": option.get("label")}
                        for option in options
                        if isinstance(option, dict)
                    ] if isinstance(options, list) else [],
                }
            )
    return filters


def indicator_inventory_item(
    catalog_item: Dict[str, Any],
    archive_dir: Path,
    fixture_code: Optional[str],
    fixture_payload: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    code = catalog_item["code"]
    archive_path = archive_dir / (code + ".json")
    payload, _, _ = archive_info(code, archive_path)
    if payload is None and code == fixture_code:
        if fixture_payload is not None:
            payload = fixture_payload
    catalog_name = (
        catalog_item["catalog_names"][0]
        if catalog_item["catalog_names"]
        else None
    )
    name = payload.get("label") if payload is not None else None
    metadata = payload.get("metaData") if payload is not None else None
    return {
        "id": code,
        "name": name or catalog_name,
        "filters": available_filters(payload) if payload is not None else [],
        "metaData": metadata,
    }


TSV_COLUMNS = [
    "id",
    "name",
    "filters_json",
    "metaData_json",
]


def write_tsv(path: Path, indicators: Iterable[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8-sig", newline="") as output:
        writer = csv.DictWriter(
            output, fieldnames=TSV_COLUMNS, delimiter="\t", lineterminator="\n"
        )
        writer.writeheader()
        for item in indicators:
            writer.writerow(
                {
                    "id": item["id"],
                    "name": item["name"],
                    "filters_json": compact_json(item["filters"]),
                    "metaData_json": compact_json(item["metaData"]),
                }
            )


def run_inventory(args: argparse.Namespace) -> int:
    catalog, _ = load_catalog()
    archive_dir = args.archive_dir.resolve()
    fixture_path = args.fixture.resolve()
    fixture_code, fixture_payload, _, _ = load_fixture(fixture_path)
    indicators = [
        indicator_inventory_item(
            catalog_item=item,
            archive_dir=archive_dir,
            fixture_code=fixture_code,
            fixture_payload=fixture_payload,
        )
        for code, item in catalog.items()
    ]
    inventory = {
        "indicators": indicators,
    }
    atomic_write(args.output_json.resolve(), json_bytes(inventory, indent=2) + b"\n")
    write_tsv(args.output_tsv.resolve(), indicators)
    print(
        "Inventory complete: {} catalog indicators.\nJSON: {}\nTSV: {}".format(
            len(indicators),
            relative_path(args.output_json.resolve()),
            relative_path(args.output_tsv.resolve()),
        )
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Fetch HCP BDS indicator responses and build an offline catalog inventory."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    fetch_parser = subparsers.add_parser(
        "fetch", help="Fetch selected indicators or the entire catalog."
    )
    fetch_parser.add_argument(
        "--codes",
        nargs="+",
        help="Optional catalog codes (space- or comma-separated); defaults to all distinct codes.",
    )
    fetch_parser.add_argument(
        "--archive-dir", type=Path, default=DEFAULT_ARCHIVE_DIR
    )
    fetch_parser.add_argument("--timeout", type=float, default=30.0)
    fetch_parser.add_argument(
        "--attempts", type=int, default=3, help="Maximum attempts per code."
    )
    fetch_parser.add_argument(
        "--retry-delay", type=float, default=1.0, help="Base delay for transient errors."
    )
    fetch_parser.add_argument(
        "--workers",
        type=int,
        default=4,
        help="Maximum concurrent indicator requests (default: 4).",
    )
    fetch_parser.add_argument(
        "--refresh", action="store_true", help="Request codes even when valid archives exist."
    )
    fetch_parser.set_defaults(handler=run_fetch)

    inventory_parser = subparsers.add_parser(
        "inventory", help="Generate JSON and TSV from local responses, without network access."
    )
    inventory_parser.add_argument(
        "--archive-dir", type=Path, default=DEFAULT_ARCHIVE_DIR
    )
    inventory_parser.add_argument("--fixture", type=Path, default=FIXTURE_PATH)
    inventory_parser.add_argument(
        "--output-json", type=Path, default=DEFAULT_INVENTORY_JSON
    )
    inventory_parser.add_argument(
        "--output-tsv", type=Path, default=DEFAULT_INVENTORY_TSV
    )
    inventory_parser.set_defaults(handler=run_inventory)
    return parser


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "fetch":
        if args.timeout <= 0:
            parser.error("--timeout must be positive.")
        if args.attempts < 1:
            parser.error("--attempts must be at least 1.")
        if args.retry_delay < 0:
            parser.error("--retry-delay cannot be negative.")
        if args.workers < 1:
            parser.error("--workers must be at least 1.")
    try:
        return args.handler(args)
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        parser.exit(2, "error: {}\n".format(exc))


if __name__ == "__main__":
    raise SystemExit(main())
