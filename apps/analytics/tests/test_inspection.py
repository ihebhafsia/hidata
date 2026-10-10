"""Security and metadata tests for private file inspection."""

from __future__ import annotations

import io
import zipfile

from fastapi.testclient import TestClient
from openpyxl import Workbook

from hidata_analytics.config import Environment, Settings
from hidata_analytics.main import create_app

TOKEN = "test-service-token-with-at-least-32-characters"


def client(*, max_bytes: int = 1024 * 1024) -> TestClient:
    settings = Settings.model_validate(
        {
            "environment": Environment.TEST,
            "service_token": TOKEN,
            "max_file_size_bytes": max_bytes,
        }
    )
    return TestClient(create_app(settings))


def upload(test_client: TestClient, content: bytes, filename: str = "data.csv"):
    return test_client.post(
        "/internal/files/inspect",
        headers={"X-Service-Token": TOKEN},
        files={"file": (filename, content, "application/octet-stream")},
    )


def workbook_bytes() -> bytes:
    workbook = Workbook()
    worksheet = workbook.active
    assert worksheet is not None
    worksheet.title = "Revenue"
    worksheet.append(["month", "amount"])
    worksheet.append(["January", 10])
    worksheet.append(["February", 20])
    output = io.BytesIO()
    workbook.save(output)
    workbook.close()
    return output.getvalue()


def test_csv_is_inspected_from_content() -> None:
    with client() as test_client:
        response = upload(test_client, b"name,value\nalpha,1\nbeta,2\n")

    assert response.status_code == 200
    assert response.json() == {
        "file_type": "CSV",
        "mime_type": "text/csv",
        "size_bytes": 26,
        "sha256": "e7a3929e0913e80f475f937db1615bfa29484299e93ea55d8c87e92770c8078d",
        "row_count": 2,
        "column_count": 2,
        "columns": ["name", "value"],
        "sheet_names": [],
        "sheets": [],
    }


def test_xlsx_is_inspected_without_executing_formulas() -> None:
    with client() as test_client:
        response = upload(test_client, workbook_bytes(), "report.xlsx")

    assert response.status_code == 200
    assert response.json()["file_type"] == "XLSX"
    assert response.json()["row_count"] == 2
    assert response.json()["column_count"] == 2
    assert response.json()["sheet_names"] == ["Revenue"]


def test_service_token_is_required() -> None:
    with client() as test_client:
        response = test_client.post(
            "/internal/files/inspect",
            files={"file": ("data.csv", b"a\n1\n", "text/csv")},
        )

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "SERVICE_UNAUTHORIZED"


def test_empty_oversized_binary_and_malformed_csv_are_rejected() -> None:
    with client(max_bytes=32) as test_client:
        assert upload(test_client, b"").json()["error"]["code"] == "EMPTY_FILE"
        assert upload(test_client, b"a" * 33).status_code == 413
        assert upload(test_client, b"a\x00b").status_code == 415
        malformed = upload(test_client, b'a,b\n"unterminated,1\n')

    assert malformed.status_code == 422
    assert malformed.json()["error"]["code"] == "MALFORMED_CSV"


def test_inconsistent_csv_and_spoofed_zip_are_rejected() -> None:
    with client() as test_client:
        inconsistent = upload(test_client, b"a,b\n1\n")
        spoofed = upload(test_client, b"PK\x03\x04not-a-workbook", "fake.xlsx")

    assert inconsistent.status_code == 422
    assert inconsistent.json()["error"]["code"] == "MALFORMED_CSV"
    assert spoofed.status_code == 422
    assert spoofed.json()["error"]["code"] == "MALFORMED_XLSX"


def test_path_traversal_and_macro_entries_are_rejected() -> None:
    def unsafe_xlsx(entry_name: str) -> bytes:
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("[Content_Types].xml", "<Types />")
            archive.writestr("xl/workbook.xml", "<workbook />")
            archive.writestr(entry_name, b"payload")
        return output.getvalue()

    with client() as test_client:
        traversal = upload(test_client, unsafe_xlsx("../escape.xml"), "unsafe.xlsx")
        macro = upload(test_client, unsafe_xlsx("xl/vbaProject.bin"), "macro.xlsx")

    assert traversal.status_code == 422
    assert traversal.json()["error"]["code"] == "UNSAFE_XLSX_ARCHIVE"
    assert macro.status_code == 422
    assert macro.json()["error"]["code"] == "UNSAFE_XLSX_CONTENT"


def test_xml_entity_declaration_is_rejected() -> None:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as archive:
        archive.writestr("[Content_Types].xml", "<!DOCTYPE x [<!ENTITY e 'x'>]><Types />")
        archive.writestr("xl/workbook.xml", "<workbook />")

    with client() as test_client:
        response = upload(test_client, output.getvalue(), "entity.xlsx")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UNSAFE_XLSX_CONTENT"
