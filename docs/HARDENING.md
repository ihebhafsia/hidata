# Production hardening review

## Security

- Redis-backed global and authentication-specific rate limits with structured 429 responses.
- Authentication fails closed if its limiter is unavailable; ordinary APIs remain observable through
  dependency readiness.
- Helmet API headers and web CSP, frame, MIME, referrer, and permissions policies.
- Next.js responses use a per-request CSP nonce with `strict-dynamic`; inline scripts without the
  nonce remain blocked.
- Credentialed CORS allowlist plus unsafe-request Origin enforcement as the CSRF boundary.
- HttpOnly access/refresh cookies; strict refresh SameSite; secure cookies required for non-local
  production origins.
- DTO whitelisting, unknown-field rejection, filename/content/archive inspection, bounded uploads,
  generated storage keys, safe errors, RBAC, tenant scope, SQL parsing/allowlists, LLM tool
  contracts, and secret-free logs remain covered by automated tests.
- `npm audit --omit=dev` reports no production vulnerability.

## Performance and resilience

- Existing tenant/time indexes were reviewed against query shapes; no speculative index was added.
- Project and audit collections use bounded cursor pagination; other high-cardinality reads remain
  bounded to 50 until their public pagination contracts are introduced.
- Repeated immutable-version queries use a short Redis cache; authorization and history still run.
- Prisma provides pooled connections through PostgreSQL URLs; deployment platforms should use their
  managed pooler and set connection limits in `DATABASE_URL`.
- Queries retain 1,000-row and five-second defaults. Profiling/file/column limits and 25 MiB API
  uploads bound memory. Reports execute through Redis-backed jobs.
- Upload downloads and analytics exchange remain buffered within the explicit size ceiling;
  streaming is deferred until supported end-to-end without weakening inspection.

## Accessibility

- Semantic page landmarks, headings, forms, tables, labels, status/alert roles, and native controls.
- Global visible `:focus-visible` treatment and reduced-motion behavior.
- Keyboard-accessible links, buttons, selects, and forms without click-only containers.
- Existing palette maintains strong body/control contrast; automated browser accessibility auditing
  should be added when the browser runner is available in CI.
