-- Phase 4 additive migration: WAITING_PERIOD_MONTHS enum value, match_session, and match_result.
-- Rollback (drops matching tables and enum; keeps catalog/evidence/auth intact):
--   DROP TABLE IF EXISTS "match_result", "match_session";
--   DROP TYPE IF EXISTS "MatchStatus";

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('PASS', 'FAIL', 'NEEDS_VERIFICATION');

-- AlterEnum
ALTER TYPE "RuleOperator" ADD VALUE IF NOT EXISTS 'WAITING_PERIOD_MONTHS';

-- CreateTable
CREATE TABLE "match_session" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "category" "PolicyCategory" NOT NULL,
    "inputsJson" JSONB NOT NULL,
    "catalogVersion" TEXT NOT NULL,
    "weightsVersion" TEXT NOT NULL,
    "budgetAssessed" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_result" (
    "id" TEXT NOT NULL,
    "matchSessionId" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "policyVariantId" TEXT NOT NULL,
    "status" "MatchStatus" NOT NULL,
    "rank" INTEGER,
    "score" DOUBLE PRECISION,
    "evidenceCoverage" DOUBLE PRECISION NOT NULL,
    "componentScoresJson" JSONB NOT NULL,
    "ruleChecksJson" JSONB NOT NULL,
    "matchedPreferences" TEXT[],
    "missingEvidence" TEXT[],
    "drawbacks" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_result_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_session_ownerId_createdAt_idx" ON "match_session"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "match_session_expiresAt_idx" ON "match_session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "match_session_ownerId_idempotencyKey_key" ON "match_session"("ownerId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "match_result_matchSessionId_status_rank_idx" ON "match_result"("matchSessionId", "status", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "match_result_matchSessionId_policyVariantId_key" ON "match_result"("matchSessionId", "policyVariantId");

-- AddForeignKey
ALTER TABLE "match_session" ADD CONSTRAINT "match_session_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_result" ADD CONSTRAINT "match_result_matchSessionId_fkey" FOREIGN KEY ("matchSessionId") REFERENCES "match_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_result" ADD CONSTRAINT "match_result_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "policy_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_result" ADD CONSTRAINT "match_result_policyVariantId_fkey" FOREIGN KEY ("policyVariantId") REFERENCES "policy_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

