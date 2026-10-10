"""Structured API error tests."""

from fastapi.testclient import TestClient

from hidata_analytics.config import Environment, Settings
from hidata_analytics.main import create_app


def test_not_found_uses_structured_error_envelope() -> None:
    app = create_app(Settings.model_validate({"environment": Environment.TEST}))

    with TestClient(app) as client:
        response = client.get("/does-not-exist", headers={"X-Request-ID": "known-request"})

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "HTTP_404",
            "message": "Not Found",
            "request_id": "known-request",
            "details": None,
        }
    }


def test_unsafe_correlation_id_is_replaced() -> None:
    app = create_app(Settings.model_validate({"environment": Environment.TEST}))

    with TestClient(app) as client:
        response = client.get("/does-not-exist", headers={"X-Request-ID": "not safe!"})

    generated_id = response.headers["X-Request-ID"]
    assert generated_id != "not safe!"
    assert response.json()["error"]["request_id"] == generated_id
