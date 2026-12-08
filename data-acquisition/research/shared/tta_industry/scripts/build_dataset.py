"""Build and validate the standalone TTA industrial atlas from archived inputs."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

from shapely import STRtree, union_all
from shapely.geometry import mapping

from boundaries import collection, dumps, export, geometry, RELEASE
from hcp import cee, rgph, key, numeric_code, TANGER, CEE_URL, RGPH_URL
from official_sites import official_sites, tenants, SOURCES
from osm_sites import osm_sites

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[3]
RAW = ROOT / "data/raw"
PROCESSED = ROOT / "data/processed"
RGPH = RAW / "rgph2024_population_legale.xlsx"
# Reviewed matches between a named OSM estate and an official listing.
OSM_ESTATE_MATCHES = {
    "osm:way:146382186": "official:tetouan_martil",
    "osm:way:175519318": "official:apdn",
    "osm:way:206888316": "official:tfz",
    "osm:way:262145417": "official:gzenaya",
    "osm:way:392832795": "official:tac",
    "osm:way:573232550": "official:ait_kamra",
}
FIELDS = """site_id source source_url retrieved_date name legal_name registration_id sector_code sector_label
is_textile_apparel textile_subsector province_prefecture commune zone_name zone_type latitude longitude area_ha
employment_class employees establishment_count export_orientation free_zone_status port_distance_km data_quality
verification_method license""".split()


def publish(path, value):
    with TemporaryDirectory(dir=path.parent) as stage:
        temporary = Path(stage) / path.name
        temporary.write_text(value, encoding="utf-8")
        temporary.replace(path)


def commune_data(communes, provinces, path, log):
    cee_rows, totals = cee(RAW / "hcp_cee.xlsx")
    population = rgph(path)
    codes = {f["properties"]["official_code"] for f in communes["features"]}
    province_codes = {f["properties"]["official_code"] for f in provinces["features"]}
    for layer, layer_codes in ((communes, codes), (provinces, province_codes)):
        if (layer["type"] != "FeatureCollection" or "crs" in layer
                or len(layer["features"]) != len(layer_codes)):
            raise ValueError("Expected RFC 7946 GeoJSON with unique administrative codes")
    if codes != cee_rows.keys() or province_codes != totals.keys() - {"01"} or len(province_codes) != 8:
        raise ValueError("CEE and boundary code coverage differs")
    for feature in communes["features"]:
        props = feature["properties"]
        code = props["official_code"]
        cee_name, cee_row, values = cee_rows[code]
        population_name, population_row, context = population[numeric_code(code)]
        for label, source in ((cee_name, "CEE"), (population_name, "RGPH")):
            if key(label) != key(props["name"]):
                log.append(dict(issue="label_variant_code_matched", source=source, code=code,
                                workbook_name=label, boundary_name=props["name"]))
        props.update(values)
        props.update(context, cee_source_url=CEE_URL, cee_source_row=cee_row, cee_source_name=cee_name,
                     cee_period="2023/2024", cee_method="derived_sum_of_four_arrondissements" if code == TANGER else "official_observation",
                     rgph_source_url=RGPH_URL, rgph_source_row=population_row, rgph_source_name=population_name,
                     rgph_method="official_observation", textile_subsector=None, textile_establishment_count=None)
    for feature in provinces["features"]:
        props = feature["properties"]
        code = props["official_code"]
        _, row, values = totals[code]
        group = [f["properties"] for f in communes["features"] if f["properties"]["province_code"] == code]
        for field in ("establishment_count", "for_profit_establishment_count", "industrial_establishment_count"):
            if sum(p[field] for p in group) != values[field]:
                raise ValueError(f"Commune subtotal mismatch for {code} {field}")
        props.update(values, cee_source_url=CEE_URL, cee_source_row=row, cee_period="2023/2024",
                     cee_method="official_observation")
    if sum(f["properties"]["rgph_2024_population"] for f in communes["features"]) != 4030222:
        raise ValueError("Commune populations do not reconcile with published RGPH regional total")


def site_data(communes, provinces, osm, dates, log):
    commune_props = [f["properties"] for f in communes["features"]]
    province_props = [f["properties"] for f in provinces["features"]]
    commune_shapes = [geometry(f) for f in communes["features"]]
    province_shapes = [geometry(f) for f in provinces["features"]]
    commune_index, province_index = STRtree(commune_shapes), STRtree(province_shapes)
    region = union_all(province_shapes)
    curated = list(official_sites(RAW, dates))
    existing = {re.sub(r"[^a-z0-9]+", "-", props["name"].casefold()).strip("-"): props for props, _ in curated}
    curated.extend(tenants(RAW, dates, existing))
    osm_records = osm_sites(osm, dates[osm.name], region, log)
    by_id = {props["site_id"]: i for i, (props, _) in enumerate(curated)}
    unmatched = []
    for props, point in osm_records:
        official_id = OSM_ESTATE_MATCHES.get(props["site_id"])
        if official_id is None:
            unmatched.append((props, point))
            continue
        index = by_id[official_id]
        official, official_point = curated[index]
        official["geometry_source_url"] = props["source_url"] if official_point is None else official["source_url"]
        official["secondary_source_url"] = props["source_url"]
        if official_point is None:
            official.update(data_quality=props["data_quality"], verification_method=props["verification_method"],
                            geometry_license=props["license"], geometry_evidence_file=props["evidence_file"])
            curated[index] = official, point
        log.append(dict(site_id=props["site_id"], issue="reviewed_estate_match", kept_site_id=official_id))
    # The two OSM manufacturing footprints are parts of Renault's Melloussa site.
    renault = {props["site_id"]: props for props, _ in unmatched
               if props["site_id"] in {"osm:way:206273368", "osm:way:249897145"}}
    if len(renault) == 2:
        retained, merged = "osm:way:206273368", "osm:way:249897145"
        renault[retained].update(sector_label="Automotive", is_textile_apparel=False,
                                 textile_subsector="none", secondary_source_url=renault[merged]["source_url"])
        unmatched = [(props, point) for props, point in unmatched if props["site_id"] != merged]
        log.append(dict(site_id=merged, issue="reviewed_facility_match", kept_site_id=retained))
    features = []
    ids = set()
    named = []
    for props, point in [*curated, *unmatched]:
        identifier = props["site_id"]
        if identifier in ids:
            raise ValueError(f"Duplicate site ID {identifier}")
        ids.add(identifier)
        if point is not None:
            matches = province_index.query(point, predicate="covered_by")
            if len(matches) != 1:
                log.append(dict(site_id=identifier, issue="point_outside_or_ambiguous_tta"))
                if props["source"] == "OpenStreetMap":
                    continue
                point = None
            else:
                province = province_props[matches[0]]["name"]
                if props.get("province_prefecture") not in (None, province):
                    log.append(dict(site_id=identifier, issue="province_disagreement",
                                    source_province=props["province_prefecture"], spatial_province=province))
                    point = None
                else:
                    props["province_prefecture"] = province
        if point is not None:
            matches = [commune_props[i] for i in commune_index.query(point, predicate="covered_by")
                       if commune_props[i]["province_prefecture"] == props["province_prefecture"]]
            if len(matches) == 1:
                props["commune"] = matches[0]["name"]
            else:
                log.append(dict(site_id=identifier, issue="commune_spatial_match_not_unique"))
            props.update(longitude=point.x, latitude=point.y)
            name_key = key(props.get("name") or "")
            if name_key:
                duplicate = next((prior for name, location, prior in named
                                  if name == name_key and location.distance(point) < 0.002), None)
                if duplicate:
                    log.append(dict(site_id=identifier, issue="duplicate_name_nearby", kept_site_id=duplicate))
                    continue
                named.append((name_key, point, identifier))
        else:
            props.update(data_quality="unverified_location", verification_method="unverified")
            log.append(dict(site_id=identifier, issue="missing_or_unverified_coordinates"))
        feature = dict(type="Feature", id=identifier, geometry=mapping(point) if point else None,
                       properties={**dict.fromkeys(FIELDS), **props})
        if point:
            geometry(feature)
        features.append(feature)
    return collection(features)


def download_overpass(endpoint, date):
    url = endpoint
    query = (RAW / "osm.overpass").read_bytes()
    from urllib.parse import urlencode
    request = Request(url + "?" + urlencode({"data": query.decode("utf-8")}),
                      headers={"User-Agent": "TERRAPULSE TTA industrial atlas"})
    with urlopen(request, timeout=125) as response:
        source = response.read().decode("utf-8")
    payload = json.loads(source)
    if payload.get("remark") or not isinstance(payload.get("elements"), list):
        raise ValueError("Overpass returned an incomplete extract")
    publish(RAW / "osm_overpass.json", source)
    publish(RAW / "osm_overpass_source.json", dumps({"url": url, "retrieved_date": date}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh-boundaries", action="store_true")
    parser.add_argument("--rgph", type=Path, default=RGPH)
    parser.add_argument("--overpass", metavar="ENDPOINT")
    parser.add_argument("--retrieved-date", help="ISO retrieval date for a fresh Overpass snapshot")
    args = parser.parse_args()
    if args.overpass:
        from datetime import date
        if not args.retrieved_date:
            parser.error("--overpass requires --retrieved-date")
        download_overpass(args.overpass, date.fromisoformat(args.retrieved_date).isoformat())
    PROCESSED.mkdir(exist_ok=True)
    dates = json.loads((RAW / "retrieval_dates.json").read_text(encoding="utf-8-sig"))
    osm = next((RAW / name for name in ("osm_overpass.json", "osm_geofabrik.json")
                if (RAW / name).is_file()), None)
    if osm is None:
        raise FileNotFoundError("Archive a valid Overpass or Geofabrik snapshot before building")
    if osm.name == "osm_overpass.json":
        dates[osm.name] = json.loads((RAW / "osm_overpass_source.json").read_text(encoding="utf-8"))["retrieved_date"]
    if args.refresh_boundaries:
        with TemporaryDirectory(dir=ROOT / "data") as scratch:
            communes, provinces = export(REPO, Path(scratch))
    else:
        communes, provinces = (json.loads((RAW / f"tta_{name}.geojson").read_text(encoding="utf-8"))
                               for name in ("communes", "provinces"))
    raw_communes, raw_provinces = dumps(communes), dumps(provinces)
    log = []
    commune_data(communes, provinces, args.rgph, log)
    sites = site_data(communes, provinces, osm, dates, log)
    source_urls = {f"{k}.html": url for k, (_, url) in SOURCES.items()}
    source_urls.update({f"tmz_textile_{i}.html": f"{SOURCES['tmz_textile'][1]}?pg={i}" for i in (2, 3)})
    source_urls.update({"portal.html": "https://industrial-estate.gov.ma/",
                        "tmz.html": "https://www.tangermedzones.com/",
                        "overpass_kumi_error.html": "https://overpass.kumi.systems/api/interpreter",
                        "hcp_cee.xlsx": CEE_URL, "hcp_cee_regional.pdf": "https://www.hcp.ma/region-tanger/attachment/2804762/",
                        args.rgph.name: RGPH_URL, "osm_geofabrik.json": "https://download.geofabrik.de/africa/morocco.html"})
    if osm.name == "osm_overpass.json":
        source_urls[osm.name] = json.loads((RAW / "osm_overpass_source.json").read_text(encoding="utf-8"))["url"]
    files = {p.name: p for p in RAW.iterdir() if p.is_file() and (not p.name.endswith(".geojson") or not args.refresh_boundaries)}
    files[args.rgph.name] = args.rgph
    summary = {"boundary_vintage": RELEASE, "communes": len(communes["features"]), "osm_input": osm.name  ,
               "sources": {name: {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                                  "url": source_urls.get(name), "retrieved_date": dates.get(name)}
                           for name, path in sorted(files.items())},
               "osm_geofabrik_snapshot": {
                   "archive": "morocco-261201.osm.pbf",
                   "replication_timestamp": "2026-12-01T20:58:13Z",
                   "sha256": "66b1fc1fca6b3d6043af0506b26e105b564dc09623185a8d20290db1f212bf51",
               } if osm.name == "osm_geofabrik.json" else None,
               "mapped_sites": sum(f["geometry"] is not None for f in sites["features"])}
    for field in ("province_prefecture", "sector_label", "is_textile_apparel"):
        summary[field] = dict(Counter(str(feature["properties"][field]) for feature in sites["features"]))
    summary["mapped_sites_by_province"] = dict(Counter(
        f["properties"]["province_prefecture"] for f in sites["features"] if f["geometry"] is not None))
    summary["textile_apparel_mapped"] = sum(
        f["geometry"] is not None and f["properties"]["is_textile_apparel"] is True for f in sites["features"])
    summary["issues"] = dict(Counter(item["issue"] for item in log))
    outputs = {
        RAW / "tta_communes.geojson": raw_communes,
        RAW / "tta_provinces.geojson": raw_provinces,
        PROCESSED / "tta_communes_cee.geojson": dumps(communes),
        PROCESSED / "tta_provinces_cee.geojson": dumps(provinces),
        PROCESSED / "tta_industrial_sites.geojson": dumps(sites),
        PROCESSED / "validation_log.json": dumps(log),
        PROCESSED / "manifest.json": dumps(summary),
        ROOT / "map/snapshot.js": "window.ttaSnapshot=" + dumps([communes, provinces, sites]) + ";\n",
    }
    for path, value in outputs.items():
        publish(path, value)
    print(json.dumps({k: v for k, v in summary.items() if k != "sources"}, indent=2, ensure_ascii=True))


if __name__ == "__main__":
    main()
