"""Dependency-free Prometheus metrics and structured request logging."""

import json
import logging
import time
from collections import defaultdict
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Request, Response

LOGGER = logging.getLogger("hidata.analytics")
BUCKETS = (0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0)
_requests: defaultdict[tuple[str, str, int], int] = defaultdict(int)
_counts: defaultdict[tuple[str, str, int], int] = defaultdict(int)
_sums: defaultdict[tuple[str, str, int], float] = defaultdict(float)
_buckets: defaultdict[tuple[str, str, int, float], int] = defaultdict(int)

RequestHandler = Callable[[Request], Awaitable[Response]]


def _safe(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')[:160]


async def observability_middleware(request: Request, call_next: RequestHandler) -> Response:
    """Measure every request and emit one machine-readable completion event."""
    started = time.perf_counter()
    response = await call_next(request)
    duration = time.perf_counter() - started
    key = (request.method, request.url.path, response.status_code)
    _requests[key] += 1
    _counts[key] += 1
    _sums[key] += duration
    for boundary in BUCKETS:
        if duration <= boundary:
            _buckets[(*key, boundary)] += 1
    LOGGER.info(
        json.dumps(
            {
                "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "level": "info",
                "service": "hidata-analytics",
                "event": "http_request",
                "request_id": getattr(request.state, "request_id", None),
                "traceparent": request.headers.get("traceparent"),
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": round(duration * 1000, 3),
            },
            separators=(",", ":"),
        )
    )
    return response


def render_metrics() -> str:
    """Render Prometheus text exposition without a runtime registry dependency."""
    lines = [
        "# HELP hidata_analytics_http_requests_total Total analytics HTTP requests.",
        "# TYPE hidata_analytics_http_requests_total counter",
    ]
    for (method, path, status), value in sorted(_requests.items()):
        labels = f'method="{_safe(method)}",route="{_safe(path)}",status="{status}"'
        lines.append(f"hidata_analytics_http_requests_total{{{labels}}} {value}")
    lines.extend(
        [
            "# HELP hidata_analytics_http_request_duration_seconds Analytics HTTP latency.",
            "# TYPE hidata_analytics_http_request_duration_seconds histogram",
        ]
    )
    for method, path, status in sorted(_counts):
        key = (method, path, status)
        labels = f'method="{_safe(method)}",route="{_safe(path)}",status="{status}"'
        for boundary in BUCKETS:
            lines.append(
                "hidata_analytics_http_request_duration_seconds_bucket"
                f'{{{labels},le="{boundary}"}} {_buckets[(*key, boundary)]}'
            )
        lines.extend(
            [
                "hidata_analytics_http_request_duration_seconds_bucket"
                f'{{{labels},le="+Inf"}} {_counts[key]}',
                f"hidata_analytics_http_request_duration_seconds_sum{{{labels}}} {_sums[key]}",
                f"hidata_analytics_http_request_duration_seconds_count{{{labels}}} {_counts[key]}",
            ]
        )
    try:
        with open("/proc/self/statm", encoding="ascii") as statm:
            resident = int(statm.read().split()[1]) * 4096
        lines.extend(
            [
                "# HELP process_resident_memory_bytes Resident memory size.",
                "# TYPE process_resident_memory_bytes gauge",
                f"process_resident_memory_bytes {resident}",
            ]
        )
    except (OSError, ValueError, IndexError):
        pass
    return "\n".join(lines) + "\n"


def create_metrics_router() -> APIRouter:
    """Expose the Prometheus scrape target."""
    router = APIRouter(tags=["observability"])

    @router.get("/metrics", include_in_schema=False)
    async def metrics() -> Response:
        return Response(render_metrics(), media_type="text/plain; version=0.0.4")

    return router
