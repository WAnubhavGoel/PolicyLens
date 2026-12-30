-- Phase 5 additive migration: persistent bookmarks (registered users only).
-- Rollback (drops bookmark table only; auth/catalog/evidence/matching stay intact):
--   DROP TABLE IF EXISTS "bookmark";

-- CreateTable
CREATE TABLE "bookmark" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "policyVariantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookmark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bookmark_ownerId_createdAt_idx" ON "bookmark"("ownerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "bookmark_ownerId_policyVersionId_policyVariantId_key" ON "bookmark"("ownerId", "policyVersionId", "policyVariantId");

-- AddForeignKey
ALTER TABLE "bookmark" ADD CONSTRAINT "bookmark_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmark" ADD CONSTRAINT "bookmark_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "policy_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookmark" ADD CONSTRAINT "bookmark_policyVariantId_fkey" FOREIGN KEY ("policyVariantId") REFERENCES "policy_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

