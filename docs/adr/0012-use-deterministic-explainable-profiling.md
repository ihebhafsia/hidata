# ADR 0012: Use deterministic, explainable dataset profiling

- Status: Accepted
- Date: 2026-09-30

## Context

HiData must turn an immutable CSV or XLSX original into a trustworthy report. Users need to
reproduce every quality deduction, while the service must bound memory and work for hostile or
unexpectedly large inputs.

## Decision

FastAPI profiles the complete accepted table with deterministic rules and explicit row and column
limits. CSV profiles its table; XLSX profiles the first non-empty sheet and reports every sheet
name. Originals are never changed.

The quality score is
`0.35 × completeness + 0.30 × validity + 0.15 × uniqueness + 0.20 × consistency`. Each dimension
returns its own score, affected-item count, explanation, and evidence. NestJS validates the
analytics contract before transactionally storing `DatasetProfile` and ordered `DatasetColumn`
records. A profile failure leaves the original stored, marks both profile and dataset failed, and
exposes a safe error.

## Consequences

- Scores are reproducible and independently auditable.
- Limits reject oversized workloads rather than silently sampling them.
- Formula changes require version-aware migration in a future phase.
- Synchronous profiling is appropriate now; durable background execution remains future work.
