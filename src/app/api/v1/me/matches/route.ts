import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { getSessionFromHeaders } from "@/server/http/session";
import { isDatabaseConfigured } from "@/server/lib/config";
import { listOwnedMatches } from "@/server/recommendation/matches";

export async function GET(request: Request) {
  await connection();

  const requestId = randomUUID();

  if (!isDatabaseConfigured()) {
    return Response.json(
      {
        code: "DB_NOT_CONFIGURED",
        message: "Add DATABASE_URL to .env.",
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
        message: "Sign in or start a guest session.",
        requestId,
      },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const matches = await listOwnedMatches(session.userId);

  return Response.json(
    { matches, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
