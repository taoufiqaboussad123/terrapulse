from pathlib import Path
from datetime import datetime, timezone

import requests
import hashlib
import json
import pandas as pd
import unicodedata
import re

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw" / "geography"
OUTPUT = BASE / "staging" / "geography"
REPORTS = BASE / "reports"

for folder in [RAW, OUTPUT, REPORTS]:
    folder.mkdir(parents=True, exist_ok=True)

PROVINCES = {
    "prefectureoftangierassilah": ("1511", "Tanger-Assilah"),
    "fahsanjraprovince": ("1227", "Fahs-Anjra"),
    "prefecturedemdiqfnideq": ("1573", "Mdiq-Fnideq"),
    "tetouanprovince": ("1571", "Tetouan"),
    "laracheprovince": ("1331", "Larache"),
    "chefchaouenprovince": ("1151", "Chefchaouen"),
    "provincedouezzane": ("1405", "Ouezzane"),
    "alhoceimaprovince": ("1051", "Al Hoceima")
}

def normalize(text):

    text = unicodedata.normalize(
        "NFKD", str(text).lower()
    )

    return re.sub(
        r"[^a-z0-9]", "", text
    )

session = requests.Session()
manifest = []
selected = []
inventory = []

for level in ["ADM1", "ADM2"]:

    url = (
        "https://www.geoboundaries.org/api/current/"
        f"gbOpen/MAR/{level}/"
    )

    response = session.get(url, timeout=60)
    response.raise_for_status()

    metadata = response.json()

    metadata_path = RAW / f"{level}_metadata.json"

    metadata_path.write_bytes(response.content)

    download_url = metadata["gjDownloadURL"]

    response = session.get(
        download_url, timeout=120
    )

    response.raise_for_status()

    content = response.content
    sha = hashlib.sha256(content).hexdigest()

    geo = response.json()

    assert geo["type"] == "FeatureCollection"

    folder = RAW / level / sha
    folder.mkdir(parents=True, exist_ok=True)

    path = folder / f"MAR_{level}.geojson"
    path.write_bytes(content)

    manifest.append({
        "publisher": "geoBoundaries",
        "level": level,
        "boundary_id": metadata.get("boundaryID"),
        "boundary_year": metadata.get(
            "boundaryYearRepresented"
        ),
        "boundary_source": metadata.get(
            "boundarySource"
        ),
        "license": metadata.get("boundaryLicense"),
        "source_url": download_url,
        "metadata_url": url,
        "sha256": sha,
        "features": len(geo["features"]),
        "retrieved_at": datetime.now(
            timezone.utc
        ).isoformat(),
        "file": str(path.relative_to(BASE))
    })

    for feature in geo["features"]:

        properties = feature["properties"]
        name = properties.get("shapeName", "")

        key = normalize(name)

        mapping = (
            PROVINCES.get(key)
            if level == "ADM2"
            else None
        )

        inventory.append({
            "level": level,
            "source_name": name,
            "normalized_name": key,
            "shape_id": properties.get("shapeID"),
            "matched": mapping is not None
        })

        if mapping:

            code, canonical_name = mapping

            selected.append({
                "type": "Feature",
                "geometry": feature["geometry"],
                "properties": {
                    "province_code_candidate": code,
                    "province_name": canonical_name,
                    "source_name": name,
                    "source_shape_id": properties.get(
                        "shapeID"
                    ),
                    "boundary_id": metadata.get(
                        "boundaryID"
                    ),
                    "boundary_sha256": sha,
                    "quality_status": "pending_validation"
                }
            })

    print(
        level,
        "Features:", len(geo["features"]),
        "Boundary ID:", metadata.get("boundaryID")
    )

pd.DataFrame(inventory).to_csv(
    REPORTS / "geography_inventory.csv",
    index=False, encoding="utf-8-sig"
)

(REPORTS / "geography_manifest.json").write_text(
    json.dumps(manifest, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

codes = [
    f["properties"]["province_code_candidate"]
    for f in selected
]

if len(selected) != 8 or len(set(codes)) != 8:

    print("REVIEW: incomplete province mapping")
    print("Matched provinces:", len(selected))

    print(
        pd.DataFrame(inventory)
        .query("level == 'ADM2'")
        ["source_name"].to_string(index=False)
    )

else:

    output = {
        "type": "FeatureCollection",
        "features": selected
    }

    (OUTPUT / "tta_provinces_candidates.geojson").write_text(
        json.dumps(output, ensure_ascii=False),
        encoding="utf-8"
    )

print("\n===== GEOGRAPHY ACQUISITION =====")
print("Matched provinces:", len(selected))
print("Unique province codes:", len(set(codes)))

for feature in selected:
    print(feature["properties"]["province_name"])
