-- CreateEnum
CREATE TYPE "TargetKind" AS ENUM ('TOOL', 'SUBSCRIPTION', 'RECORD');

-- CreateTable
CREATE TABLE "workspace_activity" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" VARCHAR(160) NOT NULL,
    "targetKind" "TargetKind",
    "targetId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_favorites" (
    "workspaceId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "targetKind" "TargetKind" NOT NULL,
    "targetId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_favorites_pkey" PRIMARY KEY ("workspaceId","userId","targetKind","targetId")
);

-- CreateTable
CREATE TABLE "workspace_operations" (
    "workspaceId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_operations_pkey" PRIMARY KEY ("workspaceId","actorId","idempotencyKey")
);

-- CreateIndex
CREATE INDEX "workspace_activity_workspaceId_createdAt_id_idx" ON "workspace_activity"("workspaceId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "workspace_favorites_workspaceId_targetKind_targetId_idx" ON "workspace_favorites"("workspaceId", "targetKind", "targetId");

-- AddForeignKey
ALTER TABLE "workspace_activity" ADD CONSTRAINT "workspace_activity_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_favorites" ADD CONSTRAINT "workspace_favorites_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_operations" ADD CONSTRAINT "workspace_operations_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- An event names both parts of its target or neither.
ALTER TABLE "workspace_activity" ADD CONSTRAINT "workspace_activity_target_check" CHECK (("targetKind" IS NULL) = ("targetId" IS NULL));
