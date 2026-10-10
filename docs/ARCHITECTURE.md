# Architecture

## System boundaries

HiData uses independently deployable services inside one monorepo:

```text
Browser
  -> Next.js web (presentation, forms, upload progress)
  -> NestJS API (identity, authorization, business rules, metadata, orchestration, audit)
       -> PostgreSQL (relational state and dataset metadata)
       -> Redis (cache, limits, and future transient coordination)
       -> S3-compatible object storage (immutable original artifacts)
       -> FastAPI analytics (private, bounded content inspection)
            -> DuckDB (future constrained analytical queries)
```

Next.js never owns authorization or dataset business rules. NestJS is the public application
boundary. FastAPI owns deterministic, computation-heavy inspection and future analytics. Large
artifacts belong in object storage, never PostgreSQL.

## Phase 04 runtime

- Web: Next.js App Router on port 3000 with public authentication, a protected workspace/project
  shell, drag-and-drop upload, progress, recent datasets, and dataset details.
- API: NestJS on port 3001 under `/api`, with OpenAPI, authentication, tenant RBAC, project and
  dataset rules, storage orchestration, and audit recording.
- Analytics: FastAPI/Uvicorn on port 8001. Its private inspection endpoint authenticates the API
  using a fixed service credential and never trusts the browser's extension or media type.
- PostgreSQL: source of truth for identities, memberships, projects, token state, audits, datasets,
  versions, lifecycle states, checksums, and extracted metadata.
- Redis: reachable and readiness-checked; durable identity and dataset state do not depend on it.
- Object storage: S3-compatible artifact store. Compose uses SeaweedFS locally; production uses the
  same port against a separately provisioned S3-compatible service.

All external configuration is validated at startup. A malformed configuration prevents the owning
service from accepting traffic.

## Authentication and authorization

Access tokens are short-lived JWTs. Refresh tokens are opaque, rotating, stateful credentials whose
SHA-256 hashes are persisted. Registration creates a user, default workspace, and `OWNER` membership
in one transaction. Email-verification and password-reset records are expiring, single-use, and
hash-only; outbound email delivery is still deferred.

Authentication establishes identity, not workspace authority. Every scoped route resolves the
caller's membership, applies a declared capability, then queries by workspace and parent resource:

```text
authenticated user
  -> membership(user + route workspace)
  -> required role
  -> project(id + workspace)
  -> dataset(id + project + workspace)
```

Non-members and cross-workspace resources return 404. Authorized members without a capability
receive 403. `OWNER`, `ADMIN`, and `ANALYST` can upload; `VIEWER` can only read.

## Ingestion flow

```text
credentialed multipart request
  -> workspace/project authorization
  -> bounded in-memory upload and filename/extension/declared-MIME checks
  -> private FastAPI content inspection and SHA-256 calculation
  -> compare type, size, and checksum in NestJS
  -> create Dataset in UPLOADING
  -> write bytes once to a generated S3 key with conditional create
  -> create ORIGINAL DatasetVersion and transition QUEUED -> PROCESSING -> READY
  -> expose safe metadata to the browser
```

The inspection service reads no more than the configured maximum. CSV input must be UTF-8 and
structurally consistent. XLSX ZIP members are checked for traversal, encryption, active/external
content, unsafe XML declarations, member count/size, total expansion, and compression ratio before
read-only parsing. Inspection responses are schema-validated by NestJS.

Storage keys contain generated workspace, project, dataset, and version IDs, not user filenames. The
S3 write uses a create-only precondition. Public DTOs omit bucket and key. PostgreSQL adds a trigger
that rejects changes to the identity of an `ORIGINAL` artifact after insertion.

Phase 04 processing is synchronous and bounded. After immutable storage, NestJS creates the profile
lifecycle, calls the service-authenticated FastAPI profiler, validates its strict contract, and
atomically saves the ready profile, ordered columns, and dataset state. Failure preserves the
original, records safe profile/dataset errors, and retains lifecycle evidence for a future worker.

Phase 05 reads an authorized immutable source through the storage port, previews or applies a
deterministic FastAPI cleaning plan, writes a new create-only CSV object, then transactionally saves
its version, parent link, operations, and fresh profile. Restore uses the same branch path.

