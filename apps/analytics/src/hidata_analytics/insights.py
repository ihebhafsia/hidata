"""Deterministic proactive insights for suitable tabular datasets."""

from __future__ import annotations

import json
import math
import secrets
from collections import defaultdict
from datetime import datetime
from http import HTTPStatus
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Header, UploadFile
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from hidata_analytics.cleaning import _table
from hidata_analytics.config import Settings
from hidata_analytics.errors import PublicApiError


class InsightsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date_column: str | None = None
    metric_columns: list[str] = Field(min_length=1, max_length=10)
    category_column: str | None = None
    moving_average_window: int = Field(default=3, ge=2, le=12)
    forecast_periods: int = Field(default=3, ge=1, le=12)


def _error(
    code: str, message: str, status: int = HTTPStatus.UNPROCESSABLE_ENTITY
) -> PublicApiError:
    return PublicApiError(status_code=status, code=code, message=message)


def _number(value: object) -> float | None:
    try:
        result = float(str(value).replace(",", "").strip())
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def _date(value: object) -> datetime | None:
    text = str(value).strip().replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        return None


def _correlation(left: list[float], right: list[float]) -> float | None:
    if len(left) < 3:
        return None
    mean_left, mean_right = sum(left) / len(left), sum(right) / len(right)
    cross = sum((x - mean_left) * (y - mean_right) for x, y in zip(left, right, strict=True))
    denominator = math.sqrt(
        sum((x - mean_left) ** 2 for x in left) * sum((y - mean_right) ** 2 for y in right)
    )
    return cross / denominator if denominator else None


def _rank(magnitude: float, confidence: float, relevance: float) -> float:
    """Transparent 0-100 ranking: 45% magnitude, 35% confidence, 20% relevance."""
    return round(100 * (0.45 * min(abs(magnitude), 1) + 0.35 * confidence + 0.2 * relevance), 2)


