"""Constrained in-memory DuckDB exploration and SQL execution."""

from __future__ import annotations

import json
import re
import secrets
import threading
import time
from http import HTTPStatus
from typing import Annotated, Any, Literal

import duckdb
from fastapi import APIRouter, File, Form, Header, UploadFile
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter
from sqlglot import exp, parse

from hidata_analytics.cleaning import _table
from hidata_analytics.config import Settings
from hidata_analytics.errors import PublicApiError

_MAX_QUERY_LENGTH = 20_000
_BLOCKED_FUNCTIONS = {
    "read_csv",
    "read_csv_auto",
    "read_json",
    "read_json_auto",
    "read_parquet",
    "parquet_scan",
    "csv_scan",
    "glob",
    "httpfs",
    "sqlite_scan",
    "postgres_scan",
    "iceberg_scan",
    "delta_scan",
    "query",
    "query_table",
    "getenv",
    "current_setting",
}


class Filter(BaseModel):
    model_config = ConfigDict(extra="forbid")
    column: str
    operator: Literal[
        "EQ",
        "NE",
        "GT",
        "GTE",
        "LT",
        "LTE",
        "CONTAINS",
        "STARTS_WITH",
        "IS_NULL",
        "NOT_NULL",
        "BETWEEN",
    ]
    value: str | int | float | bool | None = None
    second_value: str | int | float | None = None


class Sort(BaseModel):
    model_config = ConfigDict(extra="forbid")
    column: str
    direction: Literal["ASC", "DESC"] = "ASC"


class Aggregation(BaseModel):
    model_config = ConfigDict(extra="forbid")
    function: Literal["COUNT", "SUM", "AVG", "MIN", "MAX", "MEDIAN"]
    column: str | None = None
    alias: str | None = None


class VisualQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    select: list[str] = []
    filters: list[Filter] = []
    sorts: list[Sort] = []
    group_by: list[str] = []
    aggregations: list[Aggregation] = []
    limit: int = Field(default=100, ge=1, le=1000)


class QueryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["VISUAL", "SQL"]
    visual: VisualQuery | None = None
    sql: str | None = Field(default=None, max_length=_MAX_QUERY_LENGTH)
    row_limit: int = Field(default=100, ge=1, le=1000)


class QueryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    columns: list[str]
    rows: list[list[Any]]
    row_count: int
    truncated: bool
    duration_ms: int
    executed_sql: str


def _failure(
    code: str, message: str, status: int = HTTPStatus.UNPROCESSABLE_ENTITY
) -> PublicApiError:
    return PublicApiError(status_code=status, code=code, message=message)


def _quote(identifier: str, columns: list[str]) -> str:
    if identifier not in columns:
        raise _failure("QUERY_COLUMN_NOT_FOUND", f"Column '{identifier}' does not exist.")
    return '"' + identifier.replace('"', '""') + '"'


def _visual_sql(query: VisualQuery, columns: list[str]) -> tuple[str, list[object]]:
    parameters: list[object] = []
    groups = [_quote(name, columns) for name in query.group_by]
    selections = [_quote(name, columns) for name in query.select]
    aggregate_sql: list[str] = []
    for index, aggregate in enumerate(query.aggregations):
        if aggregate.function == "COUNT" and aggregate.column is None:
            expression = "COUNT(*)"
        else:
            if aggregate.column is None:
                raise _failure("INVALID_QUERY", "Aggregation column is required.")
            column = _quote(aggregate.column, columns)
            if aggregate.function in {"SUM", "AVG", "MEDIAN"}:
                column = f"TRY_CAST({column} AS DOUBLE)"
            expression = f"{aggregate.function}({column})"
        alias = (
            aggregate.alias
            or f"{aggregate.function.lower()}_{aggregate.column or 'rows'}_{index + 1}"
        )
        aggregate_sql.append(f'{expression} AS "{alias.replace(chr(34), chr(34) * 2)}"')
    projection = groups + aggregate_sql if aggregate_sql else selections or ["*"]
    sql = f"SELECT {', '.join(projection)} FROM dataset"
    conditions: list[str] = []
    operators = {"EQ": "=", "NE": "<>", "GT": ">", "GTE": ">=", "LT": "<", "LTE": "<="}
    for condition in query.filters:
        column = _quote(condition.column, columns)
        if condition.operator in operators:
            conditions.append(f"{column} {operators[condition.operator]} ?")
            parameters.append(condition.value)
        elif condition.operator == "CONTAINS":
            conditions.append(f"{column} ILIKE ? ESCAPE '\\'")
            parameters.append(f"%{condition.value}%")
        elif condition.operator == "STARTS_WITH":
            conditions.append(f"{column} ILIKE ? ESCAPE '\\'")
            parameters.append(f"{condition.value}%")
        elif condition.operator == "IS_NULL":
            conditions.append(f"NULLIF(TRIM({column}), '') IS NULL")
        elif condition.operator == "NOT_NULL":
            conditions.append(f"NULLIF(TRIM({column}), '') IS NOT NULL")
        else:
            conditions.append(f"{column} BETWEEN ? AND ?")
            parameters.extend([condition.value, condition.second_value])
    if conditions:
        sql += " WHERE " + " AND ".join(conditions)
    if aggregate_sql and groups:
        sql += " GROUP BY " + ", ".join(groups)
    if query.sorts:
        sql += " ORDER BY " + ", ".join(
            f"{_quote(item.column, columns)} {item.direction}" for item in query.sorts
        )
    return sql, parameters


