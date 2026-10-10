# ADR 0006: Use REST and OpenAPI

- Status: Accepted
- Date: 2026-09-27

## Context

HiData needs browser-to-API and TypeScript-to-Python communication with inspectable contracts,
standard infrastructure support, and straightforward security controls.

## Decision

Use resource-oriented HTTP APIs with JSON payloads and OpenAPI descriptions. NestJS exposes the
application API under `/api`; FastAPI exposes internal analytical operations through its own
contract. Use stable error envelopes, request IDs, bounded pagination, and appropriate HTTP status
codes.

## Consequences

Contracts are language-neutral, observable, cache-aware, and easy to test. Endpoint evolution must
remain backward-compatible or explicitly versioned. Long-running work must return job resources
rather than holding unbounded HTTP requests. REST does not authorize clients by itself; every
resource operation still requires server-side authorization when identity is introduced.
