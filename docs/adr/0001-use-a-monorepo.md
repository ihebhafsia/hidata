# ADR 0001: Use a monorepo

- Status: Accepted
- Date: 2026-09-27

## Context

HiData spans a web application, an application API, a Python analytics service, shared TypeScript
contracts, database tooling, infrastructure, and documentation. These pieces change together during
early product development and require one repeatable quality gate.

## Decision

Keep all services and shared packages in one repository. Use npm workspaces for JavaScript and
TypeScript packages, while retaining an independent Python package under `apps/analytics`.

## Consequences

Cross-cutting changes and CI are atomic, shared contracts are discoverable, and local startup is
consistent. The repository must preserve clear service ownership and avoid importing Python or
service internals across boundaries. Build configuration must account for both ecosystems.
