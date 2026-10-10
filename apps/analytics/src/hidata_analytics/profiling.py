"""Deterministic, explainable profiling for validated tabular uploads."""

from __future__ import annotations

import csv
import io
import json
import math
import re
import secrets
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from http import HTTPStatus
from typing import Annotated

from fastapi import APIRouter, File, Header, UploadFile
from openpyxl import load_workbook

from hidata_analytics.config import Settings
from hidata_analytics.errors import PublicApiError
from hidata_analytics.inspection import inspect_bytes
from hidata_analytics.schemas import (
    CategoricalDistribution,
    CategoricalDistributionValue,
    ColumnDistribution,
    DataQualityScore,
    DatasetColumnProfile,
    DatasetProfileResponse,
    FileType,
    InferredType,
    IssueSeverity,
    JsonScalar,
    NumericDistribution,
    NumericDistributionBucket,
    ProfileIssue,
    QualityDimension,
    QualityDimensions,
    QualityWeights,
)

_INTEGER_PATTERN = re.compile(r"^[+-]?\d+$")
_NUMBER_PATTERN = re.compile(
    r"^[+-]?(?:(?:\d+\.\d*)|(?:\.\d+)|(?:\d+[eE][+-]?\d+)|"
    r"(?:\d+\.\d*[eE][+-]?\d+)|(?:\.\d+[eE][+-]?\d+))$"
)
_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DATETIME_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}[T ]")
_MAX_SAMPLE_VALUES = 5
_MAX_DISTRIBUTION_VALUES = 10
_HISTOGRAM_BUCKETS = 10
_MAX_SAFE_INTEGER = 9_007_199_254_740_991
_SCORE_FORMULA = "0.35 * completeness + 0.30 * validity + 0.15 * uniqueness + 0.20 * consistency"
_WEIGHTS = QualityWeights(
    completeness=0.35,
    validity=0.30,
    uniqueness=0.15,
    consistency=0.20,
)


def _failure(status: HTTPStatus, code: str, message: str) -> PublicApiError:
    return PublicApiError(status_code=status, code=code, message=message)


@dataclass(frozen=True)
class _Table:
    file_type: FileType
    headers: list[str]
    rows: list[list[object]]
    profiled_sheet: str | None
    available_sheets: list[str]


@dataclass(frozen=True)
class _Cell:
    kind: InferredType
    value: JsonScalar
    canonical: tuple[str, str]
    numeric: Decimal | None = None


def _percentage(numerator: int, denominator: int) -> float:
    if denominator == 0:
        return 0.0
    return round((numerator / denominator) * 100, 2)


def _score(numerator: int, denominator: int) -> float:
    if denominator == 0:
        return 100.0
    return round((numerator / denominator) * 100, 2)


def _safe_float(value: Decimal) -> float | None:
    try:
        rendered = float(value)
    except (OverflowError, ValueError):
        return None
    return rendered if math.isfinite(rendered) else None


def _decimal_value(value: str) -> Decimal | None:
    try:
        parsed = Decimal(value)
    except InvalidOperation:
        return None
    rendered = _safe_float(parsed)
    if not parsed.is_finite() or rendered is None:
        return None
    # JSON numbers are IEEE-754 values in Nest and browsers. Treat values that would
    # silently round across that boundary as strings, preserving their source text.
    if parsed == parsed.to_integral() and abs(parsed) > _MAX_SAFE_INTEGER:
        return None
    if parsed != parsed.to_integral() and Decimal(str(rendered)) != parsed:
        return None
    return parsed


def _canonical_decimal(value: Decimal) -> str:
    normalized = value.normalize()
    if normalized == normalized.to_integral():
        return str(normalized.quantize(Decimal(1)))
    return format(normalized, "f")


def _numeric_cell(value: Decimal, kind: InferredType) -> _Cell:
    canonical = _canonical_decimal(value)
    if kind is InferredType.INTEGER:
        scalar: JsonScalar = int(value)
    else:
        rendered = _safe_float(value)
        if rendered is None:  # Defensive: callers only pass finite, representable decimals.
            return _string_cell(str(value))
        scalar = rendered
    return _Cell(kind=kind, value=scalar, canonical=("NUMBER", canonical), numeric=value)


