from pathlib import Path
import pandas as pd
import hashlib
import json
import re
import unicodedata

BASE = Path(__file__).resolve().parents[1]
REPORTS = BASE / "reports"
INPUT = BASE / "staging/ipai_history"
OUTPUT = INPUT / "table_blocks"

OUTPUT.mkdir(parents=True, exist_ok=True)

inventory = pd.read_csv(
    REPORTS / "ipai_tanger_page_inventory.csv"
)

def normalize(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", text.lower()
        )
        if not unicodedata.combining(c)
    )

records = []
review = []

for _, source in inventory.iterrows():

    path = INPUT / source["text_file"]

    text = path.read_text(encoding="utf-8")

    lines = text.splitlines()

    for i, line in enumerate(lines):

        # Exact city label, not Tanger-Tetouan.
        match = re.search(
            r"\bTanger\s{2,}"
            r"(?:Terrain urbain|Maison|Appartement|Villa)",
            line, re.I
        )

        if not match:
            continue

        position = match.start()

        start = max(0, i-15)
        end = min(len(lines), i+18)

        header = "\n".join(lines[:i])

        header_normalized = normalize(header)

        if (
            "prix" in header_normalized
            and "transactions" in header_normalized
        ):
            layout_hint = "possible_price_transaction"

        elif "indice" in header_normalized:
            layout_hint = "possible_index_variations"

        else:
            layout_hint = "manual_header_review"

        block_id = (
            f"{source['sha256'][:16]}"
            f"_p{source['page']}_l{i+1}"
        )

        block = "\n".join(
            f"{j+1:04d} | {lines[j]}"
            for j in range(start, end)
        )

        filename = block_id + ".txt"

        (OUTPUT / filename).write_text(
            block, encoding="utf-8"
        )

        records.append({
            "block_id": block_id,
            "sha256": source["sha256"],
            "source_url": source["source_url"],
            "source_page": source["page"],
            "anchor_line": i+1,
            "anchor_column": position,
            "layout_hint": layout_hint,
            "block_file": filename,
            "quality_status": "pending_header_review"
        })

        review.append(
            f"\n{'='*100}\n"
            f"BLOCK: {block_id}\n"
            f"URL: {source['source_url']}\n"
            f"LAYOUT HINT: {layout_hint}\n"
            f"\nHEADER:\n"
            + "\n".join(lines[:min(25, i)])
            + f"\n\nTABLE BLOCK:\n{block}\n"
        )

df = pd.DataFrame(records)

df.to_csv(
    REPORTS / "ipai_table_blocks_inventory.csv",
    index=False, encoding="utf-8-sig"
)

(REPORTS / "ipai_table_blocks_review.txt").write_text(
    "\n".join(review),
    encoding="utf-8"
)

print("\n===== IPAI TABLE BLOCKS =====")
print("Pages inspected:", len(inventory))
print("Blocks detected:", len(df))

if not df.empty:

    print("Documents covered:", df["sha256"].nunique())
    print("\nLAYOUT HINTS:")
    print(df["layout_hint"].value_counts())
