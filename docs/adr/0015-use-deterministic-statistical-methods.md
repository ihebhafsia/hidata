# ADR 0015: Use deterministic, documented statistical methods

## Status

Accepted

## Context

Statistical output affects user decisions and must be correct, explainable, version-specific, and
reproducible. Hidden defaults around missing values, variance denominators, quantiles, and pairwise
relationships can otherwise produce materially different results.

## Decision

FastAPI computes statistics directly from the authorized immutable dataset version without AI or
random sampling. Sample variance, standard deviation, and covariance use denominator `n-1`.
Percentiles use R-7 linear interpolation. Pearson correlation and covariance use pairwise-complete
numerical observations. Blank and invalid cells are excluded and counted independently. Tukey fences
(`Q1 - 1.5×IQR`, `Q3 + 1.5×IQR`) identify outliers, while reported Z-scores use the sample standard
deviation.

Every public result includes the dataset version ID, its SHA-256 checksum, selected columns,
methodology, and engine version.

## Consequences

Results are deterministic and auditable across repeated executions. Values undefined for
insufficient or constant observations are returned as `null`. Loading remains synchronous and
in-memory until a later worker architecture adds bounded distributed execution.
