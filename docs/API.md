# API conventions

## Operational endpoints

| Service   | Method and path         | Purpose                                         | Success | Failure                      |
| --------- | ----------------------- | ----------------------------------------------- | ------- | ---------------------------- |
| Web       | `GET /health`           | Process liveness                                | 200     | 5xx if process cannot answer |
| API       | `GET /api/health`       | Process liveness                                | 200     | 5xx if process cannot answer |
| API       | `GET /api/health/ready` | PostgreSQL, Redis, storage, analytics readiness | 200     | 503 if a dependency is down  |
| Analytics | `GET /health`           | Process liveness                                | 200     | 5xx if process cannot answer |
| Analytics | `GET /health/ready`     | Registered analytics readiness checks           | 200     | 503 if a check is down       |

NestJS Swagger UI is at `GET /api/docs` and JSON at `GET /api/openapi.json`. FastAPI serves docs at
`GET /docs` and its schema at `GET /openapi.json`.

## Transport conventions

All NestJS application paths are relative to `/api`. JSON bodies use validated DTOs and reject
unknown fields. Protected routes accept `Authorization: Bearer <token>` first and otherwise use the
HttpOnly `hidata_access` cookie. Browser requests send credentials and are limited to configured
CORS origins.

Successful application responses use:

```json
{ "data": {}, "meta": {} }
```

`meta` is optional. Timestamps are ISO 8601 UTC strings. UUID route parameters are validated.
Potentially unsafe integers such as artifact byte sizes are serialized as decimal strings.

## Authentication

| Method and path                         | Authentication | Purpose                                                         |
| --------------------------------------- | -------------- | --------------------------------------------------------------- |
| `POST /auth/register`                   | Public         | Create user, default workspace, owner membership, and session   |
| `POST /auth/login`                      | Public         | Verify credentials and create session                           |
| `POST /auth/refresh`                    | Refresh cookie | Rotate refresh credential and issue access token                |
| `POST /auth/logout`                     | Session        | Revoke refresh credential and clear cookies                     |
| `GET /auth/me`                          | Access token   | Return safe current-user/session data                           |
| `POST /auth/email-verification/request` | Access token   | Issue a single-use verification-token record                    |
| `POST /auth/email-verification/confirm` | Public         | Consume valid verification token                                |
| `POST /auth/password/forgot`            | Public         | Request reset without revealing account existence               |
| `POST /auth/password/reset`             | Public         | Consume reset token, change password, and revoke refresh tokens |

Forgot-password always returns HTTP 202. Production delivery never returns verification/reset
tokens, and no outbound mail adapter is connected yet.

## Workspaces and projects

| Method and path                                    | Minimum authority  | Purpose                                 |
| -------------------------------------------------- | ------------------ | --------------------------------------- |
| `GET /workspaces`                                  | Authenticated user | List caller's memberships/workspaces    |
| `POST /workspaces`                                 | Authenticated user | Create workspace and `OWNER` membership |
| `GET /workspaces/:workspaceId/projects`            | Any workspace role | List selected workspace projects        |
| `POST /workspaces/:workspaceId/projects`           | `ANALYST` or above | Create project                          |
| `GET /workspaces/:workspaceId/projects/:projectId` | Any workspace role | Read one workspace-scoped project       |

## Datasets

| Method and path                                                        | Minimum authority  | Purpose                         |
| ---------------------------------------------------------------------- | ------------------ | ------------------------------- |
| `GET /workspaces/:workspaceId/projects/:projectId/datasets`            | Any workspace role | List up to 50 recent datasets   |
| `POST /workspaces/:workspaceId/projects/:projectId/datasets`           | `ANALYST` or above | Validate and ingest CSV/XLSX    |
| `GET /workspaces/:workspaceId/projects/:projectId/datasets/:datasetId` | Any workspace role | Read one scoped dataset/version |

The upload endpoint consumes `multipart/form-data`:

