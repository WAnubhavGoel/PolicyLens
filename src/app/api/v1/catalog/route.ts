import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { z } from "zod";
import { policyCategorySchema } from "@/contracts/catalog";
import { getPublicCatalog } from "@/server/catalog/queries";

const querySchema = z.object({
  category: policyCategorySchema.optional(),
  journey: z.enum(["find", "existing"]).default("find"),
});

export async function GET(request: Request) {
  await connection();

  const requestId = randomUUID();
  const url = new URL(request.url);
  const rawCategory = url.searchParams.get("category") ?? undefined;
  const rawJourney = url.searchParams.get("journey") ?? undefined;

  const parsed = querySchema.safeParse({
    category: rawCategory,
    journey: rawJourney,
  });

  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_QUERY",
        message:
          "Use category=HEALTH|TERM_LIFE|MOTOR and journey=find|existing.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const catalog = await getPublicCatalog({
    category: parsed.data.category,
    journey: parsed.data.journey,
  });

  if (!catalog) {
    return Response.json(
      {
        code: "DB_NOT_CONFIGURED",
        message: "Add DATABASE_URL to .env to load the catalog.",
        requestId,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    { ...catalog, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
