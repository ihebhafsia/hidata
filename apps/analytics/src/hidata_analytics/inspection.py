"""Bounded, content-derived inspection for untrusted tabular uploads."""

from __future__ import annotations

import csv
import hashlib
import io
import secrets
import zipfile
from collections.abc import Iterator
from http import HTTPStatus
from pathlib import PurePosixPath
from typing import Annotated

from fastapi import APIRouter, File, Header, UploadFile
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

from hidata_analytics.config import Settings
from hidata_analytics.errors import PublicApiError
from hidata_analytics.schemas import FileInspectionResponse, FileType, SheetMetadata

_CSV_MIME_TYPE = "text/csv"
_XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_MAX_ARCHIVE_MEMBERS = 10_000
_MAX_ARCHIVE_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
_MAX_ARCHIVE_MEMBER_BYTES = 50 * 1024 * 1024
_MAX_COMPRESSION_RATIO = 100
_MAX_COLUMNS = 10_000
_MAX_FIELD_CHARACTERS = 1_000_000
_XML_PROLOG_SCAN_BYTES = 1_048_576


def _failure(status: HTTPStatus, code: str, message: str) -> PublicApiError:
    return PublicApiError(status_code=status, code=code, message=message)


def _column_names(values: tuple[object, ...] | list[str]) -> list[str]:
    names: list[str] = []
    for index, value in enumerate(values, start=1):
        rendered = "" if value is None else str(value).strip()
        names.append(rendered[:255] if rendered else f"column_{index}")
    return names


def _nonempty_csv_rows(reader: Iterator[list[str]]) -> Iterator[list[str]]:
    for row in reader:
        if any(field.strip() for field in row):
            yield row


def _inspect_csv(data: bytes) -> tuple[int, int, list[str]]:
    if b"\x00" in data:
        raise _failure(
            HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
            "UNSUPPORTED_FILE_CONTENT",
            "The uploaded file is not a supported CSV or XLSX document.",
        )
    try:
        text = data.decode("utf-8-sig", errors="strict")
    except UnicodeDecodeError as error:
        raise _failure(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "MALFORMED_CSV",
            "The CSV document must be valid UTF-8 text.",
        ) from error

    if not text.strip():
        raise _failure(HTTPStatus.UNPROCESSABLE_ENTITY, "EMPTY_FILE", "The file is empty.")
    if any(ord(character) < 32 and character not in "\t\r\n" for character in text):
        raise _failure(
            HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
            "UNSUPPORTED_FILE_CONTENT",
            "The uploaded file is not a supported CSV or XLSX document.",
        )

    sample = text[:65_536]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel

    previous_limit = csv.field_size_limit()
    csv.field_size_limit(_MAX_FIELD_CHARACTERS)
    try:
        reader = csv.reader(io.StringIO(text, newline=""), dialect=dialect, strict=True)
        rows = _nonempty_csv_rows(reader)
        header = next(rows, None)
        if header is None or not header:
            raise _failure(HTTPStatus.UNPROCESSABLE_ENTITY, "EMPTY_FILE", "The file is empty.")
        if len(header) > _MAX_COLUMNS:
            raise _failure(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                "CSV_LIMIT_EXCEEDED",
                "The CSV document contains too many columns.",
            )

        width = len(header)
        row_count = 0
        for row in rows:
            if len(row) != width:
                raise _failure(
                    HTTPStatus.UNPROCESSABLE_ENTITY,
                    "MALFORMED_CSV",
                    "The CSV document has inconsistent row widths.",
                )
            row_count += 1
    except (csv.Error, OverflowError) as error:
        raise _failure(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "MALFORMED_CSV",
            "The CSV document could not be parsed safely.",
        ) from error
    finally:
        csv.field_size_limit(previous_limit)

    return row_count, width, _column_names(header)


def _validate_archive(archive: zipfile.ZipFile) -> None:
    members = archive.infolist()
    if not members or len(members) > _MAX_ARCHIVE_MEMBERS:
        raise _failure(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "UNSAFE_XLSX_ARCHIVE",
            "The XLSX archive exceeds safe processing limits.",
        )

    names = {member.filename for member in members}
    if "[Content_Types].xml" not in names or "xl/workbook.xml" not in names:
        raise _failure(
            HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
            "UNSUPPORTED_FILE_CONTENT",
            "The uploaded file is not a supported CSV or XLSX document.",
        )

    total_uncompressed = 0
    for member in members:
        path = PurePosixPath(member.filename)
        lowered = member.filename.lower()
        if (
            member.filename.startswith(("/", "\\"))
            or "\\" in member.filename
            or ".." in path.parts
            or member.flag_bits & 0x1
        ):
            raise _failure(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                "UNSAFE_XLSX_ARCHIVE",
                "The XLSX archive contains an unsafe entry.",
            )
        if (
            lowered.endswith("vbaproject.bin")
            or lowered.startswith("xl/externallinks/")
            or lowered.startswith("xl/embeddings/")
        ):
            raise _failure(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                "UNSAFE_XLSX_CONTENT",
                "The XLSX document contains unsupported active or external content.",
            )

        total_uncompressed += member.file_size
        ratio = member.file_size / max(1, member.compress_size)
        if (
            member.file_size > _MAX_ARCHIVE_MEMBER_BYTES
            or total_uncompressed > _MAX_ARCHIVE_UNCOMPRESSED_BYTES
            or ratio > _MAX_COMPRESSION_RATIO
        ):
            raise _failure(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                "UNSAFE_XLSX_ARCHIVE",
                "The XLSX archive exceeds safe processing limits.",
            )

        if lowered.endswith((".xml", ".rels")) and member.file_size:
            with archive.open(member) as stream:
                prolog = stream.read(_XML_PROLOG_SCAN_BYTES).upper()
            if b"<!DOCTYPE" in prolog or b"<!ENTITY" in prolog:
                raise _failure(
                    HTTPStatus.UNPROCESSABLE_ENTITY,
                    "UNSAFE_XLSX_CONTENT",
                    "The XLSX document contains unsafe XML declarations.",
                )


