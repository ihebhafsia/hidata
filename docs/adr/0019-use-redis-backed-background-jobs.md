# 0019. Use Redis-backed durable background jobs

Status: Accepted

Date: 2026-10-08

## Context

Report generation and multi-format export can exceed a reasonable HTTP request lifetime. HiData
already depends on Redis, while PostgreSQL is the system of record and object storage is the home
for generated artifacts.

## Decision

Use BullMQ over Redis for delivery, retry, progress, and cancellation coordination. Persist every
job's authoritative state and sanitized failure in PostgreSQL before enqueueing it. Workers resolve
only database identifiers from queue payloads, generate immutable artifacts, and store their
checksums and provenance in PostgreSQL.

HTTP creation returns the persisted report/job immediately. Clients observe progress by polling the
scoped report resource. Queue contents are disposable coordination data; losing Redis cannot erase
report history or completed artifacts.

## Consequences

- Expensive report work does not hold an HTTP connection open.
- Jobs have visible `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED`, and feasible `CANCELLED` states.
- Retries remain traceable and errors exposed to clients are stable and sanitized.
- Workers must be idempotent around artifact creation and databases must be migrated before work is
  consumed.
- Local Compose may host consumption with the API process; production should run independently
  scalable worker processes using the same service module and queue.
