# 0021. Use measured and bounded production controls

Status: Accepted

Date: 2026-10-09

## Decision

Apply Redis-backed fixed-window request limits, unsafe-request Origin validation, explicit browser
security policies, environment-safe cookies, bounded analytics, and short-lived deterministic query
caching. Optimize only after recording a reproducible baseline. Cache keys include tenant and
immutable version identity; authorization and query history are never cached away.

## Consequences

Authentication fails safely if its rate limiter is unavailable. Repeated analytical requests become
fast while cold execution remains visible in measurements. Security headers may require deliberate
CSP changes when adding third-party assets. Local performance results remain regression indicators,
not capacity promises.
