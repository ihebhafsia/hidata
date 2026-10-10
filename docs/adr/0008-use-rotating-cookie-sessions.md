# ADR 0008: Use short access tokens and rotating refresh sessions

- Status: Accepted
- Date: 2026-09-29

## Context

Browser sessions need low-friction authentication while logout, expiry, and stolen refresh-token
replay remain enforceable. Persisting bearer-equivalent plaintext tokens would turn a database leak
into active sessions.

## Decision

Issue 15-minute issuer/audience-bound HS256 access JWTs and 30-day 256-bit opaque refresh tokens.
Browsers receive HttpOnly cookies; API clients may use the returned access JWT as a Bearer token.
Persist only SHA-256 refresh hashes. Every refresh atomically revokes and replaces its predecessor
inside a family. Reuse of an old token revokes the active family.

## Consequences

Refresh sessions are revocable, replay is detectable, and database contents are not directly usable
as credentials. Rotation requires transactional state and cleanup/retention policy. Stateless access
tokens can remain valid until their short expiry after logout, so immediate access revocation would
require a later session-version or denylist mechanism.
