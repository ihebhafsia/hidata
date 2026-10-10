"""Deterministic contract tests for dataset profiling and quality scoring."""

from __future__ import annotations

import io
import math
from datetime import date

from fastapi.testclient import TestClient
from httpx import Response
from openpyxl import Workbook

from hidata_analytics.config import Environment, Settings
from hidata_analytics.main import create_app
from hidata_analytics.profiling import profile_bytes

TOKEN = "test-service-token-with-at-least-32-characters"
QUALITY_FIXTURE = (
    b"id,score,category,event_date\n"
    b"1,10,A,2024-01-01\n"
    b"2,20,A,2024-01-02\n"
    b"2,20,A,2024-01-02\n"
    b"3,,B,not-a-date\n"
)


def client(
    *,
    max_bytes: int = 1024 * 1024,
    max_rows: int = 250_000,
    max_columns: int = 1_000,
) -> TestClient:
    settings = Settings.model_validate(
        {
            "environment": Environment.TEST,
            "service_token": TOKEN,
            "max_file_size_bytes": max_bytes,
            "profile_max_rows": max_rows,
            "profile_max_columns": max_columns,
        }
    )
    return TestClient(create_app(settings))


def upload(
    test_client: TestClient,
    content: bytes,
    filename: str = "quality.csv",
    *,
    token: str | None = TOKEN,
) -> Response:
    headers = {"X-Service-Token": token} if token is not None else {}
    return test_client.post(
        "/internal/files/profile",
        headers=headers,
        files={"file": (filename, content, "application/octet-stream")},
    )


def workbook_bytes() -> bytes:
    workbook = Workbook()
    empty = workbook.active
    assert empty is not None
    empty.title = "Empty"
    worksheet = workbook.create_sheet("Metrics")
    worksheet.append(["day", "amount", "active"])
    worksheet.append([date(2025, 1, 1), 10.5, True])
    worksheet.append([date(2025, 1, 2), 20.5, False])
    output = io.BytesIO()
    workbook.save(output)
    workbook.close()
    return output.getvalue()


def test_profile_has_exact_column_statistics_and_duplicate_count() -> None:
    profile = profile_bytes(QUALITY_FIXTURE)

    assert profile.row_count == 4
    assert profile.column_count == 4
    assert profile.duplicate_row_count == 1
    assert profile.duplicate_row_percentage == 25.0

    identifier = profile.columns[0]
    assert identifier.model_dump(exclude={"distribution"}) == {
        "name": "id",
        "position": 0,
        "inferred_type": "INTEGER",
        "null_count": 0,
        "null_percentage": 0.0,
        "unique_count": 3,
        "cardinality": 0.75,
        "min_value": 1,
        "max_value": 3,
        "mean": 2.0,
        "median": 2.0,
        "standard_deviation": math.sqrt(0.5),
        "sample_values": [1, 2, 3],
        "type_inconsistency_count": 0,
        "type_inconsistency_percentage": 0.0,
        "type_distribution": {"INTEGER": 4},
    }
    assert identifier.distribution is not None
    assert identifier.distribution.kind == "NUMERIC"
    assert identifier.distribution.denominator == 4

    score = profile.columns[1]
    assert score.inferred_type == "INTEGER"
    assert score.null_count == 1
    assert score.null_percentage == 25.0
    assert score.unique_count == 2
    assert score.cardinality == 0.666667
    assert score.mean == 50 / 3
    assert score.median == 20.0
    assert score.standard_deviation is not None
    assert math.isclose(score.standard_deviation, math.sqrt(200 / 9))

    event_date = profile.columns[3]
    assert event_date.inferred_type == "DATE"
    assert event_date.min_value == "2024-01-01"
    assert event_date.max_value == "2024-01-02"
    assert event_date.type_inconsistency_count == 1
    assert event_date.type_inconsistency_percentage == 25.0
    assert event_date.type_distribution == {"DATE": 3, "STRING": 1}


