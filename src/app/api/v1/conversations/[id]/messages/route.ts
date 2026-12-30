import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { sendMessageSchema } from "@/contracts/chat";
import { consumeQuota, getClientIpHash } from "@/server/http/quota";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";
import { runSupervisor } from "@/server/agents/supervisor";
import { resolvePermittedScope } from "@/server/rag/search";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/conversations/[id]/messages">,
) {
  await connection();

  const requestId = randomUUID();

  if (!isAuthConfigured()) {
    return Response.json(
      {
        code: "AUTH_NOT_CONFIGURED",
        message: "Add DATABASE_URL and BETTER_AUTH_SECRET to .env.",
        requestId,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return Response.json(
      { code: "UNAUTHORIZED", message: "Sign in required.", requestId },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await ctx.params;
  const prisma = getPrisma();

  const ownedConversation = await prisma.conversation.findFirst({
    where: {
      id,
      ownerId: session.userId,
      expiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!ownedConversation) {
    return Response.json(
      { code: "NOT_FOUND", message: "Conversation not found.", requestId },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limitRaw = Number(new URL(request.url).searchParams.get("limit") ?? 30);
  const limit = Number.isInteger(limitRaw)
    ? Math.min(Math.max(limitRaw, 1), 100)
    : 30;

  const messages = await prisma.chatMessage.findMany({
    where: { conversationId: id },
    orderBy: { createdAt: "asc" },
    take: limit,
    include: { citations: true },
  });

  return Response.json(
    {
      messages: messages.map((msg) => ({
        id: msg.id,
        clientMessageId: msg.clientMessageId,
        role: msg.role,
        text: msg.text,
        action: msg.action,
        createdAt: msg.createdAt.toISOString(),
        citations: msg.citations,
      })),
      requestId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/v1/conversations/[id]/messages">,
) {
  await connection();

  const requestId = randomUUID();

  if (!isSameOriginRequest(request)) {
    return Response.json(
      { code: "FORBIDDEN_ORIGIN", message: "Cross-origin blocked.", requestId },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isAuthConfigured()) {
    return Response.json(
      {
        code: "AUTH_NOT_CONFIGURED",
        message: "Add DATABASE_URL and BETTER_AUTH_SECRET to .env.",
        requestId,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const session = await getSessionFromHeaders(request.headers);
  if (!session) {
    return Response.json(
      { code: "UNAUTHORIZED", message: "Sign in required.", requestId },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { code: "INVALID_INPUT", message: "Invalid JSON body.", requestId },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = sendMessageSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: parsed.error.issues.map((i) => i.message).join("; "),
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await ctx.params;
  const scope = await resolvePermittedScope({
    conversationId: id,
    ownerId: session.userId,
    selectedVariantIds: parsed.data.selectedVariantIds,
  });

  if (!scope) {
    return Response.json(
      { code: "NOT_FOUND", message: "Conversation not found.", requestId },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prisma = getPrisma();
  const existingAssistant = await prisma.chatMessage.findUnique({
    where: {
      conversationId_clientMessageId: {
        conversationId: id,
        clientMessageId: `assistant:${parsed.data.clientMessageId}`,
      },
    },
    include: { citations: true },
  });

  if (existingAssistant) {
    return Response.json(
      {
        action: existingAssistant.action,
        text: existingAssistant.text,
        claims: existingAssistant.citations.map((c) => ({
          text: c.claimText,
          evidenceIds: [c.chunkId],
        })),
        citations: existingAssistant.citations,
        replayed: true,
        requestId,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const dayKey = new Date().toISOString().slice(0, 10);
  const ipHash = getClientIpHash(request.headers);

  const userQuota = await consumeQuota({
    key: `chat:user:${session.userId}:${dayKey}`,
    limit: session.isAnonymous ? 40 : 150,
    windowSeconds: 86_400,
  });

  if (!userQuota.allowed) {
    return Response.json(
      {
        code: "QUOTA_EXCEEDED",
        message: "Daily chat quota reached for this session.",
        requestId,
      },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ipQuota = await consumeQuota({
    key: `chat:ip:${ipHash}:${dayKey}`,
    limit: 200,
    windowSeconds: 86_400,
  });

  if (!ipQuota.allowed) {
    return Response.json(
      {
        code: "QUOTA_EXCEEDED",
        message: "Daily chat quota reached for this network.",
        requestId,
      },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const startedAt = Date.now();
  const answer = await runSupervisor({
    ownerId: session.userId,
    scope,
    query: parsed.data.text,
    preferredCompareIds: parsed.data.selectedVariantIds,
  });
  const elapsedMs = Date.now() - startedAt;

  // Store messages, verified citations, and safe telemetry in one transaction (never across AI call).
  const savedAssistant = await prisma.$transaction(async (tx) => {
    await tx.chatMessage.upsert({
      where: {
        conversationId_clientMessageId: {
          conversationId: id,
          clientMessageId: parsed.data.clientMessageId,
        },
      },
      create: {
        conversationId: id,
        clientMessageId: parsed.data.clientMessageId,
        role: "USER",
        text: parsed.data.text,
      },
      update: {},
    });

    return tx.chatMessage.create({
      data: {
        conversationId: id,
        clientMessageId: `assistant:${parsed.data.clientMessageId}`,
        role: "ASSISTANT",
        text: answer.text,
        action: answer.action,
        citations: {
          create: answer.claims.map((claim) => ({
            chunkId: claim.chunkId,
            variantId: claim.variantId,
            documentId: claim.documentId,
            pdfPage: claim.pdfPage,
            section: claim.section,
            quote: claim.quote,
            claimText: claim.claimText,
          })),
        },
        runs: {
          create: {
            route:
              answer.specialists.length > 0
                ? answer.specialists.join("+")
                : answer.specialist,
            mode: parsed.data.retrievalMode,
            provider: answer.provider,
            modelName: answer.modelName,
            elapsedMs,
            errorCode: answer.errorCode,
          },
        },
      },
      include: { citations: true },
    });
  });

  return Response.json(
    {
      action: savedAssistant.action,
      specialist: answer.specialist,
      specialists: answer.specialists,
      trace: answer.trace,
      text: savedAssistant.text,
      claims: savedAssistant.citations.map((c) => ({
        text: c.claimText,
        evidenceIds: [c.chunkId],
      })),
      citations: savedAssistant.citations,
      retrievalMode: parsed.data.retrievalMode,
      indexVersion: answer.indexVersion,
      retrievedCount: answer.retrievedCount,
      replayed: false,
      requestId,
    },
    {
      status: answer.errorCode === "PROVIDER_ERROR" ? 503 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