def _literal_string_cell(value: str) -> _Cell:
    return _Cell(
        kind=InferredType.STRING,
        value=value,
        canonical=("STRING", value),
    )


def _string_cell(value: str) -> _Cell:
    stripped = value.strip()
    if not stripped:
        return _Cell(kind=InferredType.EMPTY, value=None, canonical=("EMPTY", ""))

    lowered = stripped.casefold()
    if lowered in {"true", "false"}:
        boolean = lowered == "true"
        return _Cell(
            kind=InferredType.BOOLEAN,
            value=boolean,
            canonical=("BOOLEAN", str(boolean).lower()),
        )

    if _DATE_PATTERN.fullmatch(stripped):
        try:
            parsed_date = date.fromisoformat(stripped)
        except ValueError:
            pass
        else:
            rendered = parsed_date.isoformat()
            return _Cell(
                kind=InferredType.DATE,
                value=rendered,
                canonical=("DATE", rendered),
            )

    if _DATETIME_PATTERN.match(stripped):
        try:
            parsed_datetime = datetime.fromisoformat(stripped.replace("Z", "+00:00"))
        except ValueError:
            pass
        else:
            rendered = parsed_datetime.isoformat()
            return _Cell(
                kind=InferredType.DATETIME,
                value=rendered,
                canonical=("DATETIME", rendered),
            )

    if _INTEGER_PATTERN.fullmatch(stripped):
        unsigned = stripped.lstrip("+-")
        # Preserve identifiers such as ZIP codes instead of silently discarding leading zeroes.
        if len(unsigned) == 1 or not unsigned.startswith("0"):
            parsed_integer = _decimal_value(stripped)
            if parsed_integer is not None:
                return _numeric_cell(parsed_integer, InferredType.INTEGER)

    if _NUMBER_PATTERN.fullmatch(stripped):
        parsed_number = _decimal_value(stripped)
        if parsed_number is not None:
            return _numeric_cell(parsed_number, InferredType.NUMBER)

    return _literal_string_cell(stripped)


def _normalize_cell(value: object) -> _Cell:
    if value is None:
        return _Cell(kind=InferredType.EMPTY, value=None, canonical=("EMPTY", ""))
    if isinstance(value, bool):
        return _Cell(
            kind=InferredType.BOOLEAN,
            value=value,
            canonical=("BOOLEAN", str(value).lower()),
        )
    if isinstance(value, datetime):
        rendered = value.isoformat()
        return _Cell(
            kind=InferredType.DATETIME,
            value=rendered,
            canonical=("DATETIME", rendered),
        )
    if isinstance(value, date):
        rendered = value.isoformat()
        return _Cell(
            kind=InferredType.DATE,
            value=rendered,
            canonical=("DATE", rendered),
        )
    if isinstance(value, int):
        parsed_integer = _decimal_value(str(value))
        if parsed_integer is not None:
            return _numeric_cell(parsed_integer, InferredType.INTEGER)
    if isinstance(value, (float, Decimal)):
        parsed_number = _decimal_value(str(value))
        if parsed_number is not None:
            return _numeric_cell(parsed_number, InferredType.NUMBER)
    return _string_cell(str(value))


def _column_names(values: list[object]) -> list[str]:
    names: list[str] = []
    for position, value in enumerate(values, start=1):
        rendered = "" if value is None else str(value).strip()
        names.append(rendered[:255] if rendered else f"column_{position}")
    return names


def _trimmed_row(values: tuple[object, ...]) -> list[object]:
    row = list(values)
    while row and (row[-1] is None or not str(row[-1]).strip()):
        row.pop()
    return row


def _read_csv(data: bytes, *, max_rows: int, max_columns: int) -> _Table:
    inspection = inspect_bytes(data)
    if inspection.column_count > max_columns:
        raise _failure(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "PROFILE_COLUMN_LIMIT_EXCEEDED",
            "The dataset contains too many columns to profile safely.",
        )
    if inspection.row_count > max_rows:
        raise _failure(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "PROFILE_ROW_LIMIT_EXCEEDED",
            "The dataset contains too many rows to profile safely.",
        )

    text = data.decode("utf-8-sig", errors="strict")
    try:
        dialect = csv.Sniffer().sniff(text[:65_536], delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text, newline=""), dialect=dialect, strict=True)
    nonempty_rows = [row for row in reader if any(field.strip() for field in row)]
    header = nonempty_rows[0]
    return _Table(
        file_type=FileType.CSV,
        headers=_column_names(list(header)),
        rows=[list(row) for row in nonempty_rows[1:]],
        profiled_sheet=None,
        available_sheets=[],
    )


