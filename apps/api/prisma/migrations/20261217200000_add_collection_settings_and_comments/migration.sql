-- AlterTable
ALTER TABLE "collections" ADD COLUMN     "allowContributions" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "commentsEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "collection_comments" (
    "id" UUID NOT NULL,
    "collectionId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "authorName" VARCHAR(120) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "collection_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "collection_comments_collectionId_createdAt_idx" ON "collection_comments"("collectionId", "createdAt");

-- AddForeignKey
ALTER TABLE "collection_comments" ADD CONSTRAINT "collection_comments_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Public collections were already open to contributions; keep that behaviour.
UPDATE "collections" SET "allowContributions" = true WHERE "visibility" = 'PUBLIC';
