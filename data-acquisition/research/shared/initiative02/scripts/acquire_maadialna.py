from pathlib import Path
from datetime import date, datetime, timedelta, timezone
from io import BytesIO

import argparse
import hashlib
import json
import time
import requests
import pandas as pd
from pypdf import PdfReader

BASE = Path(__file__).resolve().parents[1]
RAW = BASE / "raw" / "maadialna"
REPORTS = BASE / "reports"
STAGING = BASE / "staging" / "maadialna"

for folder in [RAW, REPORTS, STAGING]:
    folder.mkdir(parents=True, exist_ok=True)

parser = argparse.ArgumentParser()
parser.add_argument("--start", required=True)
parser.add_argument("--end", required=True)
args = parser.parse_args()

start = date.fromisoformat(args.start)
end = date.fromisoformat(args.end)

if end < start:
    raise ValueError("Invalid date range")

session = requests.Session()

session.headers.update({
    "User-Agent": "TerrapulseAI-Research/0.1"
})

manifest_path = REPORTS / "maadialna_manifest.json"

manifest = (
    json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest_path.exists()
    else []
)

known = {
    (r["observation_date"], r["sha256"])
    for r in manifest
}

errors = []
page_records = []

current = start

while current <= end:

    day = current.isoformat()

    url = (
        "https://www.maadialna.ma/"
        f"sites/default/files/barrages/{day}/fr/"
        "etat_global.pdf"
    )

    try:

        response = session.get(
            url,
            timeout=(10, 45)
        )

        if response.status_code in (404, 410):

            errors.append({
                "date": day,
                "url": url,
                "status": "not_found"
            })

            print("NOT FOUND:", day)

        elif response.status_code in (403, 429):

            errors.append({
                "date": day,
                "url": url,
                "status": response.status_code
            })

            print("ACCESS RESTRICTED:", day)
            break

        else:

            response.raise_for_status()
            content = response.content

            if not content.startswith(b"%PDF"):
                raise ValueError("Response is not PDF")

            sha = hashlib.sha256(content).hexdigest()

            reader = PdfReader(BytesIO(content))

            folder = RAW / day
            folder.mkdir(exist_ok=True)

            path = folder / f"{sha}.pdf"

            if not path.exists():
                path.write_bytes(content)

            if (day, sha) not in known:

                manifest.append({
                    "publisher": "Maa Dialna",
                    "source_url": url,
                    "resolved_url": response.url,
                    "observation_date": day,
                    "date_status": "url_inferred",
                    "published_at": None,
                    "retrieved_at": datetime.now(
                        timezone.utc
                    ).isoformat(),
                    "sha256": sha,
                    "file": str(path.relative_to(BASE)),
                    "pages": len(reader.pages),
                    "bytes": len(content),
                    "status": "downloaded"
                })

                known.add((day, sha))

            for number, page in enumerate(reader.pages, 1):

                try:

                    text = page.extract_text(
                        extraction_mode="layout"
                    ) or ""

                    text_path = (
                        folder / f"{sha}_page_{number}.txt"
                    )

                    text_path.write_text(
                        text,
                        encoding="utf-8"
                    )

                    page_records.append({
                        "date": day,
                        "sha256": sha,
                        "page": number,
                        "contains_loukkos": any(
                            name in text.lower()
                            for name in [
                                "loukkos",
                                "loukous",
                                "loukos",
                                "loukouss"
                            ]
                        ),
                        "text_length": len(text),
                        "text_file": str(
                            text_path.relative_to(BASE)
                        )
                    })

                except Exception as exc:

                    errors.append({
                        "date": day,
                        "page": number,
                        "error": str(exc)
                    })

            print("OK:", day, len(reader.pages), "pages")

    except Exception as exc:

        errors.append({
            "date": day,
            "url": url,
            "status": "failed",
            "error": str(exc)
        })

        print("FAIL:", day, str(exc))

    finally:

        tmp = manifest_path.with_suffix(".tmp")

        tmp.write_text(
            json.dumps(manifest, indent=2, ensure_ascii=False),
            encoding="utf-8"
        )

        tmp.replace(manifest_path)

    current += timedelta(days=1)

    time.sleep(1.5)

pages = pd.DataFrame(page_records)

pages.to_csv(
    REPORTS / "maadialna_page_index.csv",
    index=False
)

pd.DataFrame(manifest).to_csv(
    REPORTS / "maadialna_inventory.csv",
    index=False
)

(REPORTS / "maadialna_errors.json").write_text(
    json.dumps(errors, indent=2, ensure_ascii=False),
    encoding="utf-8"
)

print("\n===== MAADIALNA ACQUISITION =====")
print("Requested days:", (end - start).days + 1)
print("Dates archived:", len({
    r["observation_date"] for r in manifest
    if start.isoformat() <= r["observation_date"]
    <= end.isoformat()
}))
print("Documents archived:", len(manifest))
print("Pages indexed:", len(pages))
print("Errors:", len(errors))

if not pages.empty:
    print("\nLOUKKOS PAGES:")
    print(
        pages[pages["contains_loukkos"]]
        .head(10).to_string(index=False)
    )
