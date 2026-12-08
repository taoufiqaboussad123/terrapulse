"""Silver step 2: FAO WaPOR v3 water use and biomass per territory and period, for all land and for cropland.

    python data-acquisition/research/shared/water_agriculture/extract_wapor.py

Output: data/lakehouse/silver/water_agriculture/wapor_period.parquet (outside Git). Daily rates of a dekad are turned
into period totals with the real number of days. The cropland mask weights each 100 m cell by its share of ESA WorldCover
2021 class 40: it is generic cropland of one year, not a crop map. Soil moisture (RSM) is left out until its unit is
settled; the QUAL layers are counts of days, not measurements, and are left out as well.
"""
from __future__ import annotations

import calendar
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.vrt import WarpedVRT

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import LAKE, RAW, SILVER, territories, weights  # noqa: E402

# product -> (column unit of the period total, True when the file holds a daily rate)
PRODUCTS = {
    "L2-AETI-D": ("mm", True), "L2-E-D": ("mm", True), "L2-T-D": ("mm", True), "L2-I-D": ("mm", True),
    "L2-NPP-D": ("gC/m2", True), "L2-AETI-M": ("mm", False), "L2-NPP-M": ("gC/m2", False),
    "L2-AETI-A": ("mm", False), "L2-E-A": ("mm", False), "L2-T-A": ("mm", False), "L2-I-A": ("mm", False),
    "L2-TBP-A": ("kg/ha", False), "L1-RET-D": ("mm", True), "L1-PCP-D": ("mm", True)}
LAYERS = ("admin_commune", "basin")
WORKERS = 6
_G: dict = {}


def period(name):
    m = re.search(r"\.(\d{4})(?:-(\d\d))?(?:-D(\d))?\.tif$", name)
    y, mo, dk = int(m[1]), m[2] and int(m[2]), m[3] and int(m[3])
    if not mo:
        return pd.Timestamp(y, 1, 1), pd.Timestamp(y + 1, 1, 1), "annual"
    last = calendar.monthrange(y, mo)[1]
    if not dk:
        return pd.Timestamp(y, mo, 1), pd.Timestamp(y, mo, last) + pd.Timedelta("1D"), "monthly"
    start = pd.Timestamp(y, mo, 10 * dk - 9)
    return start, (pd.Timestamp(y, mo, last) + pd.Timedelta("1D") if dk == 3 else start + pd.Timedelta("10D")), "dekadal"


def grid_of(path):
    with rasterio.open(path) as s:
        return s.transform, s.shape


def cropland_share(transform, shape):
    """Share of WorldCover 2021 class 40 in each 100 m cell."""
    out = np.zeros(shape, "float32")
    tiles = sorted((LAKE / "bronze/worldcover").glob("ESA_WorldCover_10m_2021_v200_*_Map.tif"))
    if not tiles:
        raise FileNotFoundError("No ESA WorldCover 2021 tile in data/lakehouse/bronze/worldcover")
    k = 12                                                   # the 100 m cell is close to 12 WorldCover cells wide
    fine = transform * transform.scale(1 / k, 1 / k)
    for p in tiles:
        with rasterio.open(p) as s, WarpedVRT(s, crs=4326, transform=fine, width=shape[1] * k, height=shape[0] * k,
                                              resampling=Resampling.nearest, nodata=0) as v:
            for r in range(0, shape[0], 100):
                n = min(100, shape[0] - r)
                a = v.read(1, window=rasterio.windows.Window(0, r * k, shape[1] * k, n * k)) == 40
                out[r:r + n] += a.reshape(n, k, shape[1], k).mean(axis=(1, 3))
    return out


def prepare(t):
    """Label rasters (cell centre) and cell areas of the 100 m grid, cached on disk for the workers."""
    transform, shape = grid_of(next((RAW / "wapor/history/L2-AETI-D").rglob("*.tif")))
    labels = {}
    for layer, level in zip(LAYERS, ("commune", "basin")):
        idx = np.flatnonzero(t["level"].values == level)
        labels[layer] = rasterize(((t.geometry.iloc[i], i + 1) for i in idx), out_shape=shape, transform=transform, fill=0, dtype="int32")
    lat = np.radians(transform.f + (np.arange(shape[0]) + .5) * transform.e)
    cell = (111_320 * abs(transform.e)) * (111_320 * transform.a * np.cos(lat))       # m2, spherical, used as weights
    path = SILVER / "_wapor_grid.npz"
    np.savez(path, crop=cropland_share(transform, shape), area=cell.astype("float64"), **labels)
    return path


