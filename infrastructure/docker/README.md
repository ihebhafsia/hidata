# Local containers

The Compose reference stack runs PostgreSQL, Redis, SeaweedFS with its S3 gateway, the NestJS API,
the FastAPI analytics service, and the Next.js web application.

From the repository root:

```bash
npm run docker:up
```

The one-shot `migrate` service applies checked-in Prisma migrations before the API starts. API
readiness then verifies PostgreSQL, Redis, the configured object-storage bucket, and analytics.

Configuration comes from the root `.env` file when present and otherwise uses explicit local-only
defaults. The SeaweedFS S3 account is defined in `seaweedfs-s3.json`, the API uses path-style S3,
and local readiness may create the `hidata-originals` bucket. These credentials and auto-creation
settings are not for staging or production.

Default host ports are 5432 (PostgreSQL), 6379 (Redis), 9000 (S3), 8001 (analytics), 3001 (API), and
3000 (web). Override `POSTGRES_PORT`, `REDIS_PORT`, or `OBJECT_STORAGE_PORT` when a host port is
occupied; container-to-container addresses do not change.

Named volumes preserve PostgreSQL, Redis, and original object data. `npm run docker:down` stops the
stack without deleting them. Removing volumes is intentionally not part of the normal command.

Production deployments must provide secrets through their secret manager, provision buckets and
policies out of band, disable `OBJECT_STORAGE_AUTO_CREATE_BUCKET`, restrict the private analytics
route at the network layer, and use a managed S3-compatible service appropriate to the deployment.
