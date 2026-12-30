import "server-only";
import { getPrisma } from "@/server/lib/db";

const GUEST_RETENTION_MS = 24 * 60 * 60 * 1000;

export type CleanupCounts = {
  deletedGuestUsers: number;
  deletedExpiredSessions: number;
  deletedExpiredVerifications: number;
  deletedExpiredQuotas: number;
  deletedStaleOffers: number;
};

export async function runGuestAndQuotaCleanup(
  batchSize = 100,
): Promise<CleanupCounts> {
  const prisma = getPrisma();
  const now = new Date();
  const guestCutoff = new Date(Date.now() - GUEST_RETENTION_MS);

  const staleGuests = await prisma.user.findMany({
    where: {
      isAnonymous: true,
      createdAt: { lt: guestCutoff },
    },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    select: { id: true },
  });

  const guestIds = staleGuests.map((guest) => guest.id);

  let deletedGuestUsers = 0;

  if (guestIds.length > 0) {
    const deleted = await prisma.user.deleteMany({
      where: {
        id: { in: guestIds },
        isAnonymous: true,
      },
    });
    deletedGuestUsers = deleted.count;
  }

  const deletedExpiredSessions = await prisma.session.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  const deletedExpiredVerifications = await prisma.verification.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  const deletedExpiredQuotas = await prisma.quotaCounter.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  const deletedStaleOffers = await prisma.guestTransferOffer.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  await prisma.matchSession.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  await prisma.conversation.deleteMany({
    where: { expiresAt: { lt: now } },
  });

  return {
    deletedGuestUsers,
    deletedExpiredSessions: deletedExpiredSessions.count,
    deletedExpiredVerifications: deletedExpiredVerifications.count,
    deletedExpiredQuotas: deletedExpiredQuotas.count,
    deletedStaleOffers: deletedStaleOffers.count,
  };
}
