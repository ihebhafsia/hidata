# Testing

## Quality policy

No check is reported as passing unless it was executed. Each phase runs lint, type checking,
relevant tests, production builds, migration validation, and runtime acceptance proportional to its
risk.

## Consolidated gate

Activate the repository Python environment, then run:

```bash
npm ci
npm run db:validate
npm run ci
```

`npm run ci` performs TypeScript/Python lint, type checks, unit tests, all production builds, and a
compiled NestJS module-load smoke test. GitHub Actions also validates Compose, deploys migrations to
ephemeral PostgreSQL, and runs API integration tests.

## Unit and analytical suites

- API Vitest tests cover environment validation, liveness/readiness aggregation and sanitization,
  and upload validation (including dangerous names, MIME mismatches, size, and empty content).
- Web Vitest tests cover the process liveness route and request correlation.
- FastAPI pytest tests cover configuration, structured errors, health, service authentication, valid
  CSV/XLSX inspection, metadata/checksums, malformed input, ZIP traversal, active/external workbook
  content, XML entities, archive expansion, and read limits.
- Python static checks use Ruff and mypy. Analytics statement coverage is required to remain at or
  above 90%.

Run them independently with:

```bash
npm run test:ts
npm run test:analytics
```

The Phase 03 baseline is 14 TypeScript unit tests and 19 Python tests; the verified analytics
coverage is 91.84%.

## API integration suites

The NestJS suites boot the application module against real PostgreSQL. They verify:

- registration, normalized email, Argon2id hashes, and default owner workspace;
- access authentication, generic invalid credentials, refresh rotation/replay/revocation/expiry,
  logout, and safe response/cookie behavior;
- workspace/project creation, viewer capabilities, and cross-workspace concealment;
- valid CSV ingestion, lifecycle and serialized metadata, scoped list/detail reads;
- upload role enforcement, malicious/invalid rejection, audit actions, and original-identity
  database trigger enforcement.

Object storage and analytics ports are mocked at the NestJS boundary in these integration tests; the
live acceptance suite covers their real wiring. Run against an isolated migrated database:

```bash
npm run test:integration
```

The Phase 03 baseline is 13 integration tests. The suite deletes rows from HiData application tables
and must never target a shared or production database.

## Live Phase 03 acceptance

Unit and integration tests do not prove container networking or actual object persistence. Start the
full Compose stack, wait for healthy services, then run:

```bash
python scripts/acceptance/phase-03.py
node scripts/acceptance/verify-phase-03-storage.mjs
```

The HTTP acceptance script creates a real account/workspace/project, uploads generated CSV and XLSX
multipart files, requires `READY` plus one `ORIGINAL` version, lists/reads them, and requires stable
rejections for malformed CSV, spoofed XLSX, and a traversal filename. The storage verifier lists and
downloads the stored objects through S3, recomputes SHA-256, and matches object metadata.

If object storage is mapped to a non-default host port, set `OBJECT_STORAGE_ENDPOINT` for the second
command. Set `HIDATA_ACCEPTANCE_API_URL` if the API is remapped. Acceptance data remains in the
local named volumes until explicitly removed.

Runtime acceptance also calls web/API/analytics liveness and both readiness endpoints. The API must
report `postgresql`, `redis`, `object_storage`, and `analytics` as `up`.

## Future strategy

Phase 04 adds deterministic profiling fixtures covering exact schema, statistics, duplicates,
inconsistencies, distributions, quality arithmetic, XLSX sheet selection, limits, and the private
endpoint. API integration verifies profile persistence alongside immutable originals. Later phases
add asynchronous job and idempotency tests, derived-version lineage tests, browser E2E journeys,
expanded security/fuzz tests, query constraints, and ingestion/query performance tests. Flaky tests
are defects; tests must not depend on order, public networks, unbounded waits, or mutable shared
fixtures.

Phase 05 fixtures verify transformation outputs mathematically, affected counts, preview/apply
parity, immutable derived storage, parent lineage, and operation persistence. Live acceptance cleans
a deliberately messy dataset and confirms the original checksum remains unchanged.

Phase 06 tests exact aggregations and grouping plus adversarial SQL attempts involving file readers,
other tables, ATTACH, COPY, PRAGMA, DML, extensions, and multiple statements. API integration covers
viewer visual access, analyst SQL authorization, tenant version resolution, and query history.

## Phase 07 statistical fixtures

Known-value fixtures assert arithmetic mean, median, multimode behavior, sample variance and
standard deviation, R-7 quartiles and percentiles, histogram conservation, Tukey outliers, Z-scores,
covariance, and Pearson correlation. Constant and single-observation edge cases assert explicit
undefined results. The live acceptance flow uploads an immutable fixture and verifies
version/checksum attribution.

## Phase 08 dashboard coverage

Integration and live acceptance tests create dashboards, add version-backed widgets, render through
the query layer, apply dashboard filters, edit widgets, reorder and resize layouts, remove widgets,
and reload persisted configuration. Tests verify widget records do not contain copied results.

## Phase 09 AI analyst coverage

Unit tests verify structured planning, date bounds, and clarification. Integration tests verify
grounded evidence, version/checksum attribution, conversation persistence, chart promotion,
authorization, and prompt-free usage logs. Live acceptance checks a known sales result, ambiguity,
and promotion of configuration-only dashboard widgets.

## Phase 10 intelligent insight coverage

Known fixtures verify percentage changes, moving averages, spikes, concentration, correlation,
ranking bounds, forecast eligibility, and forecast omission for short histories. Integration covers
persistence, immutable-version attribution, evidence retrieval, viewer reads, and generation roles.

## Phase 11 background report coverage

Integration coverage verifies that report creation returns a queued/running record, BullMQ consumes
the job through real Redis, progress reaches 100, PDF/CSV/XLSX artifact metadata is persisted, an
authenticated download returns the generated PDF, and viewer creation is forbidden. Run destructive
table cleanup only against an isolated migrated test database. Live acceptance verifies the Compose
queue, object storage, report history, provenance, and all three downloaded file signatures.

## Phase 12 collaboration coverage

Integration tests exercise hashed single-use invitations, email-matched acceptance, role changes,
member removal, permission-matrix visibility, audit events, role restrictions, owner invariants, and
not-found behavior for unaffiliated users across protected workspace surfaces.

## Phase 13 hardening and load coverage

Security middleware unit tests cover foreign origins and structured rate-limit responses. Existing
suites cover validation, safe errors, RBAC, tenant isolation, malicious uploads, SQL sandbox
attacks, deterministic analytics, AI grounding, and Redis jobs. `scripts/acceptance/phase-13.py`
verifies the deployed headers and controls. `scripts/load/phase-13.py` records repeatable latency
and memory baselines documented in `PERFORMANCE.md`.
