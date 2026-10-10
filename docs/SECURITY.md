# Security

## Security posture

All external input is hostile. Controls are introduced with the behavior they protect and enforced
at service boundaries, not only in the browser.

## Foundation controls

- Environment variables are schema-validated and fail fast. Example credentials are local-only.
- Structured API errors suppress internal exceptions, credentials, paths, and stack traces.
- Request IDs are bounded and sanitized. NestJS uses Helmet, explicit credentialed CORS, and strict
  DTO validation that rejects unknown JSON fields.
- Liveness is dependency-free. Readiness errors reveal only `unavailable`.
- Application images use non-root processes where supported; Compose enables `no-new-privileges`,
  bounded health checks, restart policy, and log rotation.
- CI uses deterministic installs and verifies schema, migrations, Compose, lint, types, tests,
  production builds, and compiled API loading.

## Identity and tenant controls

- Passwords use Argon2id with explicit memory, iteration, and parallelism parameters. Plaintext is
  never logged or persisted.
- Access JWTs are issuer/audience constrained and short-lived. Signing secrets are
  startup-validated.
- Refresh credentials contain 256 random bits. Only SHA-256 hashes, families, expiry, replacement,
  and revocation state are stored. Rotation and replay-family revocation are atomic.
- Browser cookies are HttpOnly. Access uses `SameSite=Lax`; refresh uses `SameSite=Strict` and the
  `/api/auth` path. Production HTTPS requires `Secure=true`.
- Unknown user and bad password share one response; unknown users still incur a dummy Argon2 check.
- Forgot-password does not reveal account existence. Reset/verification tokens are hash-only,
  expiring, single-use, and atomically claimed. Reset revokes active refresh credentials.
- Workspace membership is resolved server-side. Project and dataset queries include their workspace
  and parent identifiers. Non-members receive 404; insufficient authorized roles receive 403.
- `OWNER`, `ADMIN`, and `ANALYST` can upload. `VIEWER` can read only. UI state is never an
  authorization control.
- Authentication, token, workspace/project, denial, and dataset-ingestion outcomes emit sanitized
  audit events with request correlation.

Outbound verification/reset email is still disabled. Tokens are not returned or logged.

## Upload threat model and controls

NestJS accepts one in-memory multipart file with a configurable hard limit (25 MiB by default).
Files are rejected for missing/empty content, excessive size, unsupported extension, mismatched
declared MIME type, unsafe/traversal/reserved/control-character filenames, or invalid display name.
User filenames never become storage keys.

FastAPI independently caps reads and derives the file type from bytes:

- CSV must be valid UTF-8 text, contain no NUL or unexpected control bytes, parse strictly, remain
  within field/column bounds, and use consistent row widths.
- XLSX must be a valid ZIP/Open XML workbook. Inspection rejects archive traversal, encryption,
  macros, external links, embedded objects, DTD/entity declarations, too many members, oversized
  members/expansion, and suspicious compression ratios before read-only, data-only parsing.
- NestJS recomputes SHA-256 and compares the returned type, byte count, and checksum before storing.
- Analytics calls require a constant-time checked service token and a bounded timeout. Responses are
  schema-validated; upstream internals are not forwarded.

Accepted objects use generated tenant/project/dataset/version keys, canonical content type,
`Content-Disposition: attachment`, checksum metadata, and an S3 create-only precondition. Bucket and
key are private. The database enforces unique addresses and immutability of original artifact
identity. Rollback deletes only an object that was written but never committed to a version; a
committed original is never mutated or request-path deleted.

This reduces the attack surface but is not malware scanning. Original files are not executed, served
inline, or interpreted as formulas by the public application. Future download/export paths must
retain attachment headers and add policy appropriate to those surfaces.

## Remaining controls

Future authorized phases must add request/user rate limiting, abuse monitoring, account lockout
policy, MFA/SSO options, managed signing-key rotation, outbound email, malware scanning if required
by deployment risk, storage encryption/retention policy, background-job isolation and idempotency,
central secret management, and audit review/export.

Access JWTs may remain usable until their 15-minute expiry after logout or password reset. A future
risk review may add session versioning or a denylist if immediate access-token revocation is needed.
Membership administration, invitations, and audit-log browsing are not implemented.

AI must never receive unrestricted database or storage access. Generated queries must be parsed,
authorized against an identified dataset version/schema, constrained to read-only bounded
operations, and executed by the analytics boundary. Free-form generated SQL is never executed
blindly.

## Secret handling

Production secrets belong in the deployment platform's secret manager. They must not be committed,
baked into browser bundles or images, logged, or returned. Only `NEXT_PUBLIC_` variables may reach
browser code, so secrets must never use that prefix. Local object-store auto-creation must remain
disabled in staging/production, where buckets and policies are provisioned out of band.

## Reporting

Do not open public issues containing a suspected vulnerability, customer data, credentials, or
exploit details. Use the repository owner's private security channel.

## Profiling boundary

Only NestJS calls profiling, using the private service token. FastAPI reads spreadsheet formulas as
data, disables external links, and enforces byte, row, and column bounds. NestJS rejects malformed
or inconsistent results before persistence. Safe public errors never expose parser internals, and
the immutable original is retained when profiling fails.

Cleaning requests remain workspace-scoped and require `OWNER`, `ADMIN`, or `ANALYST`; viewers are
read-only. Plans are bounded to 50 strict operations. Source keys are resolved server-side, derived
objects use generated create-only keys, and database failures remove only uncommitted derived
objects. Originals can never have a parent.

## Query isolation

DuckDB is in-memory and configured with external access, autoload, and unsigned extensions disabled.
SQLGlot must parse exactly one `SELECT` against only `dataset`. DDL, DML, ATTACH, COPY, PRAGMA,
filesystem/network readers, extension commands, other relations, unknown columns, and
multi-statement payloads are blocked before execution. Server-enforced timeout and row limits wrap
every query.

## Statistical analysis

Statistics reuse workspace isolation and immutable-version resolution before storage access. The API
does not accept storage identifiers or paths from clients. Numerical parsing rejects non-finite
values, limits analysis to 20 selected columns and 50 histogram bins, and reports invalid values
explicitly. The analytics endpoint remains private behind the service credential.

## Dashboard isolation

All dashboard routes use JWT and workspace membership guards. Viewer access is read-only; OWNER,
ADMIN, and ANALYST roles may build dashboards, while deletion requires OWNER or ADMIN. Widget
dataset/version references are revalidated within the dashboard workspace and project. Runtime
filters use the same constrained query validation and row limits as Data Explorer.

## AI analyst controls

Providers receive no database, Redis, storage, or analytics credentials. Planning receives only the
question and authorized schema/profile metadata; raw values are excluded. Schema labels and tool
output are untrusted data. Plans are strict-schema validated, unknown columns are rejected, and all
calculation uses bounded query/statistics services. A grounding check withholds explanations that
introduce numbers absent from deterministic evidence. Conversations are user/tenant scoped, chart
promotion requires analyst-or-higher, and usage logs exclude prompts, outputs, and secrets.

## Automated insight controls

Generation requires analyst-or-higher; viewers may read evidence. Tenant/version scope is checked
before object retrieval. The service-authenticated analytics endpoint accepts bounded configuration
and performs no network, filesystem, SQL, or LLM execution. Forecast eligibility and uncertainty are
explicit, and rank scores prioritize review rather than claim certainty.
