import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { errorResponse } from "@/server/http/errors";
import { getSessionFromHeaders } from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";

export async function GET(request: Request) {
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
      message: "No active session.",
      requestId,
    });
  }

  return Response.json(
    {
      user: {
        id: session.userId,
        name: session.name,
        email: session.isAnonymous ? null : session.email,
        image: session.image,
        isAnonymous: session.isAnonymous,
      },
      requestId,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
