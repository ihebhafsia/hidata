# Roadmap

HiData is delivered through fourteen implementation phases governed by the master engineering brief.
A phase prompt and its acceptance criteria authorize scope; this document does not invent
requirements for unsupplied phases.

## Phase 01 - Engineering foundation

Status: complete and verified on 2026-09-27. The consolidated quality gate and full Compose runtime
acceptance passed.

- npm-workspace monorepo and strict shared TypeScript configuration;
- Next.js, NestJS, and FastAPI foundations;
- PostgreSQL, Prisma, Redis, and Docker Compose;
- liveness/readiness, environment validation, structured errors, CI, docs, and initial ADRs.

Authentication and dataset behavior were excluded.

## Phase 02 - Authentication and SaaS core

Status: complete and verified on 2026-09-29. Migration, lint, type checks, unit/integration tests,
production builds, compiled runtime smoke, and the end-to-end SaaS acceptance journey passed.

- registration, login, logout, short-lived access JWTs, and rotating refresh credentials;
- hash-only refresh, verification, and reset-token persistence;
- `User`, `Workspace`, `WorkspaceMember`, `Project`, token, and `AuditLog` models;
- `OWNER`, `ADMIN`, `ANALYST`, and `VIEWER` authorization and tenant isolation;
- protected application shell, workspace selector, project list/create, and audit foundations.

Dataset behavior was excluded from Phase 02.

## Phase 03 - Secure dataset ingestion

Status: complete and verified on 2026-09-30. The full Compose stack, dependency readiness, real
CSV/XLSX HTTP uploads, object persistence, checksum verification, invalid/malicious rejection,
quality gates, and production builds passed.

- workspace/project-scoped `Dataset` and immutable `ORIGINAL DatasetVersion` persistence;
- lifecycle states `UPLOADING`, `QUEUED`, `PROCESSING`, `READY`, and `FAILED`;
- S3-compatible storage port, SeaweedFS local service, generated keys, and checksums;
- bounded filename, extension, declared-MIME, size, CSV, XLSX, archive, and XML validation;
- private authenticated NestJS-to-FastAPI content inspection;
- upload RBAC, cross-workspace isolation, and security audit events;
- drag/drop upload, progress, recent datasets, status/error states, and dataset detail UI;
- malicious/invalid fixtures, database immutability test, and live object-storage acceptance.

Profiling, quality analysis, cleaning, transformations, derived versions, downloads, and background
jobs are explicitly excluded from Phase 03.

## Phase 04 - Dataset profiling and quality (complete)

- deterministic complete-table CSV and first-nonempty-sheet XLSX profiling;
- persisted profiles and ordered column evidence;
- transparent completeness, validity, uniqueness, and consistency scoring;
- schema explorer, issue cards, column statistics, and distribution previews;
- deterministic fixture, contract, failure, and integration coverage.

## Phase 05 - Cleaning and dataset versioning (complete)

- non-destructive previews and before/after samples;
- duplicate, row/column, missing-value, whitespace, case, type, date, and numeric operations;
- immutable cleaned artifacts with reproducible ordered operation history;
- version comparison, parent lineage, and restore/branch semantics;
- mathematical transformation and integration coverage.

## Phase 06 - Data Explorer and query engine (complete)

- in-memory DuckDB execution over an authorized dataset version;
- visual select/filter/sort/group/aggregate/limit/date-range/multi-condition queries;
- COUNT, SUM, AVG, MIN, MAX, and MEDIAN;
- analyst-authorized, parsed, read-only advanced SQL;
- timeouts, row limits, query history, result preview, and limited CSV export;
- adversarial tests for filesystem, network, extensions, DDL/DML, and multi-statements.

## Future capability streams

## Phase 07 - Statistics and analytical engine (complete)

- deterministic descriptive statistics, quartiles, configurable percentiles, and histograms;
- explicit missing and invalid-value handling;
- sample variance, standard deviation, covariance, and Pearson correlation;
- Z-score evidence and Tukey IQR outlier detection;
- immutable version/checksum attribution and documented methodology;
- numerical relationship and distribution UI with mathematically known fixtures.

Later authorized phases are expected to introduce, in dependency order where practical:

## Phase 08 - Visualization Studio and Dashboard Builder (complete)

- persistent dashboards and version-referenced widget configurations;
- KPI, table, line, bar, area, pie/donut, scatter, histogram, and heatmap presentations;
- dimensions, metrics, aggregations, filters, sorting, labels, and row limits;
- add, edit, remove, resize, reorder, and saved responsive layouts;
- dashboard filters combined with widget/runtime filters;
- all widget data executed through the constrained visual-query layer.

## Phase 09 - AI Data Analyst (complete)

- provider-neutral structured planning and explanation;
- schema/profile retrieval with allowlisted analytical tools;
- deterministic constrained query and statistics execution;
- grounded evidence, version/checksum, method/query, and chart specifications;
- clarification, dashboard promotion, injection boundaries, and secret-free usage logs.

## Phase 10 - Intelligent Insights Engine (complete)

- trends, percentage changes, moving averages, and spike/drop anomalies;
- unusual category changes, concentration, and correlation discovery;
- eligibility-gated forecasts with uncertainty and historical context;
- persisted Analysis, Insight, and Anomaly evidence with transparent ranking;
- responsive evidence-first Insights Center.

## Phase 11 - Executive reporting and background processing (complete)

- Redis-backed report jobs with durable state, progress, retries, and queued cancellation;
- executive summaries, KPIs, charts, quality, trends, anomalies, findings, and provenance;
- asynchronous PDF, CSV, and XLSX generation into immutable object storage;
- project-scoped report builder, progress, history, downloads, and failure recovery.

## Phase 12 - Multi-user collaboration and governance (complete)

- hashed, expiring invitations and authenticated email-matched acceptance;
- member listing, role changes, removal, and last-owner protection;
- explicit permissions across projects, data, queries, dashboards, reports, AI, and settings;
- workspace-scoped audit history and Team/Audit interfaces;
- adversarial cross-tenant integration coverage.

## Phase 13 - Production hardening (complete)

- rate limits, origin/CSRF boundary, secure headers/cookies, and dependency review;
- measured Redis query caching with tenant/version-safe keys;
- load baselines for API, queries, profiling, dashboards, and memory;
- expanded security middleware, RBAC, tenant, upload, SQL, AI, and job coverage;
- keyboard focus, reduced motion, semantic controls, and production landing-page update.

- organizations, invitations, membership administration, and account-email delivery;
- asynchronous profiling retries and quality-formula version history;
- cleaning, transformation, derived-version lineage, and background processing;
- constrained exploration, DuckDB querying, statistics, and visualization;
- dashboards, evidence-grounded AI analysis, anomalies, and trends;
- reports, collaboration, notifications, and audit capabilities;
- caching, observability, performance work, and production deployment.

The precise phase allocation remains controlled by future phase prompts.
