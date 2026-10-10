import json

from fastapi.testclient import TestClient

from hidata_analytics.cleaning import Operation, clean_bytes
from hidata_analytics.config import Environment, Settings
from hidata_analytics.main import create_app


def test_cleaning_operations_are_mathematically_exact() -> None:
    data = b"name,score,city\n Alice ,10,NY\nalice,,NY\nalice,,NY\nBOB,30,LA\n"
    result = clean_bytes(
        data,
        [
            Operation(type="TRIM_WHITESPACE", column="name"),
            Operation(type="NORMALIZE_CASE", column="name", case="LOWER"),
            Operation(type="FILL_MISSING", column="score", strategy="MEAN"),
            Operation(type="REMOVE_DUPLICATES"),
            Operation(type="RENAME_COLUMN", column="city", new_name="location"),
        ],
        include_output=True,
    )
    assert result.columns == ["name", "score", "location"]
    assert result.row_count == 3
    assert result.after_rows == [
        ["alice", "10", "NY"],
        ["alice", "20.0", "NY"],
        ["bob", "30", "LA"],
    ]
    assert [item.affected_rows for item in result.operations] == [1, 2, 2, 1, 3]
    assert result.output_csv == "name,score,location\nalice,10,NY\nalice,20.0,NY\nbob,30,LA\n"


def test_median_mode_drop_and_normalization() -> None:
    data = b"n,label,date,junk\n1, A ,31/01/2025,x\n2,A,,y\n100,,01/02/2025,z\n"
    result = clean_bytes(
        data,
        [
            Operation(type="FILL_MISSING", column="label", strategy="MODE"),
            Operation(type="FILL_MISSING", column="date", strategy="CUSTOM", value="02/02/2025"),
            Operation(
                type="NORMALIZE_DATE", column="date", target_type="DATE", input_format="%d/%m/%Y"
            ),
            Operation(type="NORMALIZE_NUMERIC", column="n"),
            Operation(type="DROP_COLUMNS", columns=["junk"]),
            Operation(type="DROP_ROWS", row_indices=[2]),
        ],
        include_output=False,
    )
    assert result.columns == ["n", "label", "date"]
    assert result.after_rows == [["1", " A ", "2025-01-31"], ["2", "A", "2025-02-02"]]


def test_type_conversion_and_median_fill() -> None:
    result = clean_bytes(
        b"value,flag\n1.00,yes\n,0\n3.00,true\n",
        [
            Operation(type="FILL_MISSING", column="value", strategy="MEDIAN"),
            Operation(type="CONVERT_TYPE", column="value", target_type="INTEGER"),
            Operation(type="CONVERT_TYPE", column="flag", target_type="BOOLEAN"),
        ],
        include_output=True,
    )
    assert result.after_rows == [["1", "true"], ["2", "false"], ["3", "true"]]


def test_private_preview_and_apply_contracts() -> None:
    token = "cleaning-test-service-token-at-least-32-chars"
    settings = Settings.model_validate(
        {
            "environment": Environment.TEST,
            "service_token": token,
            "max_file_size_bytes": 1024,
        }
    )
    plan = json.dumps([{"type": "TRIM_WHITESPACE", "column": "name"}])
    with TestClient(create_app(settings)) as client:
        unauthorized = client.post(
            "/internal/files/cleaning/preview",
            data={"plan": plan},
            files={"file": ("data.csv", b"name\n x \n", "text/csv")},
        )
        preview = client.post(
            "/internal/files/cleaning/preview",
            headers={"X-Service-Token": token},
            data={"plan": plan},
            files={"file": ("data.csv", b"name\n x \n", "text/csv")},
        )
        applied = client.post(
            "/internal/files/cleaning/apply",
            headers={"X-Service-Token": token},
            data={"plan": plan},
            files={"file": ("data.csv", b"name\n x \n", "text/csv")},
        )
    assert unauthorized.status_code == 401
    assert preview.json()["output_csv"] is None
    assert applied.json()["output_csv"] == "name\nx\n"