Phase 06 loads an authorized version through NestJS and storage, sends bytes to the private
analytics boundary, and materializes one in-memory DuckDB `dataset` table. Visual plans are compiled
from allowlisted operations; advanced SQL is parsed and constrained. NestJS persists useful
execution metadata in `QueryHistory`, never credentials or result data.

## Consistency and failure behavior

The database and object store cannot share a transaction. HiData therefore uses explicit ordering
and compensation:

- content is accepted only after deterministic inspection;
- an object written before its version record is removed if persistence fails;
- once the version is committed, the original object is never deleted by request-path rollback;
- post-creation failures mark the dataset `FAILED` with a safe stable code;
- checksum, byte size, generated key uniqueness, and the database immutability trigger protect
  artifact identity.

Future asynchronous processing must add durable jobs and idempotency before moving these state
transitions off the request path.

## Audit and contracts

Security-relevant outcomes append sanitized `AuditLog` events, including rejected, started,
completed, and failed uploads. Audit metadata never contains file bytes, object credentials, tokens,
internal exceptions, or user-controlled filesystem paths.

HTTP contracts use stable structured errors and `X-Request-ID` correlation. Shared TypeScript types
and Zod schemas cover public transport contracts; both services publish OpenAPI. NestJS validates
the language-neutral response from FastAPI at runtime.

## Health and deployment

Liveness does not call dependencies. API readiness checks PostgreSQL, Redis, its configured S3
bucket, and analytics with bounded timeouts; failures are sanitized. Analytics readiness checks its
validated configuration.

Compose is the local reference topology. Images run application processes as non-root users where
the image supports it, use `no-new-privileges`, bounded health checks, pinned service versions, and
named volumes. Local bucket auto-creation is explicit; staging and production must provision storage
out of band. GitHub Actions installs both ecosystems, validates Prisma and Compose, applies
migrations, and runs lint, type checks, unit/integration tests, builds, and a compiled API smoke
test.

OpenTelemetry, metrics, error reporting, background workers, DuckDB, profiling, and transformation
belong to later phases.

## Decisions

## Background reporting

Report requests commit a PostgreSQL `Job` and `Report` before publishing a small identifier-only
message to BullMQ in Redis. The request returns without rendering. A consumer loads authoritative
tenant and version data, publishes progress, creates PDF/CSV/XLSX artifacts, writes them through the
private S3-compatible storage port, and atomically completes the durable records. PostgreSQL, not
Redis, remains the source of truth for history, state, provenance, and sanitized failure details.

The local topology consumes work in the API service. Production deployments should run the same
consumer in independently scalable worker replicas so API restarts and report resource demand are
operationally isolated.

Significant choices are recorded under [`docs/adr`](adr/). Accepted ADRs are authoritative until a
later ADR supersedes them.

## Statistical execution boundary

NestJS authorizes the workspace, project, dataset, and immutable version before fetching object
bytes. FastAPI alone performs deterministic statistical computation. Responses are attributed to the
version ID, content checksum, selected columns, and `hidata-statistics-v1` engine. No AI model
participates in calculation, interpretation, missing-value handling, or outlier detection.

## Dashboard execution

Dashboard and widget definitions live in PostgreSQL. Each widget retains tenant, project, dataset,
and immutable version identity. NestJS validates and translates definitions into the visual-query
contract used by Data Explorer. FastAPI/DuckDB executes on demand; PostgreSQL never receives copied
result rows.

## Intelligent insights

NestJS selects eligible date, numerical, and bounded-cardinality category columns from the profile,
resolves the immutable object, and calls private deterministic FastAPI analysis. PostgreSQL stores
version-attributed trends, changes, anomalies, concentration, correlations, eligible forecasts, and
their evidence. Ranking publishes its magnitude/confidence/relevance formula; forecasts require six
periods and remain labeled uncertain estimates.

## AI analyst orchestration

The AI analyst is an orchestration layer, not a calculation engine. NestJS authorizes the immutable
version, gives only schema/profile metadata to a provider-neutral planner, validates its plan and
columns, then invokes an allowlisted deterministic tool. DuckDB or the statistics service produces
evidence before an LLM may explain it. Stored answers identify version/checksum and retain numbers,
method/query, and optional chart configuration without storing dashboard result rows.
