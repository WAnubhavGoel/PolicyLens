import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { getSessionFromHeaders } from "@/server/http/session";

export async function GET(request: Request) {
  await connection();

  const requestId = randomUUID();
  const session = await getSessionFromHeaders(request.headers);

  if (!session) {
    return Response.json(
      {
        code: "UNAUTHORIZED",
        message: "No active session.",
        requestId,
      },
      {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      },
    );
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
