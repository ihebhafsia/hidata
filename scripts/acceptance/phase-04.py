"""Exercise the live Phase 04 profiling workflow against Compose."""

from __future__ import annotations

import os
import uuid
from typing import Any

import httpx


def require(response: httpx.Response, status: int) -> dict[str, Any]:
    payload = response.json()
    if response.status_code != status:
        raise RuntimeError(f"{response.request.url}: {response.status_code} {payload}")
    return payload["data"]


def main() -> None:
    base = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    suffix = uuid.uuid4().hex[:10]
    fixture = (
        b"id,score,category,event_date\n"
        b"1,10,A,2024-01-01\n"
        b"2,20,A,2024-01-02\n"
        b"2,20,A,2024-01-02\n"
        b"3,,B,not-a-date\n"
    )
    with httpx.Client(base_url=base, timeout=60) as client:
        session = require(
            client.post(
                "/auth/register",
                json={
                    "name": "Phase Four Acceptance",
                    "email": f"phase4-{suffix}@example.test",
                    "password": "phase four acceptance password",
                },
            ),
            201,
        )
        workspace_id = session["workspace"]["id"]
        project = require(
            client.post(
                f"/workspaces/{workspace_id}/projects",
                json={"name": f"Quality acceptance {suffix}"},
            ),
            201,
        )
        path = f"/workspaces/{workspace_id}/projects/{project['id']}/datasets"
        dataset = require(
            client.post(
                path,
                data={"name": "Known quality fixture"},
                files={"file": ("quality.csv", fixture, "text/csv")},
            ),
            201,
        )
        profile = dataset["profile"]
        assert dataset["status"] == "READY"
        assert profile["status"] == "READY"
        assert (profile["rowCount"], profile["columnCount"]) == (4, 4)
        assert (profile["duplicateRowCount"], profile["duplicateRowPercentage"]) == (
            1,
            25,
        )
        assert profile["quality"]["score"] == 87.06
        assert profile["quality"]["weights"] == {
            "completeness": 0.35,
            "validity": 0.3,
            "uniqueness": 0.15,
            "consistency": 0.2,
        }
        assert [column["inferredType"] for column in profile["columns"]] == [
            "INTEGER",
            "INTEGER",
            "STRING",
            "DATE",
        ]
        assert [issue["code"] for issue in profile["issues"]] == [
            "DUPLICATE_ROWS",
            "MISSING_VALUES",
            "TYPE_INCONSISTENCY",
        ]
        detail = require(client.get(f"{path}/{dataset['id']}"), 200)
        assert (
            detail["versions"][0]["checksumSha256"]
            == dataset["versions"][0]["checksumSha256"]
        )
        assert detail["profile"] == profile
        print(
            f"Phase 04 acceptance passed: dataset={dataset['id']} "
            f"profile={profile['id']} score={profile['quality']['score']}"
        )


if __name__ == "__main__":
    main()
