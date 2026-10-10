# ADR 0014: Constrain DuckDB query execution

- Status: Accepted
- Date: 2026-10-02

## Context

Exploration needs analytical SQL performance, but unrestricted SQL could read server files, access
networks, load extensions, alter state, or escape dataset authorization.

## Decision

DuckDB runs in a new in-memory connection for each bounded request. HiData parses source bytes
itself and inserts only the selected authorized dataset into a table named `dataset`; no storage
path or credential reaches DuckDB. External access, extension autoload, and unsigned extensions are
disabled.

Advanced SQL is parsed with SQLGlot and accepts exactly one `SELECT` referencing only `dataset`.
Unknown columns, other tables, filesystem/network readers, ATTACH, COPY, PRAGMA, extension commands,
DDL, DML, and multi-statements are rejected. Results are wrapped with a server limit and execution
is interrupted after the configured timeout. Advanced SQL requires analyst-or-higher; the visual
builder remains readable by viewers.

## Consequences

- Query power is intentionally narrower than full DuckDB SQL.
- Each request has strong isolation at the cost of loading the selected dataset into memory.
- Result export contains only the already limited response.
- Larger datasets will require a sandboxed worker and resource quotas in a future phase.
