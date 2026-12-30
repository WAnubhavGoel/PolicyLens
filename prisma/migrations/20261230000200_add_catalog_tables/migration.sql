-- Phase 2 additive migration: insurers, products, versions, variants, documents, and rule facts.
-- Rollback (drops catalog tables and enums only; auth tables stay intact):
--   DROP TABLE IF EXISTS "rule_fact", "policy_document", "policy_variant", "policy_version", "product", "insurer";
--   DROP TYPE IF EXISTS "RuleOperator", "RuleKind", "DocumentType", "NewBusinessStatus", "ReviewState", "PolicyCategory";

-- CreateEnum
CREATE TYPE "PolicyCategory" AS ENUM ('HEALTH', 'TERM_LIFE', 'MOTOR');

-- CreateEnum
CREATE TYPE "ReviewState" AS ENUM ('DRAFT', 'REVIEWED', 'REJECTED');

-- CreateEnum
CREATE TYPE "NewBusinessStatus" AS ENUM ('OPEN', 'CLOSED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('WORDING', 'PROSPECTUS', 'CIS', 'SERVICING_GUIDE', 'CLAIMS_GUIDE', 'GLOSSARY');

-- CreateEnum
CREATE TYPE "RuleKind" AS ENUM ('HARD_RULE', 'BENEFIT_FACT');

-- CreateEnum
CREATE TYPE "RuleOperator" AS ENUM ('MIN_AGE', 'MAX_AGE', 'MIN_COVER', 'MAX_COVER', 'MIN_TERM_YEARS', 'MAX_TERM_YEARS', 'MAX_MATURITY_AGE', 'MIN_INCOME', 'MAX_VEHICLE_AGE', 'ALLOWED_VALUES', 'BOOLEAN_FLAG');

-- CreateTable
CREATE TABLE "insurer" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "websiteUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "insurer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product" (
    "id" TEXT NOT NULL,
    "productKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "PolicyCategory" NOT NULL,
    "insurerId" TEXT NOT NULL,
    "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_version" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "uin" TEXT,
    "versionLabel" TEXT NOT NULL,
    "effectiveFrom" TIMESTAMP(3),
    "effectiveTo" TIMESTAMP(3),
    "reviewState" "ReviewState" NOT NULL DEFAULT 'DRAFT',
    "newBusinessStatus" "NewBusinessStatus" NOT NULL DEFAULT 'UNKNOWN',
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "policy_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_variant" (
    "id" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "variantKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minCoverInr" BIGINT,
    "maxCoverInr" BIGINT,
    "minTermYears" INTEGER,
    "maxTermYears" INTEGER,
    "minEntryAge" INTEGER,
    "maxEntryAge" INTEGER,
    "maxMaturityAge" INTEGER,
    "maxVehicleAgeYears" INTEGER,
    "supportedCoverTypes" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "policy_variant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_document" (
    "id" TEXT NOT NULL,
    "policyVersionId" TEXT NOT NULL,
    "docType" "DocumentType" NOT NULL,
    "filePath" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "checksumSha256" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "language" TEXT NOT NULL DEFAULT 'en',
    "permittedUsage" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "retrievedAt" TIMESTAMP(3),
    "reviewState" "ReviewState" NOT NULL DEFAULT 'DRAFT',
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "policy_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_fact" (
    "id" TEXT NOT NULL,
    "policyVariantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "kind" "RuleKind" NOT NULL,
    "operator" "RuleOperator" NOT NULL,
    "subject" TEXT NOT NULL,
    "valueNumber" BIGINT,
    "valueBoolean" BOOLEAN,
    "valueText" TEXT,
    "valueList" TEXT[],
    "unit" TEXT,
    "applicability" TEXT,
    "evidencePage" INTEGER NOT NULL,
    "evidenceSection" TEXT NOT NULL,
    "reviewState" "ReviewState" NOT NULL DEFAULT 'DRAFT',
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rule_fact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "insurer_key_key" ON "insurer"("key");

-- CreateIndex
CREATE UNIQUE INDEX "product_productKey_key" ON "product"("productKey");

-- CreateIndex
CREATE INDEX "product_category_idx" ON "product"("category");

-- CreateIndex
CREATE INDEX "policy_version_reviewState_newBusinessStatus_idx" ON "policy_version"("reviewState", "newBusinessStatus");

-- CreateIndex
CREATE UNIQUE INDEX "policy_version_productId_versionLabel_key" ON "policy_version"("productId", "versionLabel");

-- CreateIndex
CREATE UNIQUE INDEX "policy_variant_policyVersionId_variantKey_key" ON "policy_variant"("policyVersionId", "variantKey");

-- CreateIndex
CREATE INDEX "policy_document_checksumSha256_idx" ON "policy_document"("checksumSha256");

-- CreateIndex
CREATE UNIQUE INDEX "policy_document_policyVersionId_docType_revision_key" ON "policy_document"("policyVersionId", "docType", "revision");

-- CreateIndex
CREATE INDEX "rule_fact_policyVariantId_kind_reviewState_idx" ON "rule_fact"("policyVariantId", "kind", "reviewState");

-- CreateIndex
CREATE UNIQUE INDEX "rule_fact_policyVariantId_ruleKey_key" ON "rule_fact"("policyVariantId", "ruleKey");

-- AddForeignKey
ALTER TABLE "product" ADD CONSTRAINT "product_insurerId_fkey" FOREIGN KEY ("insurerId") REFERENCES "insurer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_version" ADD CONSTRAINT "policy_version_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_variant" ADD CONSTRAINT "policy_variant_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "policy_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_document" ADD CONSTRAINT "policy_document_policyVersionId_fkey" FOREIGN KEY ("policyVersionId") REFERENCES "policy_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_fact" ADD CONSTRAINT "rule_fact_policyVariantId_fkey" FOREIGN KEY ("policyVariantId") REFERENCES "policy_variant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_fact" ADD CONSTRAINT "rule_fact_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "policy_document"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

