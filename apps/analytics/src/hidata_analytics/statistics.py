"""Deterministic descriptive and relationship statistics for tabular data."""

from __future__ import annotations

import json
import math
import secrets
from collections import Counter
from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, File, Form, Header, UploadFile
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from hidata_analytics.cleaning import _table
from hidata_analytics.config import Settings
from hidata_analytics.errors import PublicApiError


class StatisticsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    columns: list[str] = Field(min_length=1, max_length=20)
    percentiles: list[float] = Field(default=[5, 25, 50, 75, 95], max_length=20)
    histogram_bins: int = Field(default=10, ge=1, le=50)


def _error(
    code: str, message: str, status: int = HTTPStatus.UNPROCESSABLE_ENTITY
) -> PublicApiError:
    return PublicApiError(status_code=status, code=code, message=message)


def _percentile(sorted_values: list[float], percentile: float) -> float:
    """R-7/NumPy-linear quantile: h=(n-1)*p with linear interpolation."""
    if len(sorted_values) == 1:
        return sorted_values[0]
    position = (len(sorted_values) - 1) * percentile / 100
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return sorted_values[lower]
    return sorted_values[lower] + (sorted_values[upper] - sorted_values[lower]) * (position - lower)


def _histogram(values: list[float], bins: int) -> list[dict[str, float | int]]:
    low, high = min(values), max(values)
    if low == high:
        return [{"lower": low, "upper": high, "count": len(values)}]
    width = (high - low) / bins
    counts = [0] * bins
    for value in values:
        counts[min(int((value - low) / width), bins - 1)] += 1
    return [
        {
            "lower": low + index * width,
            "upper": high if index == bins - 1 else low + (index + 1) * width,
            "count": count,
        }
        for index, count in enumerate(counts)
    ]


def _pair(
    values_x: list[float | None], values_y: list[float | None]
) -> dict[str, float | int | None]:
    pairs = [
        (x, y) for x, y in zip(values_x, values_y, strict=True) if x is not None and y is not None
    ]
    count = len(pairs)
    if count < 2:
        return {"count": count, "covariance": None, "correlation": None}
    mean_x = sum(x for x, _ in pairs) / count
    mean_y = sum(y for _, y in pairs) / count
    cross = sum((x - mean_x) * (y - mean_y) for x, y in pairs)
    covariance = cross / (count - 1)
    sum_x = sum((x - mean_x) ** 2 for x, _ in pairs)
    sum_y = sum((y - mean_y) ** 2 for _, y in pairs)
    denominator = math.sqrt(sum_x * sum_y)
    return {
        "count": count,
        "covariance": covariance,
        "correlation": cross / denominator if denominator else None,
    }


