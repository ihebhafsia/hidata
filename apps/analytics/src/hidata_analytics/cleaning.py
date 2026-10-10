"""Deterministic, non-destructive tabular cleaning engine."""

from __future__ import annotations

import csv
import io
import json
import secrets
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation
from http import HTTPStatus
from statistics import mean, median
from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, Header, UploadFile
from openpyxl import load_workbook
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

from hidata_analytics.config import Settings
from hidata_analytics.errors import PublicApiError
from hidata_analytics.inspection import inspect_bytes
from hidata_analytics.schemas import FileType


class Operation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type: Literal[
        "REMOVE_DUPLICATES",
        "DROP_ROWS",
        "DROP_COLUMNS",
        "RENAME_COLUMN",
        "FILL_MISSING",
        "TRIM_WHITESPACE",
        "NORMALIZE_CASE",
        "CONVERT_TYPE",
        "NORMALIZE_DATE",
        "NORMALIZE_NUMERIC",
        "RESTORE_VERSION",
    ]
    column: str | None = None
    columns: list[str] | None = None
    value: str | int | float | bool | None = None
    strategy: Literal["MEAN", "MEDIAN", "MODE", "CUSTOM"] | None = None
    case: Literal["LOWER", "UPPER", "TITLE"] | None = None
    target_type: Literal["STRING", "INTEGER", "NUMBER", "BOOLEAN", "DATE"] | None = None
    row_indices: list[int] | None = None
    new_name: str | None = None
    input_format: str | None = None
    output_format: str | None = None


class OperationResult(BaseModel):
    operation: Operation
    affected_column: str | None
    estimated_affected_rows: int = Field(ge=0)
    affected_rows: int = Field(ge=0)


class CleaningResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    columns: list[str]
    before_rows: list[list[str]]
    after_rows: list[list[str]]
    row_count: int = Field(ge=0)
    operations: list[OperationResult]
    output_csv: str | None = None


def _error(code: str, message: str) -> PublicApiError:
    return PublicApiError(status_code=HTTPStatus.UNPROCESSABLE_ENTITY, code=code, message=message)


def _table(data: bytes) -> tuple[list[str], list[list[str]]]:
    inspection = inspect_bytes(data)
    if inspection.file_type is FileType.XLSX:
        workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in workbook.worksheets:
                values = [
                    ["" if value is None else str(value) for value in row]
                    for row in sheet.iter_rows(values_only=True)
                ]
                values = [row for row in values if any(cell.strip() for cell in row)]
                if values:
                    width = max(map(len, values))
                    padded = [row + [""] * (width - len(row)) for row in values]
                    return padded[0], padded[1:]
        finally:
            workbook.close()
        return [], []
    text = data.decode("utf-8-sig", errors="strict")
    rows = list(csv.reader(io.StringIO(text), strict=True))
    rows = [row for row in rows if any(cell.strip() for cell in row)]
    if not rows:
        return [], []
    width = max(map(len, rows))
    padded = [row + [""] * (width - len(row)) for row in rows]
    return padded[0], padded[1:]


def _number(value: str) -> Decimal:
    try:
        return Decimal(value.strip().replace(",", ""))
    except InvalidOperation as error:
        raise _error("TYPE_CONVERSION_FAILED", f"Value '{value}' is not numeric.") from error


def _convert(value: str, operation: Operation) -> str:
    target = operation.target_type
    if target == "STRING":
        return value
    if target == "INTEGER":
        return str(int(_number(value)))
    if target == "NUMBER":
        return format(_number(value).normalize(), "f")
    if target == "BOOLEAN":
        normalized = value.strip().casefold()
        if normalized in {"true", "1", "yes", "y"}:
            return "true"
        if normalized in {"false", "0", "no", "n"}:
            return "false"
        raise _error("TYPE_CONVERSION_FAILED", f"Value '{value}' is not boolean.")
    if target == "DATE":
        parsed = datetime.strptime(value.strip(), operation.input_format or "%Y-%m-%d")
        return parsed.strftime(operation.output_format or "%Y-%m-%d")
    raise _error("INVALID_OPERATION", "A target type is required.")


