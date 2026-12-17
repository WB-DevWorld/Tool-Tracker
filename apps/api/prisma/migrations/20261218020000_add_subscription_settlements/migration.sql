-- CreateEnum
CREATE TYPE "AmountBasis" AS ENUM ('EXACT', 'ESTIMATE', 'VARIABLE', 'RANGE', 'UNKNOWN', 'PERCENTAGE');

-- CreateEnum
CREATE TYPE "LedgerAction" AS ENUM ('PAYMENT', 'WAIVER', 'REVERSAL');

-- AlterTable
ALTER TABLE "workspace_subscriptions" ADD COLUMN     "baseAmount" DECIMAL(20,6),
ADD COLUMN     "basis" "AmountBasis" NOT NULL DEFAULT 'EXACT',
ADD COLUMN     "departments" VARCHAR(160)[] DEFAULT ARRAY[]::VARCHAR(160)[],
ADD COLUMN     "rate" DECIMAL(7,2),
ADD COLUMN     "upperAmount" DECIMAL(20,6);

-- AlterTable
ALTER TABLE "subscription_payments" ADD COLUMN     "action" "LedgerAction" NOT NULL DEFAULT 'PAYMENT',
ADD COLUMN     "actualAmount" DECIMAL(20,6),
ADD COLUMN     "billBase" DECIMAL(20,6),
ADD COLUMN     "billRate" DECIMAL(7,2),
ADD COLUMN     "cycleAtEntry" "BillingCycle",
ADD COLUMN     "dueOn" DATE,
ADD COLUMN     "movedTo" DATE,
ADD COLUMN     "originalAnchor" INTEGER,
ADD COLUMN     "planLabel" VARCHAR(160),
ADD COLUMN     "planName" VARCHAR(160),
ADD COLUMN     "sequence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "waivedAmount" DECIMAL(20,6);


-- Existing history: reversals are marked, and every line gets its place in order.
UPDATE "subscription_payments" SET "action" = 'REVERSAL' WHERE "reversesId" IS NOT NULL;
UPDATE "subscription_payments" AS p SET "sequence" = o.n FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "subscriptionId" ORDER BY "createdAt", "id") AS n FROM "subscription_payments") AS o WHERE p."id" = o."id";
UPDATE "workspace_subscriptions" SET "departments" = ARRAY["department"] WHERE "department" IS NOT NULL;

-- Amount terms stay consistent with their basis.
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_range_check" CHECK ("basis" <> 'RANGE' OR ("upperAmount" IS NOT NULL AND "upperAmount" >= "costAmount"));
ALTER TABLE "workspace_subscriptions" ADD CONSTRAINT "workspace_subscriptions_percentage_check" CHECK ("basis" <> 'PERCENTAGE' OR ("rate" > 0 AND "rate" <= 100 AND "baseAmount" IS NOT NULL));
CREATE INDEX "subscription_payments_subscriptionId_sequence_idx" ON "subscription_payments"("subscriptionId", "sequence");

-- A waiver records no cash, and neither does the reversal of a waiver.
ALTER TABLE "subscription_payments" DROP CONSTRAINT "subscription_payments_amount_check";
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_amount_check" CHECK ("amount" > 0 OR ("amount" = 0 AND "action" IN ('WAIVER', 'REVERSAL')));