def test_quality_score_is_fully_explainable_and_reproducible() -> None:
    profile = profile_bytes(QUALITY_FIXTURE)
    quality = profile.quality

    assert quality.formula == (
        "0.35 * completeness + 0.30 * validity + 0.15 * uniqueness + 0.20 * consistency"
    )
    assert quality.weights.model_dump() == {
        "completeness": 0.35,
        "validity": 0.3,
        "uniqueness": 0.15,
        "consistency": 0.2,
    }
    assert quality.dimensions.completeness.model_dump() == {
        "score": 93.75,
        "issue_count": 1,
        "explanation": (
            "15 of 16 cells are non-null; only blank or missing cells are treated as null."
        ),
    }
    assert quality.dimensions.validity.score == 93.33
    assert quality.dimensions.validity.issue_count == 1
    assert quality.dimensions.uniqueness.score == 75.0
    assert quality.dimensions.uniqueness.issue_count == 1
    assert quality.dimensions.consistency.score == 75.0
    assert quality.dimensions.consistency.issue_count == 1
    assert quality.score == 87.06
    assert [issue.code for issue in profile.issues] == [
        "DUPLICATE_ROWS",
        "MISSING_VALUES",
        "TYPE_INCONSISTENCY",
    ]


def test_private_endpoint_returns_stable_snake_case_contract() -> None:
    with client() as test_client:
        response = upload(test_client, QUALITY_FIXTURE)

    assert response.status_code == 200
    body = response.json()
    assert body["file_type"] == "CSV"
    assert body["profiled_sheet"] is None
    assert body["available_sheets"] == []
    assert body["columns"][1]["null_percentage"] == 25.0
    assert body["columns"][2]["distribution"] == {
        "kind": "CATEGORICAL",
        "denominator": 4,
        "values": [
            {"value": "A", "count": 3, "percentage": 75.0},
            {"value": "B", "count": 1, "percentage": 25.0},
        ],
        "truncated": False,
    }
    assert body["quality"]["score"] == 87.06


def test_xlsx_profiles_first_nonempty_sheet_and_native_types() -> None:
    with client() as test_client:
        response = upload(test_client, workbook_bytes(), "metrics.xlsx")

    assert response.status_code == 200
    body = response.json()
    assert body["file_type"] == "XLSX"
    assert body["available_sheets"] == ["Empty", "Metrics"]
    assert body["profiled_sheet"] == "Metrics"
    assert body["row_count"] == 2
    assert [column["inferred_type"] for column in body["columns"]] == [
        "DATETIME",
        "NUMBER",
        "BOOLEAN",
    ]
    assert body["quality"]["score"] == 100.0


def test_empty_dataset_has_defined_scores_without_division_by_zero() -> None:
    profile = profile_bytes(b"id,name\n")

    assert profile.row_count == 0
    assert profile.duplicate_row_count == 0
    assert profile.duplicate_row_percentage == 0.0
    assert profile.quality.score == 100.0
    assert all(column.inferred_type == "EMPTY" for column in profile.columns)
    assert [issue.code for issue in profile.issues] == ["EMPTY_DATASET"]


def test_unsafe_json_numbers_are_preserved_as_strings() -> None:
    profile = profile_bytes(b"value\n9007199254740992\n0.12345678901234567890123456789\n")

    column = profile.columns[0]
    assert column.inferred_type == "STRING"
    assert column.sample_values == [
        "9007199254740992",
        "0.12345678901234567890123456789",
    ]
    assert column.type_distribution == {"STRING": 2}


def test_duplicate_column_names_are_reported_without_changing_positions() -> None:
    profile = profile_bytes(b"value,value\n1,2\n")

    assert [column.position for column in profile.columns] == [0, 1]
    assert [column.name for column in profile.columns] == ["value", "value"]
    duplicate_issue = next(
        issue for issue in profile.issues if issue.code == "DUPLICATE_COLUMN_NAME"
    )
    assert duplicate_issue.count == 2
    assert duplicate_issue.percentage == 100.0


def test_authentication_size_and_profile_limits_fail_with_structured_errors() -> None:
    with client(max_bytes=32) as test_client:
        unauthorized = upload(test_client, b"id\n1\n", token=None)
        oversized = upload(test_client, b"id\n" + b"1\n" * 20)
    with client(max_rows=2) as test_client:
        too_many_rows = upload(test_client, QUALITY_FIXTURE)
    with client(max_columns=2) as test_client:
        too_many_columns = upload(test_client, QUALITY_FIXTURE)

    assert unauthorized.status_code == 401
    assert unauthorized.json()["error"]["code"] == "SERVICE_UNAUTHORIZED"
    assert oversized.status_code == 413
    assert oversized.json()["error"]["code"] == "FILE_TOO_LARGE"
    assert too_many_rows.status_code == 422
    assert too_many_rows.json()["error"]["code"] == "PROFILE_ROW_LIMIT_EXCEEDED"
    assert too_many_columns.status_code == 422
    assert too_many_columns.json()["error"]["code"] == "PROFILE_COLUMN_LIMIT_EXCEEDED"
