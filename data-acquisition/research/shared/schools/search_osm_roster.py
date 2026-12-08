"""Search a local OpenStreetMap .osm.pbf snapshot for unlocated roster listings within province boundaries."""

import argparse
import csv
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import osmium
import pyarrow.parquet as pq
from shapely import Point, box, from_wkb, make_valid
from shapely.strtree import STRtree

from match_roster_coordinates import agrees_on_arrondissement


REPO = Path(__file__).resolve().parents[4]
GEOGRAPHY = REPO / "data/lakehouse/silver/administrative_geography/tta-local-v1-bff6f82cc0895ee1"
OUTPUT = REPO / "data-acquisition/research/local/new/data/interim/school_commune_review/osm_search"
NAME_TAGS = ("name", "name:fr", "name:ar", "official_name", "alt_name", "short_name")
EDUCATION_VALUES = {"school", "kindergarten", "college", "university", "language_school"}
BUILDING_VALUES = {"school", "college", "university", "kindergarten"}
IDENTITY = (
    "source_file", "source_sheet", "source_row", "NOM_ETABL", "NOM_ETABA", "niveau",
    "commune_geo_id", "commune", "arrondissement", "geography_vintage",
)
CANDIDATE = (
    "rank", "name_score", "osm_id", "osm_name", "osm_name_fr", "osm_name_ar",
    "osm_amenity", "osm_education", "osm_building", "latitude", "longitude",
    "osm_coordinate_method", "osm_arrondissement", "already_used_in_roster", "osm_snapshot_utc",
)


def is_candidate_tags(tags):
    if not any(tags.get(tag) for tag in NAME_TAGS):
        return False
    return (
        tags.get("amenity") in EDUCATION_VALUES
        or tags.get("education") in EDUCATION_VALUES
        or tags.get("building") in BUILDING_VALUES
    )


def get_pbf_timestamp_utc(pbf_path: Path) -> str:
    reader = osmium.io.Reader(str(pbf_path))
    try:
        ts = reader.header().get("osmosis_timestamp")
        if ts:
            return ts
    finally:
        reader.close()
    mtime = datetime.fromtimestamp(pbf_path.stat().st_mtime, tz=timezone.utc)
    return mtime.strftime("%Y-%m-%dT%H:%M:%SZ")


class PbfCandidateHandler(osmium.SimpleHandler):
    def __init__(self, search_bbox, snapshot_utc, progress_every=250_000):
        super().__init__()
        self.search_bbox = search_bbox
        self.minx, self.miny, self.maxx, self.maxy = search_bbox.bounds
        self.snapshot_utc = snapshot_utc
        self.progress_every = progress_every
        self.wkb_fab = osmium.geom.WKBFactory()
        self.records = {}
        self.nodes_seen = 0
        self.ways_seen = 0
        self.areas_seen = 0
        self._start = time.monotonic()

    def _log_progress(self, kind: str, count: int):
        if self.progress_every and count % self.progress_every == 0:
            elapsed = time.monotonic() - self._start
            print(
                f"  [PBF scan +{elapsed:.1f}s] {kind}: {count:,} seen | "
                f"{len(self.records):,} candidate features kept",
                flush=True,
            )

    def _in_bbox(self, lon, lat):
        return self.minx <= lon <= self.maxx and self.miny <= lat <= self.maxy

    def _record_point(self, osm_id, tags, lon, lat, coord_method):
        if lat is None or lon is None or not self._in_bbox(lon, lat):
            return
        self.records[osm_id] = {
            "point": Point(lon, lat),
            "osm_id": osm_id,
            "osm_name": tags.get("name"),
            "osm_name_fr": tags.get("name:fr"),
            "osm_name_ar": tags.get("name:ar"),
            "osm_amenity": tags.get("amenity"),
            "osm_education": tags.get("education"),
            "osm_building": tags.get("building"),
            "latitude": lat,
            "longitude": lon,
            "osm_coordinate_method": coord_method,
            "osm_snapshot_utc": self.snapshot_utc,
        }

    def node(self, n):
        self.nodes_seen += 1
        self._log_progress("nodes", self.nodes_seen)
        if len(n.tags) == 0 or not n.location.valid():
            return
        lon, lat = n.location.lon, n.location.lat
        if not self._in_bbox(lon, lat):
            return
        tags = {k: v for k, v in n.tags}
        if not is_candidate_tags(tags):
            return
        self._record_point(f"node/{n.id}", tags, lon, lat, "osm_node")

    def way(self, w):
        self.ways_seen += 1
        self._log_progress("ways", self.ways_seen)
        if len(w.tags) == 0 or len(w.nodes) < 2 or not all(ref.location.valid() for ref in w.nodes):
            return
        tags = {k: v for k, v in w.tags}
        if not is_candidate_tags(tags):
            return
        try:
            geom = from_wkb(self.wkb_fab.create_linestring(w))
        except Exception:
            return
        centroid = geom.centroid
        if centroid.is_empty:
            return
        self._record_point(f"way/{w.id}", tags, centroid.x, centroid.y, "pbf_way_centroid")

    def area(self, a):
        self.areas_seen += 1
        self._log_progress("areas", self.areas_seen)
        if len(a.tags) == 0:
            return
        tags = {k: v for k, v in a.tags}
        if not is_candidate_tags(tags):
            return
        try:
            geom = from_wkb(self.wkb_fab.create_multipolygon(a))
        except Exception:
            return
        centroid = geom.centroid
        if centroid.is_empty:
            return
        osm_type = "way" if a.from_way() else "relation"
        self._record_point(f"{osm_type}/{a.orig_id()}", tags, centroid.x, centroid.y, "pbf_area_centroid")


