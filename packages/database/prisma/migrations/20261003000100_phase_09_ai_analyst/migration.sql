CREATE TABLE "ai_conversations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "workspace_id" UUID NOT NULL,
  "project_id" UUID NOT NULL, "dataset_id" UUID NOT NULL, "dataset_version_id" UUID NOT NULL,
  "user_id" UUID NOT NULL, "title" VARCHAR(200) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL, CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_conversations_user_id_updated_at_idx" ON "ai_conversations"("user_id", "updated_at");
CREATE INDEX "ai_conversations_dataset_id_updated_at_idx" ON "ai_conversations"("dataset_id", "updated_at");
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_project_id_workspace_id_fkey" FOREIGN KEY ("project_id", "workspace_id") REFERENCES "projects"("id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_dataset_id_project_id_workspace_id_fkey" FOREIGN KEY ("dataset_id", "project_id", "workspace_id") REFERENCES "datasets"("id", "project_id", "workspace_id") ON DELETE CASCADE;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_dataset_version_id_dataset_id_fkey" FOREIGN KEY ("dataset_version_id", "dataset_id") REFERENCES "dataset_versions"("id", "dataset_id") ON DELETE RESTRICT;
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
CREATE TABLE "ai_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "conversation_id" UUID NOT NULL,
  "role" VARCHAR(16) NOT NULL, "content" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_messages_conversation_id_created_at_idx" ON "ai_messages"("conversation_id", "created_at");
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE;
CREATE TABLE "ai_usage_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "workspace_id" UUID NOT NULL, "user_id" UUID NOT NULL,
  "provider" VARCHAR(40) NOT NULL, "model" VARCHAR(120) NOT NULL, "purpose" VARCHAR(24) NOT NULL,
  "input_tokens" INTEGER, "output_tokens" INTEGER, "latency_ms" INTEGER NOT NULL,
  "status" VARCHAR(20) NOT NULL, "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_usage_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_usage_logs_workspace_id_created_at_idx" ON "ai_usage_logs"("workspace_id", "created_at");
CREATE INDEX "ai_usage_logs_user_id_created_at_idx" ON "ai_usage_logs"("user_id", "created_at");
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE;
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;
