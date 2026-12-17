-- CreateEnum
CREATE TYPE "WorkspaceKind" AS ENUM ('PERSONAL', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "WorkspaceRole" AS ENUM ('SUPERVISOR', 'STAFF', 'VIEWER');

-- CreateEnum
CREATE TYPE "TrackerToolStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "kind" "WorkspaceKind" NOT NULL,
    "timeZone" VARCHAR(160) NOT NULL DEFAULT 'UTC',
    "defaultCurrency" CHAR(3) NOT NULL DEFAULT 'USD',
    "personalOwnerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_members" (
    "workspaceId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "WorkspaceRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_members_pkey" PRIMARY KEY ("workspaceId","userId")
);

-- CreateTable
CREATE TABLE "workspace_tools" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(4000) NOT NULL DEFAULT '',
    "category" VARCHAR(160) NOT NULL,
    "department" VARCHAR(160),
    "website" VARCHAR(2048),
    "access" "AccessType" NOT NULL,
    "status" "TrackerToolStatus" NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_tools_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_personalOwnerId_key" ON "workspaces"("personalOwnerId");

-- CreateIndex
CREATE INDEX "workspace_members_userId_idx" ON "workspace_members"("userId");

-- CreateIndex
CREATE INDEX "workspace_tools_workspaceId_updatedAt_id_idx" ON "workspace_tools"("workspaceId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "workspace_tools_workspaceId_name_id_idx" ON "workspace_tools"("workspaceId", "name", "id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_tools_workspaceId_createdById_idempotencyKey_key" ON "workspace_tools"("workspaceId", "createdById", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "workspace_members" ADD CONSTRAINT "workspace_members_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_tools" ADD CONSTRAINT "workspace_tools_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Guard values the application also validates.
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_defaultCurrency_check" CHECK ("defaultCurrency" ~ '^[A-Z]{3}$');
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_personal_owner_check" CHECK (("kind" = 'PERSONAL') = ("personalOwnerId" IS NOT NULL));
ALTER TABLE "workspace_tools" ADD CONSTRAINT "workspace_tools_revision_check" CHECK ("revision" >= 1);