def resolve_province_id(geo_id, areas):
    """Walk parent_geo_id links from a commune/arrondissement up to its province geo_id."""
    seen = set()
    current = areas.get(geo_id)
    while current and current["geo_id"] not in seen:
        seen.add(current["geo_id"])
        if current["geo_type"] == "province":
            return current["geo_id"]
        parent_id = current.get("parent_geo_id")
        current = areas.get(parent_id) if parent_id else None
    parts = geo_id.split(".")
    if len(parts) >= 2:
        candidate = ".".join(parts[:2])
        if candidate in areas and areas[candidate]["geo_type"] == "province":
            return candidate
    return None


def load_boundaries(directory):
    areas = {row["geo_id"]: row for row in pq.read_table(directory / "admin_areas.parquet").to_pylist()}
    provinces = {}
    province_names = {}
    province_arrondissements = defaultdict(list)
    commune_to_province = {}

    for geo_id, area in areas.items():
        if area["geo_type"] == "province":
            province_names[(area["geography_vintage"], geo_id)] = area.get("name") or geo_id
        elif area["geo_type"] == "commune":
            prov_id = resolve_province_id(geo_id, areas)
            if prov_id:
                commune_to_province[(area["geography_vintage"], geo_id)] = prov_id

    for row in pq.read_table(directory / "admin_boundaries.geoparquet").to_pylist():
        area = areas[row["geo_id"]]
        if row["boundary_version"] != area["geography_vintage"]:
            raise ValueError(f"Boundary vintage mismatch for {row['geo_id']}")
        if area["geo_type"] == "province":
            geometry = from_wkb(row["geometry"])
            if not geometry.is_valid:
                geometry = make_valid(geometry)
            provinces[(row["boundary_version"], row["geo_id"])] = geometry
        elif area["geo_type"] == "arrondissement":
            prov_id = resolve_province_id(row["geo_id"], areas)
            if prov_id:
                geometry = from_wkb(row["geometry"])
                if not geometry.is_valid:
                    geometry = make_valid(geometry)
                province_arrondissements[(row["boundary_version"], prov_id)].append((area, geometry))

    return provinces, province_names, province_arrondissements, commune_to_province


def extract_province_candidates(pbf_path: Path, selected_jobs, provinces, province_arrondissements):
    active_keys = [key for key, _ in selected_jobs]
    shapes = [provinces[key] for key in active_keys]
    minx = min(shape.bounds[0] for shape in shapes)
    miny = min(shape.bounds[1] for shape in shapes)
    maxx = max(shape.bounds[2] for shape in shapes)
    maxy = max(shape.bounds[3] for shape in shapes)
    search_bbox = box(minx, miny, maxx, maxy)

    print(f"Reading PBF snapshot timestamp from {pbf_path.name}...", flush=True)
    snapshot_utc = get_pbf_timestamp_utc(pbf_path)
    print(
        f"Snapshot timestamp: {snapshot_utc} | Search bbox: "
        f"({minx:.4f}, {miny:.4f}, {maxx:.4f}, {maxy:.4f})",
        flush=True,
    )

    print("Scanning PBF file for candidate features (this may take a moment)...", flush=True)
    scan_start = time.monotonic()
    handler = PbfCandidateHandler(search_bbox, snapshot_utc)
    handler.apply_file(str(pbf_path), locations=True)
    scan_elapsed = time.monotonic() - scan_start
    print(
        f"PBF scan complete in {scan_elapsed:.1f}s: "
        f"{handler.nodes_seen:,} nodes, {handler.ways_seen:,} ways, {handler.areas_seen:,} areas -> "
        f"{len(handler.records):,} candidate features in bbox",
        flush=True,
    )

    print(f"Assigning {len(handler.records):,} candidates to {len(shapes):,} province polygons...", flush=True)
    tree = STRtree(shapes)
    by_province_candidates = defaultdict(list)

    for record in handler.records.values():
        point = record["point"]
        for idx in tree.query(point, predicate="intersects"):
            key = active_keys[idx]
            matches = [area for area, arr_shape in province_arrondissements[key] if arr_shape.covers(point)]
            arr_area = matches[0] if len(matches) == 1 else {}
            item = {k: v for k, v in record.items() if k != "point"}
            item["osm_arrondissement"] = arr_area.get("name")
            item["arrondissement_geo_id"] = arr_area.get("geo_id")
            by_province_candidates[key].append(item)

    provinces_with_hits = sum(1 for k in active_keys if by_province_candidates.get(k))
    print(
        f"Spatial assignment done: {provinces_with_hits}/{len(active_keys)} provinces have PBF candidates.",
        flush=True,
    )
    return by_province_candidates


