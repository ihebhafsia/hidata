CREATE TABLE "query_history" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "dataset_id" UUID NOT NULL,
  "dataset_version_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "mode" VARCHAR(16) NOT NULL,
  "query" JSONB NOT NULL,
  "row_count" INTEGER NOT NULL,
  "duration_ms" INTEGER NOT NULL,
  "truncated" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "query_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "query_history_mode_check" CHECK ("mode" IN ('VISUAL', 'SQL')),
  CONSTRAINT "query_history_metrics_check" CHECK ("row_count" >= 0 AND "duration_ms" >= 0),
  CONSTRAINT "query_history_project_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "query_history_dataset_fkey" FOREIGN KEY ("dataset_id", "project_id", "workspace_id") REFERENCES "datasets"("id", "project_id", "workspace_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "query_history_version_fkey" FOREIGN KEY ("dataset_version_id", "dataset_id") REFERENCES "dataset_versions"("id", "dataset_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "query_history_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "query_history_dataset_id_created_at_idx" ON "query_history"("dataset_id", "created_at");
CREATE INDEX "query_history_user_id_created_at_idx" ON "query_history"("user_id", "created_at");
