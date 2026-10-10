import pytest
from fastapi.testclient import TestClient

from hidata_analytics.config import Environment, Settings
from hidata_analytics.errors import PublicApiError
from hidata_analytics.main import create_app
from hidata_analytics.querying import QueryRequest, VisualQuery, execute_query

DATA = (
    b"region,amount,day\nNorth,10,2025-01-01\nSouth,20,2025-01-02\n"
    b"North,30,2025-02-01\nSouth,40,2025-02-02\n"
)


def test_visual_filter_group_aggregate_sort_and_limit() -> None:
    request = QueryRequest.model_validate(
        {
            "mode": "VISUAL",
            "visual": {
                "filters": [
                    {
                        "column": "day",
                        "operator": "BETWEEN",
                        "value": "2025-01-01",
                        "second_value": "2025-12-31",
                    }
                ],
                "group_by": ["region"],
                "aggregations": [
                    {"function": "COUNT", "alias": "records"},
                    {"function": "SUM", "column": "amount", "alias": "total"},
                    {"function": "AVG", "column": "amount", "alias": "average"},
                    {"function": "MEDIAN", "column": "amount", "alias": "median"},
                ],
                "sorts": [{"column": "region", "direction": "ASC"}],
                "limit": 10,
            },
        }
    )
    result = execute_query(DATA, request)
    assert result.columns == ["region", "records", "total", "average", "median"]
    assert result.rows == [["North", 2, 40.0, 20.0, 20.0], ["South", 2, 60.0, 30.0, 30.0]]


def test_advanced_sql_is_read_only_limited_and_dataset_scoped() -> None:
    result = execute_query(
        DATA,
        QueryRequest(
            mode="SQL",
            sql=(
                "SELECT region, MAX(TRY_CAST(amount AS INTEGER)) AS maximum "
                "FROM dataset GROUP BY region ORDER BY region"
            ),
            row_limit=1,
        ),
    )
    assert result.rows == [["North", 30]]
    assert result.truncated is True


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM read_csv_auto('/etc/passwd')",
        "ATTACH 'other.db' AS other",
        "COPY dataset TO '/tmp/leak.csv'",
        "DELETE FROM dataset",
        "SELECT * FROM dataset; SELECT * FROM dataset",
        "PRAGMA database_list",
        "INSTALL httpfs",
        "SELECT * FROM other_table",
    ],
)
def test_dangerous_sql_is_rejected(sql: str) -> None:
    with pytest.raises(PublicApiError) as failure:
        execute_query(DATA, QueryRequest(mode="SQL", sql=sql))
    assert failure.value.code in {"UNSAFE_SQL", "QUERY_COLUMN_NOT_FOUND"}


def test_visual_unknown_column_is_rejected() -> None:
    with pytest.raises(PublicApiError) as failure:
        execute_query(DATA, QueryRequest(mode="VISUAL", visual=VisualQuery(select=["secret"])))
    assert failure.value.code == "QUERY_COLUMN_NOT_FOUND"


def test_private_query_endpoint_requires_service_authentication() -> None:
    token = "query-test-service-token-at-least-32-characters"
    settings = Settings.model_validate(
        {
            "environment": Environment.TEST,
            "service_token": token,
            "max_file_size_bytes": 1024,
            "query_max_rows": 10,
        }
    )
    specification = '{"mode":"VISUAL","visual":{"select":["region"],"limit":2}}'
    with TestClient(create_app(settings)) as client:
        denied = client.post(
            "/internal/files/query",
            data={"specification": specification},
            files={"file": ("data.csv", DATA, "text/csv")},
        )
        allowed = client.post(
            "/internal/files/query",
            headers={"X-Service-Token": token},
            data={"specification": specification},
            files={"file": ("data.csv", DATA, "text/csv")},
        )
    assert denied.status_code == 401
    assert allowed.status_code == 200
    assert allowed.json()["rows"] == [["North"], ["South"]]