- `file` (required): one `.csv` or `.xlsx`;
- `name` (optional): trimmed display name, 1-160 characters;
- maximum file size: `DATASET_MAX_FILE_BYTES`, 25 MiB by default.

It returns HTTP 201 only after the original object, version metadata, and final `READY` state are
confirmed. The response includes `status`, safe error fields, and `versions`. Each original version
contains its canonical MIME type, extension, decimal-string `sizeBytes`, SHA-256 checksum, row and
column counts, sheet metadata, and timestamps. It never contains the storage bucket or object key.

Example version fragment:

```json
{
  "id": "3818e741-af47-4c48-9ca3-7150f6106c23",
  "kind": "ORIGINAL",
  "versionNumber": 1,
  "originalFilename": "sales.xlsx",
  "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "fileExtension": ".xlsx",
  "sizeBytes": "4821",
  "checksumSha256": "0a7c...64-lowercase-hex-characters...",
  "rowCount": 12481,
  "columnCount": 17,
  "metadataExtractedAt": "2026-09-30T08:00:00.000Z"
}
```

Dataset state values are `UPLOADING`, `QUEUED`, `PROCESSING`, `READY`, and `FAILED`. Phase 03 runs
Phase 04 runs the bounded ingestion and profiling progression synchronously, but clients poll active
states so the contract can move to a background worker later. Dataset responses include `profile`:
lifecycle and safe error details before completion, then shape, duplicates, issues, ordered column
profiles, and the exact quality formula, weights, dimension scores, affected counts, and
explanations. `POST /internal/files/profile` requires `X-Service-Token` and is private to NestJS.

Phase 05 adds `POST .../datasets/:datasetId/cleaning/preview`, `POST .../cleaning/apply`, and
`POST .../versions/branch`. Preview returns affected columns/rows and before/after samples without
writes. Apply returns a new `CLEANED` version with parent, checksum, profile, and ordered
operations. Branch creates a new child from any authorized prior version. Mutations require
analyst-or-higher.

Common upload error codes include `FILE_REQUIRED`, `EMPTY_FILE`, `FILE_TOO_LARGE`,
`UNSAFE_FILENAME`, `UNSUPPORTED_FILE_EXTENSION`, `FILE_MEDIA_TYPE_MISMATCH`,
`UNSUPPORTED_FILE_CONTENT`, `MALFORMED_CSV`, `MALFORMED_XLSX`, `CSV_LIMIT_EXCEEDED`,
`XLSX_LIMIT_EXCEEDED`, `UNSAFE_XLSX_ARCHIVE`, `UNSAFE_XLSX_CONTENT`, `FILE_CONTENT_MISMATCH`,
`ANALYTICS_UNAVAILABLE`, `FILE_INSPECTION_UNAVAILABLE`, and `DATASET_INGESTION_FAILED`.

Workspace membership is resolved on every scoped request. Unknown and cross-workspace resources
return 404. A visible workspace member lacking the required role receives 403.

## Private analytics contract

`POST /internal/files/inspect` is service-to-service only. It requires `X-Service-Token`, consumes a
single bounded multipart file, derives type from bytes, and returns canonical MIME/type, size,
SHA-256, shape, columns, and per-sheet metadata. Browser clients must never call it directly. NestJS
applies a timeout and validates the full response schema before trusting it.

## Token lifecycle

- Access: HS256 JWT, 15-minute default, HttpOnly `hidata_access` cookie or Bearer token.
- Refresh: 256-bit opaque value, 30-day default, HttpOnly `hidata_refresh` cookie scoped to
  `/api/auth`; only its SHA-256 hash is stored.
- Successful refresh rotates the credential. Reuse of a replaced token revokes its active family.
- Logout revokes the presented refresh token. Expired, revoked, unknown, or replayed tokens never
  mint access credentials.

## Health responses

Liveness is process-only:

```json
{ "status": "healthy", "service": "hidata-api", "version": "0.1.0" }
```

