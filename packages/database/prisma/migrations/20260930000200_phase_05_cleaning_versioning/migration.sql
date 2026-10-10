DROP INDEX "dataset_versions_dataset_id_kind_key";
ALTER TABLE "dataset_versions" ADD COLUMN "parent_version_id" UUID;
CREATE INDEX "dataset_versions_parent_version_id_idx" ON "dataset_versions"("parent_version_id");
ALTER TABLE "dataset_versions" ADD CONSTRAINT "dataset_versions_parent_version_id_fkey"
  FOREIGN KEY ("parent_version_id") REFERENCES "dataset_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "cleaning_operations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dataset_version_id" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "operation" VARCHAR(40) NOT NULL,
  "column_name" VARCHAR(255),
  "parameters" JSONB NOT NULL,
  "estimated_rows" INTEGER NOT NULL,
  "affected_rows" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cleaning_operations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cleaning_operations_counts_check" CHECK ("position" >= 0 AND "estimated_rows" >= 0 AND "affected_rows" >= 0),
  CONSTRAINT "cleaning_operations_dataset_version_id_fkey" FOREIGN KEY ("dataset_version_id") REFERENCES "dataset_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "cleaning_operations_dataset_version_id_position_key" ON "cleaning_operations"("dataset_version_id", "position");
CREATE INDEX "cleaning_operations_dataset_version_id_idx" ON "cleaning_operations"("dataset_version_id");

ALTER TABLE "dataset_versions" ADD CONSTRAINT "dataset_versions_lineage_check" CHECK (
  ("kind" = 'ORIGINAL' AND "parent_version_id" IS NULL AND "version_number" = 1) OR
  ("kind" = 'CLEANED' AND "parent_version_id" IS NOT NULL AND "version_number" > 1)
);
