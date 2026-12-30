import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import type { LiveHealthResponse } from "@/contracts/health";

export async function GET() {
  // Opt into request-time execution because Cache Components is enabled.
  await connection();

  const body: LiveHealthResponse = {
    status: "ok",
    service: "policylens",
    requestId: randomUUID(),
    timestamp: new Date().toISOString(),
  };

  return Response.json(body, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
