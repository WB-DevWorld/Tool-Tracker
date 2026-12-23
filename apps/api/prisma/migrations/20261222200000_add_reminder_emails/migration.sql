-- CreateEnum
CREATE TYPE "ReminderEmailMode" AS ENUM ('OFF', 'CUSTOM');

-- CreateTable
CREATE TABLE "reminder_email_defaults" (
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "before" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "after" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_email_defaults_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "reminder_email_settings" (
    "userId" TEXT NOT NULL,
    "workspaceId" UUID NOT NULL,
    "targetKind" "TargetKind" NOT NULL,
    "targetId" UUID NOT NULL,
    "mode" "ReminderEmailMode" NOT NULL,
    "before" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "after" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reminder_email_settings_pkey" PRIMARY KEY ("userId","targetKind","targetId")
);

-- CreateTable
CREATE TABLE "reminder_email_deliveries" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "targetKind" "TargetKind" NOT NULL,
    "targetId" UUID NOT NULL,
    "due" DATE NOT NULL,
    "offset" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reminder_email_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reminder_email_settings_workspaceId_userId_idx" ON "reminder_email_settings"("workspaceId", "userId");

-- CreateIndex
CREATE INDEX "reminder_email_settings_targetKind_targetId_idx" ON "reminder_email_settings"("targetKind", "targetId");

-- CreateIndex
CREATE INDEX "reminder_email_deliveries_workspaceId_idx" ON "reminder_email_deliveries"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_email_deliveries_userId_targetKind_targetId_due_of_key" ON "reminder_email_deliveries"("userId", "targetKind", "targetId", "due", "offset");

-- AddForeignKey
ALTER TABLE "reminder_email_settings" ADD CONSTRAINT "reminder_email_settings_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminder_email_deliveries" ADD CONSTRAINT "reminder_email_deliveries_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

