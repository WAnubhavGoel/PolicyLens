import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { errorResponse } from "@/server/http/errors";
import { getSessionFromHeaders } from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/matches/[id]">,
) {
  await connection();

  const requestId = randomUUID();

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
      message: "Sign in or start a session.",
      requestId,
    });
  }

  const { id } = await ctx.params;
  const snapshot = await getOwnedMatchSnapshot({
    matchId: id,
    ownerId: session.userId,
  });

  if (!snapshot) {
    return errorResponse({
      status: 404,
      code: "NOT_FOUND",
      message: "Match snapshot not found.",
      requestId,
    });
  }

  return Response.json(
    { snapshot, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
