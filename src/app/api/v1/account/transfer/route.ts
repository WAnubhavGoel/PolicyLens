import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { transferActionSchema } from "@/contracts/identity";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import {
  acceptGuestTransfer,
  dismissGuestTransfer,
} from "@/server/identity/transfer";
import { isAuthConfigured } from "@/server/lib/config";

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
        message: "Sign in required.",
        requestId,
      },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (session.isAnonymous) {
    return Response.json(
      {
        code: "REGISTERED_ONLY",
        message: "Sign in with Google before transferring guest data.",
        requestId,
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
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

  const parsed = transferActionSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "Provide offerId and action (accept or dismiss).",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (parsed.data.action === "dismiss") {
    const dismissed = await dismissGuestTransfer({
      offerId: parsed.data.offerId,
      targetUserId: session.userId,
    });

    if (!dismissed) {
      return Response.json(
        {
          code: "NOT_FOUND",
          message: "Transfer offer not found.",
          requestId,
        },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    return Response.json(
      { status: "dismissed", requestId },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await acceptGuestTransfer({
    offerId: parsed.data.offerId,
    targetUserId: session.userId,
    currentSessionToken: session.sessionToken,
  });

  if (result.status === "not_found") {
    return Response.json(
      {
        code: "NOT_FOUND",
        message: "Transfer offer not found.",
        requestId,
      },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (result.status === "expired") {
    return Response.json(
      {
        code: "OFFER_EXPIRED",
        message: "This guest transfer offer expired.",
        requestId,
      },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (result.status === "already_transferred") {
    return Response.json(
      { status: "already_transferred", requestId },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    { status: "transferred", requestId },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": result.setCookieHeader,
      },
    },
  );
}
