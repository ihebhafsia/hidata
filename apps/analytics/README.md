# HiData Analytics

FastAPI service for deterministic and bounded analytics workloads. It provides health contracts,
private CSV/XLSX inspection, and `POST /internal/files/profile`. Profiling reports complete-table
shape, types, missing/unique values, descriptive statistics, samples, duplicates, inconsistencies,
bounded distributions, issue evidence, and four explainable quality dimensions. Requests require
`X-Service-Token` and obey configured byte, row, and column limits.

## Local development

Use Python 3.12 or newer:

```bash
python -m venv .venv
.venv/Scripts/activate
python -m pip install -e "./apps/analytics[dev]"
python -m uvicorn hidata_analytics.main:app --app-dir apps/analytics/src --port 8001
```

On macOS or Linux activate with `source .venv/bin/activate`. Copy the repository `.env.example` to
`.env` if overriding defaults. Service variables use the `HIDATA_ANALYTICS_` prefix and invalid
values fail startup.

## Endpoints

- `GET /health`: process liveness only.
- `GET /health/ready`: bounded registered readiness checks.
- `POST /internal/files/inspect`: service-authenticated multipart CSV/XLSX inspection.

The inspection endpoint requires `X-Service-Token`, caps bytes before parsing, derives type from
content, and returns canonical MIME type, SHA-256, byte size, rows, columns, and sheets. CSV parsing
is strict and UTF-8 only. XLSX inspection rejects unsafe ZIP/XML/active/external content before
read-only parsing. Public browsers call NestJS, never this endpoint.

## Quality commands

```bash
ruff check apps/analytics
ruff format --check apps/analytics
mypy apps/analytics/src apps/analytics/tests
pytest apps/analytics
python -m build apps/analytics
```
