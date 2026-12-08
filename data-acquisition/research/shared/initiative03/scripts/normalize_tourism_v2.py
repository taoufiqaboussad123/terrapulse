from pathlib import Path
import pandas as pd
import unicodedata
import re

BASE = Path(__file__).resolve().parents[1]
OUTPUT = BASE / "staging/tourism"
REPORTS = BASE / "reports"

inventory = pd.read_csv(
    REPORTS / "tourism_ocr_table_inventory.csv"
)

GEO = {
    "tanger": "TANGER",
    "tetouan": "TETOUAN",
    "al hoceima": "AL_HOCEIMA",
    "chefchaouen": "CHEFCHAOUEN",
    "larache": "LARACHE",
    "mdiq-fnideq": "MDIQ_FNIDEQ",
    "m'diq-fnideq": "MDIQ_FNIDEQ",
    "asilah": "ASILAH",
    "assilah": "ASILAH"
}

def norm(text):

    return "".join(
        c for c in unicodedata.normalize(
            "NFKD", str(text).lower()
        )
        if not unicodedata.combining(c)
    ).replace("\u2219", "-").replace("\u2212", "-")


def integer(tokens):

    values = tokens.sort_values("x")["s"].tolist()

    if not values:
        raise ValueError("Empty numeric cell")

    raw = " ".join(values)

    if not re.fullmatch(
        r"\d+(?: \d{3})*", raw
    ):
        raise ValueError("Invalid integer: " + raw)

    return int(raw.replace(" ", "")), raw


observations = []
rejections = []
checks = []
accepted_pages = set()

