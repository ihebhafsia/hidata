# ADR 0011: Inspect hostile tabular uploads in the analytics service

- Status: Accepted
- Date: 2026-09-30

## Context

NestJS owns authorization and dataset orchestration, while Python has the appropriate ecosystem for
safe spreadsheet inspection and future profiling. Browser-provided extension and MIME type are not
evidence of content, and malformed archives can consume excessive CPU or memory.

## Decision

NestJS performs tenant/RBAC checks and cheap multipart, filename, extension, declared-MIME, and size
validation. It then sends bounded bytes to a private FastAPI endpoint authenticated by a service
token. FastAPI derives CSV/XLSX type from content, applies explicit CSV and ZIP/XML safety limits,
parses in read-only/data-only mode, and returns canonical metadata plus SHA-256. NestJS enforces a
timeout, runtime-validates that response, independently computes SHA-256, and compares type, size,
and digest before persistence.

Phase 03 performs this bounded inspection synchronously and exposes lifecycle states that a later
durable worker can adopt. The analytics service does not receive end-user credentials or direct
database/object-store access.

## Consequences

Hostile parsing is isolated from the public application boundary and written once for future
profiling work. The double checksum creates a clear trust assertion between services. Availability
of analytics is now required for API readiness and upload acceptance. Large-file streaming,
antivirus policy, durable jobs, retries, and idempotency remain later concerns.
