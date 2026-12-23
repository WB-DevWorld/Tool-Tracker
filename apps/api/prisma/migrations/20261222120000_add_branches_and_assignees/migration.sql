-- AlterTable
ALTER TABLE "workspace_members" ADD COLUMN     "branch" VARCHAR(80),
ADD COLUMN     "department" VARCHAR(160);

-- AlterTable
ALTER TABLE "workspace_records" ADD COLUMN     "branch" VARCHAR(80);

-- AlterTable
ALTER TABLE "workspace_subscriptions" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "branch" VARCHAR(80);

-- AlterTable
ALTER TABLE "workspace_tools" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "branch" VARCHAR(80);

-- AlterTable
ALTER TABLE "workspaces" ADD COLUMN     "branches" VARCHAR(80)[] DEFAULT ARRAY[]::VARCHAR(80)[];

