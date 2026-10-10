"""Exercise live deterministic statistics against an immutable dataset version."""

from __future__ import annotations

import os
import uuid
from typing import Any

import httpx


def payload(response: httpx.Response, status: int = 201) -> dict[str, Any]:
    body = response.json()
    if response.status_code != status:
        raise RuntimeError(f"{response.request.url}: {response.status_code} {body}")
    return body["data"]


def main() -> None:
    base = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    suffix = uuid.uuid4().hex[:10]
    source = b"x,y\n1,2\n2,4\n3,6\n4,8\n5,10\n,12\nbad,\n100,200\n"
    with httpx.Client(base_url=base, timeout=60) as client:
        session = payload(
            client.post(
                "/auth/register",
                json={
                    "name": "Phase Seven Acceptance",
                    "email": f"phase7-{suffix}@example.test",
                    "password": "phase seven acceptance password",
                },
            )
        )
        workspace = session["workspace"]["id"]
        project = payload(
            client.post(
                f"/workspaces/{workspace}/projects", json={"name": f"Statistics {suffix}"}
            )
        )
        datasets = f"/workspaces/{workspace}/projects/{project['id']}/datasets"
        dataset = payload(
            client.post(datasets, files={"file": ("known.csv", source, "text/csv")})
        )
        version = dataset["versions"][0]
        result = payload(
            client.post(
                f"{datasets}/{dataset['id']}/statistics",
                json={"datasetVersionId": version["id"], "columns": ["x", "y"]},
            )
        )
        x = result["columns"][0]
        relationship = result["relationships"][0]
        assert result["datasetVersionId"] == version["id"]
        assert result["datasetVersionChecksum"] == version["checksumSha256"]
        assert x["valid_count"] == 6 and x["missing_count"] == 1 and x["invalid_count"] == 1
        assert abs(x["mean"] - 19.1666666667) < 1e-9
        assert x["median"] == 3.5 and x["quartiles"] == {"q1": 2.25, "q2": 3.5, "q3": 4.75}
        assert [item["value"] for item in x["outliers"]] == [100.0]
        assert abs(relationship["correlation"] - 1.0) < 1e-12
        print(
            f"Phase 07 acceptance passed: dataset={dataset['id']} "
            "columns=2 correlation=1.0 outliers=1"
        )


if __name__ == "__main__":
    main()
