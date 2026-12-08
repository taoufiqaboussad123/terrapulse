"""Normalize an archived public Sadiqi Station fuel-price history page."""

import argparse
from datetime import date
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.parse import urljoin

SOURCE = "https://sadiqistation.com/historique"
PRICE = r"(\d+,\d{2})"


def price_range(cell: str) -> list[float] | None:
    # The first span is the level. Later spans show the change at revision.
    level = re.match(r'\s*<span class="num"[^>]*>\s*([^<]+)</span>', cell)
    if not level:
        raise ValueError("Cannot locate the price level in the source cell")
    price = level[1].strip()
    if price in {"—", "–", "-"}:
        return None
    match = re.fullmatch(PRICE + r"(?:\s*[–-]\s*" + PRICE + r")?", price)
    if not match:
        raise ValueError(f"Unexpected price level: {price}")
    low = float(match[1].replace(",", "."))
    high = float((match[2] or match[1]).replace(",", "."))
    if not 0 < low <= high:
        raise ValueError(f"Invalid price range: {price}")
    return [low, high]


def normalize(raw: bytes, captured_on: str) -> dict:
    date.fromisoformat(captured_on)
    page = raw.decode("utf-8")
    tables = re.findall(r"<table\b[^>]*>(.*?)</table>", page, re.S)
    candidates = [table for table in tables if all(re.search(r"<th\b[^>]*>\s*" + heading, table)
                  for heading in ("Date", "Gasoil", "Sans plomb", "Sources"))]
    if len(candidates) != 1:
        raise ValueError("Expected one Sadiqi Station price history table")
    rows = []
    dates = set()
    body = re.search(r"<tbody\b[^>]*>(.*?)</tbody>", candidates[0], re.S)
    if not body:
        raise ValueError("History table body is missing")
    for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", body[1], re.S):
        cells = re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S)
        if len(cells) != 4:
            raise ValueError("Unexpected history row structure")
        link = re.search(r'href="(/historique/(\d{4}-\d{2}-\d{2}))"', cells[0])
        if not link:
            raise ValueError("Missing revision date")
        effective = date.fromisoformat(link[2])
        if effective in dates or effective.isoformat() > captured_on:
            raise ValueError(f"Duplicate or future revision: {effective}")
        dates.add(effective)
        rows.append({
            "effectiveDate": effective.isoformat(),
            "diesel": price_range(cells[1]),
            "petrol": price_range(cells[2]),
            "url": urljoin(SOURCE, link[1]),
        })
    if not rows:
        raise ValueError("No prices available in the archive")
    return {
        "provider": "Sadiqi Station",
        "sourceUrl": SOURCE,
        "capturedOn": captured_on,
        "sourceSha256": sha256(raw).hexdigest(),
        "geography": "Maroc",
        "unit": "DH/L",
        "revisions": sorted(rows, key=lambda item: item["effectiveDate"], reverse=True),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--captured-on", required=True)
    args = parser.parse_args()
    dataset = normalize(args.archive.read_bytes(), args.captured_on)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.snapshot.parent, delete=False) as tmp:
        json.dump(dataset, tmp, ensure_ascii=False, indent=2)
        tmp.write("\n")
    Path(tmp.name).replace(args.snapshot)


if __name__ == "__main__":
    main()
