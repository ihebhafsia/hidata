# ADR 0017: Ground AI analysis in constrained deterministic tools

- Status: Accepted
- Date: 2026-10-05

## Context

Natural-language analysis is useful only when calculations are reproducible and tenant-safe. An LLM
must not receive unrestricted database, storage, network, or SQL capabilities, and dataset content
may contain prompt-injection text.

## Decision

NestJS owns a provider-neutral planning and explanation interface. The planner receives only the
authorized immutable version's schema/profile metadata and returns a validated structured plan that
selects an allowlisted tool. HiData validates columns, executes through deterministic statistics or
constrained DuckDB, and sends only resulting evidence to explanation. Dataset values and schema
labels are untrusted data. Answers retain version, checksum, method, query, supporting numbers, and
an optional chart specification.

Usage logs contain provider, model, purpose, token counts, latency, status, tenant, and actor only;
prompts, results, credentials, and secrets are excluded. A deterministic local provider supports
development; a server-configured OpenAI-compatible adapter avoids vendor lock-in.

## Consequences

The LLM explains calculations but never performs or authorizes them. Adding a provider or tool
requires the same strict contract and an authorized deterministic executor. Streaming, retries, rate
limits, and cost budgets remain future work.