def _read_xlsx(data: bytes, *, max_rows: int, max_columns: int) -> _Table:
    inspection = inspect_bytes(data)
    workbook = load_workbook(
        filename=io.BytesIO(data),
        read_only=True,
        data_only=True,
        keep_links=False,
    )
    try:
        available_sheets = [str(name) for name in workbook.sheetnames]
        for worksheet in workbook.worksheets:
            populated_rows: list[list[object]] = []
            maximum_width = 0
            for values in worksheet.iter_rows(values_only=True):
                row = _trimmed_row(tuple(values))
                if not row or not any(value is not None and str(value).strip() for value in row):
                    continue
                maximum_width = max(maximum_width, len(row))
                if maximum_width > max_columns:
                    raise _failure(
                        HTTPStatus.UNPROCESSABLE_ENTITY,
                        "PROFILE_COLUMN_LIMIT_EXCEEDED",
                        "The dataset contains too many columns to profile safely.",
                    )
                populated_rows.append(row)
                if len(populated_rows) - 1 > max_rows:
                    raise _failure(
                        HTTPStatus.UNPROCESSABLE_ENTITY,
                        "PROFILE_ROW_LIMIT_EXCEEDED",
                        "The dataset contains too many rows to profile safely.",
                    )

            if not populated_rows:
                continue
            header = populated_rows[0]
            rows = populated_rows[1:]
            width = max(maximum_width, len(header))
            headers = _column_names(header + [None] * (width - len(header)))
            normalized_rows = [row + [None] * (width - len(row)) for row in rows]
            return _Table(
                file_type=FileType.XLSX,
                headers=headers,
                rows=normalized_rows,
                profiled_sheet=str(worksheet.title),
                available_sheets=available_sheets,
            )
    finally:
        workbook.close()

    return _Table(
        file_type=inspection.file_type,
        headers=[],
        rows=[],
        profiled_sheet=None,
        available_sheets=inspection.sheet_names,
    )


def _read_table(data: bytes, *, max_rows: int, max_columns: int) -> _Table:
    inspection = inspect_bytes(data)
    if inspection.file_type is FileType.XLSX:
        return _read_xlsx(data, max_rows=max_rows, max_columns=max_columns)
    return _read_csv(data, max_rows=max_rows, max_columns=max_columns)


def _inferred_type(cells: list[_Cell]) -> InferredType:
    counts = Counter(cell.kind for cell in cells if cell.kind is not InferredType.EMPTY)
    if not counts:
        return InferredType.EMPTY

    numeric_count = counts[InferredType.INTEGER] + counts[InferredType.NUMBER]
    temporal_count = counts[InferredType.DATE] + counts[InferredType.DATETIME]
    numeric_type = InferredType.NUMBER if counts[InferredType.NUMBER] else InferredType.INTEGER
    temporal_type = InferredType.DATETIME if counts[InferredType.DATETIME] else InferredType.DATE
    candidates = [
        (counts[InferredType.STRING], 6, InferredType.STRING),
        (numeric_count, 5, numeric_type),
        (temporal_count, 4, temporal_type),
        (counts[InferredType.BOOLEAN], 3, InferredType.BOOLEAN),
    ]
    return max(candidates, key=lambda candidate: (candidate[0], candidate[1]))[2]


def _compatible(kind: InferredType, inferred: InferredType) -> bool:
    if inferred is InferredType.NUMBER:
        return kind in {InferredType.INTEGER, InferredType.NUMBER}
    if inferred is InferredType.DATETIME:
        return kind in {InferredType.DATE, InferredType.DATETIME}
    return kind is inferred


def _sample_values(cells: list[_Cell]) -> list[JsonScalar]:
    samples: list[JsonScalar] = []
    seen: set[tuple[str, str]] = set()
    for cell in cells:
        if cell.kind is InferredType.EMPTY or cell.canonical in seen:
            continue
        seen.add(cell.canonical)
        samples.append(cell.value)
        if len(samples) == _MAX_SAMPLE_VALUES:
            break
    return samples


