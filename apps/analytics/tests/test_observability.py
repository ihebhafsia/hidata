"""Observability contract tests."""

from fastapi.testclient import TestClient

from hidata_analytics.config import Environment, Settings
from hidata_analytics.main import create_app


def test_metrics_include_request_latency_and_correlation() -> None:
    client = TestClient(create_app(Settings(environment=Environment.TEST)))
    response = client.get("/health", headers={"X-Request-ID": "release-test"})
    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "release-test"

    metrics = client.get("/metrics")
    assert metrics.status_code == 200
    assert "hidata_analytics_http_requests_total" in metrics.text
    assert "hidata_analytics_http_request_duration_seconds_count" in metrics.text
