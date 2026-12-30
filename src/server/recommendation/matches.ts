import "server-only";
import { z } from "zod";
import {
  CATALOG_VERSION,
  componentScoreSchema,
  matchInputSchema,
  ruleCheckSchema,
  WEIGHTS_VERSION,
  type MatchInput,
  type MatchSnapshotDto,
} from "@/contracts/matching";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/server/lib/db";
import {
  buildClarifications,
  buildZeroMatchExplanation,
  evaluateCatalogMatches,
  type CandidateVariant,
} from "@/server/recommendation/engine";

const GUEST_EXPIRY_MS = 24 * 60 * 60 * 1000;
const REGISTERED_EXPIRY_MS = 90 * 24 * 60 * 60 * 1000;

const snapshotInclude = {
  results: {
    include: {
      policyVersion: {
        include: {
          product: {
            include: { insurer: true },
          },
        },
      },
      policyVariant: {
        select: { name: true },
      },
    },
    orderBy: [{ status: "asc" }, { rank: "asc" }],
  },
} satisfies Prisma.MatchSessionInclude;

type SnapshotRow = Prisma.MatchSessionGetPayload<{
  include: typeof snapshotInclude;
}>;

function mapSnapshotRow(row: SnapshotRow): MatchSnapshotDto {
  const inputs = matchInputSchema.parse(row.inputsJson);
  const clarifications = buildClarifications(inputs, row.budgetAssessed);
  const zeroMatchExplanation = buildZeroMatchExplanation(row.results);

  return {
    id: row.id,
    category: row.category,
    catalogVersion: row.catalogVersion,
    weightsVersion: row.weightsVersion,
    budgetAssessed: row.budgetAssessed,
    isDemo: row.isDemo,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    inputs,
    clarifications,
    zeroMatchExplanation,
    results: row.results.map((result) => ({
      id: result.id,
      policyVersionId: result.policyVersionId,
      policyVariantId: result.policyVariantId,
      productKey: result.policyVersion.product.productKey,
      productName: result.policyVersion.product.name,
      insurerName: result.policyVersion.product.insurer.name,
      variantName: result.policyVariant.name,
      uin: result.policyVersion.uin,
      isSynthetic: result.policyVersion.product.isSynthetic,
      reviewedAt: result.policyVersion.reviewedAt?.toISOString() ?? null,
      status: result.status,
      rank: result.rank,
      score: result.score,
      evidenceCoverage: result.evidenceCoverage,
      componentScores: z
        .array(componentScoreSchema)
        .parse(result.componentScoresJson),
      ruleChecks: z.array(ruleCheckSchema).parse(result.ruleChecksJson),
      matchedPreferences: result.matchedPreferences,
      missingEvidence: result.missingEvidence,
      drawbacks: result.drawbacks,
    })),
  };
}

export async function getOwnedMatchSnapshot(args: {
  matchId: string;
  ownerId: string;
}): Promise<MatchSnapshotDto | null> {
  const prisma = getPrisma();
  const row = await prisma.matchSession.findFirst({
    where: {
      id: args.matchId,
      ownerId: args.ownerId,
      expiresAt: { gt: new Date() },
    },
    include: snapshotInclude,
  });

  if (!row) {
    return null;
  }

  return mapSnapshotRow(row);
}

