CREATE TABLE "dashboards" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspace_id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "description" TEXT,
  "filters" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "dashboards_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "dashboards_id_project_id_workspace_id_key" ON "dashboards"("id", "project_id", "workspace_id");
CREATE INDEX "dashboards_project_id_updated_at_idx" ON "dashboards"("project_id", "updated_at");
CREATE INDEX "dashboards_created_by_id_idx" ON "dashboards"("created_by_id");
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_project_id_workspace_id_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

CREATE TABLE "dashboard_widgets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dashboard_id" UUID NOT NULL,
  "workspace_id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "dataset_id" UUID NOT NULL,
  "dataset_version_id" UUID NOT NULL,
  "type" VARCHAR(24) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "configuration" JSONB NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "x" INTEGER NOT NULL DEFAULT 0,
  "y" INTEGER NOT NULL DEFAULT 0,
  "width" INTEGER NOT NULL DEFAULT 6,
  "height" INTEGER NOT NULL DEFAULT 4,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "dashboard_widgets_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "dashboard_widgets_dashboard_id_position_idx" ON "dashboard_widgets"("dashboard_id", "position");
CREATE INDEX "dashboard_widgets_dataset_version_id_idx" ON "dashboard_widgets"("dataset_version_id");
ALTER TABLE "dashboard_widgets" ADD CONSTRAINT "dashboard_widgets_dashboard_id_project_id_workspace_id_fkey" FOREIGN KEY ("dashboard_id", "project_id", "workspace_id") REFERENCES "dashboards"("id", "project_id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "dashboard_widgets" ADD CONSTRAINT "dashboard_widgets_dataset_id_project_id_workspace_id_fkey" FOREIGN KEY ("dataset_id", "project_id", "workspace_id") REFERENCES "datasets"("id", "project_id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "dashboard_widgets" ADD CONSTRAINT "dashboard_widgets_dataset_version_id_dataset_id_fkey" FOREIGN KEY ("dataset_version_id", "dataset_id") REFERENCES "dataset_versions"("id", "dataset_id") ON DELETE RESTRICT;
