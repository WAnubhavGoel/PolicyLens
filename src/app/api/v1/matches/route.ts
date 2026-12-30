import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { submitMatchRequestSchema } from "@/contracts/matching";
import { consumeQuota, getClientIpHash } from "@/server/http/quota";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { isDatabaseConfigured } from "@/server/lib/config";
import { createMatchSnapshot } from "@/server/recommendation/matches";

export async function POST(request: Request) {
  await connection();

  const requestId = randomUUID();

  if (!isSameOriginRequest(request)) {
    return Response.json(
      {
        code: "FORBIDDEN_ORIGIN",
        message: "Cross-origin requests are not allowed.",
        requestId,
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!isDatabaseConfigured()) {
    return Response.json(
      {
        code: "DB_NOT_CONFIGURED",
        message: "Add DATABASE_URL to .env to run policy matching.",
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
        message: "Start a guest session or sign in before submitting.",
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
      {
        code: "INVALID_INPUT",
        message: "Invalid JSON body.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = submitMatchRequestSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: parsed.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; "),
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const dayKey = new Date().toISOString().slice(0, 10);
  const ipHash = getClientIpHash(request.headers);

  const userQuota = await consumeQuota({
    key: `match:user:${session.userId}:${dayKey}`,
    limit: session.isAnonymous ? 30 : 100,
    windowSeconds: 86_400,
  });

  if (!userQuota.allowed) {
    return Response.json(
      {
        code: "QUOTA_EXCEEDED",
        message: "Daily screening quota reached for this session.",
        requestId,
      },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  const ipQuota = await consumeQuota({
    key: `match:ip:${ipHash}:${dayKey}`,
    limit: 120,
    windowSeconds: 86_400,
  });

  if (!ipQuota.allowed) {
    return Response.json(
      {
        code: "QUOTA_EXCEEDED",
        message: "Daily screening quota reached for this network.",
        requestId,
      },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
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
      headers: { "Cache-Control": "no-store" },
    },
  );
}
