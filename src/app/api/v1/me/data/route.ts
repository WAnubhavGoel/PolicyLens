import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { deleteMyDataSchema } from "@/contracts/identity";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { formatAuthCookieHeader } from "@/server/identity/transfer";
import { getAuth } from "@/server/lib/auth";
import { isAuthConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

export async function DELETE(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "Send JSON containing confirm: DELETE.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = deleteMyDataSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "Explicit confirmation (confirm: DELETE) is required.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prisma = getPrisma();
  const auth = getAuth();
  const ctx = await auth.$context;

  // Cascades sessions, accounts, and guest transfer offers for this user.
  await prisma.user.delete({
    where: { id: session.userId },
  });

  const { name, attributes } = ctx.authCookies.sessionToken;
  const clearCookie = formatAuthCookieHeader(name, "", attributes, 0);

  return Response.json(
    {
      deleted: true,
      requestId,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": clearCookie,
      },
    },
  );
}
