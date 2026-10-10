"""Exercise live constrained visual and SQL exploration."""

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
    source = b"region,amount,day\nNorth,10,2025-01-01\nSouth,20,2025-01-02\nNorth,30,2025-02-01\nSouth,40,2025-02-02\n"
    with httpx.Client(base_url=base, timeout=60) as client:
        session = payload(
            client.post(
                "/auth/register",
                json={
                    "name": "Phase Six Acceptance",
                    "email": f"phase6-{suffix}@example.test",
                    "password": "phase six acceptance password",
                },
            )
        )
        workspace = session["workspace"]["id"]
        project = payload(
            client.post(
                f"/workspaces/{workspace}/projects", json={"name": f"Explorer {suffix}"}
            )
        )
        datasets = f"/workspaces/{workspace}/projects/{project['id']}/datasets"
        dataset = payload(
            client.post(datasets, files={"file": ("sales.csv", source, "text/csv")})
        )
        version = dataset["versions"][0]["id"]
        query = f"{datasets}/{dataset['id']}/query"
        visual = payload(
            client.post(
                f"{query}/visual",
                json={
                    "datasetVersionId": version,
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
                            {"function": "SUM", "column": "amount", "alias": "total"}
                        ],
                        "sorts": [{"column": "region", "direction": "ASC"}],
                        "limit": 10,
                    },
                },
            )
        )
        assert visual["columns"] == ["region", "total"]
        assert visual["rows"] == [["North", 40.0], ["South", 60.0]]
        sql = payload(
            client.post(
                f"{query}/sql",
                json={
                    "datasetVersionId": version,
                    "sql": "SELECT region, MEDIAN(TRY_CAST(amount AS DOUBLE)) AS median FROM dataset GROUP BY region ORDER BY region",
                    "rowLimit": 10,
                },
            )
        )
        assert sql["rows"] == [["North", 20.0], ["South", 30.0]]
        attacks = [
            "SELECT * FROM read_csv_auto('/etc/passwd')",
            "SELECT * FROM dataset; DELETE FROM dataset",
            "ATTACH 'other.db' AS other",
        ]
        for statement in attacks:
            response = client.post(
                f"{query}/sql", json={"datasetVersionId": version, "sql": statement}
            )
            assert response.status_code == 422, response.text
            assert response.json()["error"]["code"] == "UNSAFE_SQL"
        history = payload(client.get(f"{query}/history"), 200)
        assert len(history) == 2 and {item["mode"] for item in history} == {
            "VISUAL",
            "SQL",
        }
        print(
            f"Phase 06 acceptance passed: dataset={dataset['id']} safe-queries=2 attacks-blocked=3"
        )


if __name__ == "__main__":
    main()
