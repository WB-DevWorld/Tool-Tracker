-- AlterTable
ALTER TABLE "workspace_subscriptions" ADD COLUMN     "autoRenew" BOOLEAN,
ADD COLUMN     "cancelBy" DATE,
ADD COLUMN     "trialEnds" DATE;

-- AlterTable
ALTER TABLE "workspace_records" ADD COLUMN     "dueOn" DATE,
ADD COLUMN     "dueRevision" INTEGER;

-- CreateIndex
CREATE INDEX "workspace_subscriptions_renewal_idx" ON "workspace_subscriptions"("renewal");

-- CreateIndex
CREATE INDEX "workspace_subscriptions_cancelBy_idx" ON "workspace_subscriptions"("cancelBy");

-- CreateIndex
CREATE INDEX "workspace_subscriptions_trialEnds_idx" ON "workspace_subscriptions"("trialEnds");

-- CreateIndex
CREATE INDEX "workspace_records_dueOn_idx" ON "workspace_records"("dueOn");
