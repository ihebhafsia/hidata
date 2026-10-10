import math
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from hidata_analytics.config import Environment, Settings
from hidata_analytics.errors import PublicApiError
from hidata_analytics.main import create_app
from hidata_analytics.statistics import StatisticsRequest, analyze_statistics

DATA = b"x,y\n1,2\n2,4\n3,6\n4,8\n5,10\n,12\nbad,\n100,200\n"


def test_known_descriptive_statistics_outliers_and_missing_policy() -> None:
    result = analyze_statistics(
        DATA, StatisticsRequest(columns=["x"], percentiles=[0, 50, 100], histogram_bins=2)
    )
    column = result["columns"][0]  # type: ignore[index]
    assert column["valid_count"] == 6
    assert column["missing_count"] == 1
    assert column["invalid_count"] == 1
    assert column["mean"] == pytest.approx(19.1666666667)
    assert column["median"] == 3.5
    assert column["mode"] == [1.0, 2.0, 3.0, 4.0, 5.0, 100.0]
    assert column["variance"] == pytest.approx(1570.1666666667)
    assert column["standard_deviation"] == pytest.approx(math.sqrt(1570.1666666667))
    assert column["quartiles"] == {"q1": 2.25, "q2": 3.5, "q3": 4.75}
    assert column["percentiles"] == {"0.0": 1.0, "50.0": 3.5, "100.0": 100.0}
    assert column["iqr"] == 2.5
    assert [item["value"] for item in column["outliers"]] == [100.0]
    assert sum(bucket["count"] for bucket in column["histogram"]) == 6


def test_known_pairwise_covariance_and_correlation() -> None:
    result = analyze_statistics(DATA, StatisticsRequest(columns=["x", "y"]))
    relationship = result["relationships"][0]  # type: ignore[index]
    assert relationship["count"] == 6
    assert relationship["covariance"] == pytest.approx(3140.3333333333)
    assert relationship["correlation"] == pytest.approx(1.0)


def test_constant_and_single_value_statistics_are_explicitly_undefined() -> None:
    result = analyze_statistics(
        b"constant,single\n7,9\n7,\n7,\n", StatisticsRequest(columns=["constant", "single"])
    )
    columns = cast(list[dict[str, Any]], result["columns"])
    constant, single = columns
    assert constant["variance"] == 0
    assert constant["standard_deviation"] == 0
    assert single["variance"] is None
    assert result["relationships"][0]["correlation"] is None  # type: ignore[index]


def test_invalid_column_and_percentile_are_rejected() -> None:
    with pytest.raises(PublicApiError, match="does not exist"):
        analyze_statistics(DATA, StatisticsRequest(columns=["missing"]))
    with pytest.raises(PublicApiError, match="between 0 and 100"):
        analyze_statistics(DATA, StatisticsRequest(columns=["x"], percentiles=[101]))


def test_private_statistics_endpoint_requires_service_authentication() -> None:
    token = "statistics-test-service-token-at-least-32-characters"
    settings = Settings.model_validate(
        {"environment": Environment.TEST, "service_token": token, "max_file_size_bytes": 1024}
    )
    specification = '{"columns":["x","y"],"percentiles":[25,50,75],"histogram_bins":4}'
    with TestClient(create_app(settings)) as client:
        denied = client.post(
            "/internal/files/statistics",
            data={"specification": specification},
            files={"file": ("data.csv", DATA, "text/csv")},
        )
        allowed = client.post(
            "/internal/files/statistics",
            headers={"X-Service-Token": token},
            data={"specification": specification},
            files={"file": ("data.csv", DATA, "text/csv")},
        )
    assert denied.status_code == 401
    assert allowed.status_code == 200
    assert allowed.json()["input_columns"] == ["x", "y"]
