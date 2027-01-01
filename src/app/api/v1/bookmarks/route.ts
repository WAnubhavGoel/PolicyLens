import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/server/http/errors";
import {
  getSessionFromHeaders,
  isSameOriginRequest,
} from "@/server/http/session";
import { isAuthConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

const createBookmarkSchema = z.object({
  policyVersionId: z.string().min(1),
  policyVariantId: z.string().min(1),
});

async function requireRegistered(request: Request, requestId: string) {
  if (!isAuthConfigured()) {
    return {
      error: errorResponse({
        status: 503,
        code: "AUTH_NOT_CONFIGURED",
        message: "Add DATABASE_URL and BETTER_AUTH_SECRET to .env.",
        requestId,
      }),
      session: null,
    };
  }

  const session = await getSessionFromHeaders(request.headers);

  if (!session) {
    return {
      error: errorResponse({
        status: 401,
        code: "UNAUTHORIZED",
        message: "Sign in required.",
        requestId,
      }),
      session: null,
    };
  }

  if (session.isAnonymous) {
    return {
      error: errorResponse({
        status: 403,
        code: "REGISTERED_ONLY",
        message: "Sign in with Google to save bookmarks.",
        requestId,
      }),
      session: null,
    };
  }

  return { error: null, session };
}

export async function GET(request: Request) {
  await connection();

  const requestId = randomUUID();
  const auth = await requireRegistered(request, requestId);
  if (auth.error) {
    return auth.error;
  }

  const prisma = getPrisma();
  const rows = await prisma.bookmark.findMany({
    where: { ownerId: auth.session.userId },
    orderBy: { createdAt: "desc" },
    include: {
      policyVersion: {
        include: {
          product: { include: { insurer: true } },
        },
      },
      policyVariant: { select: { name: true } },
    },
  });

  return Response.json(
    {
      bookmarks: rows.map((row) => ({
        id: row.id,
        policyVersionId: row.policyVersionId,
        policyVariantId: row.policyVariantId,
        productName: row.policyVersion.product.name,
        category: row.policyVersion.product.category,
        insurerName: row.policyVersion.product.insurer.name,
        variantName: row.policyVariant.name,
        uin: row.policyVersion.uin,
        isSynthetic: row.policyVersion.product.isSynthetic,
        createdAt: row.createdAt.toISOString(),
      })),
      requestId,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  await connection();

  const requestId = randomUUID();
  if (!isSameOriginRequest(request)) {
    return errorResponse({
      status: 403,
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin blocked.",
      requestId,
    });
  }

  const auth = await requireRegistered(request, requestId);
  if (auth.error) {
    return auth.error;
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

  const parsed = createBookmarkSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Provide policyVersionId and policyVariantId.",
      requestId,
    });
  }

  const prisma = getPrisma();
  const variant = await prisma.policyVariant.findFirst({
    where: {
      id: parsed.data.policyVariantId,
      policyVersionId: parsed.data.policyVersionId,
    },
    select: { id: true },
  });

  if (!variant) {
    return errorResponse({
      status: 404,
      code: "NOT_FOUND",
      message: "Variant not found.",
      requestId,
    });
  }

  const existing = await prisma.bookmark.findUnique({
    where: {
      ownerId_policyVersionId_policyVariantId: {
        ownerId: auth.session.userId,
        policyVersionId: parsed.data.policyVersionId,
        policyVariantId: parsed.data.policyVariantId,
      },
    },
    select: { id: true, createdAt: true },
  });

  const bookmark =
    existing ??
    (await prisma.bookmark.create({
      data: {
        ownerId: auth.session.userId,
        policyVersionId: parsed.data.policyVersionId,
        policyVariantId: parsed.data.policyVariantId,
      },
      select: { id: true, createdAt: true },
    }));

  return Response.json(
    {
      bookmark: {
        id: bookmark.id,
        policyVersionId: parsed.data.policyVersionId,
        policyVariantId: parsed.data.policyVariantId,
        createdAt: bookmark.createdAt.toISOString(),
      },
      requestId,
    },
    {
      status: existing ? 200 : 201,
      headers: existing
        ? { "Cache-Control": "no-store" }
        : {
            "Cache-Control": "no-store",
            Location: `/api/v1/bookmarks?id=${bookmark.id}`,
          },
    },
  );
}

export async function DELETE(request: Request) {
  await connection();

  const requestId = randomUUID();
  if (!isSameOriginRequest(request)) {
    return errorResponse({
      status: 403,
      code: "FORBIDDEN_ORIGIN",
      message: "Cross-origin blocked.",
      requestId,
    });
  }

  const auth = await requireRegistered(request, requestId);
  if (auth.error) {
    return auth.error;
  }

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id) {
    return errorResponse({
      status: 400,
      code: "INVALID_INPUT",
      message: "Provide bookmark id query parameter.",
      requestId,
    });
  }

  const prisma = getPrisma();
  const deleted = await prisma.bookmark.deleteMany({
    where: {
      id,
      ownerId: auth.session.userId,
    },
  });

  if (deleted.count === 0) {
    return errorResponse({
      status: 404,
      code: "NOT_FOUND",
      message: "Bookmark not found.",
      requestId,
    });
  }

  return Response.json(
    { deleted: true, requestId },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
