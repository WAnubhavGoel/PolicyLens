import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { submitMatchRequestSchema } from "@/contracts/matching";
import { errorResponse } from "@/server/http/errors";
import { consumeQuota, getClientIpHash } from "@/server/http/quota";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";
import { createMatchSnapshot } from "@/server/recommendation/matches";

export async function POST(request: Request) {
  await connection();

  const requestId = randomUUID();

  if (!isSameOriginRequest(request)) {
    return errorResponse({
      status: 403,
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin requests are not allowed.",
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
      message: "Start a session or sign in before submitting.",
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

  const parsed = submitMatchRequestSchema.safeParse(body);

  if (!parsed.success) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
      requestId,
    });
  }

  const dayKey = new Date().toISOString().slice(0, 10);
  const ipHash = getClientIpHash(request.headers);

  const userQuota = await consumeQuota({
    key: `match:user:${session.userId}:${dayKey}`,
    limit: session.isAnonymous ? 30 : 100,
    windowSeconds: 86_400,
  });

  if (!userQuota.allowed) {
    const retryAfter = (userQuota.expiresAt.getTime() - Date.now()) / 1000;
    return errorResponse({
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: "Daily screening quota reached for this session.",
      requestId,
      retryAfterSeconds: retryAfter,
    });
  }

  const ipQuota = await consumeQuota({
    key: `match:ip:${ipHash}:${dayKey}`,
    limit: 120,
    windowSeconds: 86_400,
  });

  if (!ipQuota.allowed) {
    const retryAfter = (ipQuota.expiresAt.getTime() - Date.now()) / 1000;
    return errorResponse({
      status: 429,
      code: "QUOTA_EXCEEDED",
      message: "Daily screening quota reached for this network.",
      requestId,
      retryAfterSeconds: retryAfter,
    });
  }

  const { snapshot, replayed } = await createMatchSnapshot({
    ownerId: session.userId,
    isAnonymous: session.isAnonymous,
    idempotencyKey: parsed.data.idempotencyKey,
    isDemo: parsed.data.isDemo,
    input: parsed.data.input,
  });

  return Response.json(
    {
      snapshot,
      replayed,
      requestId,
    },
    {
      status: replayed ? 200 : 201,
      headers: replayed
        ? { "Cache-Control": "no-store" }
        : {
            "Cache-Control": "no-store",
            Location: `/api/v1/matches/${snapshot.id}`,
          },
    },
  );
}
