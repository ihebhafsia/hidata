# ADR 0005: Use Prisma for application persistence

- Status: Accepted
- Date: 2026-09-27

## Context

The NestJS service needs a typed database client, reviewed schema history, and repeatable deployment
of PostgreSQL changes. Direct ad hoc schema mutation would undermine reproducibility.

## Decision

Use Prisma as the TypeScript database client and migration tool. Keep its schema in
`packages/database`. Introduce models only in the phase that needs them and commit every migration.

## Consequences

Application queries and schema evolution gain a typed, centralized boundary. Contributors must
generate the client after schema changes and understand generated SQL before deployment. Complex
analytical queries remain outside Prisma and belong in the constrained DuckDB analytics layer.
