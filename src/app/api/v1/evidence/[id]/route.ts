import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { getEvidenceDetail } from "@/server/catalog/evidence";
import { errorResponse } from "@/server/http/errors";
import { isDatabaseConfigured } from "@/server/lib/config";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/v1/evidence/[id]">,
) {
  await connection();

  const requestId = randomUUID();

  if (!isDatabaseConfigured()) {
    return errorResponse({
      status: 503,
      code: "DB_NOT_CONFIGURED",
      message: "Add DATABASE_URL to .env to inspect evidence.",
      requestId,
    });
  }

  const { id } = await ctx.params;
  const pageRaw = new URL(request.url).searchParams.get("page");
  let requestedPage: number | null = null;

  if (pageRaw !== null) {
    const parsedPage = Number(pageRaw);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      return errorResponse({
        status: 400,
        code: "INVALID_QUERY",
        message: "Query parameter page must be a positive integer.",
        requestId,
      });
    }
    requestedPage = parsedPage;
  }

  const evidence = await getEvidenceDetail(id, requestedPage);

  if (!evidence) {
    return errorResponse({
      status: 404,
      code: "NOT_FOUND",
      message: "Evidence not found.",
      requestId,
    });
  }

  return Response.json(
    { evidence, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
