# ADR 0003: Use PostgreSQL for relational state

- Status: Accepted
- Date: 2026-09-27

## Context

HiData needs transactional metadata for organizations, permissions, dataset lineage, operations,
reports, and audit history. These entities have strong relationships and consistency requirements.

## Decision

Use PostgreSQL as the system of record for application metadata and relational state. Do not store
large uploaded or processed datasets in PostgreSQL; those artifacts belong in S3-compatible object
storage.

## Consequences

The platform gains mature transactions, constraints, indexing, and operational tooling. Schema
changes require reviewed migrations and query design. Cross-system workflows with object storage and
jobs must use explicit states, idempotency, and compensation because they cannot share one database
transaction.
