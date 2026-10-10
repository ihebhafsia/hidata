# ADR 0018: Use deterministic evidence-backed insight discovery

- Status: Accepted
- Date: 2026-10-05

## Context

Proactive insights mislead when ranking is opaque, anomalies lack evidence, or forecasts are facts.

## Decision

FastAPI deterministically calculates period changes, moving averages, linear trends, Z-score
anomalies, category concentration/share changes, and Pearson correlations from an authorized
immutable artifact. Forecasts require at least six ordered periods and use labeled linear
extrapolation with RMSE uncertainty. NestJS persists `Analysis`, `Insight`, and `Anomaly` evidence.
Rank is transparent: 45% bounded magnitude, 35% confidence, and 20% business relevance.

## Consequences

Results are reproducible and inspectable, and forecasts are uncertain estimates. The initial
forecast cannot support seasonal or causal claims. Future methods must declare applicability,
validation, uncertainty, and evidence.
