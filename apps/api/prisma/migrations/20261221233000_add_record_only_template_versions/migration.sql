-- AlterTable
ALTER TABLE "workspace_template_versions" ADD COLUMN     "recordOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "workspace_templates" ADD COLUMN     "recordOnly" BOOLEAN NOT NULL DEFAULT false;