def select_candidates(row, candidates):
    matched = [candidate for candidate in candidates if agrees_on_arrondissement(row, candidate)]
    return sorted(matched, key=lambda item: item["osm_id"])


def write_csv(path, columns, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


def add_matches(group, candidates, used_osm, status_rows, results):
    for row in group:
        identity = {key: row[key] for key in IDENTITY}
        selected = select_candidates(row, candidates)[:5]
        status_rows.append({**identity, "status": "has_candidates" if selected else "no_candidate", "error": ""})
        for position, candidate in enumerate(selected, 1):
            results.append({
                **identity,
                **{k: candidate.get(k) for k in CANDIDATE},
                "rank": position,
                "name_score": None,
                "already_used_in_roster": candidate["osm_id"] in used_osm,
            })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roster", type=Path, required=True)
    parser.add_argument("--pbf", type=Path, required=True, help="Path to local .osm.pbf extract")
    parser.add_argument("--geography-release", type=Path, default=GEOGRAPHY)
    parser.add_argument("--output-dir", type=Path, default=OUTPUT)
    parser.add_argument("--max-provinces", "--max-communes", dest="max_provinces", type=int)
    args = parser.parse_args()

    if args.max_provinces is not None and args.max_provinces < 1:
        parser.error("--max-provinces must be positive")
    if not args.pbf.is_file():
        parser.error(f"PBF file not found: {args.pbf}")

    total_start = time.monotonic()
    print(f"Loading roster from {args.roster}...", flush=True)
    columns = [*IDENTITY, "latitude", "longitude", "osm_id", "arrondissement_geo_id"]
    rows = pq.read_table(args.roster, columns=columns).to_pylist()
    used_osm = {row["osm_id"] for row in rows if row["osm_id"]}
    print(f"Loaded {len(rows):,} roster rows ({len(used_osm):,} distinct OSM IDs already used).", flush=True)

    print(f"Loading administrative boundaries from {args.geography_release}...", flush=True)
    provinces, province_names, province_arrondissements, commune_to_province = load_boundaries(args.geography_release)
    print(f"Loaded {len(provinces):,} province boundaries.", flush=True)

    by_province = defaultdict(list)
    status_rows = []
    unlocated_count = 0
    for row in rows:
        if row["latitude"] is not None or row["longitude"] is not None:
            continue
        unlocated_count += 1
        vintage = row["geography_vintage"]
        prov_id = commune_to_province.get((vintage, row["commune_geo_id"]))
        key = (vintage, prov_id) if prov_id else None
        if key not in provinces:
            status_rows.append({**{k: row[k] for k in IDENTITY}, "status": "no_province_boundary", "error": ""})
        else:
            by_province[key].append(row)

    jobs = sorted(by_province.items())
    selected = jobs[:args.max_provinces]
    for _, group in jobs[len(selected):]:
        status_rows.extend({**{k: row[k] for k in IDENTITY}, "status": "not_searched", "error": ""} for row in group)

    print(
        f"Unlocated listings: {unlocated_count:,} across {len(jobs):,} provinces | "
        f"Selected for search: {len(selected):,} provinces",
        flush=True,
    )

    results = []
    if selected:
        by_province_candidates = extract_province_candidates(args.pbf, selected, provinces, province_arrondissements)
        print("Selecting candidate features for roster listings...", flush=True)
        for number, (key, group) in enumerate(selected, 1):
            prov_label = province_names.get(key, key[1])
            label = f"{number}/{len(selected)} {prov_label} ({len(group)} listings)"
            candidates = by_province_candidates.get(key, [])
            before_matches = len(results)
            add_matches(group, candidates, used_osm, status_rows, results)
            matched_now = len(results) - before_matches
            print(f"  {label}: {len(candidates)} PBF candidates -> {matched_now} candidate rows", flush=True)

    args.output_dir.mkdir(parents=True, exist_ok=True)
    candidates_path = args.output_dir / "osm_search_candidates.csv"
    status_path = args.output_dir / "osm_search_status.csv"
    print(f"Writing output CSVs to {args.output_dir}...", flush=True)
    write_csv(candidates_path, [*IDENTITY, *CANDIDATE], results)
    write_csv(status_path, [*IDENTITY, "status", "error"], status_rows)
    total_elapsed = time.monotonic() - total_start
    print(
        f"Done in {total_elapsed:.1f}s: {len(results):,} total candidate rows written to {candidates_path.name}. "
        f"Listings by status: {dict(Counter(row['status'] for row in status_rows))}",
        flush=True,
    )


if __name__ == "__main__":
    main()