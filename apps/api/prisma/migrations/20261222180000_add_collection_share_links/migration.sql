-- AlterTable
ALTER TABLE "workspace_collections" ADD COLUMN     "shareToken" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "workspace_collections_shareToken_key" ON "workspace_collections"("shareToken");

