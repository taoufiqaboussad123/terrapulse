"""Normalize OSM nodes and industrial areas to source-located points."""
import json
import re

from shapely import from_wkb, make_valid
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union


def geometry(element):
    if element["type"] == "node":
        return Point(element["lon"], element["lat"])
    if "wkb" in element:
        return from_wkb(element["wkb"])
    if element["type"] == "way":
        coords = [(p["lon"], p["lat"]) for p in element.get("geometry", [])]
        if len(coords) >= 4 and coords[0] == coords[-1]:
            return Polygon(coords)
        return None
    rings = {"outer": [], "inner": []}
    for member in element.get("members", []):
        role = member.get("role")
        coords = [(p["lon"], p["lat"]) for p in member.get("geometry", []) if p]
        if role in rings and len(coords) >= 2:
            rings[role].append(LineString(coords))
    outer, inner = (unary_union(list(polygonize(rings[role]))) for role in ("outer", "inner"))
    return outer.difference(inner)


def classify(tags):
    values = " ".join(tags.get(k, "") for k in ("industrial", "product", "craft", "name",
                                               "name:fr", "name:en", "description")).casefold()
    rules = (
        ("leather_footwear", r"\b(leather|shoe\w*|shoemaker|tannery|tannage|cuir|chaussure\w*)\b"),
        ("technical_textiles", r"technical textile|textile technique"),
        ("home_textiles", r"home textile|textile de maison"),
        ("denim_finishing", r"denim finishing|finissage denim"),
        ("knitting_maille", r"\b(knitting|tricotage|bonneterie)\b"),
        ("weaving_spinning", r"\b(weav\w+|spinning|tissage|filature)\b"),
        ("apparel_accessories", r"apparel accessories|accessoires de confection"),
        ("cut_make_trim", r"\bcmt\b|cut.make.trim"),
    )
    matches = [subsector for subsector, pattern in rules if re.search(pattern, values)]
    if matches:
        return True, matches[0] if len(matches) == 1 else "multi_sector"
    if re.search(r"\b(textile\w*|apparel|garment\w*|clothing|confection|tailor|dressmaker|embroiderer)\b", values):
        return True, None
    if tags.get("industrial") or tags.get("product"):
        return False, "none"
    return None, None


def osm_sites(path, date, region, log):
    payload = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("remark") or not isinstance(payload.get("elements"), list):
        raise ValueError(f"Incomplete OSM extract: {path}")
    for element in sorted(payload["elements"], key=lambda e: (e["type"], e["id"])):
        tags = element.get("tags", {})
        identifier = f"osm:{element['type']}:{element['id']}"
        geom = geometry(element)
        if geom is None or geom.is_empty:
            log.append({"site_id": identifier, "issue": "no_coordinate_or_closed_footprint"})
            continue
        geom = make_valid(geom) if not geom.is_valid else geom
        clipped = geom.intersection(region)
        if clipped.is_empty:
            log.append({"site_id": identifier, "issue": "outside_tta"})
            continue
        if geom.geom_type == "Point":
            point, method = geom, "osm_node"
        else:
            point, method = clipped.centroid, "osm_polygon_centroid"
            if not clipped.covers(point):
                point, method = clipped.representative_point(), "osm_polygon_point_on_surface"
        textile, subsector = classify(tags)
        industrial = tags.get("industrial")
        estate = tags.get("landuse") == "industrial" and tags.get("man_made") != "works"
        sector = "Textile / apparel" if textile else industrial.replace("_", " ").title() if industrial else "Unclassified industry"
        yield dict(site_id=identifier, source="OpenStreetMap", retrieved_date=date,
                   source_url=f"https://www.openstreetmap.org/{element['type']}/{element['id']}",
                   name=tags.get("name") or tags.get("name:fr") or tags.get("name:ar"),
                   sector_label=sector, is_textile_apparel=textile, textile_subsector=subsector,
                   zone_type="industrial_landuse" if estate else "mapped_facility",
                   data_quality="community_mapped" if method == "osm_node" else "approximate",
                   verification_method=method, evidence_file=path.name, license="ODbL-1.0"), point