export async function listOwnedMatches(ownerId: string) {
  const prisma = getPrisma();
  const rows = await prisma.matchSession.findMany({
    where: {
      ownerId,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
    include: {
      results: {
        select: { status: true, rank: true },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    category: row.category,
    isDemo: row.isDemo,
    catalogVersion: row.catalogVersion,
    weightsVersion: row.weightsVersion,
    createdAt: row.createdAt.toISOString(),
    shortlistedCount: row.results.filter(
      (r) => r.status === "PASS" && r.rank !== null,
    ).length,
    needsVerificationCount: row.results.filter(
      (r) => r.status === "NEEDS_VERIFICATION",
    ).length,
  }));
}

export async function createMatchSnapshot(args: {
  ownerId: string;
  isAnonymous: boolean;
  idempotencyKey: string;
  isDemo: boolean;
  input: MatchInput;
}): Promise<{ snapshot: MatchSnapshotDto; replayed: boolean }> {
  const prisma = getPrisma();

  const existing = await prisma.matchSession.findUnique({
    where: {
      ownerId_idempotencyKey: {
        ownerId: args.ownerId,
        idempotencyKey: args.idempotencyKey,
      },
    },
    include: snapshotInclude,
  });

  if (existing) {
    return { snapshot: mapSnapshotRow(existing), replayed: true };
  }

  // Only load published, reviewed, open, non-archived versions for new matches.
  const versions = await prisma.policyVersion.findMany({
    where: {
      reviewState: "REVIEWED",
      newBusinessStatus: "OPEN",
      isArchived: false,
      product: { category: args.input.category },
    },
    include: {
      product: { include: { insurer: true } },
      variants: {
        include: {
          rules: {
            where: { reviewState: "REVIEWED" },
          },
        },
      },
    },
  });

  const candidates: CandidateVariant[] = versions.flatMap((version) =>
    version.variants.map((variant) => ({
      policyVersionId: version.id,
      policyVariantId: variant.id,
      productId: version.productId,
      productKey: version.product.productKey,
      productName: version.product.name,
      insurerName: version.product.insurer.name,
      variantName: variant.name,
      uin: version.uin,
      isSynthetic: version.product.isSynthetic,
      reviewedAt: version.reviewedAt?.toISOString() ?? null,
      minCoverInr:
        variant.minCoverInr !== null ? Number(variant.minCoverInr) : null,
      maxCoverInr:
        variant.maxCoverInr !== null ? Number(variant.maxCoverInr) : null,
      minTermYears: variant.minTermYears,
      maxTermYears: variant.maxTermYears,
      minEntryAge: variant.minEntryAge,
      maxEntryAge: variant.maxEntryAge,
      maxMaturityAge: variant.maxMaturityAge,
      maxVehicleAgeYears: variant.maxVehicleAgeYears,
      supportedCoverTypes: variant.supportedCoverTypes,
      rules: variant.rules.map((rule) => ({
        ruleKey: rule.ruleKey,
        kind: rule.kind,
        operator: rule.operator,
        subject: rule.subject,
        valueNumber:
          rule.valueNumber !== null ? Number(rule.valueNumber) : null,
        valueBoolean: rule.valueBoolean,
        valueText: rule.valueText,
        unit: rule.unit,
        evidencePage: rule.evidencePage,
        evidenceSection: rule.evidenceSection,
        documentId: rule.documentId,
        reviewState: rule.reviewState,
      })),
    })),
  );

  const evaluation = evaluateCatalogMatches(candidates, args.input);
  const expiresAt = new Date(
    Date.now() + (args.isAnonymous ? GUEST_EXPIRY_MS : REGISTERED_EXPIRY_MS),
  );

  try {
    const saved = await prisma.$transaction(async (tx) => {
      return tx.matchSession.create({
        data: {
          ownerId: args.ownerId,
          idempotencyKey: args.idempotencyKey,
          category: args.input.category,
          inputsJson: args.input,
          catalogVersion: CATALOG_VERSION,
          weightsVersion: WEIGHTS_VERSION,
          budgetAssessed: false,
          isDemo: args.isDemo,
          expiresAt,
          results: {
            create: evaluation.results.map((result) => ({
              policyVersionId: result.policyVersionId,
              policyVariantId: result.policyVariantId,
              status: result.status,
              rank: result.rank,
              score: result.score,
              evidenceCoverage: result.evidenceCoverage,
              componentScoresJson: result.componentScores,
              ruleChecksJson: result.ruleChecks,
              matchedPreferences: result.matchedPreferences,
              missingEvidence: result.missingEvidence,
              drawbacks: result.drawbacks,
            })),
          },
        },
        include: snapshotInclude,
      });
    });

    return { snapshot: mapSnapshotRow(saved), replayed: false };
  } catch (error) {
    // Handle concurrent retry race on (ownerId, idempotencyKey).
    const replay = await prisma.matchSession.findUnique({
      where: {
        ownerId_idempotencyKey: {
          ownerId: args.ownerId,
          idempotencyKey: args.idempotencyKey,
        },
      },
      include: snapshotInclude,
    });

    if (replay) {
      return { snapshot: mapSnapshotRow(replay), replayed: true };
    }

    throw error;
  }
}
