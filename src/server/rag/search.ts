import "server-only";
import type { RetrievalMode } from "@/contracts/chat";
import type { DocumentType } from "@/generated/prisma/client";
import { getPrisma } from "@/server/lib/db";
import { embedQueryForIndex, formatVectorForPg } from "@/server/rag/embed";

export type PermittedPolicy = {
  variantId: string;
  insurerName: string;
  insurerWebsiteUrl: string;
  productName: string;
  variantName: string;
  documents: Array<{ id: string; docType: DocumentType }>;
  documentIds: string[];
};

export type PermittedScope = {
  conversationId: string;
  matchSessionId: string | null;
  existingVariantId: string | null;
  policies: PermittedPolicy[];
};

export type RetrievedChunk = {
  chunkId: string;
  variantId: string;
  productName: string;
  documentId: string;
  pageNumber: number;
  clauseId: string | null;
  sectionPath: string | null;
  text: string;
  rrfScore: number;
  matchedBy: string[];
};

const RRF_K = 60;
const CANDIDATES_PER_POLICY = 15;
const MAX_CHUNKS_PER_POLICY = 4;

export async function resolvePermittedScope(args: {
  conversationId: string;
  ownerId: string;
  selectedVariantIds?: string[];
}): Promise<PermittedScope | null> {
  const prisma = getPrisma();

  const conversation = await prisma.conversation.findFirst({
    where: {
      id: args.conversationId,
      ownerId: args.ownerId,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      matchSessionId: true,
      existingVariantId: true,
    },
  });

  if (!conversation) {
    return null;
  }

  let variantIds: string[] = [];

  if (conversation.existingVariantId) {
    variantIds = [conversation.existingVariantId];
  } else if (conversation.matchSessionId) {
    const savedResults = await prisma.matchResult.findMany({
      where: { matchSessionId: conversation.matchSessionId },
      select: { policyVariantId: true },
    });
    const allowedSet = new Set(
      savedResults.map((item) => item.policyVariantId),
    );

    if (args.selectedVariantIds && args.selectedVariantIds.length > 0) {
      variantIds = args.selectedVariantIds.filter((id) => allowedSet.has(id));
    } else {
      variantIds = Array.from(allowedSet);
    }
  }

  if (variantIds.length === 0) {
    return {
      conversationId: conversation.id,
      matchSessionId: conversation.matchSessionId,
      existingVariantId: conversation.existingVariantId,
      policies: [],
    };
  }

  const variants = await prisma.policyVariant.findMany({
    where: { id: { in: variantIds } },
    include: {
      policyVersion: {
        include: {
          product: {
            select: {
              name: true,
              insurer: { select: { name: true, websiteUrl: true } },
            },
          },
          documents: {
            where: { reviewState: "REVIEWED" },
            select: { id: true, docType: true },
          },
        },
      },
    },
  });

  const policies: PermittedPolicy[] = variants.map((variant) => ({
    variantId: variant.id,
    insurerName: variant.policyVersion.product.insurer.name,
    insurerWebsiteUrl: variant.policyVersion.product.insurer.websiteUrl,
    productName: variant.policyVersion.product.name,
    variantName: variant.name,
    documents: variant.policyVersion.documents,
    documentIds: variant.policyVersion.documents.map((doc) => doc.id),
  }));

  return {
    conversationId: conversation.id,
    matchSessionId: conversation.matchSessionId,
    existingVariantId: conversation.existingVariantId,
    policies,
  };
}

