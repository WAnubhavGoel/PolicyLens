import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { transferActionSchema } from "@/contracts/identity";
import { errorResponse } from "@/server/http/errors";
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
      message: "Sign in required.",
      requestId,
    });
  }

  if (session.isAnonymous) {
    return errorResponse({
      status: 403,
      code: "REGISTERED_ONLY",
      message: "Sign in with Google before transferring guest data.",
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

  const parsed = transferActionSchema.safeParse(body);

  if (!parsed.success) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Provide offerId and action (accept or dismiss).",
      requestId,
    });
  }

  if (parsed.data.action === "dismiss") {
    const dismissed = await dismissGuestTransfer({
      offerId: parsed.data.offerId,
      targetUserId: session.userId,
    });

    if (!dismissed) {
      return errorResponse({
        status: 404,
        code: "NOT_FOUND",
        message: "Transfer offer not found.",
        requestId,
      });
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
    return errorResponse({
      status: 404,
      code: "NOT_FOUND",
      message: "Transfer offer not found.",
      requestId,
    });
  }

  if (result.status === "expired") {
    return errorResponse({
      status: 409,
      code: "OFFER_EXPIRED",
      message: "This guest transfer offer expired.",
      requestId,
    });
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