def _scalar_sort_key(value: JsonScalar) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def _categorical_distribution(cells: list[_Cell]) -> CategoricalDistribution | None:
    nonempty = [cell for cell in cells if cell.kind is not InferredType.EMPTY]
    if not nonempty:
        return None
    counts = Counter(cell.canonical for cell in nonempty)
    representatives = {cell.canonical: cell.value for cell in nonempty}
    ordered = sorted(
        counts.items(),
        key=lambda item: (-item[1], _scalar_sort_key(representatives[item[0]])),
    )
    values = [
        CategoricalDistributionValue(
            value=representatives[canonical],
            count=count,
            percentage=_percentage(count, len(nonempty)),
        )
        for canonical, count in ordered[:_MAX_DISTRIBUTION_VALUES]
    ]
    return CategoricalDistribution(
        denominator=len(nonempty),
        values=values,
        truncated=len(ordered) > _MAX_DISTRIBUTION_VALUES,
    )


def _numeric_distribution(values: list[Decimal]) -> NumericDistribution | None:
    if not values:
        return None
    rendered = [_safe_float(value) for value in values]
    finite_values = [value for value in rendered if value is not None]
    if not finite_values:
        return None
    minimum = min(finite_values)
    maximum = max(finite_values)
    if minimum == maximum:
        return NumericDistribution(
            denominator=len(finite_values),
            buckets=[NumericDistributionBucket(lower=minimum, upper=maximum, count=len(values))],
        )

    width = (maximum - minimum) / _HISTOGRAM_BUCKETS
    counts = [0] * _HISTOGRAM_BUCKETS
    for value in finite_values:
        index = min(int((value - minimum) / width), _HISTOGRAM_BUCKETS - 1)
        counts[index] += 1
    buckets = [
        NumericDistributionBucket(
            lower=round(minimum + index * width, 6),
            upper=round(
                maximum if index == _HISTOGRAM_BUCKETS - 1 else minimum + (index + 1) * width,
                6,
            ),
            count=count,
        )
        for index, count in enumerate(counts)
    ]
    return NumericDistribution(denominator=len(finite_values), buckets=buckets)


def _numeric_statistics(
    values: list[Decimal], inferred: InferredType
) -> tuple[JsonScalar, JsonScalar, float | None, float | None, float | None]:
    if not values:
        return None, None, None, None, None
    ordered = sorted(values)
    minimum = ordered[0]
    maximum = ordered[-1]
    count = Decimal(len(ordered))
    mean = sum(ordered, start=Decimal(0)) / count
    midpoint = len(ordered) // 2
    if len(ordered) % 2:
        median = ordered[midpoint]
    else:
        median = (ordered[midpoint - 1] + ordered[midpoint]) / Decimal(2)
    variance = sum((value - mean) ** 2 for value in ordered) / count
    standard_deviation = variance.sqrt()
    if inferred is InferredType.INTEGER:
        min_value: JsonScalar = int(minimum)
        max_value: JsonScalar = int(maximum)
    else:
        min_value = _safe_float(minimum)
        max_value = _safe_float(maximum)
    return (
        min_value,
        max_value,
        _safe_float(mean),
        _safe_float(median),
        _safe_float(standard_deviation),
    )


