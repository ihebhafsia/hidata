# ADR 0004: Use Redis for disposable operational state

- Status: Accepted
- Date: 2026-09-27

## Context

The product will need low-latency caching, rate limiting, temporary coordination, and eventually
queue infrastructure. This state has different durability and access patterns from relational
metadata.

## Decision

Use Redis for cache, limits, temporary state, and queues where a later phase justifies them. Redis
is a required API dependency in the local foundation but stores no product state in Phase 01.

## Consequences

Low-latency primitives are available without overloading PostgreSQL. Redis data must be treated as
reconstructable unless a future queue design explicitly provides durability guarantees. Keys need
namespacing, TTLs, bounded values, and tenant-aware design.