for _, source in inventory.iterrows():

    try:

        year, month = map(
            int, source["period"].split("-")
        )

        text = norm(
            (BASE / source["text_file"])
            .read_text(encoding="utf-8")
        )

        if "nuitees par principale destination" not in text:
            continue

        if "durant le mois de" in text:
            aggregation = "monthly"

        elif (
            "durant la periode de" in text
            and "janvier" in text
        ):
            aggregation = "ytd"

        else:
            raise ValueError(
                "Aggregation not confirmed"
            )

        d = pd.read_csv(
            BASE / source["tokens_file"],
            sep="\t"
        ).dropna(subset=["text"])

        d = d[d["conf"] >= 0].copy()

        d["s"] = d["text"].map(norm)
        d["x"] = d["left"] + d["width"]/2
        d["y"] = d["top"] + d["height"]/2

        headers = []

        for _, label in d[
            d["s"].eq("destination")
        ].iterrows():

            line = d[
                (abs(d["y"]-label["y"]) <= 22)
                & (d["x"] > label["x"])
                & (d["x"] < label["x"]+1400)
            ]

            previous = line[
                line["s"].eq(str(year-1))
            ]

            current = line[
                line["s"].eq(str(year))
            ]

            variation = line[
                line["s"].eq("vs")
            ]

            if (
                len(previous) == 1
                and len(current) == 1
                and len(variation) == 1
            ):

                x1 = previous.iloc[0]["x"]
                x2 = current.iloc[0]["x"]
                xv = variation.iloc[0]["x"]

                if label["x"] < x1 < x2 < xv:

                    headers.append((
                        label["y"],
                        x1, x2, xv
                    ))

        if len(headers) != 1:

            raise ValueError(
                "Two-year table header not confirmed"
            )

        hy, x1, x2, xv = headers[0]

        gap = x2-x1
        boundary = (x1+x2)/2
        right = (x2+xv)/2
        left = x1-gap*0.65

        label_tokens = d[
            (d["x"] < left)
            & (d["y"] > hy+20)
        ]

        totals = label_tokens[
            label_tokens["s"].eq("total")
        ]

        if totals.empty:
            raise ValueError("Table end not confirmed")

        end_y = totals["y"].min()

        label_tokens = label_tokens[
            label_tokens["y"] < end_y-15
        ]

        pending = []

        for _, token in label_tokens.iterrows():

            row_y = token["y"]

            label_row = label_tokens[
                abs(label_tokens["y"]-row_y) <= 14
            ].sort_values("x")

            geo = " ".join(
                label_row["s"].tolist()
            )

            if geo not in GEO:
                continue

            # Only process the first token of each label.

            if token.name != label_row.index[0]:
                continue

            try:

                row = d[
                    abs(d["y"]-row_y) <= 14
                ]

                a = row[
                    (row["x"] >= left)
                    & (row["x"] < boundary)
                ]

                b = row[
                    (row["x"] >= boundary)
                    & (row["x"] < right)
                ]

                variation_tokens = row[
                    (row["x"] >= right)
                    & (row["x"] < xv+gap*0.65)
                ].sort_values("x")

                vraw = "".join(
                    variation_tokens["s"].tolist()
                )

                if not re.fullmatch(
                    r"[+-]?\d+(?:[.,]\d+)?%",
                    vraw
                ):
                    raise ValueError(
                        "Variation not confirmed: "+vraw
                    )

                v1, raw1 = integer(a)
                v2, raw2 = integer(b)

                if v1 <= 0:
                    raise ValueError(
                        "Undefined annual comparison"
                    )

                published_change = float(
                    vraw.replace("%", "")
                    .replace(",", ".")
                )

                computed_change = (
                    (v2/v1-1)*100
                )

                error = abs(
                    computed_change-published_change
                )

                passed = error <= 1.0

                checks.append({
                    "period": source["period"],
                    "sha256": source["sha256"],
                    "source_page": source["source_page"],
                    "geo_code": GEO[geo],
                    "previous_value": v1,
                    "current_value": v2,
                    "published_change": published_change,
                    "computed_change": computed_change,
                    "gap_pp": error,
                    "status": "PASS" if passed else "REJECT"
                })

                if not passed:
                    raise ValueError(
                        "Annual variation mismatch"
                    )

                confidence = min(
                    a["conf"].min(),
                    b["conf"].min(),
                    label_row["conf"].min()
                )

                if confidence < 60:
                    raise ValueError(
                        "Low OCR confidence"
                    )

                for y, value, raw in [
                    (year-1, v1, raw1),
                    (year, v2, raw2)
                ]:

                    if y < 2019:
                        continue

                    period = pd.Period(
                        f"{y}-{month:02d}", freq="M"
                    )

                    pending.append({
                        "publisher": "Observatoire du Tourisme",
                        "geo_type": "tourism_destination",
                        "geo_code": GEO[geo],
                        "geography": geo,
                        "indicator": "hotel_nights",
                        "period": str(period),
                        "period_start": (
                            f"{y}-01-01"
                            if aggregation == "ytd"
                            else str(period.start_time.date())
                        ),
                        "period_end": str(period.end_time.date()),
                        "aggregation": aggregation,
                        "value": value,
                        "raw_value": raw,
                        "unit": "night",
                        "precision": "as_published",
                        "publication_vintage": source["period"],
                        "source_document": source["source_document"],
                        "source_page": source["source_page"],
                        "source_line": None,
                        "source_row_y": float(row_y),
                        "sha256": source["sha256"],
                        "published_at": None,
                        "source_url": None,
                        "ocr_confidence": float(confidence),
                        "extraction_method": "ocr_coordinate_table",
                        "observation_type": "official_candidate",
                        "quality_status": "pending_visual_review"
                    })

            except Exception as exc:

                rejections.append({
                    "period": source["period"],
                    "sha256": source["sha256"],
                    "source_page": source["source_page"],
                    "geo_code": GEO[geo],
                    "reason": str(exc)
                })

        observations.extend(pending)

        if pending:

            accepted_pages.add((
                source["sha256"],
                source["source_page"]
            ))

    except Exception as exc:

        rejections.append({
            "period": source["period"],
            "sha256": source["sha256"],
            "source_page": source["source_page"],
            "geo_code": None,
            "reason": str(exc)
        })

df = pd.DataFrame(observations)

pd.DataFrame(rejections).to_csv(
    REPORTS / "tourism_v2_rejected.csv",
    index=False
)

pd.DataFrame(checks).to_csv(
    REPORTS / "tourism_v2_variation_checks.csv",
    index=False
)

print("\n===== TOURISM V2 OCR =====")
print("Accepted pages:", len(accepted_pages))
print("Source observations:", len(df))
print("Rejected rows/pages:", len(rejections))

if not df.empty:

    df.to_parquet(
        OUTPUT / "tourism_v2_provenance.parquet",
        index=False
    )

    print("\nBY DESTINATION:")
    print(df["geo_code"].value_counts())

    print("\nBY AGGREGATION:")
    print(df["aggregation"].value_counts())

    print("\nBY YEAR:")
    print(df["period"].str[:4].value_counts().sort_index())

if checks:

    print("\nVARIATION CHECKS:")
    print(pd.DataFrame(checks)["status"].value_counts())

if rejections:

    print("\nREJECTION REASONS:")
    print(pd.DataFrame(rejections)["reason"].value_counts())
