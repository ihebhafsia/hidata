"""Exercise live Phase 05 preview, apply, lineage, and restore-by-branch."""

from __future__ import annotations

import os
import uuid
from typing import Any

import httpx


def data(response: httpx.Response, status: int = 201) -> dict[str, Any]:
    payload = response.json()
    if response.status_code != status:
        raise RuntimeError(f"{response.request.url}: {response.status_code} {payload}")
    return payload["data"]


def main() -> None:
    base = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    suffix = uuid.uuid4().hex[:10]
    messy = b"name,score,city\n Alice ,10,NY\nalice,,NY\nalice,,NY\nBOB,30,LA\n"
    operations = [
        {"type": "TRIM_WHITESPACE", "column": "name"},
        {"type": "NORMALIZE_CASE", "column": "name", "case": "LOWER"},
        {"type": "FILL_MISSING", "column": "score", "strategy": "MEAN"},
        {"type": "REMOVE_DUPLICATES"},
        {"type": "RENAME_COLUMN", "column": "city", "new_name": "location"},
    ]
    with httpx.Client(base_url=base, timeout=60) as client:
        session = data(
            client.post(
                "/auth/register",
                json={
                    "name": "Phase Five Acceptance",
                    "email": f"phase5-{suffix}@example.test",
                    "password": "phase five acceptance password",
                },
            )
        )
        workspace = session["workspace"]["id"]
        project = data(
            client.post(
                f"/workspaces/{workspace}/projects", json={"name": f"Cleaning {suffix}"}
            )
        )
        dataset_path = f"/workspaces/{workspace}/projects/{project['id']}/datasets"
        original = data(
            client.post(dataset_path, files={"file": ("messy.csv", messy, "text/csv")})
        )
        original_version = original["versions"][0]
        cleaning_path = f"{dataset_path}/{original['id']}/cleaning"
        plan = {"sourceVersionId": original_version["id"], "operations": operations}
        preview = data(client.post(f"{cleaning_path}/preview", json=plan))
        assert preview["row_count"] == 3
        assert preview["columns"] == ["name", "score", "location"]
        assert preview["after_rows"] == [
            ["alice", "10", "NY"],
            ["alice", "20.0", "NY"],
            ["bob", "30", "LA"],
        ]
        cleaned = data(client.post(f"{cleaning_path}/apply", json=plan))
        derived, preserved = cleaned["versions"][:2]
        assert (
            derived["kind"] == "CLEANED"
            and derived["parentVersionId"] == original_version["id"]
        )
        assert derived["rowCount"] == 3 and derived["columnCount"] == 3
        assert len(derived["cleaningOperations"]) == 5
        assert preserved["kind"] == "ORIGINAL"
        assert preserved["checksumSha256"] == original_version["checksumSha256"]
        branched = data(
            client.post(
                f"{dataset_path}/{original['id']}/versions/branch",
                json={"sourceVersionId": original_version["id"]},
            )
        )
        newest = branched["versions"][0]
        assert (
            newest["versionNumber"] == 3
            and newest["parentVersionId"] == original_version["id"]
        )
        assert newest["cleaningOperations"][0]["operation"] == "RESTORE_VERSION"
        print(
            f"Phase 05 acceptance passed: dataset={original['id']} versions=3 original-preserved=true"
        )


if __name__ == "__main__":
    main()
