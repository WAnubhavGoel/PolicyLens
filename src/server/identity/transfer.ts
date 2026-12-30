import "server-only";
import { makeSignature } from "better-auth/crypto";
import { getAuth } from "@/server/lib/auth";
import { getPrisma } from "@/server/lib/db";

export type PendingTransferOffer = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
};

export async function getPendingTransferOffers(
  targetUserId: string,
): Promise<PendingTransferOffer[]> {
  const prisma = getPrisma();
  const now = new Date();

  return prisma.guestTransferOffer.findMany({
    where: {
      targetUserId,
      completedAt: null,
      anonymousUserId: { not: null },
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
    },
  });
}

export function formatAuthCookieHeader(
  name: string,
  encodedValue: string,
  attributes: {
    httpOnly?: boolean;
    secure?: boolean;
    path?: string;
    domain?: string;
    sameSite?: string;
  },
  maxAge: number,
): string {
  const parts = [`${name}=${encodedValue}`, `Max-Age=${Math.floor(maxAge)}`];

  if (attributes.domain) {
    parts.push(`Domain=${attributes.domain}`);
  }

  parts.push(`Path=${attributes.path ?? "/"}`);

  if (attributes.httpOnly !== false) {
    parts.push("HttpOnly");
  }

  if (attributes.secure) {
    parts.push("Secure");
  }

  if (attributes.sameSite) {
    const normalized =
      attributes.sameSite.charAt(0).toUpperCase() +
      attributes.sameSite.slice(1).toLowerCase();
    parts.push(`SameSite=${normalized}`);
  }

  return parts.join("; ");
}

export async function buildRotatedSessionCookieHeader(
  userId: string,
  oldSessionToken: string,
): Promise<string> {
  const auth = getAuth();
  const ctx = await auth.$context;

  const newSession = await ctx.internalAdapter.createSession(userId);
  await ctx.internalAdapter.deleteSession(oldSessionToken);

  const signature = await makeSignature(newSession.token, ctx.secret);
  const encodedValue = encodeURIComponent(`${newSession.token}.${signature}`);
  const sessionCookie = ctx.authCookies.sessionToken;

  return formatAuthCookieHeader(
    sessionCookie.name,
    encodedValue,
    sessionCookie.attributes,
    ctx.sessionConfig.expiresIn,
  );
}

export async function acceptGuestTransfer(input: {
  offerId: string;
  targetUserId: string;
  currentSessionToken: string;
}): Promise<
  | { status: "transferred"; setCookieHeader: string }
  | { status: "already_transferred" }
  | { status: "not_found" }
  | { status: "expired" }
> {
  const prisma = getPrisma();

  const offer = await prisma.guestTransferOffer.findUnique({
    where: { id: input.offerId },
  });

  if (!offer || offer.targetUserId !== input.targetUserId) {
    return { status: "not_found" };
  }

  if (offer.completedAt) {
    return { status: "already_transferred" };
  }

  if (offer.expiresAt <= new Date()) {
    return { status: "expired" };
  }

  const anonymousUserId = offer.anonymousUserId;

  if (!anonymousUserId || anonymousUserId === input.targetUserId) {
    return { status: "not_found" };
  }

  const txResult = await prisma.$transaction(
    async (
      tx,
    ): Promise<"transferred" | "already_transferred" | "not_found"> => {
      const currentOffer = await tx.guestTransferOffer.findUnique({
        where: { id: input.offerId },
      });

      if (!currentOffer || currentOffer.targetUserId !== input.targetUserId) {
        return "not_found";
      }

      if (currentOffer.completedAt) {
        return "already_transferred";
      }

      const guestUser = await tx.user.findUnique({
        where: { id: anonymousUserId },
        select: { id: true, isAnonymous: true },
      });

      if (!guestUser || !guestUser.isAnonymous) {
        await tx.guestTransferOffer.update({
          where: { id: input.offerId },
          data: { anonymousUserId: null, completedAt: new Date() },
        });
        return "already_transferred";
      }

      // Transfer owned match snapshots atomically before removing the guest account.
      await tx.matchSession.updateMany({
        where: { ownerId: anonymousUserId },
        data: { ownerId: input.targetUserId },
      });

      // Transfer bookmarks with deduplication on (ownerId, policyVersionId, policyVariantId).
      const guestBookmarks = await tx.bookmark.findMany({
        where: { ownerId: anonymousUserId },
        select: { policyVersionId: true, policyVariantId: true },
      });

      if (guestBookmarks.length > 0) {
        await tx.bookmark.createMany({
          data: guestBookmarks.map((bookmark) => ({
            ownerId: input.targetUserId,
            policyVersionId: bookmark.policyVersionId,
            policyVariantId: bookmark.policyVariantId,
          })),
          skipDuplicates: true,
        });
        await tx.bookmark.deleteMany({ where: { ownerId: anonymousUserId } });
      }

      // Transfer owned conversations atomically with snapshots and bookmarks.
      await tx.conversation.updateMany({
        where: { ownerId: anonymousUserId },
        data: { ownerId: input.targetUserId },
      });

      await tx.guestTransferOffer.update({
        where: { id: input.offerId },
        data: {
          anonymousUserId: null,
          completedAt: new Date(),
        },
      });

      // Invalidate all guest sessions and delete the anonymous user record.
      await tx.session.deleteMany({ where: { userId: anonymousUserId } });
      await tx.user.delete({ where: { id: anonymousUserId } });

      return "transferred";
    },
  );

  if (txResult !== "transferred") {
    return { status: txResult };
  }

  const setCookieHeader = await buildRotatedSessionCookieHeader(
    input.targetUserId,
    input.currentSessionToken,
  );

  return { status: "transferred", setCookieHeader };
}

export async function dismissGuestTransfer(input: {
  offerId: string;
  targetUserId: string;
}): Promise<boolean> {
  const prisma = getPrisma();
  const deleted = await prisma.guestTransferOffer.deleteMany({
    where: {
      id: input.offerId,
      targetUserId: input.targetUserId,
      completedAt: null,
    },
  });

  return deleted.count > 0;
}
