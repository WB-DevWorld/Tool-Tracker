-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BillingCycle" AS ENUM ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY');

-- CreateTable
CREATE TABLE "workspace_subscriptions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "toolId" UUID,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(4000) NOT NULL DEFAULT '',
    "category" VARCHAR(160) NOT NULL,
    "department" VARCHAR(160),
    "status" "SubscriptionStatus" NOT NULL,
    "costAmount" DECIMAL(20,6) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "cycle" "BillingCycle" NOT NULL,
    "renewal" DATE NOT NULL,
    "anchorDay" INTEGER NOT NULL,
    "plan" VARCHAR(160) NOT NULL,
    "seats" INTEGER NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_subscriptions_workspaceId_updatedAt_id_idx" ON "workspace_subscriptions"("workspaceId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "workspace_subscriptions_workspaceId_name_id_idx" ON "workspace_subscriptions"("workspaceId", "name", "id");

-- CreateIndex
CREATE INDEX "workspace_subscriptions_workspaceId_renewal_idx" ON "workspace_subscriptions"("workspaceId", "renewal");

-- CreateIndex
CREATE INDEX "workspace_subscriptions_toolId_idx" ON "workspace_subscriptions"("toolId");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_subscriptions_workspaceId_createdById_idempotency_key" ON "workspace_subscriptions"("workspaceId", "createdById", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "workspace_tools"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Guard values the application also validates.
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_cost_check" CHECK ("costAmount" >= 0);
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_seats_check" CHECK ("seats" >= 1);
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_anchor_check" CHECK ("anchorDay" BETWEEN 1 AND 31);
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_revision_check" CHECK ("revision" >= 1);
