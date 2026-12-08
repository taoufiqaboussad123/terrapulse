"""Silver step 1: daily rain, soil water and heat per territory from the native CHIRPS, IMERG and ERA5-Land grids.

    python data-acquisition/research/shared/water_agriculture/extract_daily.py [chirps] [imerg] [era5]

One Parquet per source in data/lakehouse/silver/water_agriculture/ (outside Git). Missing days and half-hours stay
null. Times are UTC. Every value is an area-weighted mean of the cells that hold data; `*_coverage` is the share of the
territory those cells cover.
"""
from __future__ import annotations

import re
import sys
import warnings
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import rasterio

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import RAW, SILVER, area_mean, territories, weights  # noqa: E402

warnings.filterwarnings("ignore", category=rasterio.errors.NotGeoreferencedWarning)
WORKERS = 6
ERA5_START = pd.Timestamp("1981-01-01")       # same start as CHIRPS; the files go back to 1950
ERA5_EPOCH = pd.Timestamp("1950-01-02")       # hour 0 in the file names
SOIL_WEIGHTS = {"swvl1": .07, "swvl2": .21, "swvl3": .72}


def long(dates, t, columns: dict) -> pd.DataFrame:
    n, k = len(dates), len(t)
    out = {"geo_id": np.tile(t["geo_id"].values, n), "date": np.repeat(pd.DatetimeIndex(dates).values, k)}
    return pd.DataFrame(out | {name: np.asarray(v).reshape(n * k) for name, v in columns.items()})


def read_chirps(paths):
    out = []
    for p in paths:
        with rasterio.open(p) as s:
            a = s.read(1).astype("float32").ravel()
            a[(a == s.nodata) | (a < 0)] = np.nan
        out.append(a)
    return np.array(out)


def chirps(t):
    files = sorted((RAW / "hydroclimate/chirps_v3/rnl").glob("*/*.tif"))
    dates = [pd.Timestamp("-".join(re.search(r"(\d{4})\.(\d\d)\.(\d\d)\.tif$", f.name).groups())) for f in files]
    with rasterio.open(files[0]) as s:
        W = weights(t, s.transform, s.shape)
    chunks = [files[i:i + 800] for i in range(0, len(files), 800)]
    with ProcessPoolExecutor(WORKERS) as ex:
        x = np.concatenate(list(ex.map(read_chirps, chunks)))
    mean, area = area_mean(W, x)
    cal = pd.date_range(dates[0], dates[-1])
    pos = cal.get_indexer(dates)
    full, cov = np.full((len(cal), len(t)), np.nan), np.zeros((len(cal), len(t)))
    full[pos], cov[pos] = mean, area / (t["area_km2"].values * 1e6)
    return long(cal, t, {"rain_mm": full, "coverage": np.clip(cov, 0, 1)})


def read_imerg(args):
    path, W = args
    with rasterio.open(path) as s:
        bands = [(i + 1, d) for i, d in enumerate(s.descriptions) if d.endswith("_precipitation")]
        a = s.read([i for i, _ in bands]).astype("float32").reshape(len(bands), -1)
        a[a == s.nodata] = np.nan
    mean, area = area_mean(W, a)
    return pd.to_datetime([d[:14] for _, d in bands], format="%Y%m%d%H%M%S"), mean, area


def imerg(t):
    files = sorted((RAW / "hydroclimate/imerg_v07").rglob("*.tif"))
    with rasterio.open(files[0]) as s:
        W = weights(t, s.transform, s.shape)
    with ProcessPoolExecutor(WORKERS) as ex:
        parts = list(ex.map(read_imerg, [(f, W) for f in files]))
    times = pd.DatetimeIndex(np.concatenate([p[0] for p in parts]))
    rate, area = np.concatenate([p[1] for p in parts]), np.concatenate([p[2] for p in parts])
    first = ~times.duplicated()
    slots = pd.date_range(times.min().normalize(), times.max().normalize() + pd.Timedelta("23h30min"), freq="30min")
    pos = slots.get_indexer(times[first])
    full = np.full((len(slots), len(t)), np.nan)
    full[pos] = rate[first]
    cov = np.zeros_like(full)
    cov[pos] = area[first] / (t["area_km2"].values * 1e6)
    depth = pd.DataFrame(full * .5)                          # mm/h over half an hour -> mm
    day = lambda a: a.reshape(-1, 48, len(t))                # noqa: E731
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        cols = {"rain_mm": day(depth.values).sum(axis=1), "peak_30min_mmh": day(full).max(axis=1)}
        # A window is dated by its last half-hour and must be complete; a day with a missing slot keeps no maximum.
        for hours in (1, 3, 6, 24):
            cols[f"peak_{hours}h_mm"] = day(depth.rolling(2 * hours, min_periods=2 * hours).sum().values).max(axis=1)
    cols["valid_slots"] = np.isfinite(day(full)).sum(axis=1)
    cols["coverage"] = np.clip(day(cov).max(axis=1), 0, 1)
    print(f"imerg: {len(times)} bands, {(~first).sum()} repeated, {len(slots) - first.sum()} half-hours absent")
    return long(slots[::48], t, cols)


