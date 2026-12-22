-- CreateTable
CREATE TABLE "workspace_collections" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "color" VARCHAR(16) NOT NULL,
    "listed" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_collection_items" (
    "collectionId" UUID NOT NULL,
    "targetKind" "TargetKind" NOT NULL,
    "targetId" UUID NOT NULL,
    "contributedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_collection_items_pkey" PRIMARY KEY ("collectionId","targetKind","targetId")
);

-- CreateIndex
CREATE INDEX "workspace_collections_workspaceId_idx" ON "workspace_collections"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_collections_workspaceId_createdById_idempotencyKe_key" ON "workspace_collections"("workspaceId", "createdById", "idempotencyKey");

-- CreateIndex
CREATE INDEX "workspace_collection_items_targetKind_targetId_idx" ON "workspace_collection_items"("targetKind", "targetId");

-- AddForeignKey
ALTER TABLE "workspace_collections" ADD CONSTRAINT "workspace_collections_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_collection_items" ADD CONSTRAINT "workspace_collection_items_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "workspace_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

