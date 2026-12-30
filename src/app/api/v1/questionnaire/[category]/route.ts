import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { policyCategorySchema } from "@/contracts/catalog";
import { QUESTIONNAIRE_DEFINITIONS } from "@/contracts/matching";

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/v1/questionnaire/[category]">,
) {
  await connection();

  const requestId = randomUUID();
  const { category } = await ctx.params;
  const parsed = policyCategorySchema.safeParse(category.toUpperCase());

  if (!parsed.success) {
    return Response.json(
      {
        code: "INVALID_CATEGORY",
        message: "Use HEALTH, TERM_LIFE, or MOTOR.",
        requestId,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    {
      ...QUESTIONNAIRE_DEFINITIONS[parsed.data],
      requestId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
