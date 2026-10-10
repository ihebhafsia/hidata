"""Exercise grounded conversational analysis and dashboard chart promotion."""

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
    source = (
        b"region,revenue,date\nNorth,10,2025-01-01\nSouth,20,2025-07-01\n"
        b"North,30,2025-10-01\nSouth,40,2025-12-31\n"
    )
    with httpx.Client(base_url=base, timeout=60) as client:
        session = payload(client.post("/auth/register", json={"name": "Phase Nine Acceptance", "email": f"phase9-{suffix}@example.test", "password": "phase nine acceptance password"}))
        workspace = session["workspace"]["id"]
        project = payload(client.post(f"/workspaces/{workspace}/projects", json={"name": f"AI Analysis {suffix}"}))
        project_path = f"/workspaces/{workspace}/projects/{project['id']}"
        dataset = payload(client.post(f"{project_path}/datasets", files={"file": ("sales.csv", source, "text/csv")}))
        version = dataset["versions"][0]
        ai_path = f"{project_path}/datasets/{dataset['id']}/ai"
        answer = payload(client.post(f"{ai_path}/ask", json={"datasetVersionId": version["id"], "question": "Compare revenue across region during the last six months"}))
        assert not answer["clarificationRequired"]
        assert answer["dataset"]["versionId"] == version["id"]
        assert answer["dataset"]["checksum"] == version["checksumSha256"]
        assert answer["method"]["tool"] == "run_safe_query"
        assert answer["method"]["query"]["group_by"] == ["region"]
        assert answer["supportingNumbers"]["rows"] == [["North", 30.0], ["South", 60.0]]
        assert answer["visualization"]["type"] == "LINE"
        ambiguous = payload(client.post(f"{ai_path}/ask", json={"datasetVersionId": version["id"], "conversationId": answer["conversationId"], "question": "Compare things"}))
        assert ambiguous["clarificationRequired"] and ambiguous["supportingNumbers"] is None
        conversations = payload(client.get(f"{ai_path}/conversations"), 200)
        assert len(conversations) == 1 and len(conversations[0]["messages"]) == 4
        dashboard = payload(client.post(f"{project_path}/dashboards", json={"name": "AI findings"}))
        widget = payload(client.post(f"{ai_path}/messages/{answer['messageId']}/add-to-dashboard", json={"dashboardId": dashboard["id"]}))
        assert widget["datasetVersionId"] == version["id"] and "result" not in widget
        reloaded = payload(client.get(f"{project_path}/dashboards/{dashboard['id']}"), 200)
        assert len(reloaded["widgets"]) == 1 and "result" not in reloaded["widgets"][0]
        print(f"Phase 09 acceptance passed: conversation={answer['conversationId']} grounded=1 clarified=1 promoted=1")


if __name__ == "__main__":
    main()
