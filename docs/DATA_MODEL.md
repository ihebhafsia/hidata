# Data model

## Current relational model

The model contains only the identities, tenant boundary, projects, security state, audit records,
and secure-ingestion entities required through Phase 03:

```text
User 1 -- * Workspace (created by)
User 1 -- * WorkspaceMember * -- 1 Workspace
Workspace 1 -- * Project
Project 1 -- * Dataset
Dataset 1 -- * DatasetVersion
User 1 -- * RefreshToken / EmailVerificationToken / PasswordResetToken
User / Workspace 1 -- * AuditLog (nullable retained references)
```

All primary identifiers are PostgreSQL-generated UUIDs. Persisted timestamps use `timestamptz(3)`.
Checked-in Prisma migrations are the authoritative schema history.

## Identity and tenancy

- `User` stores a normalized email, display name, Argon2id password hash, verification time, and
  timestamps. Password hashes never enter transport DTOs.
- `Workspace` has a unique slug and creator. `WorkspaceMember` grants exactly one of `OWNER`,
  `ADMIN`, `ANALYST`, or `VIEWER`; `(workspaceId, userId)` is unique.
- `Project` belongs to one workspace. Its slug is unique within that workspace.
- `RefreshToken`, `EmailVerificationToken`, and `PasswordResetToken` persist only credential hashes,
  ownership, expiry, and lifecycle state.
- `AuditLog` stores a stable action, optional actor/workspace/target, request correlation, bounded
  client context, allowlisted JSON metadata, and time.

## Dataset

`Dataset` is the user-facing logical asset and belongs to one project and workspace. It records its
creator, display name, lifecycle status, safe failure information, and timestamps. Supported states
are:

- `UPLOADING`: the accepted upload workflow has created its dataset record;
- `QUEUED`: the immutable original and version record exist;
- `PROCESSING`: metadata finalization is in progress;
- `READY`: the original is persisted and metadata is available;
- `FAILED`: ingestion failed after a dataset record was created.

The composite foreign key `(projectId, workspaceId)` references `(Project.id, Project.workspaceId)`.
This makes a dataset/project tenant mismatch invalid at the database layer, in addition to scoped
application queries.

## DatasetVersion

`DatasetVersion` identifies one stored artifact. Phase 03 permits only `ORIGINAL`, version number 1,
but the entity is separate now so later derived versions can add lineage without rewriting the
original.

An original version records:

- creator, original client filename, canonical MIME type, and extension;
- private storage bucket/key (never exposed by public DTOs);
- byte size and SHA-256 checksum;
- content-derived row, column, sheet, and column-name metadata;
- metadata extraction and creation timestamps.

Database constraints require positive sizes/version numbers, non-negative shape counts, a lowercase
64-character SHA-256 value, a unique object address, a unique version number per dataset, and one
`ORIGINAL` per dataset. A PostgreSQL trigger rejects updates to original artifact identity,
including its owner, version, filename, storage address, type, size, and checksum. Metadata may be
populated or corrected without changing the artifact identity.

## Referential behavior

- Workspace deletion cascades memberships, projects, datasets, and version metadata.
- Project deletion cascades datasets; dataset deletion cascades version metadata.
- Creator relationships use `RESTRICT` where deleting the actor would erase provenance.
- Token records cascade with users.
- Audit actor/workspace references use `SET NULL` so history remains.

No public destructive dataset endpoint exists. A later retention phase must coordinate metadata and
object lifecycle before exposing deletion.

## Persistence boundaries

- PostgreSQL stores relational metadata, permissions, states, checksums, and audit records.
- S3-compatible storage holds original bytes and will hold future derived/report artifacts.
- Redis holds disposable cache, limits, queues, and temporary coordination state.
- DuckDB will query explicitly authorized artifacts; it is not a system of record.

## Versioning invariant

Original bytes are immutable. Cleaning or transformation must create a new `DatasetVersion` and new
object key with parentage, normalized operations, engine version, actor, state, and reproducibility
metadata. Rollback means selecting or restoring an earlier version, never rewriting history.

## Deferred domain entities

`DatasetProfile` records a version's lifecycle, shape, duplicate evidence, exact scoring formula,
weights, dimensions, issues, and safe failures. Its ordered `DatasetColumn` children record logical
type, missing/unique/cardinality measures, statistics, samples, type evidence, and bounded
distributions. Tenant-aware foreign keys bind the profile to the same workspace/project/dataset.
Cleaning lineage, queries, dashboards, analyses, reports, and organizations remain deferred.

Phase 05 adds `CLEANED` versions with a self-referencing `parentVersionId`. Ordered
`CleaningOperation` records preserve normalized parameters, selected columns, estimates, and actual
affected counts. Dataset-wide version numbers are monotonic; parent links permit branching.

`QueryHistory` records tenant, dataset version, actor, visual/SQL mode, normalized request, returned
row count, duration, truncation, and timestamp. Query result cells are intentionally not persisted.

## Dashboard and DashboardWidget

`Dashboard` belongs to one workspace/project and stores its name, description, and reusable filters.
`DashboardWidget` belongs to one dashboard and references one dataset and immutable dataset version.
It stores widget type, chart configuration, ordering, and responsive grid geometry. Composite
foreign keys prevent cross-tenant and cross-project references. Analytical result rows are
intentionally absent.

## AI conversations and usage

`AiConversation` binds one user's conversation to a workspace, project, dataset, and immutable
version. Ordered `AiMessage` records preserve questions and grounded response envelopes.
`AiUsageLog` stores tenant/actor, provider/model, purpose, token counts, latency, status, and time;
it intentionally contains no question text, result data, API keys, or secrets.

## Analysis, Insight, and Anomaly

`Analysis` binds a deterministic run to its tenant, actor, immutable version, specification, method,
and row count. `Insight` stores rank factors, evidence, method, and optional forecast. `Anomaly`
retains observed/expected values, score, period, method, and evidence.

## Job, Report, and ReportArtifact

`Job` is the durable, tenant-scoped ledger for background execution. It records type, state,
progress, bounded payload/result metadata, attempts, timestamps, and sanitized failures. Redis only
coordinates delivery. `Report` binds builder configuration and generated content to one project,
dataset, immutable version, creator, and job. `ReportArtifact` stores format, private object key,
media type, safe filename, byte size, and SHA-256 checksum; bytes live only in object storage.

## WorkspaceInvitation and governance

`WorkspaceInvitation` binds a normalized email and proposed role to one workspace and inviter. It
stores only a unique SHA-256 token hash, expiry, acceptance, revocation, and creation timestamps.
`WorkspaceMember` remains the authorization source after acceptance. `AuditLog` retains actor,
tenant, action, target, request correlation, network metadata, sanitized metadata, and time.
