-- CreateEnum
CREATE TYPE "ReviewState" AS ENUM ('OPEN', 'SUBMITTED', 'RETURNED', 'APPROVED');

-- AlterTable
ALTER TABLE "workspace_records" ADD COLUMN     "review" "ReviewState" NOT NULL DEFAULT 'OPEN';

-- CreateTable
CREATE TABLE "workspace_record_reviews" (
    "id" UUID NOT NULL,
    "recordId" UUID NOT NULL,
    "state" "ReviewState" NOT NULL,
    "note" VARCHAR(2000) NOT NULL DEFAULT '',
    "byUserId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_record_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_record_reviews_recordId_createdAt_idx" ON "workspace_record_reviews"("recordId", "createdAt");

-- CreateIndex
CREATE INDEX "workspace_records_workspaceId_review_idx" ON "workspace_records"("workspaceId", "review");

-- AddForeignKey
ALTER TABLE "workspace_record_reviews" ADD CONSTRAINT "workspace_record_reviews_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "workspace_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

