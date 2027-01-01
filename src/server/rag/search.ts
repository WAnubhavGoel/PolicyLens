import "server-only";
import type { ChatHistoryItem, RetrievalMode } from "@/contracts/chat";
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
    const passingResults = await prisma.matchResult.findMany({
      where: {
        matchSessionId: conversation.matchSessionId,
        status: "PASS",
        rank: { not: null },
      },
      orderBy: { rank: "asc" },
      select: { policyVariantId: true },
    });
    const savedResults =
      passingResults.length > 0
        ? passingResults
        : await prisma.matchResult.findMany({
            where: { matchSessionId: conversation.matchSessionId },
            orderBy: [{ status: "asc" }, { rank: "asc" }],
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

  const byVariant = new Map(variants.map((variant) => [variant.id, variant]));
  const policies: PermittedPolicy[] = variantIds.flatMap((id) => {
    const variant = byVariant.get(id);
    if (!variant) return [];
    return [
      {
        variantId: variant.id,
        insurerName: variant.policyVersion.product.insurer.name,
        insurerWebsiteUrl: variant.policyVersion.product.insurer.websiteUrl,
        productName: variant.policyVersion.product.name,
        variantName: variant.name,
        documents: variant.policyVersion.documents,
        documentIds: variant.policyVersion.documents.map((doc) => doc.id),
      },
    ];
  });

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
  maxChunksPerPolicy?: number;
}): Promise<{ chunks: RetrievedChunk[]; indexVersion: string | null }> {
  const prisma = getPrisma();
  const activeIndex = await resolveActiveIndex();
  const maxChunks = args.maxChunksPerPolicy ?? MAX_CHUNKS_PER_POLICY;

  const requestedVariantIds = args.variantIds;
  const allowedPolicies =
    requestedVariantIds && requestedVariantIds.length > 0
      ? args.scope.policies.filter((policy) =>
          requestedVariantIds.includes(policy.variantId),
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

  const requestedDocTypes = args.documentTypes;

  for (const policy of allowedPolicies) {
    const allowedDocIds = requestedDocTypes
      ? policy.documents
          .filter((doc) => requestedDocTypes.includes(doc.docType))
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
      .slice(0, maxChunks);

    collected.push(...topForPolicy);
  }

  return {
    chunks: collected,
    indexVersion: activeIndex.indexVersion,
  };
}

export async function loadLatestConversation(args: {
  ownerId: string;
  matchSessionId?: string;
  existingVariantId?: string;
}): Promise<{ conversationId: string | null; messages: ChatHistoryItem[] }> {
  const prisma = getPrisma();

  const conversation = await prisma.conversation.findFirst({
    where: {
      ownerId: args.ownerId,
      expiresAt: { gt: new Date() },
      ...(args.matchSessionId
        ? { matchSessionId: args.matchSessionId }
        : { existingVariantId: args.existingVariantId }),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      messages: {
        orderBy: { createdAt: "asc" },
        take: 40,
        include: {
          citations: true,
          runs: { select: { route: true }, take: 1 },
        },
      },
    },
  });

  if (!conversation) {
    return { conversationId: null, messages: [] };
  }

  return {
    conversationId: conversation.id,
    messages: conversation.messages.map((msg) => ({
      id: msg.id,
      role: msg.role,
      text: msg.text,
      specialists: msg.runs[0]?.route
        ? msg.runs[0].route.split("+").filter((name) => name.length > 0)
        : [],
      action: msg.action,
      citations: msg.citations,
    })),
  };
}
