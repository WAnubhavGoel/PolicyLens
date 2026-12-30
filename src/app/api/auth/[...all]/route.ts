import { randomUUID } from "node:crypto";
import { toNextJsHandler } from "better-auth/next-js";
import { connection } from "next/server";
import { getAuth } from "@/server/lib/auth";
import { isAuthConfigured } from "@/server/lib/config";

function notConfiguredResponse() {
  return Response.json(
    {
      code: "AUTH_NOT_CONFIGURED",
      message:
        "Add DATABASE_URL and BETTER_AUTH_SECRET (32+ chars) to .env to enable auth.",
      requestId: randomUUID(),
    },
    {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

export async function GET(request: Request) {
  await connection();

  if (!isAuthConfigured()) {
    return notConfiguredResponse();
  }

  const handler = toNextJsHandler(getAuth());
  return handler.GET(request);
}

export async function POST(request: Request) {
  await connection();

  if (!isAuthConfigured()) {
    return notConfiguredResponse();
  }

  const handler = toNextJsHandler(getAuth());
  return handler.POST(request);
}