def clean_bytes(
    data: bytes, operations: list[Operation], *, include_output: bool
) -> CleaningResponse:
    headers, rows = _table(data)
    before = [row[:] for row in rows[:10]]
    results: list[OperationResult] = []
    for operation in operations:
        affected = 0
        column = operation.column
        if operation.type == "RESTORE_VERSION":
            pass
        elif operation.type == "REMOVE_DUPLICATES":
            seen: set[tuple[str, ...]] = set()
            kept = []
            indices = (
                [headers.index(name) for name in operation.columns]
                if operation.columns
                else list(range(len(headers)))
            )
            for row in rows:
                key = tuple(row[index] for index in indices)
                if key in seen:
                    affected += 1
                else:
                    seen.add(key)
                    kept.append(row)
            rows = kept
        elif operation.type == "DROP_ROWS":
            selected = set(operation.row_indices or [])
            affected = sum(index in selected for index in range(len(rows)))
            rows = [row for index, row in enumerate(rows) if index not in selected]
        elif operation.type == "DROP_COLUMNS":
            names = operation.columns or ([column] if column else [])
            indices = [headers.index(name) for name in names]
            affected = len(rows) if indices else 0
            headers = [name for index, name in enumerate(headers) if index not in indices]
            rows = [
                [value for index, value in enumerate(row) if index not in indices] for row in rows
            ]
        else:
            if not column or column not in headers:
                raise _error("COLUMN_NOT_FOUND", "The selected column does not exist.")
            index = headers.index(column)
            if operation.type == "RENAME_COLUMN":
                if not operation.new_name or operation.new_name in headers:
                    raise _error("INVALID_COLUMN_NAME", "The new column name must be unique.")
                headers[index] = operation.new_name
                affected = len(rows)
            elif operation.type == "FILL_MISSING":
                present = [row[index] for row in rows if row[index].strip()]
                strategy = operation.strategy
                if strategy == "MEAN":
                    replacement = str(mean(float(_number(value)) for value in present))
                elif strategy == "MEDIAN":
                    replacement = str(median(float(_number(value)) for value in present))
                elif strategy == "MODE":
                    replacement = Counter(present).most_common(1)[0][0] if present else ""
                elif strategy == "CUSTOM":
                    replacement = "" if operation.value is None else str(operation.value)
                else:
                    raise _error("INVALID_OPERATION", "A fill strategy is required.")
                for row in rows:
                    if not row[index].strip():
                        row[index] = replacement
                        affected += 1
            else:
                for row in rows:
                    old = row[index]
                    if operation.type == "TRIM_WHITESPACE":
                        new = old.strip()
                    elif operation.type == "NORMALIZE_CASE":
                        new = (
                            old.lower()
                            if operation.case == "LOWER"
                            else old.upper()
                            if operation.case == "UPPER"
                            else old.title()
                        )
                    elif operation.type == "NORMALIZE_NUMERIC":
                        new = format(_number(old).normalize(), "f") if old.strip() else old
                    elif operation.type in {"CONVERT_TYPE", "NORMALIZE_DATE"}:
                        new = _convert(old, operation) if old.strip() else old
                    else:
                        raise _error("INVALID_OPERATION", "Unsupported cleaning operation.")
                    if new != old:
                        row[index] = new
                        affected += 1
        results.append(
            OperationResult(
                operation=operation,
                affected_column=column,
                estimated_affected_rows=affected,
                affected_rows=affected,
            )
        )
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(headers)
    writer.writerows(rows)
    return CleaningResponse(
        columns=headers,
        before_rows=before,
        after_rows=rows[:10],
        row_count=len(rows),
        operations=results,
        output_csv=output.getvalue() if include_output else None,
    )


def create_cleaning_router(settings: Settings) -> APIRouter:
    router = APIRouter(tags=["internal"])

    async def execute(
        file: UploadFile, plan: str, token: str | None, include_output: bool
    ) -> CleaningResponse:
        if token is None or not secrets.compare_digest(
            token, settings.service_token.get_secret_value()
        ):
            raise PublicApiError(
                status_code=HTTPStatus.UNAUTHORIZED,
                code="SERVICE_UNAUTHORIZED",
                message="A valid service credential is required.",
            )
        data = await file.read(settings.max_file_size_bytes + 1)
        await file.close()
        try:
            operations = TypeAdapter(list[Operation]).validate_python(json.loads(plan))
        except Exception as error:
            raise _error("INVALID_CLEANING_PLAN", "The cleaning plan is invalid.") from error
        if not operations or len(operations) > 50:
            raise _error("INVALID_CLEANING_PLAN", "Provide between 1 and 50 operations.")
        return clean_bytes(data, operations, include_output=include_output)

    @router.post("/internal/files/cleaning/preview", response_model=CleaningResponse)
    async def preview(
        file: Annotated[UploadFile, File()],
        plan: Annotated[str, Form()],
        token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> CleaningResponse:
        return await execute(file, plan, token, False)

    @router.post("/internal/files/cleaning/apply", response_model=CleaningResponse)
    async def apply(
        file: Annotated[UploadFile, File()],
        plan: Annotated[str, Form()],
        token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> CleaningResponse:
        return await execute(file, plan, token, True)

    return router
