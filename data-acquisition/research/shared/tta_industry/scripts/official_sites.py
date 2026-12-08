"""Official estate and tenant source adapters."""
import csv
import re

from bs4 import BeautifulSoup
from shapely.geometry import Point

# Google Open Location Code pair alphabet and final 5-by-4 refinement.
PLUS_ALPHABET = "23456789CFGHJMPQRVWX"


def local_plus_code(short_code, reference):
    """Recover a 4+3 local Plus Code using a same-zone reference point."""
    if not re.fullmatch(r"[23456789CFGHJMPQRVWX]{4}\+[23456789CFGHJMPQRVWX]{3}", short_code):
        raise ValueError(f"Unexpected local Plus Code: {short_code}")
    # Four omitted characters represent a one-degree cell. Select the
    # repeated solution nearest the publisher's stated industrial zone.
    latitude, longitude = 0.0, 0.0
    digits = short_code.replace("+", "")
    for index, step in enumerate((0.05, 0.0025, 0.000125)):
        latitude += PLUS_ALPHABET.index(digits[2 * index]) * step
        longitude += PLUS_ALPHABET.index(digits[2 * index + 1]) * step
    refinement = PLUS_ALPHABET.index(digits[6])
    latitude += (refinement // 4 + 0.5) * 0.000125 / 5
    longitude += (refinement % 4 + 0.5) * 0.000125 / 4
    return Point(longitude + round(reference.x - longitude),
                 latitude + round(reference.y - latitude))


PORTAL = "https://industrial-estate.gov.ma/fiche-zone.php?id="
SOURCES = {
    "gzenaya": ("Ministry of Industry and Commerce", "https://www.industrial-estate.gov.ma/fiche-zone.php?id=405&lang=en"),
    "tfz": ("Ministry of Industry and Commerce", PORTAL + "447&lang=fr"),
    "tac": ("Ministry of Industry and Commerce", "https://www.industrial-estate.gov.ma/fiche-zone.php?id=226&lang=fr"),
    "tetouan_park": ("Ministry of Industry and Commerce", PORTAL + "236&lang=fr"),
    "tetouan_martil": ("Ministry of Industry and Commerce", PORTAL + "281&lang=fr"),
    "ait_kamra": ("Ministry of Industry and Commerce", PORTAL + "200&lang=fr"),
    "loukkos": ("MEDZ", "https://www.medz.ma/fr/Agropole-du-Loukkos"),
    "apdn": ("APDN", "https://www.apdn.ma/index.php?Itemid=125&id=190&lang=fr&option=com_content&view=article"),
    "iyad": ("Iyadstyle", "https://iyadstylemorocco.com/fr/production/"),
    "finotex": ("Finotex", "https://finotextextile.com/a-propos/"),
    "zahra": ("Zahra & Zahra", "https://zahrazahra.ma/"),
    "jinane": ("Jinane Fashion", "https://jinanefashion.com/fr/about-us.html"),
    "al_majd": ("Commune de Tanger", "https://fr.tanger.ma/sites/zone-industrielle-al-majd/?type=industrial-areas"),
    "tanger_tech": ("Ministry of Industry and Commerce", "https://www.zonesindustrielles.gov.ma/fiche-zone.php?id=231&lang=fr"),
    "tmz_pole": ("Tanger Med", "https://www.tangermed.ma/fr/pole-industriel/"),
    "tmz_textile": ("Tanger Med Zones", "https://www.tangermedzones.com/en/client_list/textile-2/"),
}


def official_sites(raw, dates):
    zone_points = {}
    with (raw / "site_evidence.psv").open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="|"):
            identifier = row.pop("key")
            source, url = SOURCES[identifier]
            html = (raw / f"{identifier}.html").read_bytes()
            props = {k: v or None for k, v in row.items()}
            for field in ("is_textile_apparel", "free_zone_status"):
                props[field] = None if props[field] is None else {"true": True, "false": False}[props[field]]
            for field, convert in (("employees", int), ("area_ha", float)):
                if props[field] is not None:
                    props[field] = convert(props[field])
            props.update(site_id=f"official:{identifier}", source=source, source_url=url,
                         retrieved_date=dates[f"{identifier}.html"], evidence_file=f"{identifier}.html")
            soup = BeautifulSoup(html, "html.parser")
            marker = soup.find(id="propertyMap")
            point = None
            if marker and marker.has_attr("data-latitude") and marker.has_attr("data-longitude"):
                point = Point(float(marker["data-longitude"]), float(marker["data-latitude"]))
            elif identifier == "loukkos":
                text = soup.get_text(" ", strip=True)
                match = re.search(r"Latitude\s+(\d+\.\d+)\s+Longitude\s+(-\d+\.\d+)", text, re.I)
                if match:
                    point = Point(float(match[2]), float(match[1]))
            method = "approximate_zone_center" if point else "unverified"
            if identifier == "iyad":
                from urllib.parse import parse_qs, urlsplit
                urls = (a.get("href", "") for a in soup.find_all("a"))
                for link in urls:
                    if urlsplit(link).netloc != "www.google.com" or "/maps/search/" not in link:
                        continue
                    query = parse_qs(urlsplit(link).query).get("query", [""])[0]
                    if query.endswith(" Tangier") and "+" in query:
                        plus_code = query.split()[0]
                        point = local_plus_code(plus_code, zone_points["gzenaya"])
                        props["source_location_code"] = plus_code
                        method = "publisher_plus_code_center"
                        break
            if identifier == "tac" and re.search(r"Tanger Med Port\s*\(22\s*km\)", soup.get_text(" ", strip=True), re.I):
                props.update(port_distance_km=22, port_distance_method="publisher_reported_to_tanger_med_port")
            if point:
                zone_points[identifier] = point
            props.update(data_quality="approximate" if point else "unverified_location",
                         verification_method=method)
            yield props, point


