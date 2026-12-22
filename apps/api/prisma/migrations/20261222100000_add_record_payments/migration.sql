-- CreateTable
CREATE TABLE "workspace_record_payments" (
    "id" UUID NOT NULL,
    "recordId" UUID NOT NULL,
    "actorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" DECIMAL(20,6) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "note" VARCHAR(4000) NOT NULL DEFAULT '',
    "reversesId" UUID,
    "reason" VARCHAR(160),
    "sequence" INTEGER NOT NULL,
    "action" "LedgerAction" NOT NULL DEFAULT 'PAYMENT',
    "dueOn" DATE,
    "actualAmount" DECIMAL(20,6),
    "waivedAmount" DECIMAL(20,6),
    "movedTo" DATE,
    "billBase" DECIMAL(20,6),
    "billRate" DECIMAL(7,2),
    "cycleAtEntry" "BillingCycle",
    "originalAnchor" INTEGER,
    "idempotencyKey" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_record_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_record_payments_reversesId_key" ON "workspace_record_payments"("reversesId");

-- CreateIndex
CREATE INDEX "workspace_record_payments_recordId_createdAt_id_idx" ON "workspace_record_payments"("recordId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_record_payments_recordId_actorId_idempotencyKey_key" ON "workspace_record_payments"("recordId", "actorId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_record_payments_recordId_sequence_key" ON "workspace_record_payments"("recordId", "sequence");

-- AddForeignKey
ALTER TABLE "workspace_record_payments" ADD CONSTRAINT "workspace_record_payments_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "workspace_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_record_payments" ADD CONSTRAINT "workspace_record_payments_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "workspace_record_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

