# HiData V1 Release

Release date: 2026-10-10

V1 covers foundation, SaaS identity, ingestion, profiling, cleaning/versioning, constrained
querying, statistics, dashboards, grounded AI, insights, reports/jobs, collaboration, governance,
hardening, and release observability.

## Release gates

- Lint, strict types, unit, integration, analytics correctness, and production builds
- Dependency audit, Prisma schema/migration validation, and container builds
- Critical acceptance journeys from ingestion through governance
- Metrics, structured correlated logs, dashboards, and alert-rule validation

Prometheus scrapes API, analytics, PostgreSQL, Redis, and containers. Grafana provisions a V1
dashboard. Loki/Promtail provides self-hosted structured error tracking. The OpenTelemetry
Collector accepts OTLP; W3C `traceparent` and `X-Request-ID` cross service boundaries. AI usage rows
retain provider/model/token metadata without secrets.

This build is a V1 release candidate after automated gates pass. Do not label a target deployment
production-ready until backup restoration, alert delivery, capacity testing, TLS/secret controls,
and the complete live Phase 14 gate pass there.

See `PERFORMANCE.md`, `HARDENING.md`, and `DEPLOYMENT.md`.
