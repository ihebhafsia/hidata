"""Exercise asynchronous executive report generation through the live stack."""

from __future__ import annotations

import os
import time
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
        "date,region,revenue,customers\n"
        "2025-01-01,North,100,10\n"
        "2025-02-01,South,125,12\n"
        "2025-03-01,North,180,15\n"
        "2025-04-01,South,140,14\n"
        "2025-05-01,North,210,18\n"
        "2025-06-01,South,250,20\n"
    ).encode()
    with httpx.Client(base_url=base, timeout=60) as client:
        session = payload(
            client.post(
                "/auth/register",
                json={
                    "name": "Phase Eleven Acceptance",
                    "email": f"phase11-{suffix}@example.test",
                    "password": "phase eleven acceptance password",
                },
            )
        )
        workspace = session["workspace"]["id"]
        project = payload(
            client.post(
                f"/workspaces/{workspace}/projects", json={"name": f"Reports {suffix}"}
            )
        )
        project_path = f"/workspaces/{workspace}/projects/{project['id']}"
        dataset = payload(
            client.post(
                f"{project_path}/datasets",
                files={"file": ("executive-report.csv", source, "text/csv")},
            )
        )
        version = dataset["versions"][0]
        started = time.monotonic()
        report = payload(
            client.post(
                f"{project_path}/reports",
                json={
                    "datasetId": dataset["id"],
                    "datasetVersionId": version["id"],
                    "title": "Quarterly executive report",
                    "context": "Phase 11 queue and export acceptance",
                    "formats": ["PDF", "CSV", "XLSX"],
                    "includeAiExplanations": False,
                },
            )
        )
        assert time.monotonic() - started < 3
        assert report["job"]["status"] in {"QUEUED", "RUNNING", "COMPLETED"}
        for _ in range(120):
            report = payload(client.get(f"{project_path}/reports/{report['id']}"), 200)
            if report["job"]["status"] in {"COMPLETED", "FAILED"}:
                break
            time.sleep(0.25)
        assert report["job"]["status"] == "COMPLETED", report["job"]
        assert report["job"]["progress"] == 100
        assert report["datasetVersion"]["checksumSha256"] == version["checksumSha256"]
        artifacts = {item["format"]: item for item in report["artifacts"]}
        assert set(artifacts) == {"PDF", "CSV", "XLSX"}
        bodies: dict[str, bytes] = {}
        for format_name, artifact in artifacts.items():
            response = client.get(
                f"{project_path}/reports/{report['id']}/artifacts/{artifact['id']}/download"
            )
            response.raise_for_status()
            bodies[format_name] = response.content
        assert bodies["PDF"].startswith(b"%PDF")
        assert b"section" in bodies["CSV"]
        assert bodies["XLSX"].startswith(b"PK")
        history = payload(client.get(f"{project_path}/reports"), 200)
        assert history[0]["id"] == report["id"]
        print(
            f"Phase 11 acceptance passed: report={report['id']} "
            f"artifacts={len(artifacts)} progress={report['job']['progress']}"
        )


if __name__ == "__main__":
    main()
