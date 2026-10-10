-- Phase 04: explainable dataset profiles and per-column statistics.

CREATE TYPE "dataset_profile_status" AS ENUM ('QUEUED', 'PROCESSING', 'READY', 'FAILED');

CREATE UNIQUE INDEX "datasets_id_project_id_workspace_id_key"
  ON "datasets"("id", "project_id", "workspace_id");
CREATE UNIQUE INDEX "dataset_versions_id_dataset_id_key"
  ON "dataset_versions"("id", "dataset_id");

CREATE TABLE "dataset_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "dataset_id" UUID NOT NULL,
    "dataset_version_id" UUID NOT NULL,
    "status" "dataset_profile_status" NOT NULL DEFAULT 'QUEUED',
    "profiled_sheet" VARCHAR(255),
    "available_sheets" JSONB,
    "row_count" INTEGER,
    "column_count" INTEGER,
    "duplicate_row_count" INTEGER,
    "duplicate_row_percentage" DECIMAL(7,4),
    "quality_score" DECIMAL(5,2),
    "completeness_score" DECIMAL(5,2),
    "validity_score" DECIMAL(5,2),
    "uniqueness_score" DECIMAL(5,2),
    "consistency_score" DECIMAL(5,2),
    "quality_formula" TEXT,
    "quality_weights" JSONB,
    "quality_dimensions" JSONB,
    "issues" JSONB,
    "error_code" VARCHAR(80),
    "error_message" TEXT,
    "started_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dataset_profiles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dataset_profiles_counts_check" CHECK (
      ("row_count" IS NULL OR "row_count" >= 0) AND
      ("column_count" IS NULL OR "column_count" >= 0) AND
      ("duplicate_row_count" IS NULL OR "duplicate_row_count" >= 0) AND
      ("row_count" IS NULL OR "duplicate_row_count" IS NULL OR "duplicate_row_count" <= "row_count")
    ),
    CONSTRAINT "dataset_profiles_duplicate_percentage_check" CHECK (
      ("duplicate_row_percentage" IS NULL OR
        ("duplicate_row_percentage" >= 0 AND "duplicate_row_percentage" <= 100)) AND
      ("row_count" IS NULL OR "row_count" <> 0 OR "duplicate_row_percentage" IS NULL OR "duplicate_row_percentage" = 0)
    ),
    CONSTRAINT "dataset_profiles_scores_check" CHECK (
      ("quality_score" IS NULL OR "quality_score" BETWEEN 0 AND 100) AND
      ("completeness_score" IS NULL OR "completeness_score" BETWEEN 0 AND 100) AND
      ("validity_score" IS NULL OR "validity_score" BETWEEN 0 AND 100) AND
      ("uniqueness_score" IS NULL OR "uniqueness_score" BETWEEN 0 AND 100) AND
      ("consistency_score" IS NULL OR "consistency_score" BETWEEN 0 AND 100)
    ),
    CONSTRAINT "dataset_profiles_terminal_state_check" CHECK (
      ("status" = 'READY' AND
        "row_count" IS NOT NULL AND "column_count" IS NOT NULL AND
        "duplicate_row_count" IS NOT NULL AND "duplicate_row_percentage" IS NOT NULL AND
        "quality_score" IS NOT NULL AND "completeness_score" IS NOT NULL AND
        "validity_score" IS NOT NULL AND "uniqueness_score" IS NOT NULL AND
        "consistency_score" IS NOT NULL AND "quality_formula" IS NOT NULL AND
        "quality_weights" IS NOT NULL AND "quality_dimensions" IS NOT NULL AND
        "issues" IS NOT NULL AND "completed_at" IS NOT NULL AND
        "error_code" IS NULL AND "error_message" IS NULL) OR
      ("status" = 'FAILED' AND "error_code" IS NOT NULL AND
        "error_message" IS NOT NULL AND "completed_at" IS NOT NULL) OR
      "status" IN ('QUEUED', 'PROCESSING')
    )
);

