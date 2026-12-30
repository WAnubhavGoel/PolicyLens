import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { z } from "zod";
import { getSessionFromHeaders } from "@/server/http/session";
import { isDatabaseConfigured } from "@/server/lib/config";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

const compareBodySchema = z.object({
  variantIds: z.array(z.string().min(1)).min(2).max(3),
});

export async function POST(
  request: Request,
  ctx: RouteContext<"/api/v1/matches/[id]/compare">,
) {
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
        message: "Start a guest session or sign in.",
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
      { code: "INVALID_INPUT", message: "Invalid JSON body.", requestId },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = compareBodySchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "Select 2 or 3 distinct variants to compare.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const uniqueIds = new Set(parsed.data.variantIds);
  if (uniqueIds.size !== parsed.data.variantIds.length) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "Duplicate variant IDs are not allowed.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await ctx.params;
  const snapshot = await getOwnedMatchSnapshot({
    matchId: id,
    ownerId: session.userId,
  });

  if (!snapshot) {
    return Response.json(
      { code: "NOT_FOUND", message: "Match snapshot not found.", requestId },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const selected = parsed.data.variantIds.map((variantId) =>
    snapshot.results.find((result) => result.policyVariantId === variantId),
  );

  if (selected.some((item) => item === undefined)) {
    return Response.json(
      {
        code: "INVALID_INPUT",
        message: "One or more variants do not belong to this match snapshot.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const items = selected.filter((item) => item !== undefined);

  return Response.json(
    {
      matchId: snapshot.id,
      category: snapshot.category,
      budgetAssessed: snapshot.budgetAssessed,
      variants: items.map((item) => ({
        policyVersionId: item.policyVersionId,
        policyVariantId: item.policyVariantId,
        productName: item.productName,
        variantName: item.variantName,
        insurerName: item.insurerName,
        uin: item.uin,
        isSynthetic: item.isSynthetic,
        status: item.status,
        rank: item.rank,
        score: item.score,
        evidenceCoverage: item.evidenceCoverage,
        matchedPreferences: item.matchedPreferences,
        missingEvidence: item.missingEvidence,
        drawbacks: item.drawbacks,
        ruleChecks: item.ruleChecks,
      })),
      requestId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
