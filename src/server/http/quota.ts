import "server-only";
import { createHash } from "node:crypto";
import { getPrisma } from "@/server/lib/db";

export type QuotaResult = {
  allowed: boolean;
  count: number;
  limit: number;
  expiresAt: Date;
};

export function getClientIpHash(requestHeaders: Headers): string {
  const forwarded = requestHeaders.get("x-forwarded-for");
  const realIp = requestHeaders.get("x-real-ip");
  const rawIp = forwarded?.split(",")[0]?.trim() || realIp?.trim() || "unknown";

  return createHash("sha256").update(rawIp).digest("hex").slice(0, 24);
}

export async function consumeQuota(input: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<QuotaResult> {
  const prisma = getPrisma();
  const nextExpiresAt = new Date(Date.now() + input.windowSeconds * 1000);

  // Single atomic upsert avoids race conditions across concurrent serverless requests.
  const rows = await prisma.$queryRaw<
    Array<{ count: number; expiresAt: Date }>
  >`
    INSERT INTO "quota_counter" ("key", "count", "expiresAt", "createdAt", "updatedAt")
    VALUES (${input.key}, 1, ${nextExpiresAt}, NOW(), NOW())
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "quota_counter"."expiresAt" <= NOW() THEN 1
        ELSE "quota_counter"."count" + 1
      END,
      "expiresAt" = CASE
        WHEN "quota_counter"."expiresAt" <= NOW() THEN ${nextExpiresAt}
        ELSE "quota_counter"."expiresAt"
      END,
      "updatedAt" = NOW()
    WHERE "quota_counter"."expiresAt" <= NOW() OR "quota_counter"."count" < ${input.limit}
    RETURNING "count", "expiresAt"
  `;

  if (rows.length === 0) {
    const existing = await prisma.quotaCounter.findUnique({
      where: { key: input.key },
      select: { count: true, expiresAt: true },
    });

    return {
      allowed: false,
      count: existing?.count ?? input.limit,
      limit: input.limit,
      expiresAt: existing?.expiresAt ?? nextExpiresAt,
    };
  }

  return {
    allowed: true,
    count: rows[0].count,
    limit: input.limit,
    expiresAt: rows[0].expiresAt,
  };
}