def tenants(raw, dates, existing):
    source, base_url = SOURCES["tmz_textile"]
    seen = {}
    for page in (1, 2, 3):
        filename = "tmz_textile.html" if page == 1 else f"tmz_textile_{page}.html"
        url = base_url if page == 1 else f"{base_url}?pg={page}"
        soup = BeautifulSoup((raw / filename).read_bytes(), "html.parser")
        table = soup.find("table")
        if table is None:
            raise ValueError(f"Tanger Med Zones tenant table missing in {filename}")
        for row in table.find_all("tr"):
            cells = [cell.get_text(" ", strip=True) for cell in row.find_all("td")]
            if len(cells) != 3 or cells[0].lstrip("\ufeff") == "Company":
                continue
            name, _, activity = cells
            lower = activity.casefold()
            slug = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")
            if slug in seen:
                if cells != seen[slug]:
                    raise ValueError(f"Conflicting directory rows for {slug}")
                continue
            seen[slug] = cells
            if slug in existing:
                existing[slug]["secondary_source_url"] = url
                existing[slug]["source_activity"] = activity
                continue
            textile = True
            subsector = None
            if any(word in lower for word in ("leather", "shoe", "skin")):
                sector, subsector = "Leather and footwear", "leather_footwear"
            elif any(word in lower for word in ("clothing", "ready-to-wear", "women, men", "habillement", "gowns")):
                sector = "Apparel"
            elif "composite fabrics" in lower or "textile products" in lower:
                sector, subsector = "Technical textiles", "technical_textiles"
            elif "knit textile" in lower:
                sector, subsector = "Textile", "knitting_maille"
            elif "packaging" in lower:
                sector, subsector, textile = "Packaging", "none", False
            elif any(word in lower for word in ("textile", "fabric", "thread")):
                sector = "Textile"
            else:
                sector, textile = "Textile directory", None
            yield dict(site_id=f"tmz:{slug}", source=source, source_url=url,
                       retrieved_date=dates[filename], name=name, source_activity=activity,
                       evidence_file=filename, sector_label=sector, is_textile_apparel=textile,
                       textile_subsector=subsector, zone_type="tenant_listing",
                       export_orientation="export" if "export-oriented" in lower else None,
                       data_quality="unverified_location", verification_method="unverified"), None
