"""Validated runtime configuration for the analytics service."""

from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Self

from pydantic import Field, SecretStr, StringConstraints, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Environment(StrEnum):
    """Supported deployment environments."""

    LOCAL = "local"
    TEST = "test"
    STAGING = "staging"
    PRODUCTION = "production"


class LogLevel(StrEnum):
    """Log levels accepted by Python and Uvicorn."""

    DEBUG = "DEBUG"
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"
    CRITICAL = "CRITICAL"


NonEmptyString = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
DEFAULT_SERVICE_TOKEN = "local-development-service-token-change-me"


class Settings(BaseSettings):
    """Application settings populated from prefixed environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_prefix="HIDATA_ANALYTICS_",
        case_sensitive=False,
        extra="ignore",
        frozen=True,
    )

    service_name: NonEmptyString = "hidata-analytics"
    environment: Environment = Environment.LOCAL
    host: NonEmptyString = "0.0.0.0"
    port: int = Field(default=8001, ge=1, le=65535)
    log_level: LogLevel = LogLevel.INFO
    debug: bool = False
    readiness_timeout_seconds: float = Field(default=2.0, gt=0.0, le=30.0)
    service_token: SecretStr = Field(
        default=SecretStr(DEFAULT_SERVICE_TOKEN),
        min_length=16,
        max_length=512,
    )
    max_file_size_bytes: int = Field(
        default=25 * 1024 * 1024,
        ge=1,
        le=512 * 1024 * 1024,
    )
    profile_max_rows: int = Field(default=250_000, ge=1, le=2_000_000)
    profile_max_columns: int = Field(default=1_000, ge=1, le=10_000)
    query_timeout_seconds: float = Field(default=5.0, gt=0.0, le=60.0)
    query_max_rows: int = Field(default=1_000, ge=1, le=10_000)

    @model_validator(mode="after")
    def validate_production_safety(self) -> Self:
        """Reject debug mode in production instead of silently weakening behavior."""
        if self.environment is Environment.PRODUCTION and self.debug:
            message = "debug must be disabled in the production environment"
            raise ValueError(message)
        if (
            self.environment is Environment.PRODUCTION
            and self.service_token.get_secret_value() == DEFAULT_SERVICE_TOKEN
        ):
            message = "service_token must be changed in the production environment"
            raise ValueError(message)
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load and cache the process-wide validated settings."""
    return Settings()
