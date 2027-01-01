import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { z } from "zod";
import { policyCategorySchema } from "@/contracts/catalog";
import { getPublicCatalog } from "@/server/catalog/queries";
import { errorResponse } from "@/server/http/errors";

const querySchema = z.object({
  category: policyCategorySchema.optional(),
  journey: z.enum(["find", "existing"]).default("find"),
});

export async function GET(request: Request) {
  await connection();

  const requestId = randomUUID();
  const url = new URL(request.url);
  const rawCategory =
    url.searchParams.get("category")?.toUpperCase() ?? undefined;
  const rawJourney = url.searchParams.get("journey") ?? undefined;

  const parsed = querySchema.safeParse({
    category: rawCategory,
    journey: rawJourney,
  });

  if (!parsed.success) {
    return errorResponse({
      status: 400,
      code: "INVALID_QUERY",
      message: "Use category=HEALTH|TERM_LIFE|MOTOR and journey=find|existing.",
      requestId,
    });
  }

  const catalog = await getPublicCatalog({
    category: parsed.data.category,
    journey: parsed.data.journey,
  });

  if (!catalog) {
    return errorResponse({
      status: 503,
      code: "DB_NOT_CONFIGURED",
      message: "Add DATABASE_URL to .env to load the catalog.",
      requestId,
    });
  }

  return Response.json(
    { ...catalog, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
