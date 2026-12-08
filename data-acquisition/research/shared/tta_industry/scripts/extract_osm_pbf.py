"""Create a compact Overpass-shaped snapshot from the archived Geofabrik PBF."""
import argparse
import json
from pathlib import Path

import osmium
from shapely import from_wkb

BOX = (34.4, -6.3, 36.0, -2.4)
CRAFT = {"dressmaker", "tailor", "weaver", "shoemaker", "textile", "embroiderer"}


def matches(tags):
    return (tags.get("landuse") == "industrial" or tags.get("man_made") == "works"
            or ("industrial" in tags and "name" in tags) or tags.get("craft") in CRAFT)


def intersects(bounds):
    x1, y1, x2, y2 = bounds
    south, west, north, east = BOX
    return x1 <= east and x2 >= west and y1 <= north and y2 >= south


def extract(path):
    factory = osmium.geom.WKBFactory()
    elements = []
    processor = osmium.FileProcessor(path).with_locations("flex_mem").with_areas()
    processor.with_filter(osmium.filter.KeyFilter("landuse", "man_made", "industrial", "craft"))
    for item in processor:
        tags = dict(item.tags)
        if not matches(tags) or item.is_way() or item.is_relation():
            continue
        if item.is_node():
            lon, lat = item.lon, item.lat
            if intersects((lon, lat, lon, lat)):
                elements.append({"type": "node", "id": item.id, "tags": tags, "lon": lon, "lat": lat})
        else:
            geom = from_wkb(factory.create_multipolygon(item))
            if intersects(geom.bounds):
                elements.append({"type": "way" if item.from_way() else "relation",
                                 "id": item.orig_id(), "tags": tags, "wkb": geom.wkb_hex})
    return elements


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    elements = extract(args.pbf)
    args.output.write_text(json.dumps({"elements": elements}, ensure_ascii=False), encoding="utf-8")
    print(f"Extracted {len(elements)} OSM nodes and areas")
