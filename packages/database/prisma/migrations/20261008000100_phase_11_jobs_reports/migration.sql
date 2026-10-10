CREATE TABLE "jobs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "workspace_id" UUID NOT NULL, "project_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL, "type" VARCHAR(40) NOT NULL, "status" VARCHAR(20) NOT NULL,
  "progress" INTEGER NOT NULL DEFAULT 0, "payload" JSONB NOT NULL, "result" JSONB,
  "error_code" VARCHAR(80), "error_message" TEXT, "attempts" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "started_at" TIMESTAMPTZ(3),
  "completed_at" TIMESTAMPTZ(3), "cancelled_at" TIMESTAMPTZ(3), CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "jobs_workspace_id_project_id_created_at_idx" ON "jobs"("workspace_id", "project_id", "created_at");
CREATE INDEX "jobs_status_created_at_idx" ON "jobs"("status", "created_at");
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_project_id_workspace_id_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

CREATE TABLE "reports" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "workspace_id" UUID NOT NULL, "project_id" UUID NOT NULL,
  "dataset_id" UUID NOT NULL, "dataset_version_id" UUID NOT NULL, "created_by_id" UUID NOT NULL, "job_id" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL, "context" TEXT, "status" VARCHAR(20) NOT NULL, "configuration" JSONB NOT NULL,
  "executive_summary" TEXT, "content" JSONB, "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(3), CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "reports_job_id_key" ON "reports"("job_id");
CREATE INDEX "reports_workspace_id_project_id_created_at_idx" ON "reports"("workspace_id", "project_id", "created_at");
CREATE INDEX "reports_dataset_id_created_at_idx" ON "reports"("dataset_id", "created_at");
ALTER TABLE "reports" ADD CONSTRAINT "reports_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_project_id_workspace_id_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_dataset_id_project_id_workspace_id_fkey" FOREIGN KEY ("dataset_id", "project_id", "workspace_id") REFERENCES "datasets"("id", "project_id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "reports" ADD CONSTRAINT "reports_dataset_version_id_dataset_id_fkey" FOREIGN KEY ("dataset_version_id", "dataset_id") REFERENCES "dataset_versions"("id", "dataset_id") ON DELETE RESTRICT;
ALTER TABLE "reports" ADD CONSTRAINT "reports_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "reports" ADD CONSTRAINT "reports_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "jobs"("id") ON DELETE CASCADE;

CREATE TABLE "report_artifacts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "report_id" UUID NOT NULL, "format" VARCHAR(12) NOT NULL,
  "storage_key" VARCHAR(1024) NOT NULL, "mime_type" VARCHAR(120) NOT NULL, "filename" VARCHAR(255) NOT NULL,
  "size_bytes" BIGINT NOT NULL, "checksum_sha256" CHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "report_artifacts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "report_artifacts_storage_key_key" ON "report_artifacts"("storage_key");
CREATE UNIQUE INDEX "report_artifacts_report_id_format_key" ON "report_artifacts"("report_id", "format");
CREATE INDEX "report_artifacts_report_id_idx" ON "report_artifacts"("report_id");
ALTER TABLE "report_artifacts" ADD CONSTRAINT "report_artifacts_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE CASCADE;
