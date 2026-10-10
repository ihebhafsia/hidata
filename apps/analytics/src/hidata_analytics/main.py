"""FastAPI application factory."""

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from hidata_analytics import __version__
from hidata_analytics.cleaning import create_cleaning_router
from hidata_analytics.config import Settings, get_settings
from hidata_analytics.errors import (
    PublicApiError,
    http_exception_handler,
    internal_exception_handler,
    public_api_exception_handler,
    validation_exception_handler,
)
from hidata_analytics.health import CheckResult, ReadinessChecks, create_health_router
from hidata_analytics.insights import create_insights_router
from hidata_analytics.inspection import create_inspection_router
from hidata_analytics.observability import create_metrics_router, observability_middleware
from hidata_analytics.profiling import create_profiling_router
from hidata_analytics.querying import create_query_router
from hidata_analytics.request_ids import request_id_middleware
from hidata_analytics.statistics import create_statistics_router


async def configuration_readiness_check() -> CheckResult:
    """Confirm startup configuration passed validation."""
    return CheckResult(available=True)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build an application instance with explicit, testable dependencies."""
    runtime_settings = settings or get_settings()
    application = FastAPI(
        title="HiData Analytics API",
        summary="Deterministic computation service for HiData",
        version=__version__,
        debug=runtime_settings.debug,
    )

    checks: ReadinessChecks = {"configuration": configuration_readiness_check}
    application.state.readiness_checks = checks

    application.middleware("http")(observability_middleware)
    application.middleware("http")(request_id_middleware)
    application.add_exception_handler(RequestValidationError, validation_exception_handler)
    application.add_exception_handler(PublicApiError, public_api_exception_handler)
    application.add_exception_handler(HTTPException, http_exception_handler)
    application.add_exception_handler(Exception, internal_exception_handler)
    application.include_router(create_health_router(runtime_settings))
    application.include_router(create_metrics_router())
    application.include_router(create_inspection_router(runtime_settings))
    application.include_router(create_profiling_router(runtime_settings))
    application.include_router(create_cleaning_router(runtime_settings))
    application.include_router(create_query_router(runtime_settings))
    application.include_router(create_statistics_router(runtime_settings))
    application.include_router(create_insights_router(runtime_settings))
    return application


app = create_app()
