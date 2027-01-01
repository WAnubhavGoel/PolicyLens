import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { createConversationSchema } from "@/contracts/chat";
import { errorResponse } from "@/server/http/errors";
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
    return errorResponse({
      status: 403,
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin blocked.",
      requestId,
    });
  }

  if (!isAuthConfigured()) {
    return errorResponse({
      status: 503,
      code: "AUTH_NOT_CONFIGURED",
      message: "Add DATABASE_URL and BETTER_AUTH_SECRET to .env.",
      requestId,
    });
  }

  const session = await getSessionFromHeaders(request.headers);

  if (!session) {
    return errorResponse({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Start a session or sign in to chat.",
      requestId,
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Invalid JSON body.",
      requestId,
    });
  }

  const parsed = createConversationSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Provide exactly one of matchId or existingVariantId.",
      requestId,
    });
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
      return errorResponse({
        status: 404,
        code: "NOT_FOUND",
        message: "Match snapshot not found.",
        requestId,
      });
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
      return errorResponse({
        status: 404,
        code: "NOT_FOUND",
        message: "Supported reviewed policy variant not found.",
        requestId,
      });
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
    {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
        Location: `/api/v1/conversations/${conversation.id}/messages`,
      },
    },
  );
}
