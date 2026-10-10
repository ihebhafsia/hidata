# HiData V1

HiData is an evidence-first, multi-tenant analytics platform. It preserves uploaded originals,
executes deterministic analytics, constrains AI to verified tools, and records governance evidence.

## Architecture

```text
Browser -> Next.js -> NestJS API -> PostgreSQL
                         |       -> Redis / BullMQ
                         |       -> S3-compatible object storage
                         +------ -> FastAPI / DuckDB analytics

Services -> Prometheus + OpenTelemetry Collector + Loki -> Grafana
```

NestJS owns identity, RBAC, tenancy, metadata, orchestration, jobs, and audit. FastAPI owns bounded
file inspection, profiling, cleaning, safe queries, statistics, and insights. PostgreSQL is the
system of record; Redis is transient coordination and cache; object storage contains immutable
dataset versions and generated reports.

## Features

- Registration, rotating sessions, workspace RBAC, projects, invitations, and audit trails
- Secure CSV/XLSX ingestion, immutable versions, profiling, and explainable quality scoring
- Non-destructive cleaning, lineage, constrained DuckDB exploration, and statistics
- Persistent visual dashboards, grounded AI analysis, evidence-backed insights, and reports
- Redis jobs, PDF/CSV/XLSX exports, rate limits, CSP, tenant isolation, metrics, logs, and alerts

## Screenshots

Release placeholders: login, dataset profile, cleaning studio, explorer, dashboard, AI evidence,
insights, report history, team, audit, and Grafana overview. Capture these from the target staging
deployment so screenshots represent the released build and contain no customer data.

## Local setup

Prerequisites: Node.js 22.11, npm 10.9, Python 3.12, and Docker Compose v2.

```bash
cp .env.example .env
npm ci
python -m venv .venv
python -m pip install -e "./apps/analytics[dev]"
npm run docker:up
```

Web: `http://localhost:3000`; API: `http://localhost:3001/api`; analytics:
`http://localhost:8001`; Grafana: `http://localhost:3002`; Prometheus:
`http://localhost:9090`. Change every example credential before shared deployment.

```bash
npm run lint
npm run typecheck
npm run test
npm run test:integration
npm run build
python scripts/acceptance/phase-14.py
```

The production demo fixture is `scripts/seed/messy-sales-v1.csv`.

## Production architecture

Run immutable web, API, analytics, and worker containers behind TLS ingress. Use managed
PostgreSQL, Redis, and S3 with encryption, backups, private networking, and least-privilege
credentials. Apply migrations as a single pre-deployment job. Scrape private metrics endpoints;
route alerts to an owned on-call destination. The supplied Compose stack is a reference/development
topology, not an HA production control plane.

## Engineering decisions

The ADR set in [`docs/adr`](docs/adr/README.md) documents the monorepo, service split, persistence,
REST, authentication, RBAC, immutable ingestion, analytics, AI grounding, queues, governance, and
production controls. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and
[`docs/RELEASE_V1.md`](docs/RELEASE_V1.md).
