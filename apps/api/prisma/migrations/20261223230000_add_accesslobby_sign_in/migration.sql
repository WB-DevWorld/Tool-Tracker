-- CreateTable
CREATE TABLE "accesslobby_identities" (
    "userId" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "personId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accesslobby_identities_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "accesslobby_sessions" (
    "sessionId" TEXT NOT NULL,
    "receipt" TEXT NOT NULL,
    "receiptExpiresAt" TIMESTAMP(3) NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "refreshToken" TEXT,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accesslobby_sessions_pkey" PRIMARY KEY ("sessionId")
);

-- CreateIndex
CREATE UNIQUE INDEX "accesslobby_identities_issuer_subject_key" ON "accesslobby_identities"("issuer", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "accesslobby_identities_issuer_personId_key" ON "accesslobby_identities"("issuer", "personId");

-- AddForeignKey
ALTER TABLE "accesslobby_identities" ADD CONSTRAINT "accesslobby_identities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accesslobby_sessions" ADD CONSTRAINT "accesslobby_sessions_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