def _worksheet_metadata(worksheet: object) -> SheetMetadata:
    rows = worksheet.iter_rows(values_only=True)  # type: ignore[attr-defined]
    header_values: tuple[object, ...] | None = None
    data_rows = 0
    maximum_width = 0
    for values in rows:
        populated = tuple(values)
        if not any(value is not None and str(value).strip() for value in populated):
            continue
        maximum_width = max(maximum_width, len(populated))
        if maximum_width > _MAX_COLUMNS:
            raise _failure(
                HTTPStatus.UNPROCESSABLE_ENTITY,
                "XLSX_LIMIT_EXCEEDED",
                "The XLSX document contains too many columns.",
            )
        if header_values is None:
            header_values = populated
        else:
            data_rows += 1

    columns = _column_names(header_values or ())
    return SheetMetadata(
        name=str(worksheet.title),  # type: ignore[attr-defined]
        row_count=data_rows,
        column_count=maximum_width,
        columns=columns,
    )


def _inspect_xlsx(data: bytes) -> list[SheetMetadata]:
    try:
        with zipfile.ZipFile(io.BytesIO(data), mode="r") as archive:
            _validate_archive(archive)
        workbook = load_workbook(
            filename=io.BytesIO(data),
            read_only=True,
            data_only=True,
            keep_links=False,
        )
        try:
            return [_worksheet_metadata(worksheet) for worksheet in workbook.worksheets]
        finally:
            workbook.close()
    except PublicApiError:
        raise
    except (
        InvalidFileException,
        KeyError,
        OSError,
        RuntimeError,
        ValueError,
        zipfile.BadZipFile,
    ) as error:
        raise _failure(
            HTTPStatus.UNPROCESSABLE_ENTITY,
            "MALFORMED_XLSX",
            "The XLSX document could not be parsed safely.",
        ) from error


def inspect_bytes(data: bytes) -> FileInspectionResponse:
    """Inspect bytes without trusting a client filename or media type."""
    digest = hashlib.sha256(data).hexdigest()
    if data.startswith(b"PK\x03\x04"):
        sheets = _inspect_xlsx(data)
        return FileInspectionResponse(
            file_type=FileType.XLSX,
            mime_type=_XLSX_MIME_TYPE,
            size_bytes=len(data),
            sha256=digest,
            row_count=sum(sheet.row_count for sheet in sheets),
            column_count=max((sheet.column_count for sheet in sheets), default=0),
            columns=sheets[0].columns if sheets else [],
            sheet_names=[sheet.name for sheet in sheets],
            sheets=sheets,
        )

    row_count, column_count, columns = _inspect_csv(data)
    return FileInspectionResponse(
        file_type=FileType.CSV,
        mime_type=_CSV_MIME_TYPE,
        size_bytes=len(data),
        sha256=digest,
        row_count=row_count,
        column_count=column_count,
        columns=columns,
        sheet_names=[],
        sheets=[],
    )


def create_inspection_router(settings: Settings) -> APIRouter:
    """Create the private inspection endpoint with a fixed service credential."""
    router = APIRouter(tags=["internal"])

    @router.post("/internal/files/inspect", response_model=FileInspectionResponse)
    async def inspect_file(
        file: Annotated[UploadFile, File(description="CSV or XLSX file")],
        service_token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
    ) -> FileInspectionResponse:
        expected_token = settings.service_token.get_secret_value()
        if service_token is None or not secrets.compare_digest(service_token, expected_token):
            raise _failure(
                HTTPStatus.UNAUTHORIZED,
                "SERVICE_UNAUTHORIZED",
                "A valid service credential is required.",
            )

        try:
            data = await file.read(settings.max_file_size_bytes + 1)
        finally:
            await file.close()
        if not data:
            raise _failure(HTTPStatus.UNPROCESSABLE_ENTITY, "EMPTY_FILE", "The file is empty.")
        if len(data) > settings.max_file_size_bytes:
            raise _failure(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
                "FILE_TOO_LARGE",
                "The file exceeds the configured upload limit.",
            )
        return inspect_bytes(data)

    return router
