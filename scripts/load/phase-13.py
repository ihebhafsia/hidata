"""Representative, repeatable Phase 13 latency baseline (not a capacity claim)."""

from __future__ import annotations

import json
import os
import time
import uuid
from statistics import mean
from typing import Any, Callable

import httpx


def body(response: httpx.Response, status: int = 201) -> Any:
    if response.status_code != status:
        raise RuntimeError(f"{response.request.url}: {response.status_code} {response.text}")
    return response.json()["data"]


def timed(calls: int, operation: Callable[[], httpx.Response]) -> dict[str, float | int]:
    values: list[float] = []
    for _ in range(calls):
        started = time.perf_counter()
        response = operation()
        response.raise_for_status()
        values.append((time.perf_counter() - started) * 1000)
    values.sort()
    return {
        "requests": calls,
        "mean_ms": round(mean(values), 2),
        "p95_ms": round(values[max(0, int(len(values) * 0.95) - 1)], 2),
        "max_ms": round(values[-1], 2),
    }


def main() -> None:
    base = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    label = os.getenv("HIDATA_LOAD_LABEL", "measurement")
    suffix = uuid.uuid4().hex[:10]
    rows = ["date,region,revenue"] + [f"2025-{(index % 12) + 1:02d}-01,Region-{index % 8},{index * 1.25:.2f}" for index in range(1, 5001)]
    source = ("\n".join(rows) + "\n").encode()
    with httpx.Client(base_url=base, timeout=60, headers={"Origin": "http://localhost:3000"}) as client:
        session = body(client.post("/auth/register", json={"name": "Load Baseline", "email": f"load-{suffix}@example.test", "password": "phase thirteen load password"}))
        workspace = session["workspace"]["id"]
        project = body(client.post(f"/workspaces/{workspace}/projects", json={"name": f"Load {suffix}"}))
        project_path = f"/workspaces/{workspace}/projects/{project['id']}"
        profile_started = time.perf_counter()
        dataset = body(client.post(f"{project_path}/datasets", files={"file": ("load.csv", source, "text/csv")}))
        profile_ms = round((time.perf_counter() - profile_started) * 1000, 2)
        version = dataset["versions"][0]
        query_path = f"{project_path}/datasets/{dataset['id']}/query/visual"
        query_payload = {"datasetVersionId": version["id"], "visual": {"select": ["region", "revenue"], "sorts": [{"column": "revenue", "direction": "DESC"}], "limit": 100}}
        results = {
            "label": label,
            "fixture_rows": 5000,
            "api_health": timed(100, lambda: client.get("/health")),
            "query": timed(30, lambda: client.post(query_path, json=query_payload)),
            "dashboard_list": timed(50, lambda: client.get(f"{project_path}/dashboards")),
            "profiling_upload_ms": profile_ms,
        }
        print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
