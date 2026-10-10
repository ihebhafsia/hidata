"""Health contract tests."""

import asyncio

from fastapi.testclient import TestClient

from hidata_analytics.config import Environment, Settings
from hidata_analytics.health import CheckResult
from hidata_analytics.main import create_app


def test_liveness_reports_application_health() -> None:
    app = create_app(Settings.model_validate({"environment": Environment.TEST}))

    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "healthy"
    assert response.json()["service"] == "hidata-analytics"
    assert response.json()["version"]


def test_readiness_reports_registered_checks() -> None:
    app = create_app(Settings.model_validate({"environment": Environment.TEST}))

    with TestClient(app) as client:
        response = client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "service": "hidata-analytics",
        "version": response.json()["version"],
        "checks": {"configuration": {"status": "up", "detail": None}},
    }


def test_readiness_returns_503_when_a_check_is_down() -> None:
    async def unavailable_check() -> CheckResult:
        return CheckResult(available=False, detail="dependency unavailable")

    app = create_app(Settings.model_validate({"environment": Environment.TEST}))
    app.state.readiness_checks = {"example": unavailable_check}

    with TestClient(app) as client:
        response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json()["status"] == "not_ready"
    assert response.json()["checks"] == {
        "example": {"status": "down", "detail": "dependency unavailable"}
    }


def test_readiness_sanitizes_check_exceptions() -> None:
    async def failing_check() -> CheckResult:
        raise RuntimeError("connection string must not leak")

    app = create_app(Settings.model_validate({"environment": Environment.TEST}))
    app.state.readiness_checks = {"example": failing_check}

    with TestClient(app) as client:
        response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json()["checks"] == {"example": {"status": "down", "detail": "check failed"}}
    assert "connection string" not in response.text


def test_readiness_bounds_slow_checks() -> None:
    async def slow_check() -> CheckResult:
        await asyncio.sleep(0.1)
        return CheckResult(available=True)

    settings = Settings.model_validate(
        {"environment": Environment.TEST, "readiness_timeout_seconds": 0.01}
    )
    app = create_app(settings)
    app.state.readiness_checks = {"example": slow_check}

    with TestClient(app) as client:
        response = client.get("/health/ready")

    assert response.status_code == 503
    assert response.json()["checks"] == {"example": {"status": "down", "detail": "timed out"}}


def test_correlation_id_is_returned() -> None:
    app = create_app(Settings.model_validate({"environment": Environment.TEST}))

    with TestClient(app) as client:
        response = client.get("/health", headers={"X-Request-ID": "test-request-123"})

    assert response.headers["X-Request-ID"] == "test-request-123"
