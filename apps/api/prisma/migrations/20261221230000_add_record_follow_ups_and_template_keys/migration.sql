-- AlterTable
ALTER TABLE "workspace_records" ADD COLUMN     "departments" VARCHAR(160)[] DEFAULT ARRAY[]::VARCHAR(160)[],
ADD COLUMN     "followUp" JSONB,
ADD COLUMN     "occurrences" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "progress" JSONB,
ADD COLUMN     "relatedId" UUID,
ADD COLUMN     "relatedKind" "TargetKind";


-- Records saved before this change keep their single department.
UPDATE "workspace_records" SET "departments" = ARRAY["department"] WHERE "department" IS NOT NULL;

-- AlterTable
ALTER TABLE "workspace_templates" ADD COLUMN     "key" VARCHAR(64);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_templates_workspaceId_key_key" ON "workspace_templates"("workspaceId", "key");

