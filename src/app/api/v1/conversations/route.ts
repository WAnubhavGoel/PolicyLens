import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { createConversationSchema } from "@/contracts/chat";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

const GUEST_EXPIRY_MS = 24 * 60 * 60 * 1000;
const REGISTERED_EXPIRY_MS = 90 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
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
      {
        code: "UNAUTHORIZED",
        message: "Start a guest session or sign in to chat.",
        requestId,
      },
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

  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "Provide exactly one of matchId or existingVariantId.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prisma = getPrisma();

  if (parsed.data.matchId) {
    const ownedMatch = await prisma.matchSession.findFirst({
      where: {
        id: parsed.data.matchId,
        ownerId: session.userId,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!ownedMatch) {
      return Response.json(
        { code: "NOT_FOUND", message: "Match snapshot not found.", requestId },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  if (parsed.data.existingVariantId) {
    const reviewedVariant = await prisma.policyVariant.findFirst({
      where: {
        id: parsed.data.existingVariantId,
        policyVersion: { reviewState: "REVIEWED" },
      },
      select: { id: true },
    });

    if (!reviewedVariant) {
      return Response.json(
        {
          code: "NOT_FOUND",
          message: "Supported reviewed policy variant not found.",
          requestId,
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const expiresAt = new Date(
    Date.now() + (session.isAnonymous ? GUEST_EXPIRY_MS : REGISTERED_EXPIRY_MS),
  );

  const conversation = await prisma.conversation.create({
    data: {
      ownerId: session.userId,
      matchSessionId: parsed.data.matchId ?? null,
      existingVariantId: parsed.data.existingVariantId ?? null,
      expiresAt,
    },
    select: {
      id: true,
      matchSessionId: true,
      existingVariantId: true,
      expiresAt: true,
    },
  });

  return Response.json(
    {
      conversation: {
        id: conversation.id,
        matchId: conversation.matchSessionId,
        existingVariantId: conversation.existingVariantId,
        expiresAt: conversation.expiresAt.toISOString(),
      },
      requestId,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
