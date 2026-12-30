import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import type { ReadyHealthResponse } from "@/contracts/health";
import { isDatabaseConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

export async function GET() {
  // Must run outside try/catch so Cache Components prerender bail-out is not caught.
  await connection();

  const requestId = randomUUID();
  const timestamp = new Date().toISOString();

  if (!isDatabaseConfigured()) {
    const body: ReadyHealthResponse = {
      status: "not_ready",
      database: "not_configured",
      pgvector: "unknown",
      code: "DB_NOT_CONFIGURED",
      message: "Add DATABASE_URL to .env to connect to Neon PostgreSQL.",
      requestId,
      timestamp,
    };

    return Response.json(body, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1`;

    const extensionRows = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'
    `;

    if (extensionRows.length === 0) {
      const body: ReadyHealthResponse = {
        status: "not_ready",
        database: "ok",
        pgvector: "missing",
        code: "PGVECTOR_MISSING",
        message: "Run Prisma migrations to enable the pgvector extension.",
        requestId,
        timestamp,
      };

      return Response.json(body, {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const body: ReadyHealthResponse = {
      status: "ready",
      database: "ok",
      pgvector: "ok",
      requestId,
      timestamp,
    };

    return Response.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    const body: ReadyHealthResponse = {
      status: "not_ready",
      database: "unavailable",
      pgvector: "unknown",
      code: "DB_UNAVAILABLE",
      message: "Database connection failed. Check Neon availability and .env.",
      requestId,
      timestamp,
    };

    return Response.json(body, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
