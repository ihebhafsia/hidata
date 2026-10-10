"""Liveness and readiness endpoints."""

import asyncio
import logging
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from http import HTTPStatus

from fastapi import APIRouter, Request, Response

from hidata_analytics import __version__
from hidata_analytics.config import Settings
from hidata_analytics.schemas import (
    ComponentStatus,
    ErrorResponse,
    HealthResponse,
    LivenessStatus,
    ReadinessCheckResponse,
    ReadinessResponse,
    ReadinessStatus,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class CheckResult:
    """Internal readiness result returned by registered checks."""

    available: bool
    detail: str | None = None


ReadinessCheck = Callable[[], Awaitable[CheckResult]]
ReadinessChecks = Mapping[str, ReadinessCheck]


async def _run_check(
    name: str,
    check: ReadinessCheck,
    timeout_seconds: float,
) -> tuple[str, ReadinessCheckResponse]:
    try:
        result = await asyncio.wait_for(check(), timeout=timeout_seconds)
    except TimeoutError:
        logger.warning("Readiness check timed out", extra={"check": name})
        return name, ReadinessCheckResponse(status=ComponentStatus.DOWN, detail="timed out")
    except Exception:
        logger.exception("Readiness check failed", extra={"check": name})
        return name, ReadinessCheckResponse(status=ComponentStatus.DOWN, detail="check failed")

    status = ComponentStatus.UP if result.available else ComponentStatus.DOWN
    return name, ReadinessCheckResponse(status=status, detail=result.detail)


async def evaluate_readiness(
    checks: ReadinessChecks,
    timeout_seconds: float,
) -> dict[str, ReadinessCheckResponse]:
    """Run readiness checks concurrently with a per-check timeout."""
    results = await asyncio.gather(
        *(
            _run_check(name=name, check=check, timeout_seconds=timeout_seconds)
            for name, check in checks.items()
        )
    )
    return dict(results)


def create_health_router(settings: Settings) -> APIRouter:
    """Create health routes bound to validated process settings."""
    router = APIRouter(tags=["health"])

    @router.get(
        "/health",
        response_model=HealthResponse,
        summary="Process liveness",
        description="Reports application liveness without checking downstream dependencies.",
    )
    async def health() -> HealthResponse:
        return HealthResponse(
            status=LivenessStatus.HEALTHY,
            service=settings.service_name,
            version=__version__,
        )

    @router.get(
        "/health/ready",
        response_model=ReadinessResponse,
        responses={HTTPStatus.SERVICE_UNAVAILABLE: {"model": ErrorResponse}},
        summary="Traffic readiness",
        description="Checks every dependency registered by the analytics application.",
    )
    async def ready(request: Request, response: Response) -> ReadinessResponse:
        checks: ReadinessChecks = request.app.state.readiness_checks
        results = await evaluate_readiness(checks, settings.readiness_timeout_seconds)
        is_ready = all(result.status is ComponentStatus.UP for result in results.values())
        if not is_ready:
            response.status_code = HTTPStatus.SERVICE_UNAVAILABLE

        return ReadinessResponse(
            status=ReadinessStatus.READY if is_ready else ReadinessStatus.NOT_READY,
            service=settings.service_name,
            version=__version__,
            checks=results,
        )

    return router
