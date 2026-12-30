-- Phase 3 additive migration: index metadata, document pages, chunks (vector(768) + tsvector GIN), and ingestion checkpoints.
-- Rollback (drops evidence tables/enums only; catalog and auth tables stay intact):
--   DROP TABLE IF EXISTS "ingestion_run", "document_chunk", "document_page", "index_metadata";
--   DROP TYPE IF EXISTS "IngestionStatus", "PageExtractionStatus";

-- CreateEnum
CREATE TYPE "PageExtractionStatus" AS ENUM ('OK', 'BLANK', 'QUARANTINED');

-- CreateEnum
CREATE TYPE "IngestionStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "index_metadata" (
    "indexVersion" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL,
    "chunkerVersion" TEXT NOT NULL,
    "documentFormat" TEXT NOT NULL,
    "queryFormat" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "index_metadata_pkey" PRIMARY KEY ("indexVersion")
);

-- CreateTable
CREATE TABLE "document_page" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "printedLabel" TEXT,
    "rawText" TEXT NOT NULL,
    "extractionStatus" "PageExtractionStatus" NOT NULL DEFAULT 'OK',
    "qualityNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_page_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_chunk" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentPageId" TEXT NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "continuedToPage" INTEGER,
    "ordinal" INTEGER NOT NULL,
    "sectionPath" TEXT,
    "clauseId" TEXT,
    "text" TEXT NOT NULL,
    "tokenEstimate" INTEGER NOT NULL,
    "indexVersion" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "embedding" vector(768),
    "searchVector" tsvector,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_chunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ingestion_run" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "indexVersion" TEXT NOT NULL,
    "status" "IngestionStatus" NOT NULL DEFAULT 'RUNNING',
    "lastCompletedPage" INTEGER NOT NULL DEFAULT 0,
    "totalPages" INTEGER NOT NULL DEFAULT 0,
    "chunksWritten" INTEGER NOT NULL DEFAULT 0,
    "quarantinedPages" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ingestion_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_page_documentId_pageNumber_key" ON "document_page"("documentId", "pageNumber");

-- CreateIndex
CREATE INDEX "document_chunk_documentId_indexVersion_isPublished_idx" ON "document_chunk"("documentId", "indexVersion", "isPublished");

-- CreateIndex
CREATE INDEX "document_chunk_clauseId_idx" ON "document_chunk"("clauseId");

-- GIN index for PostgreSQL full-text search on chunk text.
CREATE INDEX "document_chunk_searchVector_gin_idx" ON "document_chunk" USING GIN ("searchVector");

-- CreateIndex
CREATE UNIQUE INDEX "document_chunk_documentId_pageNumber_ordinal_indexVersion_key" ON "document_chunk"("documentId", "pageNumber", "ordinal", "indexVersion");

-- CreateIndex
CREATE UNIQUE INDEX "ingestion_run_documentId_indexVersion_key" ON "ingestion_run"("documentId", "indexVersion");

-- AddForeignKey
ALTER TABLE "document_page" ADD CONSTRAINT "document_page_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "policy_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunk" ADD CONSTRAINT "document_chunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "policy_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunk" ADD CONSTRAINT "document_chunk_documentPageId_fkey" FOREIGN KEY ("documentPageId") REFERENCES "document_page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_chunk" ADD CONSTRAINT "document_chunk_indexVersion_fkey" FOREIGN KEY ("indexVersion") REFERENCES "index_metadata"("indexVersion") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingestion_run" ADD CONSTRAINT "ingestion_run_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "policy_document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingestion_run" ADD CONSTRAINT "ingestion_run_indexVersion_fkey" FOREIGN KEY ("indexVersion") REFERENCES "index_metadata"("indexVersion") ON DELETE RESTRICT ON UPDATE CASCADE;