def read_nc(path, var):
    first, last = (int(x) for x in Path(path).stem.split("_")[-2:])          # hours since ERA5_EPOCH, from the file name
    # GDAL keeps only 32,768 bands by default and drops the end of these 33,792-hour files without an error.
    with rasterio.Env(GDAL_MAX_BAND_COUNT=65536), rasterio.open(f"netcdf:{Path(path).as_posix()}:{var}") as s:
        if s.count != last - first:
            raise ValueError(f"{path}: {s.count} hours read, {last - first} expected")
        start = pd.Timestamp(re.search(r"since (.+)", s.tags()["time#units"]).group(1))
        if start != ERA5_EPOCH + pd.Timedelta(hours=first):
            raise ValueError(f"{path}: starts {start}, not at the hour of its name")
        a = s.read().astype("float32")
        return pd.date_range(start, periods=s.count, freq="h"), a.reshape(s.count, -1), s.transform, s.shape


def svp(c):
    """Saturation vapour pressure, kPa (Tetens, FAO-56)."""
    return .6108 * np.exp(17.27 * c / (c + 237.3))


def daily(a, how):
    d = a[: len(a) // 24 * 24].reshape(-1, 24, a.shape[1])
    return getattr(d, how)(axis=1)                           # plain mean/min/max: one missing hour gives a missing day


def era5_block(args):
    family, path, W = args
    out = {}
    if family == "temperature":
        times, t2, *_ = read_nc(path, "t2m")
        t2 -= 273.15
        _, d2, *_ = read_nc(path, "d2m")
        d2 -= 273.15
        cells = {"t_mean_c": daily(t2, "mean"), "t_min_c": daily(t2, "min"), "t_max_c": daily(t2, "max"),
                 "vpd_kpa": daily(np.maximum(svp(t2) - svp(d2), 0), "mean")}
        for k, v in cells.items():
            out[k], area = area_mean(W, v)
        out["_area"] = area
        return times[::24][: len(times) // 24], out
    if family == "soil_water":
        root = 0
        for var, w in SOIL_WEIGHTS.items():
            times, a, *_ = read_nc(path, var)
            d = daily(a, "mean")
            root = root + w * d
            if var == "swvl2":
                out["soil_7_28cm_m3m3"], _ = area_mean(W, d)
        out["soil_0_100cm_m3m3"], _ = area_mean(W, root)
        return times[::24][: len(times) // 24], out
    times, a, *_ = read_nc(path, "tp")
    out["hourly_mm"], _ = area_mean(W, a * 1000)
    return times, out


def era5(t):
    base = RAW / "hydroclimate/era5_land/arco"
    sample = next((base / "soil_water").glob("*.nc"))
    _, _, tr, shape = read_nc(sample, "swvl1")
    W = weights(t, tr, shape)
    jobs = []
    for family in ("temperature", "soil_water", "pressure_precipitation"):
        for p in sorted((base / family).glob("*.nc")):
            end = ERA5_EPOCH + pd.Timedelta(hours=int(p.stem.split("_")[-1]))
            if end > ERA5_START:
                jobs.append((family, p, W))
    with ProcessPoolExecutor(WORKERS) as ex:
        res = list(ex.map(era5_block, jobs))
    frames = []
    for family in ("temperature", "soil_water"):
        parts = [r for j, r in zip(jobs, res) if j[0] == family]
        dates = pd.DatetimeIndex(np.concatenate([p[0] for p in parts]))
        cols = {k: np.concatenate([p[1][k] for p in parts]) for k in parts[0][1]}
        if "_area" in cols:
            cols["coverage"] = np.clip(cols.pop("_area") / (t["area_km2"].values * 1e6), 0, 1)
        frames.append(long(dates, t, cols))
    parts = [r for j, r in zip(jobs, res) if j[0] == "pressure_precipitation"]
    times = pd.DatetimeIndex(np.concatenate([p[0] for p in parts]))
    # Each value is the depth of the hour that ends at its timestamp, so 00:00 belongs to the day before.
    rain = pd.DataFrame(np.concatenate([p[1]["hourly_mm"] for p in parts]), index=times - pd.Timedelta("1h"))
    g = rain.groupby(rain.index.normalize())
    total = g.sum(min_count=24)
    frames.append(long(total.index, t, {"rain_mm": total.values}))
    d = frames[0]
    for f in frames[1:]:
        d = d.merge(f, on=["geo_id", "date"], how="outer")
    d = d[d["date"] >= ERA5_START]
    if d["date"].nunique() != (d["date"].max() - ERA5_START).days + 1:
        raise ValueError("ERA5-Land: days are absent between the files")
    return d.sort_values(["date", "geo_id"]).reset_index(drop=True)


def main(argv=None) -> int:
    names = (argv or sys.argv[1:]) or ["chirps", "imerg", "era5"]
    t = territories()
    SILVER.mkdir(parents=True, exist_ok=True)
    for name in names:
        d = {"chirps": chirps, "imerg": imerg, "era5": era5}[name](t)
        tmp = SILVER / f"{name}_daily.parquet.tmp"
        d.to_parquet(tmp, index=False, compression="zstd")
        tmp.replace(SILVER / f"{name}_daily.parquet")
        print(name, d.shape, d["date"].min().date(), d["date"].max().date(), d.isna().mean().round(4).to_dict(), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
