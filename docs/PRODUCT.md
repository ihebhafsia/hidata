# Product

## Vision

HiData is an AI-assisted business analytics and data-intelligence platform for individuals,
analysts, small and medium businesses, and teams. It will turn CSV and spreadsheet data into
defensible analysis without requiring users to build data infrastructure themselves.

The intended product flow is secure ingestion, profiling, quality analysis, cleaning,
transformation, querying, statistics, visualization, AI-assisted interpretation, anomaly and trend
detection, executive insights, reports, and collaboration.

## Trust principle

AI is an orchestration and explanation layer, not a numerical authority. Analytical claims must be
grounded in validated, deterministic operations against an identified dataset version. When the
system lacks sufficient evidence, it must say so.

Important answers should evolve toward exposing their calculation, query, source dataset, chart, and
a safe path to add the result to a dashboard.

## Dataset principle

Original datasets are immutable. Cleaning and transformation create new versioned artifacts with
recorded lineage. Users must ultimately be able to compare versions, inspect operations, restore a
prior version, and reproduce derived data.

## Users and outcomes

- Individuals get trustworthy summaries without specialist tooling.
- Analysts reduce repetitive preparation while retaining calculation-level evidence.
- Businesses identify quality problems, trends, anomalies, and drivers in operational data.
- Teams share governed datasets, dashboards, insights, and reports within isolated workspaces.

## Delivered product scope

Phases 01 and 02 provide the engineering foundation and first tenant-aware SaaS slice. A person can
register, authenticate, receive a default workspace, switch among authorized workspaces, create a
workspace, list its projects, and create a project when their role permits it. The application shell
provides login, registration, forgot-password, workspace selection, and project navigation states.

The supported roles are `OWNER`, `ADMIN`, `ANALYST`, and `VIEWER`. Authorization is enforced by the
API, not by hidden UI controls. `VIEWER` can read projects; the other three roles can also create
them. Team invitations and membership administration are deferred.

Email verification and password reset have secure token and endpoint architecture, but Phase 02 does
not connect an outbound email provider. Account email delivery is therefore not a complete
production workflow yet.

Phase 03 adds the first governed data workflow. An `OWNER`, `ADMIN`, or `ANALYST` can upload a CSV
or XLSX within an authorized project and see progress, validation failures, recent datasets, and
dataset details. A `VIEWER` can read accepted datasets but cannot upload. The accepted bytes are
stored once as an immutable `ORIGINAL` version, and the UI exposes content-derived row, column,
sheet, size, and checksum metadata without exposing internal storage locations.

This is secure ingestion, not profiling or analysis. Quality scoring, duplicate/type/outlier
detection, cleaning, transformations, queries, downloads, dashboards, AI analysis, and reports
remain outside the Phase 03 scope.

Phase 04 automatically profiles every accepted original. Dataset details now expose schema,
per-column statistics and distributions, duplicates, issue evidence, and a quality score whose
completeness, validity, uniqueness, and consistency weights and deductions are fully visible.

Phase 05 turns those issues into a safe Cleaning Studio. Users assemble operations, see affected
columns and estimated rows, inspect before/after previews, and apply the plan as a new version.
History compares shape and parentage, exposes every operation, and restores old states by branching.

Phase 06 lets users explore any version through a visual builder or, when authorized, constrained
SQL. Results show rows, duration, truncation, and export only the bounded preview. Recent queries
are retained for reproducibility without storing result data.
