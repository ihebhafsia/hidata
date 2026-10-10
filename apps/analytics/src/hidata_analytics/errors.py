"""Structured HTTP error handling."""

import logging
from http import HTTPStatus
from typing import Any

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from hidata_analytics.request_ids import request_id_from
from hidata_analytics.schemas import ErrorDetail, ErrorResponse

logger = logging.getLogger(__name__)


class PublicApiError(Exception):
    """Expected request failure whose message is safe to return to callers."""

    def __init__(
        self,
        *,
        status_code: int,
        code: str,
        message: str,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def _error_response(
    *,
    request: Request,
    status_code: int,
    code: str,
    message: str,
    details: dict[str, object] | None = None,
) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorDetail(
            code=code,
            message=message,
            request_id=request_id_from(request),
            details=details,
        )
    )
    return JSONResponse(status_code=status_code, content=jsonable_encoder(body))


async def validation_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return validation failures without FastAPI's implementation-specific envelope."""
    if not isinstance(exc, RequestValidationError):
        return await internal_exception_handler(request, exc)

    return _error_response(
        request=request,
        status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
        code="VALIDATION_ERROR",
        message="Request validation failed",
        details={"issues": jsonable_encoder(exc.errors())},
    )


async def public_api_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return a stable envelope for deliberate, sanitized application errors."""
    if not isinstance(exc, PublicApiError):
        return await internal_exception_handler(request, exc)

    return _error_response(
        request=request,
        status_code=exc.status_code,
        code=exc.code,
        message=exc.message,
        details=exc.details,
    )


async def http_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Normalize framework HTTP errors, including router-level 404 responses."""
    if not isinstance(exc, HTTPException):
        return await internal_exception_handler(request, exc)

    if isinstance(exc.detail, str):
        message = exc.detail
        details = None
    else:
        message = HTTPStatus(exc.status_code).phrase
        details = {"detail": jsonable_encoder(exc.detail)}

    return _error_response(
        request=request,
        status_code=exc.status_code,
        code=f"HTTP_{exc.status_code}",
        message=message,
        details=details,
    )


async def internal_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Log unexpected failures and return a non-leaking public response."""
    logger.exception(
        "Unhandled request failure",
        extra={"request_id": request_id_from(request), "path": request.url.path},
        exc_info=exc,
    )
    return _error_response(
        request=request,
        status_code=HTTPStatus.INTERNAL_SERVER_ERROR,
        code="INTERNAL_SERVER_ERROR",
        message="An unexpected error occurred",
    )