def init(path, n, coarse):
    z = np.load(path)
    _G.update(crop=z["crop"].ravel(), n=n, coarse=coarse, area=np.repeat(z["area"], z["crop"].shape[1]),
              labels={k: z[k].ravel() for k in LAYERS})


def fine_stats(a):
    """Sum of value x area and valid area for each commune and basin, all land and cropland."""
    ok = np.isfinite(a)
    v = np.where(ok, a, 0)
    out = {}
    for mask, w in (("all_land", _G["area"]), ("cropland", _G["area"] * _G["crop"])):
        num, den, tot = np.zeros((3, _G["n"] + 1))
        for lab in _G["labels"].values():
            num += np.bincount(lab, v * w, _G["n"] + 1)
            den += np.bincount(lab, ok * w, _G["n"] + 1)
            tot += np.bincount(lab, w, _G["n"] + 1)
        out[mask] = (num[1:], den[1:], tot[1:])
    return out


def one(path):
    start, end, freq = period(path.name)
    product = path.parts[-3]
    unit, rate = PRODUCTS[product]
    with rasterio.open(path) as s:
        raw = s.read(1)
        a = np.where(raw == s.nodata, np.nan, raw.astype("float64") * s.scales[0] + s.offsets[0]).ravel()
        tags = s.tags()
    if rate:
        a = a * (end - start).days
    if product.startswith("L1"):
        W = _G["coarse"][product]
        ok = np.isfinite(a)
        res = {"all_land": (W @ np.where(ok, a, 0), W @ ok.astype("float64"), None)}
    else:
        res = fine_stats(a)
    return [dict(product=product, mask=m, start=start, end=end, frequency=freq, unit=unit, num=x[0], den=x[1], tot=x[2],
                 source_updated=tags.get("source_updated"), bad=int((a < 0).sum())) for m, x in res.items()]


def main() -> int:
    t = territories()
    SILVER.mkdir(parents=True, exist_ok=True)
    grid = prepare(t)
    coarse = {p: weights(t, *grid_of(next((RAW / f"wapor/history/{p}").rglob("*.tif")))) for p in PRODUCTS if p.startswith("L1")}
    files = [f for p in PRODUCTS for f in sorted((RAW / f"wapor/history/{p}").rglob("*.tif"))]
    level, parent = t["level"].values, t["parent_geo_id"].values
    pos = {g: i for i, g in enumerate(t["geo_id"])}
    up = np.array([pos.get(p, -1) if l == "commune" else -1 for p, l in zip(parent, level)])
    com = np.flatnonzero(level == "commune")
    frames, negatives = [], 0
    with ProcessPoolExecutor(WORKERS, initializer=init, initargs=(grid, len(t), coarse)) as ex:
        for rows in ex.map(one, files, chunksize=8):
            for r in rows:
                negatives += r["bad"]
                num, den, tot = r["num"].copy(), r["den"].copy(), r["tot"]
                if tot is None:
                    tot = t["area_km2"].values * 1e6
                else:                                        # provinces and the region are the sum of their communes
                    tot = tot.copy()
                    for a in (num, den, tot):
                        np.add.at(a, up[com], a[com])
                        a[0] = a[com].sum()
                with np.errstate(invalid="ignore", divide="ignore"):
                    frames.append(pd.DataFrame({
                        "geo_id": t["geo_id"].values, "product_id": r["product"], "mask_id": r["mask"],
                        "period_start": r["start"], "period_end": r["end"], "frequency": r["frequency"], "unit": r["unit"],
                        "value": np.where(den > 0, num / den, np.nan), "valid_area_m2": den,
                        "coverage": np.clip(np.where(tot > 0, den / tot, np.nan), 0, 1),
                        "source_updated": r["source_updated"]}))
    grid.unlink()
    d = pd.concat(frames, ignore_index=True)
    d["source_updated"] = pd.to_datetime(d["source_updated"], utc=True)
    tmp = SILVER / "wapor_period.parquet.tmp"
    d.to_parquet(tmp, index=False, compression="zstd")
    tmp.replace(SILVER / "wapor_period.parquet")
    print(d.shape, "negative cells:", negatives)
    print(d.groupby(["product_id", "mask_id"]).agg(periods=("period_start", "nunique"), first=("period_start", "min"),
                                                    last=("period_end", "max"), nulls=("value", lambda s: s.isna().mean())).to_string())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
