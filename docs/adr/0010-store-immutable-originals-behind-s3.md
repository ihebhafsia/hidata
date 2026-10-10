# ADR 0010: Store immutable originals behind an S3-compatible port

- Status: Accepted
- Date: 2026-09-30

## Context

Uploaded datasets are large binary artifacts with a different lifecycle from relational metadata.
Storing them in PostgreSQL would couple database growth, backups, and analytical I/O. Trustworthy
lineage also requires the accepted original to remain byte-identical and privately addressable.

## Decision

Store original bytes through an application-owned S3-compatible port. Generate object keys from
workspace, project, dataset, and version UUIDs; never use a client filename as an address. Writes
use a create-only precondition and record byte size plus SHA-256 in both object metadata and the
`DatasetVersion` row. Public DTOs omit bucket/key. A database trigger makes original identity
write-once. Delete an object only as compensation when its version was never committed.

Compose uses a pinned SeaweedFS S3 gateway for local development. Production supplies any compatible
endpoint and provisions the bucket out of band; local-only automatic bucket creation is an explicit
configuration switch.

## Consequences

PostgreSQL remains the metadata system of record while artifacts can scale independently. The port
keeps provider choice outside domain logic and makes storage mockable in integration tests. The
database and object store cannot share a transaction, so workflows need ordering, checksums,
compensation, and future idempotency. Retention/deletion must later coordinate both systems.
