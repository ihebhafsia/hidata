"""Exercise persistent dashboard configuration and live query-backed rendering."""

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
    source = b"region,amount\nNorth,10\nSouth,20\nNorth,30\nSouth,40\n"
    with httpx.Client(base_url=base, timeout=60) as client:
        session = payload(client.post("/auth/register", json={"name": "Phase Eight Acceptance", "email": f"phase8-{suffix}@example.test", "password": "phase eight acceptance password"}))
        workspace = session["workspace"]["id"]
        project = payload(client.post(f"/workspaces/{workspace}/projects", json={"name": f"Dashboards {suffix}"}))
        project_path = f"/workspaces/{workspace}/projects/{project['id']}"
        dataset = payload(client.post(f"{project_path}/datasets", files={"file": ("sales.csv", source, "text/csv")}))
        version = dataset["versions"][0]["id"]
        dashboard = payload(client.post(f"{project_path}/dashboards", json={"name": "Sales overview"}))
        dashboard_path = f"{project_path}/dashboards/{dashboard['id']}"
        widget_body = {
            "datasetId": dataset["id"], "datasetVersionId": version, "type": "BAR", "title": "Revenue by region",
            "configuration": {"dimensions": ["region"], "metrics": [{"column": "amount", "aggregation": "SUM", "label": "Revenue"}], "filters": [], "sorting": [{"column": "region", "direction": "ASC"}], "labels": {"x": "Region", "y": "Revenue", "showLegend": True}, "limit": 100},
        }
        first = payload(client.post(f"{dashboard_path}/widgets", json=widget_body))
        second_body = {**widget_body, "type": "KPI", "title": "Total revenue", "configuration": {**widget_body["configuration"], "dimensions": [], "sorting": []}}
        second = payload(client.post(f"{dashboard_path}/widgets", json=second_body))
        assert "result" not in first and first["datasetVersionId"] == version
        saved = payload(client.patch(f"{dashboard_path}/layout", json={"widgets": [{"id": second["id"], "position": 0, "x": 0, "y": 0, "width": 4, "height": 3}, {"id": first["id"], "position": 1, "x": 4, "y": 0, "width": 8, "height": 5}]}), 200)
        assert [item["id"] for item in saved["widgets"]] == [second["id"], first["id"]]
        payload(client.patch(dashboard_path, json={"filters": [{"column": "region", "operator": "EQ", "value": "North"}]}), 200)
        payload(client.patch(f"{dashboard_path}/widgets/{first['id']}", json={"title": "North revenue"}), 200)
        rendered = payload(client.post(f"{dashboard_path}/widgets/{first['id']}/render", json={"filters": []}))
        assert rendered["result"]["rows"] == [["North", 40.0]]
        payload(client.delete(f"{dashboard_path}/widgets/{second['id']}"), 200)
        reloaded = payload(client.get(dashboard_path), 200)
        assert len(reloaded["widgets"]) == 1
        assert reloaded["widgets"][0]["title"] == "North revenue"
        assert reloaded["widgets"][0]["configuration"]["metrics"][0]["aggregation"] == "SUM"
        print(f"Phase 08 acceptance passed: dashboard={dashboard['id']} persistent-widgets=1 query-backed-render=1")


if __name__ == "__main__":
    main()
