import { randomUUID, timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { runGuestAndQuotaCleanup } from "@/server/identity/cleanup";
import { getCleanupSecret, isDatabaseConfigured } from "@/server/lib/config";

function secretsMatch(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export async function POST(request: Request) {
  await connection();

  const requestId = randomUUID();
  const expectedSecret = getCleanupSecret();

  if (!expectedSecret || !isDatabaseConfigured()) {
    return Response.json(
      {
        code: "CLEANUP_NOT_CONFIGURED",
        message: "Set CLEANUP_SECRET and DATABASE_URL in .env to run cleanup.",
        requestId,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const providedSecret = request.headers.get("x-cleanup-secret") ?? "";

  if (!secretsMatch(providedSecret, expectedSecret)) {
    return Response.json(
      {
        code: "UNAUTHORIZED",
        message: "Invalid cleanup secret.",
        requestId,
      },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const counts = await runGuestAndQuotaCleanup(100);

  return Response.json(
    {
      status: "ok",
      counts,
      requestId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
