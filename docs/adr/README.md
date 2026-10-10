# Architecture decision records

ADRs capture decisions that are costly to reverse or important to understand across services.
Accepted records remain authoritative until a later record explicitly supersedes them.

| ADR                                                         | Decision                    | Status   |
| ----------------------------------------------------------- | --------------------------- | -------- |
| [0001](0001-use-a-monorepo.md)                              | Use a monorepo              | Accepted |
| [0002](0002-separate-application-and-analytics-services.md) | Separate NestJS and FastAPI | Accepted |
| [0003](0003-use-postgresql.md)                              | Use PostgreSQL              | Accepted |
| [0004](0004-use-redis.md)                                   | Use Redis                   | Accepted |
| [0005](0005-use-prisma.md)                                  | Use Prisma                  | Accepted |
| [0006](0006-use-rest.md)                                    | Use REST                    | Accepted |
| [0007](0007-own-phase-02-authentication.md)                 | Own Phase 02 authentication | Accepted |
| [0008](0008-use-rotating-cookie-sessions.md)                | Rotate refresh sessions     | Accepted |
| [0009](0009-enforce-workspace-rbac.md)                      | Enforce workspace RBAC      | Accepted |
| [0010](0010-store-immutable-originals-behind-s3.md)         | Store immutable originals   | Accepted |
| [0011](0011-inspect-uploads-in-analytics-service.md)        | Isolate upload inspection   | Accepted |
| [0012](0012-use-deterministic-explainable-profiling.md)     | Explainable profiling       | Accepted |
| [0013](0013-use-immutable-cleaning-lineage.md)              | Immutable cleaning lineage  | Accepted |
| [0014](0014-constrain-duckdb-query-execution.md)            | Constrained DuckDB queries  | Accepted |
| [0015](0015-use-deterministic-statistical-methods.md)       | Deterministic statistics    | Accepted |
| [0016](0016-store-dashboard-definitions-not-results.md)     | Store dashboard definitions | Accepted |
| [0017](0017-ground-ai-in-constrained-tools.md)              | Ground AI in safe tools     | Accepted |
| [0018](0018-use-deterministic-evidence-backed-insights.md)  | Evidence-backed insights    | Accepted |
| [0019](0019-use-redis-backed-background-jobs.md)            | Redis-backed durable jobs   | Accepted |
| [0020](0020-use-workspace-scoped-rbac-governance.md)        | Workspace RBAC governance   | Accepted |
| [0021](0021-use-measured-bounded-production-controls.md)    | Measured bounded hardening  | Accepted |
