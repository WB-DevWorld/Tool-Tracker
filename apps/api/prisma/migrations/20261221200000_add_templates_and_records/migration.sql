-- CreateEnum
CREATE TYPE "RecordStatus" AS ENUM ('DRAFT', 'COMPLETE');

-- DropIndex
DROP INDEX "subscription_payments_subscriptionId_sequence_idx";

-- CreateTable
CREATE TABLE "workspace_templates" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(160) NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_template_versions" (
    "templateId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "fields" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_template_versions_pkey" PRIMARY KEY ("templateId","version")
);

-- CreateTable
CREATE TABLE "workspace_records" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "templateVersion" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(4000) NOT NULL DEFAULT '',
    "category" VARCHAR(160) NOT NULL,
    "department" VARCHAR(160),
    "values" JSONB NOT NULL,
    "status" "RecordStatus" NOT NULL,
    "assigneeId" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_record_revisions" (
    "recordId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "actorId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_record_revisions_pkey" PRIMARY KEY ("recordId","revision")
);

-- CreateTable
CREATE TABLE "workspace_record_handovers" (
    "id" UUID NOT NULL,
    "recordId" UUID NOT NULL,
    "fromUserId" TEXT,
    "toUserId" TEXT,
    "byUserId" TEXT NOT NULL,
    "reason" VARCHAR(160) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_record_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_templates_workspaceId_updatedAt_id_idx" ON "workspace_templates"("workspaceId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_templates_workspaceId_createdById_idempotencyKey_key" ON "workspace_templates"("workspaceId", "createdById", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_template_versions_templateId_createdById_idempote_key" ON "workspace_template_versions"("templateId", "createdById", "idempotencyKey");

-- CreateIndex
CREATE INDEX "workspace_records_workspaceId_updatedAt_id_idx" ON "workspace_records"("workspaceId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "workspace_records_workspaceId_assigneeId_idx" ON "workspace_records"("workspaceId", "assigneeId");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_records_workspaceId_createdById_idempotencyKey_key" ON "workspace_records"("workspaceId", "createdById", "idempotencyKey");

-- CreateIndex
CREATE INDEX "workspace_record_handovers_recordId_createdAt_idx" ON "workspace_record_handovers"("recordId", "createdAt");

-- AddForeignKey
ALTER TABLE "workspace_templates" ADD CONSTRAINT "workspace_templates_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_template_versions" ADD CONSTRAINT "workspace_template_versions_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "workspace_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_records" ADD CONSTRAINT "workspace_records_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "workspace_templates"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_record_revisions" ADD CONSTRAINT "workspace_record_revisions_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "workspace_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_record_handovers" ADD CONSTRAINT "workspace_record_handovers_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "workspace_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

