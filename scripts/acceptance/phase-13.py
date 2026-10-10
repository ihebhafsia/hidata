"""Verify live production-hardening controls and safe public behavior."""

from __future__ import annotations

import os

import httpx


def main() -> None:
    api = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    web = os.getenv("HIDATA_ACCEPTANCE_WEB_URL", "http://localhost:3000")
    with httpx.Client(timeout=15) as client:
        landing = client.get(web)
        landing.raise_for_status()
        assert "Phase 13" in landing.text and "Start securely" in landing.text
        assert "default-src 'self'" in landing.headers["content-security-policy"]
        assert landing.headers["x-frame-options"] == "DENY"
        health = client.get(f"{api}/health/ready")
        health.raise_for_status()
        assert health.json()["status"] == "ready"
        assert health.headers["x-content-type-options"] == "nosniff"

        rejected = client.post(
            f"{api}/auth/login",
            headers={"Origin": "https://attacker.example"},
            json={"email": "nobody@example.test", "password": "invalid password value"},
        )
        assert rejected.status_code == 403
        assert rejected.json()["error"]["code"] == "ORIGIN_NOT_ALLOWED"

        validation = client.post(
            f"{api}/auth/login",
            headers={"Origin": "http://localhost:3000"},
            json={"email": "nobody@example.test", "password": "invalid password value", "unexpected": "blocked"},
        )
        assert validation.status_code == 400
        assert validation.json()["error"]["code"] == "VALIDATION_ERROR"

        limited = None
        for _ in range(25):
            limited = client.post(
                f"{api}/auth/login",
                headers={"Origin": "http://localhost:3000"},
                json={"email": "nobody@example.test", "password": "invalid password value"},
            )
            if limited.status_code == 429:
                break
        assert limited is not None and limited.status_code == 429
        assert limited.json()["error"]["code"] == "RATE_LIMITED"
        assert int(limited.headers["retry-after"]) > 0
        print("Phase 13 acceptance passed: headers, CORS/CSRF origin, validation, readiness, and rate limiting")


if __name__ == "__main__":
    main()