CREATE TABLE "dataset_columns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "dataset_profile_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "position" INTEGER NOT NULL,
    "inferred_type" VARCHAR(40) NOT NULL,
    "null_count" INTEGER NOT NULL,
    "null_percentage" DECIMAL(7,4) NOT NULL,
    "unique_count" INTEGER NOT NULL,
    "cardinality" DECIMAL(9,8) NOT NULL,
    "min_value" JSONB,
    "max_value" JSONB,
    "mean" DOUBLE PRECISION,
    "median" DOUBLE PRECISION,
    "standard_deviation" DOUBLE PRECISION,
    "sample_values" JSONB NOT NULL,
    "type_inconsistency_count" INTEGER NOT NULL,
    "type_inconsistency_percentage" DECIMAL(7,4) NOT NULL,
    "type_distribution" JSONB NOT NULL,
    "distribution" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dataset_columns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dataset_columns_position_check" CHECK ("position" >= 0),
    CONSTRAINT "dataset_columns_counts_check" CHECK (
      "null_count" >= 0 AND "unique_count" >= 0 AND "type_inconsistency_count" >= 0
    ),
    CONSTRAINT "dataset_columns_percentages_check" CHECK (
      "null_percentage" BETWEEN 0 AND 100 AND
      "type_inconsistency_percentage" BETWEEN 0 AND 100
    ),
    CONSTRAINT "dataset_columns_cardinality_check" CHECK (
      "cardinality" >= 0 AND "cardinality" <= 1
    ),
    CONSTRAINT "dataset_columns_finite_statistics_check" CHECK (
      ("mean" IS NULL OR "mean" NOT IN ('NaN'::DOUBLE PRECISION, 'Infinity'::DOUBLE PRECISION, '-Infinity'::DOUBLE PRECISION)) AND
      ("median" IS NULL OR "median" NOT IN ('NaN'::DOUBLE PRECISION, 'Infinity'::DOUBLE PRECISION, '-Infinity'::DOUBLE PRECISION)) AND
      ("standard_deviation" IS NULL OR (
        "standard_deviation" NOT IN ('NaN'::DOUBLE PRECISION, 'Infinity'::DOUBLE PRECISION, '-Infinity'::DOUBLE PRECISION) AND
        "standard_deviation" >= 0
      ))
    )
);

CREATE UNIQUE INDEX "dataset_profiles_dataset_version_id_key"
  ON "dataset_profiles"("dataset_version_id");
CREATE UNIQUE INDEX "dataset_profiles_dataset_version_id_dataset_id_key"
  ON "dataset_profiles"("dataset_version_id", "dataset_id");
CREATE INDEX "dataset_profiles_workspace_id_created_at_idx"
  ON "dataset_profiles"("workspace_id", "created_at");
CREATE INDEX "dataset_profiles_project_id_created_at_idx"
  ON "dataset_profiles"("project_id", "created_at");
CREATE INDEX "dataset_profiles_dataset_id_status_idx"
  ON "dataset_profiles"("dataset_id", "status");
CREATE UNIQUE INDEX "dataset_columns_dataset_profile_id_position_key"
  ON "dataset_columns"("dataset_profile_id", "position");
CREATE INDEX "dataset_columns_dataset_profile_id_idx"
  ON "dataset_columns"("dataset_profile_id");

ALTER TABLE "dataset_profiles" ADD CONSTRAINT "dataset_profiles_dataset_id_project_id_workspace_id_fkey"
  FOREIGN KEY ("dataset_id", "project_id", "workspace_id")
  REFERENCES "datasets"("id", "project_id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dataset_profiles" ADD CONSTRAINT "dataset_profiles_dataset_version_id_dataset_id_fkey"
  FOREIGN KEY ("dataset_version_id", "dataset_id")
  REFERENCES "dataset_versions"("id", "dataset_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dataset_columns" ADD CONSTRAINT "dataset_columns_dataset_profile_id_fkey"
  FOREIGN KEY ("dataset_profile_id") REFERENCES "dataset_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
