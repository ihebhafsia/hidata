# ADR 0002: Separate NestJS and FastAPI services

- Status: Accepted
- Date: 2026-09-27

## Context

Application concerns such as authorization, tenancy, metadata, and audit have different libraries,
runtime characteristics, and scaling needs from dataframe, statistical, and machine-learning work.

## Decision

Use NestJS for the public application API and orchestration. Use FastAPI for deterministic
analytical computation. Communicate through explicit, versioned HTTP/OpenAPI contracts rather than
sharing databases or implementation modules.

## Consequences

Each workload can use its strongest ecosystem and scale independently. The split introduces a
network boundary, distributed failure modes, and contract-versioning work. NestJS remains the
authorization and orchestration boundary; FastAPI must not become a bypass to tenant controls.
