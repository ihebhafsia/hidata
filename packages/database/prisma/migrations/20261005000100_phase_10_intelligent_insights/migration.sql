CREATE TABLE "analyses" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "workspace_id" UUID NOT NULL,
  "project_id" UUID NOT NULL, "dataset_id" UUID NOT NULL, "dataset_version_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL, "status" VARCHAR(20) NOT NULL, "specification" JSONB NOT NULL,
  "methodology" TEXT NOT NULL, "row_count" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completed_at" TIMESTAMPTZ(3),
  CONSTRAINT "analyses_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "analyses_dataset_id_created_at_idx" ON "analyses"("dataset_id", "created_at");
CREATE INDEX "analyses_workspace_id_created_at_idx" ON "analyses"("workspace_id", "created_at");
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_project_id_workspace_id_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_dataset_id_project_id_workspace_id_fkey" FOREIGN KEY ("dataset_id", "project_id", "workspace_id") REFERENCES "datasets"("id", "project_id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_dataset_version_id_dataset_id_fkey" FOREIGN KEY ("dataset_version_id", "dataset_id") REFERENCES "dataset_versions"("id", "dataset_id") ON DELETE RESTRICT;
ALTER TABLE "analyses" ADD CONSTRAINT "analyses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

CREATE TABLE "insights" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "analysis_id" UUID NOT NULL, "kind" VARCHAR(40) NOT NULL,
  "title" VARCHAR(255) NOT NULL, "summary" TEXT NOT NULL, "rank_score" DOUBLE PRECISION NOT NULL,
  "magnitude" DOUBLE PRECISION NOT NULL, "confidence" DOUBLE PRECISION NOT NULL,
  "relevance" DOUBLE PRECISION NOT NULL, "evidence" JSONB NOT NULL, "method" TEXT NOT NULL,
  "forecast" JSONB, "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "insights_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "insights_analysis_id_rank_score_idx" ON "insights"("analysis_id", "rank_score");
ALTER TABLE "insights" ADD CONSTRAINT "insights_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE;

CREATE TABLE "anomalies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "analysis_id" UUID NOT NULL, "kind" VARCHAR(40) NOT NULL,
  "column_name" VARCHAR(255) NOT NULL, "period" VARCHAR(80), "value" DOUBLE PRECISION NOT NULL,
  "expected" DOUBLE PRECISION, "score" DOUBLE PRECISION, "method" TEXT NOT NULL, "evidence" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "anomalies_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "anomalies_analysis_id_created_at_idx" ON "anomalies"("analysis_id", "created_at");
ALTER TABLE "anomalies" ADD CONSTRAINT "anomalies_analysis_id_fkey" FOREIGN KEY ("analysis_id") REFERENCES "analyses"("id") ON DELETE CASCADE;