def analyze_insights(data: bytes, request: InsightsRequest) -> dict[str, Any]:
    headers, rows = _table(data)
    requested = [*request.metric_columns]
    if request.date_column:
        requested.append(request.date_column)
    if request.category_column:
        requested.append(request.category_column)
    if any(column not in headers for column in requested):
        raise _error("INSIGHTS_COLUMN_NOT_FOUND", "An insight input column does not exist.")
    indexes = {column: headers.index(column) for column in requested}
    insights: list[dict[str, Any]] = []
    anomalies: list[dict[str, Any]] = []
    forecasts: list[dict[str, Any]] = []

    numeric_rows: dict[str, list[float | None]] = {
        metric: [_number(row[indexes[metric]]) for row in rows] for metric in request.metric_columns
    }
    relationships = []
    for position, left_name in enumerate(request.metric_columns):
        for right_name in request.metric_columns[position + 1 :]:
            pairs = [
                (left, right)
                for left, right in zip(
                    numeric_rows[left_name], numeric_rows[right_name], strict=True
                )
                if left is not None and right is not None
            ]
            coefficient = _correlation([item[0] for item in pairs], [item[1] for item in pairs])
            if coefficient is not None:
                relationships.append(
                    {
                        "left": left_name,
                        "right": right_name,
                        "correlation": coefficient,
                        "sample_size": len(pairs),
                        "method": "Pearson correlation on pairwise-complete numerical values.",
                    }
                )
                if abs(coefficient) >= 0.7:
                    insights.append(
                        {
                            "kind": "CORRELATION",
                            "title": f"{left_name} and {right_name} move together",
                            "summary": f"Pearson correlation is {coefficient:.3f}.",
                            "magnitude": abs(coefficient),
                            "confidence": min(1, len(pairs) / 30),
                            "business_relevance": 0.6,
                            "evidence": {
                                "correlation": coefficient,
                                "sample_size": len(pairs),
                                "columns": [left_name, right_name],
                            },
                            "method": (
                                "Pairwise-complete Pearson correlation; correlation does not "
                                "establish causation."
                            ),
                        }
                    )

    if request.date_column:
        buckets: dict[datetime, dict[str, float]] = defaultdict(lambda: defaultdict(float))
        for row_position, row in enumerate(rows):
            period = _date(row[indexes[request.date_column]])
            if period is None:
                continue
            for metric in request.metric_columns:
                value = numeric_rows[metric][row_position]
                if value is not None:
                    buckets[period][metric] += value
        periods = sorted(buckets)
        for metric in request.metric_columns:
            series = [
                (period, buckets[period][metric]) for period in periods if metric in buckets[period]
            ]
            values = [value for _, value in series]
            if len(values) < 2:
                continue
            previous, current = values[-2], values[-1]
            change = ((current - previous) / abs(previous) * 100) if previous else None
            moving = [
                sum(values[max(0, index - request.moving_average_window + 1) : index + 1])
                / len(values[max(0, index - request.moving_average_window + 1) : index + 1])
                for index in range(len(values))
            ]
            slope = sum(
                (index - (len(values) - 1) / 2) * (value - sum(values) / len(values))
                for index, value in enumerate(values)
            ) / sum((index - (len(values) - 1) / 2) ** 2 for index in range(len(values)))
            magnitude = abs(change or 0) / 100
            insights.append(
                {
                    "kind": "PERIOD_CHANGE",
                    "title": (
                        f"{metric} {'increased' if current >= previous else 'dropped'} "
                        f"{abs(change or 0):.1f}%"
                    ),
                    "summary": (
                        f"{metric} changed from {previous:.2f} to {current:.2f} "
                        "in the latest comparable period."
                    ),
                    "magnitude": magnitude,
                    "confidence": min(1, len(values) / 12),
                    "business_relevance": 0.9,
                    "evidence": {
                        "previous": previous,
                        "current": current,
                        "percentage_change": change,
                        "periods": [series[-2][0].isoformat(), series[-1][0].isoformat()],
                        "moving_average": moving[-1],
                    },
                    "method": (
                        "Period-over-period percentage change; "
                        f"{request.moving_average_window}-period trailing moving average."
                    ),
                }
            )
            mean = sum(values) / len(values)
            std = (
                math.sqrt(sum((value - mean) ** 2 for value in values) / (len(values) - 1))
                if len(values) > 1
                else 0
            )
            for index, value in enumerate(values):
                z_score = (value - mean) / std if std else 0
                if abs(z_score) >= 2:
                    anomalies.append(
                        {
                            "kind": "SPIKE" if z_score > 0 else "DROP",
                            "column": metric,
                            "period": series[index][0].isoformat(),
                            "value": value,
                            "expected": moving[index],
                            "z_score": z_score,
                            "method": "Absolute Z-score >= 2 against complete period aggregates.",
                            "evidence": {"mean": mean, "sample_standard_deviation": std},
                        }
                    )
            if len(values) >= 6:
                intercept = sum(values) / len(values) - slope * (len(values) - 1) / 2
                residuals = [
                    value - (intercept + slope * index) for index, value in enumerate(values)
                ]
                rmse = math.sqrt(sum(item * item for item in residuals) / len(residuals))
                points = [
                    {
                        "step": step,
                        "estimate": intercept + slope * (len(values) - 1 + step),
                        "lower": intercept + slope * (len(values) - 1 + step) - 1.96 * rmse,
                        "upper": intercept + slope * (len(values) - 1 + step) + 1.96 * rmse,
                    }
                    for step in range(1, request.forecast_periods + 1)
                ]
                forecasts.append(
                    {
                        "column": metric,
                        "forecast": points,
                        "confidence": max(0, min(1, 1 - rmse / (abs(mean) + 1e-9))),
                        "uncertainty": {
                            "rmse": rmse,
                            "interval": "Approximate ±1.96 RMSE; not a probabilistic guarantee.",
                        },
                        "method": (
                            "Ordinary least-squares linear trend extrapolation over "
                            "ordered aggregates."
                        ),
                        "historical_context": {
                            "period_count": len(values),
                            "first": values[0],
                            "latest": values[-1],
                            "slope_per_period": slope,
                        },
                        "disclaimer": "Forecast estimates are uncertain scenarios, not facts.",
                    }
                )

    if request.category_column:
        for metric in request.metric_columns:
            totals: dict[str, float] = defaultdict(float)
            for row_position, row in enumerate(rows):
                value = numeric_rows[metric][row_position]
                if value is not None:
                    totals[str(row[indexes[request.category_column]])] += value
            grand = sum(totals.values())
            if grand and totals:
                leader, amount = max(totals.items(), key=lambda item: item[1])
                share = amount / grand
                insights.append(
                    {
                        "kind": "CONCENTRATION",
                        "title": f"{leader} contributes {share * 100:.1f}% of {metric}",
                        "summary": (
                            f"Primary contributing category: {leader}. "
                            f"Contribution: {share * 100:.1f}%."
                        ),
                        "magnitude": share,
                        "confidence": 1.0,
                        "business_relevance": 1.0,
                        "evidence": {
                            "category": leader,
                            "contribution": amount,
                            "total": grand,
                            "share": share,
                            "all_categories": dict(sorted(totals.items())),
                        },
                        "method": "Category sum divided by complete metric sum.",
                    }
                )
            if request.date_column:
                by_period: dict[datetime, dict[str, float]] = defaultdict(
                    lambda: defaultdict(float)
                )
                for row_position, row in enumerate(rows):
                    period = _date(row[indexes[request.date_column]])
                    value = numeric_rows[metric][row_position]
                    if period is not None and value is not None:
                        by_period[period][str(row[indexes[request.category_column]])] += value
                ordered_periods = sorted(by_period)
                if len(ordered_periods) >= 2:
                    prior = by_period[ordered_periods[-2]]
                    latest = by_period[ordered_periods[-1]]
                    prior_total, latest_total = sum(prior.values()), sum(latest.values())
                    if prior_total and latest_total:
                        categories = set(prior) | set(latest)
                        shifts = {
                            category: latest.get(category, 0) / latest_total
                            - prior.get(category, 0) / prior_total
                            for category in categories
                        }
                        leader, shift = max(shifts.items(), key=lambda item: abs(item[1]))
                        if abs(shift) >= 0.1:
                            insights.append(
                                {
                                    "kind": "CATEGORY_CHANGE",
                                    "title": (
                                        f"{leader} share changed {abs(shift) * 100:.1f} points"
                                    ),
                                    "summary": (
                                        f"{leader} had the largest category share change "
                                        "in the latest comparable period."
                                    ),
                                    "magnitude": abs(shift),
                                    "confidence": 0.8,
                                    "business_relevance": 0.8,
                                    "evidence": {
                                        "category": leader,
                                        "share_point_change": shift,
                                        "previous_period": ordered_periods[-2].isoformat(),
                                        "latest_period": ordered_periods[-1].isoformat(),
                                        "all_share_changes": shifts,
                                    },
                                    "method": (
                                        "Latest category share minus its share in the previous "
                                        "comparable period."
                                    ),
                                }
                            )

    for insight in insights:
        insight["rank_score"] = _rank(
            insight["magnitude"], insight["confidence"], insight["business_relevance"]
        )
        insight["rank_formula"] = (
            "100 x (0.45 x bounded magnitude + 0.35 x confidence + 0.20 x business relevance)"
        )
    insights.sort(key=lambda item: item["rank_score"], reverse=True)
    return {
        "row_count": len(rows),
        "inputs": request.model_dump(),
        "insights": insights,
        "anomalies": anomalies,
        "forecasts": forecasts,
        "relationships": relationships,
        "methodology": (
            "Deterministic hidata-insights-v1. Missing/invalid numerical or date values "
            "are excluded. No AI model calculates results."
        ),
    }


def create_insights_router(settings: Settings) -> APIRouter:
    router = APIRouter(tags=["internal"])

    @router.post("/internal/files/insights")
    async def insights(
        file: Annotated[UploadFile, File()],
        specification: Annotated[str, Form()],
        token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> dict[str, Any]:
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
            request = TypeAdapter(InsightsRequest).validate_python(json.loads(specification))
        except Exception as error:
            raise _error(
                "INVALID_INSIGHTS_REQUEST", "The insights specification is invalid."
            ) from error
        return analyze_insights(data, request)

    return router
