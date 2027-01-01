import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/http/errors";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";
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

  if (!isSameOriginRequest(request)) {
    return errorResponse({
      status: 403,
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin requests are not allowed.",
      requestId,
    });
  }

  if (!isAuthConfigured()) {
    return errorResponse({
      status: 503,
      code: "AUTH_NOT_CONFIGURED",
      message: "Add DATABASE_URL and BETTER_AUTH_SECRET to .env.",
      requestId,
    });
  }

  const session = await getSessionFromHeaders(request.headers);

  if (!session) {
    return errorResponse({
      status: 401,
      code: "UNAUTHORIZED",
      message: "Start a session or sign in.",
      requestId,
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Invalid JSON body.",
      requestId,
    });
  }

  const parsed = compareBodySchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Select 2 or 3 distinct variants to compare.",
      requestId,
    });
  }

  const uniqueIds = new Set(parsed.data.variantIds);
  if (uniqueIds.size !== parsed.data.variantIds.length) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Duplicate variant IDs are not allowed.",
      requestId,
    });
  }

  const { id } = await ctx.params;
  const snapshot = await getOwnedMatchSnapshot({
    matchId: id,
    ownerId: session.userId,
  });

  if (!snapshot) {
    return errorResponse({
      status: 404,
      code: "NOT_FOUND",
      message: "Match snapshot not found.",
      requestId,
    });
  }

  const selected = parsed.data.variantIds.map((variantId) =>
    snapshot.results.find((result) => result.policyVariantId === variantId),
  );

  if (selected.some((item) => item === undefined)) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "One or more variants do not belong to this match snapshot.",
      requestId,
    });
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
