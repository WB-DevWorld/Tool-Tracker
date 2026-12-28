-- CreateTable
CREATE TABLE "account_deletions" (
    "userId" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removeAfter" TIMESTAMP(3) NOT NULL,
    "removedAt" TIMESTAMP(3),
    "workspaceIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "account_deletions_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "account_deletions_finishedAt_removeAfter_idx" ON "account_deletions"("finishedAt", "removeAfter");

