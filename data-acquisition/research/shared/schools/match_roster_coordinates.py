"""Match school roster names to OSM coordinates within the same commune."""

import argparse
import csv
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path


REPO = Path(__file__).resolve().parents[4]
REVIEW = REPO / "data-acquisition/research/local/new/data/interim/school_commune_review"
COORDINATE_FIELDS = (
    "latitude", "longitude", "osm_id", "osm_coordinate_method", "coordinate_match_status",
)
REVIEW_FIELDS = (
    "source_file", "source_sheet", "source_row", "NOM_ETABL", "NOM_ETABA",
    "niveau", "secteur", "commune_geo_id", "commune", "arrondissement",
    "reason", "rank", "name_score", "osm_id", "osm_name", "osm_name_fr", "osm_name_ar",
    "osm_facility_type", "osm_classification", "osm_arrondissement",
    "osm_coordinate_method", "proposed_latitude", "proposed_longitude",
)
GENERIC_NAMES = {"ecole", "school", "college", "lycee", "etablissement", "مدرسة", "ثانوية", "اعدادية"}


def name_keys(row, fields):
    names = set()
    for field in fields:
        text = unicodedata.normalize("NFKD", row[field].casefold())
        name = "".join(c for c in text if c.isalnum())
        if len(name) >= 4 and name not in GENERIC_NAMES:
            names.add(name)
    return names


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        return reader.fieldnames, list(reader)


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def agrees_on_arrondissement(roster, osm):
    left, right = roster["arrondissement_geo_id"], osm["arrondissement_geo_id"]
    return not left or not right or left == right


def rank_candidates(roster, candidates):
    names = name_keys(roster, ("NOM_ETABL", "NOM_ETABA"))
    exact = [(1.0, osm) for osm, keys in candidates if names & keys]
    if exact:
        return exact, "exact"
    similar = []
    for osm, keys in candidates:
        if not agrees_on_arrondissement(roster, osm):
            continue
        score = max((SequenceMatcher(None, left, right).ratio()
                     for left in sorted(names) for right in sorted(keys)), default=0)
        if score >= 0.82:
            similar.append((score, osm))
    return sorted(similar, key=lambda item: (-item[0], item[1]["osm_id"]))[:3], "similar"


def exact_status(roster, matches):
    compatible = [(score, osm) for score, osm in matches if agrees_on_arrondissement(roster, osm)]
    if not compatible:
        return "review_arrondissement_conflict", matches
    if len(compatible) != 1:
        return "review_multiple_exact", compatible
    _, osm = compatible[0]
    if osm["classification"] == "school_building":
        return "review_building_only", compatible
    if osm["facility_type"] != "school" and (
        osm["facility_type"] != "college" or roster["niveau"] != "collégial"
    ):
        return "review_facility_type", compatible
    return "exact_name_in_commune", compatible


def match(roster_rows, osm_rows):
    osm_by_commune = defaultdict(list)
    for osm in osm_rows:
        commune = osm["commune_geo_id"]
        if not commune or not osm["latitude"] or not osm["longitude"]:
            continue
        lat, lon = float(osm["latitude"]), float(osm["longitude"])
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError(f"Invalid coordinates for {osm['osm_id']}")
        names = name_keys(osm, ("name", "name_fr", "name_ar"))
        if names:
            osm_by_commune[osm["geography_vintage"], commune].append((osm, names))

    decisions = []
    exact_uses = Counter()
    for roster in roster_rows:
        key = (roster["geography_vintage"], roster["commune_geo_id"])
        candidates, method = rank_candidates(roster, osm_by_commune.get(key, ()))
        if method == "exact":
            status, candidates = exact_status(roster, candidates)
            if status == "exact_name_in_commune":
                exact_uses[candidates[0][1]["osm_id"]] += 1
        else:
            status = "review_similar_name" if candidates else "no_name_candidate"
        decisions.append((roster, status, candidates))

    enriched = []
    review = []
    identity = REVIEW_FIELDS[:REVIEW_FIELDS.index("reason")]
    for roster, status, candidates in decisions:
        coordinates = dict.fromkeys(COORDINATE_FIELDS)
        if status == "exact_name_in_commune":
            osm = candidates[0][1]
            if exact_uses[osm["osm_id"]] > 1:
                status = "review_osm_shared_by_roster"
            else:
                coordinates.update(latitude=osm["latitude"], longitude=osm["longitude"],
                                   osm_id=osm["osm_id"], osm_coordinate_method=osm["coordinate_method"])
        coordinates["coordinate_match_status"] = status
        enriched.append({**roster, **coordinates})
        if status.startswith("review_"):
            for rank, (score, osm) in enumerate(candidates, start=1):
                review.append({
                    **{field: roster[field] for field in identity},
                    "reason": status, "rank": rank, "name_score": round(score, 3),
                    "osm_id": osm["osm_id"], "osm_name": osm["name"],
                    "osm_name_fr": osm["name_fr"], "osm_name_ar": osm["name_ar"],
                    "osm_facility_type": osm["facility_type"], "osm_classification": osm["classification"],
                    "osm_arrondissement": osm["arrondissement"],
                    "osm_coordinate_method": osm["coordinate_method"],
                    "proposed_latitude": osm["latitude"], "proposed_longitude": osm["longitude"],
                })
    return enriched, review


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--roster", type=Path, default=REVIEW / "roster_with_commune.csv")
    parser.add_argument("--osm", type=Path, default=REVIEW / "osm_schools_with_commune.csv")
    parser.add_argument("--output-dir", type=Path, default=REVIEW)
    args = parser.parse_args()
    roster_fields, roster = read_csv(args.roster)
    _, osm = read_csv(args.osm)
    if set(roster_fields).intersection(COORDINATE_FIELDS):
        raise ValueError("Use the commune-aligned roster before coordinate enrichment")
    enriched, review = match(roster, osm)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    write_csv(args.output_dir / "roster_with_osm_coordinates.csv", [*roster_fields, *COORDINATE_FIELDS], enriched)
    write_csv(args.output_dir / "osm_coordinate_match_review.csv", REVIEW_FIELDS, review)
    print(f"Roster rows: {len(enriched)}")
    print(dict(Counter(row["coordinate_match_status"] for row in enriched)))
    print(f"Review candidates: {len(review)}")
    print(f"Output directory: {args.output_dir.resolve()}")


if __name__ == "__main__":
    main()
