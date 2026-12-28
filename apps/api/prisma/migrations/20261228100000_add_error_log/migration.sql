-- CreateTable
CREATE TABLE "error_logs" (
    "id" UUID NOT NULL,
    "number" VARCHAR(11) NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "status" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "places" TEXT[],

    CONSTRAINT "error_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "error_logs_number_idx" ON "error_logs"("number");

-- CreateIndex
CREATE INDEX "error_logs_at_idx" ON "error_logs"("at");
