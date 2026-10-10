# Deployment and Operations

## Environments

Development uses `infrastructure/docker/compose.yaml`. Staging mirrors production boundaries and
runs migrations, the Phase 14 release gate, restore testing, and alert tests before promotion.
Production uses immutable image digests, TLS ingress, external secret management, managed
PostgreSQL/Redis/S3, separate workers, and private monitoring endpoints.

All variables in `.env.example` are documented defaults. Production replaces database,
JWT/service, object-store, Grafana, and optional AI secrets; sets `COOKIE_SECURE=true`; uses HTTPS
origins; disables automatic bucket creation; and never injects secrets through image build args.

## Release

1. Build and scan immutable images.
2. Back up PostgreSQL and verify object-store versioning and retention.
3. Run `npm run db:migrate:deploy` once using the release image.
4. Deploy analytics/workers, API, then web; wait for readiness at each step.
5. Run `scripts/acceptance/phase-14.py` against staging and inspect Grafana.
6. Promote identical image digests and record migrations, operator, and validation output.

## Backup and restore

- PostgreSQL: encrypted daily full backups plus continuous WAL/PITR.
- Object storage: versioning, encryption, lifecycle retention, and cross-account replication.
- Redis is not authoritative; jobs must remain idempotent and retryable.

Quarterly, restore into isolation, validate migrations and row counts, attach read-only object
storage, disable external delivery, and execute the critical path. Record achieved RPO/RTO.

## Rollback and incidents

Stop promotion, preserve evidence, and restore traffic to prior image digests. Migrations must be
backward compatible; prefer corrective forward migrations. Restore data only for confirmed
corruption. During incidents assign severity/commander, preserve request/trace IDs, inspect Grafana,
Prometheus, and Loki, revoke exposed secrets, communicate facts, recover, and write a blameless
review. Never log dataset values, credentials, tokens, or raw prompts.
