-- Phase 03: immutable dataset originals and ingestion lifecycle.

CREATE TYPE "dataset_status" AS ENUM ('UPLOADING', 'QUEUED', 'PROCESSING', 'READY', 'FAILED');
CREATE TYPE "dataset_version_kind" AS ENUM ('ORIGINAL');

CREATE UNIQUE INDEX "projects_id_workspace_id_key" ON "projects"("id", "workspace_id");

CREATE TABLE "datasets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "status" "dataset_status" NOT NULL DEFAULT 'UPLOADING',
    "error_code" VARCHAR(80),
    "error_message" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "datasets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dataset_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "dataset_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "kind" "dataset_version_kind" NOT NULL DEFAULT 'ORIGINAL',
    "version_number" INTEGER NOT NULL DEFAULT 1,
    "original_filename" VARCHAR(255) NOT NULL,
    "storage_bucket" VARCHAR(255) NOT NULL,
    "storage_key" VARCHAR(1024) NOT NULL,
    "mime_type" VARCHAR(255) NOT NULL,
    "file_extension" VARCHAR(16) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "checksum_sha256" CHAR(64) NOT NULL,
    "row_count" INTEGER,
    "column_count" INTEGER,
    "metadata" JSONB,
    "metadata_extracted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "dataset_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dataset_versions_positive_version_check" CHECK ("version_number" > 0),
    CONSTRAINT "dataset_versions_size_check" CHECK ("size_bytes" > 0),
    CONSTRAINT "dataset_versions_row_count_check" CHECK ("row_count" IS NULL OR "row_count" >= 0),
    CONSTRAINT "dataset_versions_column_count_check" CHECK ("column_count" IS NULL OR "column_count" >= 0),
    CONSTRAINT "dataset_versions_checksum_check" CHECK ("checksum_sha256" ~ '^[0-9a-f]{64}$')
);

CREATE INDEX "datasets_workspace_id_created_at_idx" ON "datasets"("workspace_id", "created_at");
CREATE INDEX "datasets_project_id_created_at_idx" ON "datasets"("project_id", "created_at");
CREATE INDEX "datasets_project_id_status_created_at_idx" ON "datasets"("project_id", "status", "created_at");
CREATE INDEX "datasets_created_by_id_idx" ON "datasets"("created_by_id");

CREATE UNIQUE INDEX "dataset_versions_dataset_id_version_number_key" ON "dataset_versions"("dataset_id", "version_number");
CREATE UNIQUE INDEX "dataset_versions_dataset_id_kind_key" ON "dataset_versions"("dataset_id", "kind");
CREATE UNIQUE INDEX "dataset_versions_storage_bucket_storage_key_key" ON "dataset_versions"("storage_bucket", "storage_key");
CREATE INDEX "dataset_versions_dataset_id_created_at_idx" ON "dataset_versions"("dataset_id", "created_at");
CREATE INDEX "dataset_versions_created_by_id_idx" ON "dataset_versions"("created_by_id");
CREATE INDEX "dataset_versions_checksum_sha256_idx" ON "dataset_versions"("checksum_sha256");

ALTER TABLE "datasets" ADD CONSTRAINT "datasets_workspace_id_fkey"
  FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_project_id_workspace_id_fkey"
  FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dataset_versions" ADD CONSTRAINT "dataset_versions_dataset_id_fkey"
  FOREIGN KEY ("dataset_id") REFERENCES "datasets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dataset_versions" ADD CONSTRAINT "dataset_versions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Artifact identity is write-once. Metadata can be populated later, but the bytes,
-- checksum, media identity, version identity, and object address cannot be changed.
CREATE FUNCTION prevent_original_dataset_version_identity_update()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD."kind" = 'ORIGINAL' AND (
    NEW."dataset_id" IS DISTINCT FROM OLD."dataset_id" OR
    NEW."created_by_id" IS DISTINCT FROM OLD."created_by_id" OR
    NEW."kind" IS DISTINCT FROM OLD."kind" OR
    NEW."version_number" IS DISTINCT FROM OLD."version_number" OR
    NEW."original_filename" IS DISTINCT FROM OLD."original_filename" OR
    NEW."storage_bucket" IS DISTINCT FROM OLD."storage_bucket" OR
    NEW."storage_key" IS DISTINCT FROM OLD."storage_key" OR
    NEW."mime_type" IS DISTINCT FROM OLD."mime_type" OR
    NEW."file_extension" IS DISTINCT FROM OLD."file_extension" OR
    NEW."size_bytes" IS DISTINCT FROM OLD."size_bytes" OR
    NEW."checksum_sha256" IS DISTINCT FROM OLD."checksum_sha256"
  ) THEN
    RAISE EXCEPTION 'ORIGINAL dataset version identity is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "dataset_versions_original_identity_immutable"
BEFORE UPDATE ON "dataset_versions"
FOR EACH ROW EXECUTE FUNCTION prevent_original_dataset_version_identity_update();
