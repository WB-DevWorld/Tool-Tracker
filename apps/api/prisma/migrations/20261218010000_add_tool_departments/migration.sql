-- AlterTable
ALTER TABLE "workspace_tools" ADD COLUMN     "departments" VARCHAR(160)[] DEFAULT ARRAY[]::VARCHAR(160)[];


-- Existing tools keep their single department as the list.
UPDATE "workspace_tools" SET "departments" = ARRAY["department"] WHERE "department" IS NOT NULL;
