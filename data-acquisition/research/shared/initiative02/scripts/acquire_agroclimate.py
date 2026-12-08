from pathlib import Path
from datetime import datetime, timezone
import argparse
import hashlib
import json
import os
import time

import ee
import pandas as pd

BASE = Path(__file__).resolve().parents[1]

GEO = (
    BASE / "staging/geography"
    / "tta_provinces_candidates.geojson"
)

OUTPUT = BASE / "staging/agroclimate"
REPORTS = BASE / "reports"

OUTPUT.mkdir(parents=True, exist_ok=True)
REPORTS.mkdir(parents=True, exist_ok=True)

parser = argparse.ArgumentParser()
parser.add_argument("--start-year", type=int, required=True)
parser.add_argument("--end-year", type=int, required=True)
parser.add_argument(
    "--dataset",
    choices=["era5", "modis", "all"],
    default="all"
)
args = parser.parse_args()

assert 2001 <= args.start_year <= args.end_year <= 2025

if not GEO.exists():
    raise FileNotFoundError(
        "Run acquire_geography.py first"
    )

geo_bytes = GEO.read_bytes()
geo_sha = hashlib.sha256(geo_bytes).hexdigest()
geo = json.loads(geo_bytes)

assert len(geo["features"]) == 8

codes = [
    f["properties"]["province_code_candidate"]
    for f in geo["features"]
]

assert len(set(codes)) == 8

ee.Initialize(
    project=os.environ["EE_PROJECT"].strip()
)

features = []

for feature in geo["features"]:

    properties = feature["properties"]

    features.append(
        ee.Feature(
            ee.Geometry(feature["geometry"]),
            {
                "province_code": properties[
                    "province_code_candidate"
                ],
                "province_name": properties[
                    "province_name"
                ]
            }
        )
    )

regions = ee.FeatureCollection(features)

ERA5_ID = "ECMWF/ERA5_LAND/MONTHLY_AGGR"
MODIS_ID = "MODIS/061/MOD13Q1"

era5 = ee.ImageCollection(ERA5_ID)
modis = ee.ImageCollection(MODIS_ID)

ERA5_BANDS = [
    "temperature_2m",
    "temperature_2m_min",
    "temperature_2m_max",
    "volumetric_soil_water_layer_1",
    "volumetric_soil_water_layer_2",
    "volumetric_soil_water_layer_3",
    "total_precipitation_sum"
]

ERA5_NAMES = [
    "temperature_mean_c",
    "temperature_min_c",
    "temperature_max_c",
    "soil_moisture_0_7cm",
    "soil_moisture_7_28cm",
    "soil_moisture_28_100cm",
    "precipitation_mm"
]

METHOD_VERSION = "initiative02_v1"

def prepare_era5(start, end):

    collection = era5.filterDate(start, end)

    count = collection.size().getInfo()

    if count != 1:
        raise ValueError(
            f"Expected one ERA5 image, got {count}"
        )

    image = ee.Image(collection.first())

    temperatures = (
        image.select(ERA5_BANDS[:3])
        .subtract(273.15)
        .rename(ERA5_NAMES[:3])
    )

    soil = (
        image.select(ERA5_BANDS[3:6])
        .rename(ERA5_NAMES[3:6])
    )

    rain = (
        image.select("total_precipitation_sum")
        .multiply(1000)
        .rename("precipitation_mm")
    )

    result = temperatures.addBands(soil).addBands(rain)

    return result, count, image.select(
        "temperature_2m"
    ).projection()

def prepare_modis(start, end):

    collection = modis.filterDate(start, end)

    count = collection.size().getInfo()

    if count == 0:
        raise ValueError("No MODIS composites")

    def mask_quality(image):

        qa = image.select("SummaryQA")

        valid = (
            qa.eq(0)
            .And(image.select("NDVI").gte(-2000))
            .And(image.select("NDVI").lte(10000))
            .And(image.select("EVI").gte(-2000))
            .And(image.select("EVI").lte(10000))
        )

        vegetation = (
            image.select(["NDVI", "EVI"])
            .multiply(0.0001)
            .updateMask(valid)
            .rename(["ndvi_mean", "evi_mean"])
        )

        valid_band = (
            valid.unmask(0, False)
            .rename("valid_pixel_fraction")
            .toFloat()
        )

        return vegetation.addBands(valid_band)

    prepared = collection.map(mask_quality)

    result = prepared.mean()

    projection = ee.Image(
        collection.first()
    ).select("NDVI").projection()

    return result, count, projection

