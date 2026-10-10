"""Console entry point for the analytics HTTP service."""

import uvicorn

from hidata_analytics.config import get_settings


def main() -> None:
    """Start Uvicorn with validated settings."""
    settings = get_settings()
    uvicorn.run(
        "hidata_analytics.main:app",
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level.value.lower(),
        reload=False,
    )


if __name__ == "__main__":
    main()
