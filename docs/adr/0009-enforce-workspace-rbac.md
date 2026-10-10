# ADR 0009: Enforce authorization through workspace membership

- Status: Accepted
- Date: 2026-09-29

## Context

HiData is multi-tenant. Knowing a workspace or project UUID must never grant access, and UI-only
permission checks cannot protect APIs.

## Decision

Every workspace-scoped request first resolves the authenticated user's membership, then evaluates a
route capability for `OWNER`, `ADMIN`, `ANALYST`, or `VIEWER`, and finally executes a query that
also includes the workspace identifier. Non-members receive 404; known members without a capability
receive 403. Authorization denials are audited.

## Consequences

Tenant isolation is explicit, testable, and centralized at the application boundary. New scoped
resources must use the same guard-plus-scoped-query pattern. Role names do not imply capabilities
unless a route declares them; membership administration remains future scope.
