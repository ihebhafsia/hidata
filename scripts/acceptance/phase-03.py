"""Exercise the live Phase 03 HTTP workflow against a running Compose stack."""

from __future__ import annotations

import io
import json
import os
import uuid
from typing import Any

import httpx
from openpyxl import Workbook


def require(response: httpx.Response, expected: int) -> dict[str, Any]:
    payload = response.json()
    if response.status_code != expected:
        raise RuntimeError(
            f"{response.request.method} {response.request.url.path} returned "
            f"{response.status_code}: {json.dumps(payload)}"
        )
    if not isinstance(payload, dict):
        raise RuntimeError("API response was not an object")
    return payload


def workbook_bytes() -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    if worksheet is None:
        raise RuntimeError("Workbook did not create an active sheet")
    worksheet.title = "Pipeline"
    worksheet.append(["month", "revenue"])
    worksheet.append(["January", 1200])
    worksheet.append(["February", 1800])
    output = io.BytesIO()
    workbook.save(output)
    workbook.close()
    return output.getvalue()


def main() -> None:
    base_url = os.getenv("HIDATA_ACCEPTANCE_API_URL", "http://localhost:3001/api")
    suffix = uuid.uuid4().hex[:12]
    with httpx.Client(base_url=base_url, timeout=30.0, follow_redirects=False) as client:
        registration = require(
            client.post(
                "/auth/register",
                json={
                    "name": "Phase Three Acceptance",
                    "email": f"phase3-{suffix}@example.test",
                    "password": "phase three acceptance password",
                },
            ),
            201,
        )["data"]
        workspace_id = registration["workspace"]["id"]
        project = require(
            client.post(
                f"/workspaces/{workspace_id}/projects",
                json={"name": f"Secure ingestion {suffix}"},
            ),
            201,
        )["data"]
        project_id = project["id"]
        dataset_path = f"/workspaces/{workspace_id}/projects/{project_id}/datasets"

        csv_bytes = b"region,revenue\nNorth,1200\nSouth,1800\n"
        csv_dataset = require(
            client.post(
                dataset_path,
                data={"name": "Regional revenue"},
                files={"file": ("revenue.csv", csv_bytes, "text/csv")},
            ),
            201,
        )["data"]
        xlsx_dataset = require(
            client.post(
                dataset_path,
                data={"name": "Workbook revenue"},
                files={
                    "file": (
                        "pipeline.xlsx",
                        workbook_bytes(),
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    )
                },
            ),
            201,
        )["data"]

        malformed = require(
            client.post(
                dataset_path,
                files={"file": ("malformed.csv", b'a,b\n"unterminated,1\n', "text/csv")},
            ),
            422,
        )
        spoofed = require(
            client.post(
                dataset_path,
                files={
                    "file": (
                        "spoofed.xlsx",
                        b"column\nnot-a-workbook\n",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    )
                },
            ),
            422,
        )
        unsafe = require(
            client.post(
                dataset_path,
                files={"file": ("../escape.csv", b"a\n1\n", "text/csv")},
            ),
            422,
        )

        listed = require(client.get(dataset_path), 200)["data"]
        require(client.get(f"{dataset_path}/{csv_dataset['id']}"), 200)
        if len(listed) != 2:
            raise RuntimeError(f"Expected two accepted datasets, received {len(listed)}")
        for dataset in (csv_dataset, xlsx_dataset):
            if dataset["status"] != "READY" or dataset["versions"][0]["kind"] != "ORIGINAL":
                raise RuntimeError("Accepted dataset did not reach READY with an ORIGINAL version")

        print(
            json.dumps(
                {
                    "workspaceId": workspace_id,
                    "projectId": project_id,
                    "datasets": [
                        {
                            "id": csv_dataset["id"],
                            "type": csv_dataset["versions"][0]["fileExtension"],
                            "rows": csv_dataset["versions"][0]["rowCount"],
                            "status": csv_dataset["status"],
                        },
                        {
                            "id": xlsx_dataset["id"],
                            "type": xlsx_dataset["versions"][0]["fileExtension"],
                            "rows": xlsx_dataset["versions"][0]["rowCount"],
                            "status": xlsx_dataset["status"],
                        },
                    ],
                    "rejected": [
                        malformed["error"]["code"],
                        spoofed["error"]["code"],
                        unsafe["error"]["code"],
                    ],
                },
                indent=2,
            )
        )


if __name__ == "__main__":
    main()
