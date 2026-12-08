"""Build a dated, experimental three-month IPC snapshot for the demo frontend."""

import argparse
import json
from pathlib import Path

import duckdb
import numpy as np

CITIES = {"963": "Tanger", "961": "Tétouan", "970": "Al Hoceïma"}
MODELS = ("naive", "seasonal", "ridge")
ORIGIN = "2026-10"
# HCP bulletin tables of monthly indices by city, base 2017 = 100.
SUPPLEMENTS = (
    ("https://www.hcp.ma/file/249156/#page=4", {"2026-06": (120.2, 121.6, 125.1), "2026-07": (118.9, 120.7, 124.4)}),
    ("https://www.hcp.ma/region-marrakech/attachment/2925611/#page=6", {"2026-08": (120.0, 122.2, 126.4), "2026-09": (120.7, 122.7, 126.0)}),
    ("https://www.hcp.ma/region-marrakech/attachment/2934393/#page=2", {"2026-10": (121.4, 123.2, 125.6)}),
)
MONTHLY_CHANGE = (0.6, 0.4, -0.3)


def shift(month: str, offset: int) -> str:
    year, number = map(int, month.split("-"))
    next_year, next_month = divmod(year * 12 + number - 1 + offset, 12)
    return f"{next_year:04d}-{next_month + 1:02d}"


def features(history: list[float]) -> list[float]:
    return [1, history[-1], history[-2], history[-3], history[-12]]


def predictions(history: list[float], model: str) -> list[float]:
    if model == "naive":
        return [history[-1]] * 3
    if model == "seasonal":
        return history[-12:-9]
    train = np.asarray([features(history[:i]) for i in range(12, len(history))])
    # Penalize lag coefficients only. The intercept is unpenalized.
    penalty = np.diag([0, 5, 5, 5, 5])
    weights = np.linalg.solve(train.T @ train + penalty, train.T @ history[12:])
    extended = history.copy()
    for _ in range(3):
        extended.append(float(np.dot(features(extended), weights)))
    return extended[-3:]


def monthly_series(path: Path, city: str) -> dict[str, float]:
    with duckdb.connect() as connection:
        observations = connection.execute(
            """
            SELECT month, value FROM read_parquet(?)
            WHERE city_id = ? AND product_id = '973' AND month <= ? AND value IS NOT NULL
            ORDER BY month
            """,
            [str(path), city, ORIGIN],
        ).fetchall()
    values = dict(observations)
    if len(values) != len(observations):
        raise ValueError(f"Duplicate IPC observations for city {city}")
    city_index = list(CITIES).index(city)
    for _, months in SUPPLEMENTS:
        for month, indices in months.items():
            if month in values and values[month] != indices[city_index]:
                raise ValueError(f"Conflicting IPC observations for {city} in {month}")
            values[month] = indices[city_index]
    months = sorted(values)
    if not months or months[-1] != ORIGIN or any(shift(left, 1) != right for left, right in zip(months, months[1:])):
        raise ValueError(f"Missing months in the IPC history for city {city}")
    return {month: values[month] for month in months}


def evaluate(monthly: dict[str, float]) -> dict:
    months = list(monthly)
    history = list(monthly.values())
    origins = range(len(history) - 26, len(history) - 2)
    if origins.start < 36:
        raise ValueError("At least 36 training months are required for each backtest origin")
    scores = {}
    for model in MODELS:
        errors = [
            abs(estimated - actual)
            for origin in origins
            for estimated, actual in zip(predictions(history[:origin], model), history[origin:origin + 3])
        ]
        scores[model] = sum(errors) / len(errors)
    selected = min(scores, key=lambda model: scores[model])
    return {
        "observed": [{"month": month, "value": monthly[month]} for month in months[-24:]],
        "forecast": [
            {"month": shift(ORIGIN, step), "value": round(value, 3)}
            for step, value in enumerate(predictions(history, selected), 1)
        ],
        "selectedModel": selected,
        "scores": [{"model": model, "mae": round(score, 4)} for model, score in scores.items()],
        "backtestStart": months[origins.start - 1],
        "backtestEnd": months[origins.stop - 2],
        "backtestOrigins": len(origins),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="HCP BDS IPC candidate parquet")
    parser.add_argument("output", type=Path, help="Frontend snapshot JSON path")
    args = parser.parse_args()
    snapshot = {
        "origin": ORIGIN,
        "baseYear": 2017,
        "sources": [
            {"label": "HCP · BDS I4166", "url": None},
            *[{"label": "HCP · Bulletin " + next(iter(months)), "url": url} for url, months in SUPPLEMENTS],
        ],
        "cities": [
            {"name": name, "monthlyChange": change, **evaluate(monthly_series(args.input, city))}
            for (city, name), change in zip(CITIES.items(), MONTHLY_CHANGE)
        ],
    }
    args.output.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
