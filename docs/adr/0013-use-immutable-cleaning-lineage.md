# ADR 0013: Use immutable cleaning lineage

- Status: Accepted
- Date: 2026-10-01

## Context

Cleaning must be reversible, reproducible, and safe. Editing an uploaded object or an existing
dataset version would destroy evidence and make undo unreliable.

## Decision

Every applied cleaning plan creates a new `CLEANED` `DatasetVersion` with a generated immutable
object key, SHA-256 checksum, parent version, monotonically increasing version number, fresh
profile, and ordered `CleaningOperation` records. Preview executes the same deterministic engine
without writing. Restore is implemented by branching from an earlier version, never by mutating or
deleting later history.

The analytics service performs bounded transformations and emits canonical CSV for derived versions.
Operations store normalized parameters plus estimated and actual affected-row counts.

## Consequences

- The original and every derived artifact remain independently verifiable.
- Undo and restore are lineage operations rather than destructive mutations.
- Branches form a tree even though version numbers remain dataset-wide and monotonic.
- Durable background execution and concurrent version allocation require a future worker/locking
  design.