def analyze_statistics(data: bytes, request: StatisticsRequest) -> dict[str, object]:
    headers, rows = _table(data)
    if len(set(request.columns)) != len(request.columns):
        raise _error("DUPLICATE_COLUMNS", "Each input column must be selected once.")
    if any(column not in headers for column in request.columns):
        missing = next(column for column in request.columns if column not in headers)
        raise _error("STATISTICS_COLUMN_NOT_FOUND", f"Column '{missing}' does not exist.")
    if any(not 0 <= percentile <= 100 for percentile in request.percentiles):
        raise _error("INVALID_PERCENTILE", "Percentiles must be between 0 and 100.")

    indexes = {column: headers.index(column) for column in request.columns}
    parsed: dict[str, list[float | None]] = {}
    invalid: dict[str, int] = {}
    for column, index in indexes.items():
        output: list[float | None] = []
        invalid[column] = 0
        for row in rows:
            raw = row[index].strip()
            if not raw:
                output.append(None)
                continue
            try:
                value = float(raw.replace(",", ""))
                if not math.isfinite(value):
                    raise ValueError
                output.append(value)
            except ValueError:
                output.append(None)
                invalid[column] += 1
        parsed[column] = output

    summaries: list[dict[str, object]] = []
    for column in request.columns:
        numeric = [value for value in parsed[column] if value is not None]
        if not numeric:
            raise _error("NO_NUMERIC_VALUES", f"Column '{column}' has no numeric values.")
        ordered = sorted(numeric)
        count = len(numeric)
        mean = sum(numeric) / count
        sample_variance = (
            sum((value - mean) ** 2 for value in numeric) / (count - 1) if count > 1 else None
        )
        stddev = math.sqrt(sample_variance) if sample_variance is not None else None
        frequencies = Counter(numeric)
        highest = max(frequencies.values())
        modes = sorted(value for value, frequency in frequencies.items() if frequency == highest)
        q1, median, q3 = (_percentile(ordered, item) for item in (25, 50, 75))
        iqr = q3 - q1
        lower_fence, upper_fence = q1 - 1.5 * iqr, q3 + 1.5 * iqr
        outliers = [
            {
                "row": row_index + 1,
                "value": value,
                "z_score": (value - mean) / stddev if stddev else None,
            }
            for row_index, value in enumerate(parsed[column])
            if value is not None and (value < lower_fence or value > upper_fence)
        ]
        summaries.append(
            {
                "column": column,
                "row_count": len(rows),
                "valid_count": count,
                "missing_count": len(rows) - count - invalid[column],
                "invalid_count": invalid[column],
                "missing_policy": (
                    "Blank and invalid values are excluded; counts are reported separately."
                ),
                "mean": mean,
                "median": median,
                "mode": modes,
                "mode_frequency": highest,
                "variance": sample_variance,
                "standard_deviation": stddev,
                "minimum": ordered[0],
                "maximum": ordered[-1],
                "quartiles": {"q1": q1, "q2": median, "q3": q3},
                "percentiles": {
                    str(item): _percentile(ordered, item) for item in request.percentiles
                },
                "iqr": iqr,
                "histogram": _histogram(numeric, request.histogram_bins),
                "outlier_method": "Tukey fences: values below Q1-1.5*IQR or above Q3+1.5*IQR.",
                "outlier_fences": {"lower": lower_fence, "upper": upper_fence},
                "outliers": outliers,
                "z_score_method": "(value - arithmetic mean) / sample standard deviation (n-1).",
            }
        )

    relationships = []
    for left_index, left in enumerate(request.columns):
        for right in request.columns[left_index + 1 :]:
            relationships.append(
                {"column_x": left, "column_y": right, **_pair(parsed[left], parsed[right])}
            )
    return {
        "input_columns": request.columns,
        "row_count": len(rows),
        "methodology": {
            "variance": (
                "Unbiased sample variance with denominator n-1; undefined for fewer "
                "than two values."
            ),
            "percentiles": "R-7 linear interpolation at h=(n-1)*p.",
            "covariance": "Pairwise-complete unbiased sample covariance with denominator n-1.",
            "correlation": "Pairwise-complete Pearson product-moment correlation.",
            "reproducibility": (
                "Deterministic hidata-statistics-v1; no random sampling or AI calculation."
            ),
        },
        "columns": summaries,
        "relationships": relationships,
    }


def create_statistics_router(settings: Settings) -> APIRouter:
    router = APIRouter(tags=["internal"])

    @router.post("/internal/files/statistics")
    async def statistics(
        file: Annotated[UploadFile, File()],
        specification: Annotated[str, Form()],
        token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> dict[str, object]:
        if token is None or not secrets.compare_digest(
            token, settings.service_token.get_secret_value()
        ):
            raise _error(
                "SERVICE_UNAUTHORIZED",
                "A valid service credential is required.",
                HTTPStatus.UNAUTHORIZED,
            )
        data = await file.read(settings.max_file_size_bytes + 1)
        await file.close()
        try:
            request = TypeAdapter(StatisticsRequest).validate_python(json.loads(specification))
        except Exception as error:
            raise _error(
                "INVALID_STATISTICS_REQUEST", "The statistics specification is invalid."
            ) from error
        return analyze_statistics(data, request)

    return router