def _column_profile(name: str, position: int, cells: list[_Cell]) -> DatasetColumnProfile:
    inferred = _inferred_type(cells)
    nonempty = [cell for cell in cells if cell.kind is not InferredType.EMPTY]
    null_count = len(cells) - len(nonempty)
    unique_count = len({cell.canonical for cell in nonempty})
    inconsistencies = [cell for cell in nonempty if not _compatible(cell.kind, inferred)]
    type_counts = Counter(cell.kind.value for cell in cells)
    type_distribution = {
        kind.value: type_counts[kind.value] for kind in InferredType if type_counts[kind.value]
    }

    compatible_numeric = [
        cell.numeric
        for cell in nonempty
        if cell.numeric is not None and _compatible(cell.kind, inferred)
    ]
    numeric_values = [value for value in compatible_numeric if value is not None]
    if inferred in {InferredType.INTEGER, InferredType.NUMBER}:
        minimum, maximum, mean, median, standard_deviation = _numeric_statistics(
            numeric_values, inferred
        )
        distribution: ColumnDistribution | None = _numeric_distribution(numeric_values)
    elif inferred in {InferredType.DATE, InferredType.DATETIME}:
        temporal_values = sorted(
            str(cell.value) for cell in nonempty if _compatible(cell.kind, inferred)
        )
        minimum = temporal_values[0] if temporal_values else None
        maximum = temporal_values[-1] if temporal_values else None
        mean = median = standard_deviation = None
        distribution = _categorical_distribution(cells)
    else:
        minimum = maximum = mean = median = standard_deviation = None
        distribution = _categorical_distribution(cells)

    return DatasetColumnProfile(
        name=name,
        position=position,
        inferred_type=inferred,
        null_count=null_count,
        null_percentage=_percentage(null_count, len(cells)),
        unique_count=unique_count,
        cardinality=round(unique_count / len(nonempty), 6) if nonempty else 0.0,
        min_value=minimum,
        max_value=maximum,
        mean=mean,
        median=median,
        standard_deviation=standard_deviation,
        sample_values=_sample_values(cells),
        type_inconsistency_count=len(inconsistencies),
        type_inconsistency_percentage=_percentage(len(inconsistencies), len(nonempty)),
        type_distribution=type_distribution,
        distribution=distribution,
    )


def _issues(
    columns: list[DatasetColumnProfile],
    *,
    row_count: int,
    duplicate_row_count: int,
) -> list[ProfileIssue]:
    issues: list[ProfileIssue] = []
    if row_count == 0:
        issues.append(
            ProfileIssue(
                code="EMPTY_DATASET",
                severity=IssueSeverity.INFO,
                message="The dataset has headers but no data rows.",
                count=0,
                percentage=0.0,
            )
        )
    if duplicate_row_count:
        issues.append(
            ProfileIssue(
                code="DUPLICATE_ROWS",
                severity=IssueSeverity.WARNING,
                message="The dataset contains repeated rows after normalized value comparison.",
                count=duplicate_row_count,
                percentage=_percentage(duplicate_row_count, row_count),
            )
        )
    for column in columns:
        if column.null_count:
            issues.append(
                ProfileIssue(
                    code="MISSING_VALUES",
                    severity=IssueSeverity.WARNING,
                    message="The column contains blank values.",
                    column=column.name,
                    count=column.null_count,
                    percentage=column.null_percentage,
                )
            )
        if column.type_inconsistency_count:
            issues.append(
                ProfileIssue(
                    code="TYPE_INCONSISTENCY",
                    severity=IssueSeverity.WARNING,
                    message=(
                        "Some non-null values do not match the column's dominant logical type."
                    ),
                    column=column.name,
                    count=column.type_inconsistency_count,
                    percentage=column.type_inconsistency_percentage,
                )
            )
        if row_count and column.unique_count == 1:
            issues.append(
                ProfileIssue(
                    code="CONSTANT_COLUMN",
                    severity=IssueSeverity.INFO,
                    message="Every non-null value in the column is the same.",
                    column=column.name,
                    count=column.unique_count,
                    percentage=100.0,
                )
            )
    name_counts = Counter(column.name for column in columns)
    for name, count in sorted(name_counts.items()):
        if count > 1:
            issues.append(
                ProfileIssue(
                    code="DUPLICATE_COLUMN_NAME",
                    severity=IssueSeverity.WARNING,
                    message="The same source column name appears more than once.",
                    column=name,
                    count=count,
                    percentage=_percentage(count, len(columns)),
                )
            )
    return issues


