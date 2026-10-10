"""Exercise live multi-user collaboration, governance, and tenant isolation."""

from __future__ import annotations

import os
import uuid
from typing import Any

import httpx


def data(response: httpx.Response, status: int = 201) -> Any:
    body = response.json()
    if response.status_code != status:
        raise RuntimeError(f"{response.request.url}: {response.status_code} {body}")
    return body["data"]


def main() -> None:
    base = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    suffix = uuid.uuid4().hex[:10]
    with (
        httpx.Client(base_url=base, timeout=30) as owner,
        httpx.Client(base_url=base, timeout=30) as analyst,
        httpx.Client(base_url=base, timeout=30) as outsider,
    ):
        owner_session = data(owner.post("/auth/register", json={"name": "Governance Owner", "email": f"owner-{suffix}@example.test", "password": "phase twelve owner password"}))
        analyst_email = f"analyst-{suffix}@example.test"
        data(analyst.post("/auth/register", json={"name": "Governance Analyst", "email": analyst_email, "password": "phase twelve analyst password"}))
        data(outsider.post("/auth/register", json={"name": "Foreign Tenant", "email": f"outsider-{suffix}@example.test", "password": "phase twelve outsider password"}))
        workspace = owner_session["workspace"]["id"]

        hidden = outsider.get(f"/workspaces/{workspace}/team")
        assert hidden.status_code == 404 and hidden.json()["error"]["code"] == "WORKSPACE_NOT_FOUND"

        invitation = data(owner.post(f"/workspaces/{workspace}/invitations", json={"email": analyst_email, "role": "ANALYST"}))
        accepted = data(analyst.post("/invitations/accept", json={"token": invitation["token"]}))
        assert accepted["id"] == workspace and accepted["role"] == "ANALYST"

        project = data(analyst.post(f"/workspaces/{workspace}/projects", json={"name": f"Shared analysis {suffix}"}))
        team = data(owner.get(f"/workspaces/{workspace}/team"), 200)
        member = next(item for item in team["members"] if item["user"]["email"] == analyst_email)
        changed = data(owner.patch(f"/workspaces/{workspace}/members/{member['id']}", json={"role": "VIEWER"}), 200)
        assert changed["role"] == "VIEWER"
        forbidden = analyst.post(f"/workspaces/{workspace}/projects", json={"name": "Forbidden"})
        assert forbidden.status_code == 403

        audit = data(owner.get(f"/workspaces/{workspace}/audit-logs"), 200)
        actions = {item["action"] for item in audit["items"]}
        assert {"member.invited", "member.invitation_accepted", "member.role_changed", "project.created"} <= actions

        data(owner.delete(f"/workspaces/{workspace}/members/{member['id']}"), 200)
        assert analyst.get(f"/workspaces/{workspace}/projects/{project['id']}").status_code == 404
        print(f"Phase 12 acceptance passed: workspace={workspace} member={member['id']} audit_events={len(audit['items'])}")


if __name__ == "__main__":
    main()
