"""Public API response models."""

from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class ApiModel(BaseModel):
    """Base model for strict and predictable public API contracts."""

    model_config = ConfigDict(extra="forbid")


class LivenessStatus(StrEnum):
    HEALTHY = "healthy"


class ReadinessStatus(StrEnum):
    READY = "ready"
    NOT_READY = "not_ready"


class ComponentStatus(StrEnum):
    UP = "up"
    DOWN = "down"


class FileType(StrEnum):
    """Canonical file types accepted by secure inspection."""

    CSV = "CSV"
    XLSX = "XLSX"


class InferredType(StrEnum):
    """Stable logical types emitted by the dataset profiler."""

    EMPTY = "EMPTY"
    BOOLEAN = "BOOLEAN"
    INTEGER = "INTEGER"
    NUMBER = "NUMBER"
    DATE = "DATE"
    DATETIME = "DATETIME"
    STRING = "STRING"


class IssueSeverity(StrEnum):
    """Severity levels used by explainable profile issue cards."""

    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"


class HealthResponse(ApiModel):
    """Response returned by the process liveness probe."""

    status: LivenessStatus
    service: str
    version: str


class ReadinessCheckResponse(ApiModel):
    """Sanitized readiness result for one component."""

    status: ComponentStatus
    detail: str | None = None


class ReadinessResponse(ApiModel):
    """Response returned by the traffic readiness probe."""

    status: ReadinessStatus
    service: str
    version: str
    checks: dict[str, ReadinessCheckResponse]


class SheetMetadata(ApiModel):
    """Tabular metadata extracted from one workbook worksheet."""

    name: str
    row_count: int = Field(ge=0)
    column_count: int = Field(ge=0)
    columns: list[str]


class FileInspectionResponse(ApiModel):
    """Canonical, content-derived metadata for one immutable upload."""

    file_type: FileType
    mime_type: str
    size_bytes: int = Field(gt=0)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    row_count: int = Field(ge=0)
    column_count: int = Field(ge=0)
    columns: list[str]
    sheet_names: list[str]
    sheets: list[SheetMetadata]


JsonScalar = str | int | float | bool | None


class CategoricalDistributionValue(ApiModel):
    """One exact, deterministic value frequency."""

    value: JsonScalar
    count: int = Field(ge=1)
    percentage: float = Field(ge=0, le=100)


class CategoricalDistribution(ApiModel):
    """The most frequent values, ordered by count then value."""

    kind: Literal["CATEGORICAL"] = "CATEGORICAL"
    denominator: int = Field(ge=0)
    values: list[CategoricalDistributionValue]
    truncated: bool


class NumericDistributionBucket(ApiModel):
    """An inclusive numeric histogram bucket."""

    lower: float
    upper: float
    count: int = Field(ge=0)


class NumericDistribution(ApiModel):
    """An equal-width histogram over valid numeric values."""

    kind: Literal["NUMERIC"] = "NUMERIC"
    denominator: int = Field(ge=0)
    buckets: list[NumericDistributionBucket]


ColumnDistribution = CategoricalDistribution | NumericDistribution


class DatasetColumnProfile(ApiModel):
    """Deterministic statistics for a single source column."""

    name: str
    position: int = Field(ge=0)
    inferred_type: InferredType
    null_count: int = Field(ge=0)
    null_percentage: float = Field(ge=0, le=100)
    unique_count: int = Field(ge=0)
    cardinality: float = Field(ge=0, le=1)
    min_value: JsonScalar
    max_value: JsonScalar
    mean: float | None
    median: float | None
    standard_deviation: float | None
    sample_values: list[JsonScalar]
    type_inconsistency_count: int = Field(ge=0)
    type_inconsistency_percentage: float = Field(ge=0, le=100)
    type_distribution: dict[str, int]
    distribution: ColumnDistribution | None


class ProfileIssue(ApiModel):
    """A concrete quality issue backed by an observable count."""

    code: str = Field(min_length=1)
    severity: IssueSeverity
    message: str = Field(min_length=1)
    column: str | None = None
    count: int | None = Field(default=None, ge=0)
    percentage: float | None = Field(default=None, ge=0, le=100)


class QualityDimension(ApiModel):
    """One independently explainable quality component."""

    score: float = Field(ge=0, le=100)
    issue_count: int = Field(ge=0)
    explanation: str = Field(min_length=1)


class QualityWeights(ApiModel):
    """Weights used verbatim in the aggregate quality formula."""

    completeness: float = Field(ge=0, le=1)
    validity: float = Field(ge=0, le=1)
    uniqueness: float = Field(ge=0, le=1)
    consistency: float = Field(ge=0, le=1)


class QualityDimensions(ApiModel):
    """Named quality components; no hidden dimensions affect the score."""

    completeness: QualityDimension
    validity: QualityDimension
    uniqueness: QualityDimension
    consistency: QualityDimension


class DataQualityScore(ApiModel):
    """Transparent weighted data quality result."""

    score: float = Field(ge=0, le=100)
    formula: str = Field(min_length=1)
    weights: QualityWeights
    dimensions: QualityDimensions


class DatasetProfileResponse(ApiModel):
    """Complete profiling report for one tabular dataset."""

    file_type: FileType
    profiled_sheet: str | None
    available_sheets: list[str]
    row_count: int = Field(ge=0)
    column_count: int = Field(ge=0)
    duplicate_row_count: int = Field(ge=0)
    duplicate_row_percentage: float = Field(ge=0, le=100)
    quality: DataQualityScore
    issues: list[ProfileIssue]
    columns: list[DatasetColumnProfile]


class ErrorDetail(ApiModel):
    """Machine-readable API error details."""

    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    request_id: str = Field(min_length=1)
    details: dict[str, Any] | None = None


class ErrorResponse(ApiModel):
    """Stable error envelope used by every exception handler."""

    error: ErrorDetail