def _quality(
    columns: list[DatasetColumnProfile],
    *,
    row_count: int,
    duplicate_row_count: int,
) -> DataQualityScore:
    total_cells = row_count * len(columns)
    null_cells = sum(column.null_count for column in columns)
    nonnull_cells = total_cells - null_cells
    inconsistent_values = sum(column.type_inconsistency_count for column in columns)
    valid_values = nonnull_cells - inconsistent_values
    unique_rows = row_count - duplicate_row_count
    nonempty_columns = [
        column for column in columns if column.inferred_type is not InferredType.EMPTY
    ]
    inconsistent_columns = sum(
        1 for column in nonempty_columns if column.type_inconsistency_count > 0
    )
    consistent_columns = len(nonempty_columns) - inconsistent_columns

    completeness_score = _score(nonnull_cells, total_cells)
    validity_score = _score(valid_values, nonnull_cells)
    uniqueness_score = _score(unique_rows, row_count)
    consistency_score = _score(consistent_columns, len(nonempty_columns))
    aggregate = round(
        _WEIGHTS.completeness * completeness_score
        + _WEIGHTS.validity * validity_score
        + _WEIGHTS.uniqueness * uniqueness_score
        + _WEIGHTS.consistency * consistency_score,
        2,
    )

    return DataQualityScore(
        score=aggregate,
        formula=_SCORE_FORMULA,
        weights=_WEIGHTS,
        dimensions=QualityDimensions(
            completeness=QualityDimension(
                score=completeness_score,
                issue_count=null_cells,
                explanation=(
                    f"{nonnull_cells} of {total_cells} cells are non-null; only blank or missing "
                    "cells are treated as null."
                ),
            ),
            validity=QualityDimension(
                score=validity_score,
                issue_count=inconsistent_values,
                explanation=(
                    f"{valid_values} of {nonnull_cells} non-null values match their column's "
                    "inferred logical type."
                ),
            ),
            uniqueness=QualityDimension(
                score=uniqueness_score,
                issue_count=duplicate_row_count,
                explanation=(
                    f"{unique_rows} of {row_count} rows are distinct after normalized value "
                    "comparison; duplicate count excludes the first occurrence."
                ),
            ),
            consistency=QualityDimension(
                score=consistency_score,
                issue_count=inconsistent_columns,
                explanation=(
                    f"{consistent_columns} of {len(nonempty_columns)} non-empty columns contain "
                    "one compatible logical type."
                ),
            ),
        ),
    )


def profile_bytes(
    data: bytes,
    *,
    max_rows: int = 250_000,
    max_columns: int = 1_000,
) -> DatasetProfileResponse:
    """Profile validated file bytes exactly within explicit resource limits."""
    table = _read_table(data, max_rows=max_rows, max_columns=max_columns)
    normalized_rows = [[_normalize_cell(value) for value in row] for row in table.rows]
    columns = [
        _column_profile(
            name,
            position,
            [row[position] for row in normalized_rows],
        )
        for position, name in enumerate(table.headers)
    ]
    row_keys = [tuple(cell.canonical for cell in row) for row in normalized_rows]
    duplicate_row_count = len(row_keys) - len(set(row_keys))
    issues = _issues(
        columns,
        row_count=len(normalized_rows),
        duplicate_row_count=duplicate_row_count,
    )
    return DatasetProfileResponse(
        file_type=table.file_type,
        profiled_sheet=table.profiled_sheet,
        available_sheets=table.available_sheets,
        row_count=len(normalized_rows),
        column_count=len(columns),
        duplicate_row_count=duplicate_row_count,
        duplicate_row_percentage=_percentage(duplicate_row_count, len(normalized_rows)),
        quality=_quality(
            columns,
            row_count=len(normalized_rows),
            duplicate_row_count=duplicate_row_count,
        ),
        issues=issues,
        columns=columns,
    )


def create_profiling_router(settings: Settings) -> APIRouter:
    """Create the private, service-authenticated profiling endpoint."""
    router = APIRouter(tags=["internal"])

    @router.post("/internal/files/profile", response_model=DatasetProfileResponse)
    async def profile_file(
        file: Annotated[UploadFile, File(description="CSV or XLSX file")],
        service_token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> DatasetProfileResponse:
        expected_token = settings.service_token.get_secret_value()
        if service_token is None or not secrets.compare_digest(service_token, expected_token):
            raise _failure(
                HTTPStatus.UNAUTHORIZED,
                "SERVICE_UNAUTHORIZED",
                "A valid service credential is required.",
            )

        try:
            data = await file.read(settings.max_file_size_bytes + 1)
        finally:
            await file.close()
        if not data:
            raise _failure(HTTPStatus.UNPROCESSABLE_ENTITY, "EMPTY_FILE", "The file is empty.")
        if len(data) > settings.max_file_size_bytes:
            raise _failure(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                "FILE_TOO_LARGE",
                "The file exceeds the configured upload limit.",
            )
        return profile_bytes(
            data,
            max_rows=settings.profile_max_rows,
            max_columns=settings.profile_max_columns,
        )

    return router
