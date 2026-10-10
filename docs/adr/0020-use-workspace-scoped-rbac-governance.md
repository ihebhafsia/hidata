# 0020. Use workspace-scoped RBAC and hashed invitations

Status: Accepted

Date: 2026-10-09

## Context

HiData must support collaboration without allowing identifiers, invitation links, or frontend state
to bypass tenant isolation.

## Decision

Resolve workspace membership from PostgreSQL on every scoped request and publish one explicit
permission matrix for `OWNER`, `ADMIN`, `ANALYST`, and `VIEWER`. Invitations use random one-time
tokens and persist only SHA-256 hashes. Acceptance requires an authenticated account with the
invited normalized email. Only owners assign owners; admins cannot manage owners or peer admins; a
workspace must retain an owner. Audit history is workspace-scoped and owner/admin-readable.

## Consequences

- Tenant scope and roles are enforced server-side.
- Foreign tenant resources consistently appear not found.
- Invitation plaintext exists only during creation and delivery.
- Security, membership, data, query, dashboard, AI, and report activity is traceable.
