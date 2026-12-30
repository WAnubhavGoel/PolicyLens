-- Phase 6 additive migration: conversations, messages, citations, and safe run telemetry.
-- Rollback (drops chat tables and enum only; auth/catalog/evidence/matching/bookmarks stay intact):
--   DROP TABLE IF EXISTS "chat_run", "chat_citation", "chat_message", "conversation";
--   DROP TYPE IF EXISTS "MessageRole";

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT');

-- CreateTable
CREATE TABLE "conversation" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "matchSessionId" TEXT,
    "existingVariantId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conversation_exactly_one_scope_check" CHECK ((("matchSessionId" IS NOT NULL)::int + ("existingVariantId" IS NOT NULL)::int) = 1)
);

-- CreateTable
CREATE TABLE "chat_message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "clientMessageId" TEXT NOT NULL,
    "role" "MessageRole" NOT NULL,
    "text" TEXT NOT NULL,
    "action" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_citation" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "chunkId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "pdfPage" INTEGER NOT NULL,
    "section" TEXT,
    "quote" TEXT NOT NULL,
    "claimText" TEXT NOT NULL,

    CONSTRAINT "chat_citation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_run" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "elapsedMs" INTEGER NOT NULL,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversation_ownerId_createdAt_idx" ON "conversation"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "conversation_expiresAt_idx" ON "conversation"("expiresAt");

-- CreateIndex
CREATE INDEX "chat_message_conversationId_createdAt_idx" ON "chat_message"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "chat_message_conversationId_clientMessageId_key" ON "chat_message"("conversationId", "clientMessageId");

-- CreateIndex
CREATE INDEX "chat_citation_messageId_idx" ON "chat_citation"("messageId");

-- CreateIndex
CREATE INDEX "chat_run_messageId_idx" ON "chat_run"("messageId");

-- AddForeignKey
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_matchSessionId_fkey" FOREIGN KEY ("matchSessionId") REFERENCES "match_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_existingVariantId_fkey" FOREIGN KEY ("existingVariantId") REFERENCES "policy_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message" ADD CONSTRAINT "chat_message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_citation" ADD CONSTRAINT "chat_citation_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "chat_message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_citation" ADD CONSTRAINT "chat_citation_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "document_chunk"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_run" ADD CONSTRAINT "chat_run_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "chat_message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

