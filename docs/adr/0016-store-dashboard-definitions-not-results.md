# ADR 0016: Store dashboard definitions, not analytical results

## Status

Accepted

## Context

Persisting widget result rows would duplicate dataset data, become stale when configurations change,
and blur the immutable dataset-version boundary.

## Decision

Dashboards persist identity, filters, and layout. Widgets persist a type, title, immutable
dataset/version reference, chart configuration, and grid position. Results are never copied into
dashboard records. Rendering translates stored configuration plus dashboard/runtime filters into a
constrained visual query executed by the existing analytics layer.

## Consequences

Reloaded dashboards remain reproducible against their referenced versions and use the same
authorization and limits as Data Explorer. Rendering requires the analytics stack to be available.
