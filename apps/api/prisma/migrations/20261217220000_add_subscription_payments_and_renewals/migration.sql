-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(20,6) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "note" VARCHAR(4000) NOT NULL DEFAULT '',
    "reversesId" UUID,
    "reason" VARCHAR(160),
    "idempotencyKey" UUID,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_renewals" (
    "id" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "due" DATE NOT NULL,
    "nextDue" DATE NOT NULL,
    "expectedAmount" DECIMAL(20,6) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "paymentId" UUID,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_renewals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_reversesId_key" ON "subscription_payments"("reversesId");

-- CreateIndex
CREATE INDEX "subscription_payments_subscriptionId_createdAt_id_idx" ON "subscription_payments"("subscriptionId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_subscriptionId_actorId_idempotencyKey_key" ON "subscription_payments"("subscriptionId", "actorId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_renewals_paymentId_key" ON "subscription_renewals"("paymentId");

-- CreateIndex
CREATE INDEX "subscription_renewals_subscriptionId_createdAt_id_idx" ON "subscription_renewals"("subscriptionId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_renewals_subscriptionId_due_key" ON "subscription_renewals"("subscriptionId", "due");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_renewals_subscriptionId_actorId_idempotencyKey_key" ON "subscription_renewals"("subscriptionId", "actorId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "workspace_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "subscription_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_renewals" ADD CONSTRAINT "subscription_renewals_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "workspace_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_renewals" ADD CONSTRAINT "subscription_renewals_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "subscription_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Guard values the application also validates.
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_amount_check" CHECK ("amount" > 0);
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_reversal_check" CHECK (("reversesId" IS NULL) = ("reason" IS NULL));
ALTER TABLE "subscription_renewals" ADD CONSTRAINT "subscription_renewals_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "subscription_renewals" ADD CONSTRAINT "subscription_renewals_order_check" CHECK ("nextDue" > "due");
