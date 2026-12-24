-- AlterTable
ALTER TABLE "workspace_collections" ADD COLUMN     "allowContributions" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "commentsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "workspace_collection_comments" (
    "id" UUID NOT NULL,
    "collectionId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "authorName" VARCHAR(120) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_collection_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_collection_comments_collectionId_createdAt_idx" ON "workspace_collection_comments"("collectionId", "createdAt");

-- AddForeignKey
ALTER TABLE "workspace_collection_comments" ADD CONSTRAINT "workspace_collection_comments_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "workspace_collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
