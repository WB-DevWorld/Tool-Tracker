-- CreateTable
CREATE TABLE "workspace_attachments" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "targetKind" "TargetKind" NOT NULL,
    "targetId" UUID NOT NULL,
    "paymentId" UUID,
    "name" VARCHAR(160) NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "fileId" TEXT,
    "versionId" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_attachments_workspaceId_targetKind_targetId_idx" ON "workspace_attachments"("workspaceId", "targetKind", "targetId");

-- CreateIndex
CREATE INDEX "workspace_attachments_removedAt_idx" ON "workspace_attachments"("removedAt");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_attachments_workspaceId_createdById_idempotencyKe_key" ON "workspace_attachments"("workspaceId", "createdById", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "workspace_attachments" ADD CONSTRAINT "workspace_attachments_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