def extract_month(dataset, year, month):

    start = ee.Date.fromYMD(year, month, 1)
    end = start.advance(1, "month")

    if dataset == "era5":

        image, count, projection = prepare_era5(
            start, end
        )

        scale = 11132
        collection_id = ERA5_ID

    else:

        image, count, projection = prepare_modis(
            start, end
        )

        scale = 250
        collection_id = MODIS_ID

    result = image.reduceRegions(
        collection=regions,
        reducer=ee.Reducer.mean(),
        crs=projection,
        scale=scale,
        tileScale=4
    ).getInfo()

    rows = []

    retrieved_at = datetime.now(
        timezone.utc
    ).isoformat()

    for feature in result["features"]:

        row = feature["properties"]

        row.update({
            "dataset": dataset,
            "collection_id": collection_id,
            "year": year,
            "month": month,
            "period": f"{year}-{month:02d}",
            "source_image_count": count,
            "spatial_scale_m": scale,
            "boundary_sha256": geo_sha,
            "method_version": METHOD_VERSION,
            "retrieved_at": retrieved_at,
            "source_available_at": None,
            "quality_status": "pending_validation"
        })

        if dataset == "modis":

            fraction = row.get("valid_pixel_fraction")

            row["valid_pixel_pct"] = (
                fraction * 100
                if fraction is not None
                else None
            )

        rows.append(row)

    frame = pd.DataFrame(rows)

    assert len(frame) == 8
    assert set(frame["province_code"]) == set(codes)

    assert not frame.duplicated([
        "province_code", "year", "month"
    ]).any()

    return frame

datasets = (
    ["era5", "modis"]
    if args.dataset == "all"
    else [args.dataset]
)

errors = []

for dataset in datasets:

    folder = (
        OUTPUT / dataset
        / METHOD_VERSION / geo_sha[:16]
        / "monthly"
    )

    folder.mkdir(parents=True, exist_ok=True)

    for year in range(
        args.start_year, args.end_year + 1
    ):

        for month in range(1, 13):

            period = f"{year}-{month:02d}"
            path = folder / f"{period}.parquet"

            if path.exists():

                previous = pd.read_parquet(path)

                if (
                    len(previous) == 8
                    and set(previous["province_code"]) == set(codes)
                    and previous["boundary_sha256"].eq(geo_sha).all()
                    and previous["period"].eq(period).all()
                ):
                    print("SKIP:", dataset, period)
                    continue

            for attempt in range(1, 4):

                try:

                    frame = extract_month(
                        dataset, year, month
                    )

                    temp = path.with_suffix(".tmp")

                    frame.to_parquet(
                        temp, index=False
                    )

                    temp.replace(path)

                    print(
                        "OK:", dataset, period,
                        "Rows:", len(frame)
                    )

                    break

                except Exception as exc:

                    print(
                        "FAIL:", dataset, period,
                        "Attempt:", attempt, str(exc)
                    )

                    if attempt == 3:

                        errors.append({
                            "dataset": dataset,
                            "period": period,
                            "error": str(exc)
                        })

                    else:
                        time.sleep(5 * attempt)

            time.sleep(0.5)

    paths = [
        p for p in sorted(folder.glob("*.parquet"))
        if args.start_year <= int(p.stem[:4])
        <= args.end_year
    ]

    if paths:

        frame = pd.concat(
            [pd.read_parquet(p) for p in paths],
            ignore_index=True
        )

        keys = ["province_code", "year", "month"]

        assert not frame.duplicated(keys).any()

        frame = frame.sort_values(keys)

        stem = (
            f"{dataset}_{args.start_year}"
            f"_{args.end_year}_candidates"
        )

        frame.to_csv(
            OUTPUT / f"{stem}.csv",
            index=False, encoding="utf-8-sig"
        )

        frame.to_parquet(
            OUTPUT / f"{stem}.parquet",
            index=False
        )

        expected = (
            args.end_year - args.start_year + 1
        ) * 12 * 8

        print("\n===== DATASET SUMMARY =====")
        print("Dataset:", dataset)
        print("Rows:", len(frame))
        print("Expected:", expected)
        print("Provinces:", frame["province_code"].nunique())
        print("Periods:", frame["period"].nunique())

        print("\nMissing numeric values:")

        fields = ERA5_NAMES if dataset == "era5" else [
            "ndvi_mean",
            "evi_mean",
            "valid_pixel_pct"
        ]

        print(frame[fields].isna().sum().to_string())

error_path = REPORTS / (
    f"agroclimate_errors_{args.start_year}"
    f"_{args.end_year}_{args.dataset}.json"
)

error_path.write_text(
    json.dumps(errors, indent=2),
    encoding="utf-8"
)

print("\n===== ACQUISITION COMPLETE =====")
print("Errors:", len(errors))
print("Output:", OUTPUT)