function extractClauseIds(query: string): string[] {
  const matches = query.match(/\b\d+\.\d+(?:\.\d+)?\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}

async function resolveActiveIndex() {
  const prisma = getPrisma();
  const useGemini =
    process.env.AI_CHAT_PROVIDER === "gemini" &&
    Boolean(process.env.GEMINI_API_KEY?.trim());

  if (useGemini) {
    const geminiIndex = await prisma.indexMetadata.findFirst({
      where: { provider: "gemini" },
      orderBy: { createdAt: "desc" },
    });
    if (geminiIndex) {
      return geminiIndex;
    }
  }

  return prisma.indexMetadata.findFirst({
    orderBy: { createdAt: "asc" },
  });
}

export async function searchScopedChunks(args: {
  scope: PermittedScope;
  query: string;
  mode: RetrievalMode;
  variantIds?: string[];
  documentTypes?: DocumentType[];
}): Promise<{ chunks: RetrievedChunk[]; indexVersion: string | null }> {
  const prisma = getPrisma();
  const activeIndex = await resolveActiveIndex();

  const allowedPolicies =
    args.variantIds && args.variantIds.length > 0
      ? args.scope.policies.filter((policy) =>
          args.variantIds!.includes(policy.variantId),
        )
      : args.scope.policies;

  if (!activeIndex || allowedPolicies.length === 0) {
    return { chunks: [], indexVersion: activeIndex?.indexVersion ?? null };
  }

  const queryVector =
    args.mode === "vector" || args.mode === "rrf"
      ? formatVectorForPg(
          await embedQueryForIndex(
            args.query,
            activeIndex.provider,
            activeIndex.modelName,
          ),
        )
      : null;

  const clauseIds = extractClauseIds(args.query);
  const collected: RetrievedChunk[] = [];

  for (const policy of allowedPolicies) {
    const allowedDocIds = args.documentTypes
      ? policy.documents
          .filter((doc) => args.documentTypes!.includes(doc.docType))
          .map((doc) => doc.id)
      : policy.documentIds;

    if (allowedDocIds.length === 0) {
      continue;
    }

    const ftsPromise =
      args.mode === "fts" || args.mode === "rrf"
        ? prisma.$queryRaw<
            Array<{
              id: string;
              documentId: string;
              pageNumber: number;
              clauseId: string | null;
              sectionPath: string | null;
              text: string;
              score: number;
            }>
          >`
            SELECT
              "id",
              "documentId",
              "pageNumber",
              "clauseId",
              "sectionPath",
              "text",
              ts_rank_cd("searchVector", websearch_to_tsquery('english', ${args.query})) AS "score"
            FROM "document_chunk"
            WHERE "documentId" = ANY(${allowedDocIds})
              AND "indexVersion" = ${activeIndex.indexVersion}
              AND "isPublished" = true
              AND "searchVector" @@ websearch_to_tsquery('english', ${args.query})
            ORDER BY "score" DESC
            LIMIT ${CANDIDATES_PER_POLICY}
          `
        : Promise.resolve([]);

    const vectorPromise =
      queryVector !== null
        ? prisma.$queryRaw<
            Array<{
              id: string;
              documentId: string;
              pageNumber: number;
              clauseId: string | null;
              sectionPath: string | null;
              text: string;
              score: number;
            }>
          >`
            SELECT
              "id",
              "documentId",
              "pageNumber",
              "clauseId",
              "sectionPath",
              "text",
              (1 - ("embedding" <=> ${queryVector}::vector)) AS "score"
            FROM "document_chunk"
            WHERE "documentId" = ANY(${allowedDocIds})
              AND "indexVersion" = ${activeIndex.indexVersion}
              AND "isPublished" = true
              AND "embedding" IS NOT NULL
            ORDER BY "embedding" <=> ${queryVector}::vector ASC
            LIMIT ${CANDIDATES_PER_POLICY}
          `
        : Promise.resolve([]);

    const clausePromise =
      clauseIds.length > 0
        ? prisma.documentChunk.findMany({
            where: {
              documentId: { in: allowedDocIds },
              indexVersion: activeIndex.indexVersion,
              isPublished: true,
              clauseId: { in: clauseIds },
            },
            select: {
              id: true,
              documentId: true,
              pageNumber: true,
              clauseId: true,
              sectionPath: true,
              text: true,
            },
            take: MAX_CHUNKS_PER_POLICY,
          })
        : Promise.resolve([]);

    const [ftsRows, vectorRows, clauseRows] = await Promise.all([
      ftsPromise,
      vectorPromise,
      clausePromise,
    ]);

    const fused = new Map<string, RetrievedChunk>();

    function addCandidate(
      row: {
        id: string;
        documentId: string;
        pageNumber: number;
        clauseId: string | null;
        sectionPath: string | null;
        text: string;
      },
      rank: number,
      source: string,
    ) {
      const increment = 1 / (RRF_K + rank);
      const existing = fused.get(row.id);

      if (existing) {
        existing.rrfScore += increment;
        if (!existing.matchedBy.includes(source)) {
          existing.matchedBy.push(source);
        }
        return;
      }

      fused.set(row.id, {
        chunkId: row.id,
        variantId: policy.variantId,
        productName: policy.productName,
        documentId: row.documentId,
        pageNumber: row.pageNumber,
        clauseId: row.clauseId,
        sectionPath: row.sectionPath,
        text: row.text,
        rrfScore: increment,
        matchedBy: [source],
      });
    }

    ftsRows.forEach((row, index) => addCandidate(row, index + 1, "fts"));
    vectorRows.forEach((row, index) => addCandidate(row, index + 1, "vector"));
    clauseRows.forEach((row, index) => addCandidate(row, index + 1, "clause"));

    const topForPolicy = Array.from(fused.values())
      .sort((a, b) => b.rrfScore - a.rrfScore)
      .slice(0, MAX_CHUNKS_PER_POLICY);

    collected.push(...topForPolicy);
  }

  return {
    chunks: collected,
    indexVersion: activeIndex.indexVersion,
  };
}