def _validate_sql(sql: str, columns: list[str]) -> str:
    if not sql.strip() or len(sql) > _MAX_QUERY_LENGTH or "\x00" in sql:
        raise _failure("UNSAFE_SQL", "SQL is empty or exceeds the safe limit.")
    try:
        statements = parse(sql, read="duckdb")
    except Exception as error:
        raise _failure("INVALID_SQL", "SQL could not be parsed.") from error
    if len(statements) != 1 or not isinstance(statements[0], exp.Select):
        raise _failure("UNSAFE_SQL", "Only one read-only SELECT statement is permitted.")
    statement = statements[0]
    tables = list(statement.find_all(exp.Table))
    if not tables or any(table.name.casefold() != "dataset" for table in tables):
        raise _failure("UNSAFE_SQL", "Queries may reference only the selected dataset.")
    for column in statement.find_all(exp.Column):
        if column.name != "*" and column.name not in columns:
            raise _failure("QUERY_COLUMN_NOT_FOUND", f"Column '{column.name}' does not exist.")
    for function in statement.find_all(exp.Func):
        name = function.sql_name().casefold()
        if name in _BLOCKED_FUNCTIONS:
            raise _failure("UNSAFE_SQL", f"Function '{name}' is not permitted.")
    if re.search(
        r"\b(attach|detach|copy|pragma|install|load|export|import|secret|set)\b", sql, re.IGNORECASE
    ):
        raise _failure("UNSAFE_SQL", "SQL contains a prohibited operation.")
    return statement.sql(dialect="duckdb")


def execute_query(
    data: bytes, request: QueryRequest, *, timeout_seconds: float = 5.0
) -> QueryResponse:
    columns, rows = _table(data)
    if not columns:
        raise _failure("EMPTY_DATASET", "The dataset has no queryable columns.")
    if len(set(columns)) != len(columns):
        raise _failure("DUPLICATE_COLUMNS", "Rename duplicate columns before querying.")
    parameters: list[object] = []
    if request.mode == "VISUAL":
        if request.visual is None:
            raise _failure("INVALID_QUERY", "A visual query is required.")
        sql, parameters = _visual_sql(request.visual, columns)
        requested_limit = request.visual.limit
    else:
        if request.sql is None:
            raise _failure("INVALID_QUERY", "SQL is required.")
        sql = _validate_sql(request.sql, columns)
        requested_limit = request.row_limit
    limited_sql = f"SELECT * FROM ({sql}) AS safe_result LIMIT {requested_limit + 1}"
    connection = duckdb.connect(
        ":memory:",
        config={
            "enable_external_access": "false",
            "allow_unsigned_extensions": "false",
            "autoload_known_extensions": "false",
        },
    )
    quoted = [f'"{name.replace(chr(34), chr(34) * 2)}" VARCHAR' for name in columns]
    connection.execute(f"CREATE TABLE dataset ({', '.join(quoted)})")
    if rows:
        connection.executemany(
            f"INSERT INTO dataset VALUES ({', '.join('?' for _ in columns)})", rows
        )
    timer = threading.Timer(timeout_seconds, connection.interrupt)
    timer.start()
    started = time.perf_counter()
    try:
        cursor = connection.execute(limited_sql, parameters)
        result = cursor.fetchall()
        result_columns = [item[0] for item in cursor.description]
    except duckdb.InterruptException as error:
        raise _failure(
            "QUERY_TIMEOUT", "The query exceeded its execution timeout.", HTTPStatus.REQUEST_TIMEOUT
        ) from error
    except duckdb.Error as error:
        raise _failure("QUERY_FAILED", "The query could not be executed safely.") from error
    finally:
        timer.cancel()
        connection.close()
    duration = round((time.perf_counter() - started) * 1000)
    truncated = len(result) > requested_limit
    result = result[:requested_limit]
    safe_rows = [
        [value.isoformat() if hasattr(value, "isoformat") else value for value in row]
        for row in result
    ]
    return QueryResponse(
        columns=result_columns,
        rows=safe_rows,
        row_count=len(result),
        truncated=truncated,
        duration_ms=duration,
        executed_sql=sql,
    )


def create_query_router(settings: Settings) -> APIRouter:
    router = APIRouter(tags=["internal"])

    @router.post("/internal/files/query", response_model=QueryResponse)
    async def query(
        file: Annotated[UploadFile, File()],
        specification: Annotated[str, Form()],
        token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> QueryResponse:
        if token is None or not secrets.compare_digest(
            token, settings.service_token.get_secret_value()
        ):
            raise _failure(
                "SERVICE_UNAUTHORIZED",
                "A valid service credential is required.",
                HTTPStatus.UNAUTHORIZED,
            )
        data = await file.read(settings.max_file_size_bytes + 1)
        await file.close()
        try:
            request = TypeAdapter(QueryRequest).validate_python(json.loads(specification))
        except Exception as error:
            raise _failure("INVALID_QUERY", "The query specification is invalid.") from error
        requested_rows = (
            request.visual.limit
            if request.mode == "VISUAL" and request.visual
            else request.row_limit
        )
        if requested_rows > settings.query_max_rows:
            raise _failure(
                "QUERY_ROW_LIMIT_EXCEEDED", "The requested row limit exceeds the service maximum."
            )
        return execute_query(data, request, timeout_seconds=settings.query_timeout_seconds)

    return router
