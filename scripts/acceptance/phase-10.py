"""Exercise proactive evidence-backed insight discovery through the live stack."""

from __future__ import annotations

import os
import uuid
from typing import Any

import httpx


def payload(response: httpx.Response, status: int = 201) -> Any:
    body = response.json()
    if response.status_code != status:
        raise RuntimeError(f"{response.request.url}: {response.status_code} {body}")
    return body["data"]


def main() -> None:
    base = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    suffix = uuid.uuid4().hex[:10]
    rows = ["date,region,revenue,customers"]
    values = [10, 11, 12, 13, 14, 15, 16, 100]
    for month, revenue in enumerate(values, 1):
        region = "South" if month in {3, 7} else "North"
        rows.append(f"2025-{month:02d}-01,{region},{revenue},{revenue}")
    source = ("\n".join(rows) + "\n").encode()
    with httpx.Client(base_url=base, timeout=60) as client:
        session = payload(client.post("/auth/register", json={"name": "Phase Ten Acceptance", "email": f"phase10-{suffix}@example.test", "password": "phase ten acceptance password"}))
        workspace = session["workspace"]["id"]
        project = payload(client.post(f"/workspaces/{workspace}/projects", json={"name": f"Insights {suffix}"}))
        project_path = f"/workspaces/{workspace}/projects/{project['id']}"
        dataset = payload(client.post(f"{project_path}/datasets", files={"file": ("insights.csv", source, "text/csv")}))
        version = dataset["versions"][0]
        path = f"{project_path}/datasets/{dataset['id']}/insights"
        analysis = payload(client.post(f"{path}/generate", json={"datasetVersionId": version["id"]}))
        kinds = {item["kind"] for item in analysis["insights"]}
        assert {"PERIOD_CHANGE", "CONCENTRATION", "CORRELATION", "FORECAST"} <= kinds
        assert analysis["anomalies"][0]["kind"] == "SPIKE"
        forecast = next(item for item in analysis["insights"] if item["kind"] == "FORECAST")
        assert "not facts" in forecast["forecast"]["disclaimer"]
        assert len(forecast["forecast"]["points"]) == 3
        assert all("evidence" in item and "method" in item for item in analysis["insights"])
        listed = payload(client.get(path), 200)
        assert listed[0]["datasetVersionId"] == version["id"]
        assert listed[0]["datasetVersion"]["checksumSha256"] == version["checksumSha256"]
        print(f"Phase 10 acceptance passed: analysis={analysis['id']} insights={len(analysis['insights'])} anomalies={len(analysis['anomalies'])}")


if __name__ == "__main__":
    main()