API readiness reports bounded, sanitized dependency checks:

```json
{
  "status": "ready",
  "service": "hidata-api",
  "version": "0.1.0",
  "checks": {
    "postgresql": { "status": "up", "detail": null, "latency_ms": 2 },
    "redis": { "status": "up", "detail": null, "latency_ms": 1 },
    "object_storage": { "status": "up", "detail": null, "latency_ms": 4 },
    "analytics": { "status": "up", "detail": null, "latency_ms": 3 }
  }
}
```

Any required failure produces `not_ready` and HTTP 503; details are only `unavailable`.

## Error envelope and correlation

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "request_id": "e40a73aa-6dd7-4a43-90d1-17e0dcfa42e1",
    "details": { "issues": ["field must be provided"] }
  }
}
```

`code` is stable and machine-readable. `message` is user-safe. `details` is sanitized structured
context or `null`. Every service returns or creates `X-Request-ID`. Responses never expose hashes,
credentials, internal paths, storage addresses, raw dependency errors, or stack traces.

Phase 06 adds dataset-scoped `POST .../query/visual`, analyst-or-higher `POST .../query/sql`, and
`GET .../query/history`. Query responses contain columns, limited rows, row count, truncation,
duration, executed safe SQL, history ID, and dataset-version ID. The private multipart analytics
contract is `POST /internal/files/query` and requires the service token.

Phase 07 adds `POST .../datasets/:datasetId/statistics`. It accepts an immutable dataset version ID,
one to twenty numerical column names, optional percentiles, and a histogram-bin count. Results
identify the version and checksum and include explicit missing/invalid counts, descriptive
statistics, Tukey outliers with Z-scores, histograms, covariance, Pearson correlation, and complete
methodology. The private multipart contract is `POST /internal/files/statistics` and requires the
service token.

Phase 08 adds project-scoped dashboard CRUD, widget CRUD, atomic layout saves, and widget rendering.
`POST .../dashboards/:dashboardId/widgets/:widgetId/render` combines persisted dashboard and widget
filters with validated runtime filters, then executes a constrained visual query. Dashboard records
contain configuration and layout only; render results are never persisted with widgets.

Phase 09 adds dataset-scoped `POST .../ai/ask`, `GET .../ai/conversations`, and analyst-or-higher
`POST .../ai/messages/:messageId/add-to-dashboard`. Grounded responses contain supporting numbers,
dataset/version/checksum, method/query, and an optional visualization. Ambiguity returns
`clarificationRequired: true` without execution. Plans can invoke only `describe_dataset`,
`describe_column`, `run_safe_query`, or `calculate_statistic`.

Phase 10 adds analyst-or-higher `POST .../datasets/:datasetId/insights/generate` and readable
`GET .../datasets/:datasetId/insights`. Results persist analysis lineage with ranked insights,
anomalies, evidence, methods, and explicitly uncertain forecasts where supported.

Phase 11 adds project-scoped `POST .../reports`, `GET .../reports`, `GET .../reports/:reportId`,
`POST .../reports/:reportId/retry`, `POST .../reports/:reportId/cancel`, and authenticated
`GET .../reports/:reportId/artifacts/:artifactId`. Creation requires analyst-or-higher and returns a
durable queued job immediately. Members may read history and download artifacts. Retry and queued
cancellation require analyst-or-higher. Responses expose progress and sanitized stable errors, but
never storage keys or credentials.

Phase 12 adds `GET /workspaces/:workspaceId/team`, `POST /workspaces/:workspaceId/invitations`,
`POST /invitations/accept`, `PATCH` and `DELETE /workspaces/:workspaceId/members/:memberId`,
`PATCH /workspaces/:workspaceId/settings`, and `GET /workspaces/:workspaceId/audit-logs`. Invitation
acceptance requires authentication and an email match. Foreign workspace requests return 404 without
disclosing tenant existence.
