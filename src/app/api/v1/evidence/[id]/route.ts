import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { getEvidenceDetail } from "@/server/catalog/evidence";
import { isDatabaseConfigured } from "@/server/lib/config";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/evidence/[id]">,
) {
  await connection();

  const requestId = randomUUID();

  if (!isDatabaseConfigured()) {
    return Response.json(
      {
        code: "DB_NOT_CONFIGURED",
        message: "Add DATABASE_URL to .env to inspect evidence.",
        requestId,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await ctx.params;
  const pageRaw = new URL(request.url).searchParams.get("page");
  const requestedPage =
    pageRaw !== null && Number.isInteger(Number(pageRaw)) && Number(pageRaw) > 0
      ? Number(pageRaw)
      : null;

  const evidence = await getEvidenceDetail(id, requestedPage);

  if (!evidence) {
    return Response.json(
      { code: "NOT_FOUND", message: "Evidence not found.", requestId },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    { evidence, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
