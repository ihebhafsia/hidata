"""Request correlation helpers."""

import re
from collections.abc import Awaitable, Callable
from uuid import uuid4

from fastapi import Request, Response

REQUEST_ID_HEADER = "X-Request-ID"
_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,128}$")

RequestHandler = Callable[[Request], Awaitable[Response]]


def request_id_from(request: Request) -> str:
    """Return the ID assigned by request middleware."""
    request_id = getattr(request.state, "request_id", None)
    return request_id if isinstance(request_id, str) else str(uuid4())


async def request_id_middleware(request: Request, call_next: RequestHandler) -> Response:
    """Accept safe correlation IDs and generate one for all other requests."""
    candidate = request.headers.get(REQUEST_ID_HEADER, "")
    request_id = candidate if _REQUEST_ID_PATTERN.fullmatch(candidate) else str(uuid4())
    request.state.request_id = request_id
    response = await call_next(request)
    response.headers[REQUEST_ID_HEADER] = request_id
    return response
