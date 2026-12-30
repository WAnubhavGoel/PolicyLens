import "server-only";
import type {
  PolicyCategory,
  PublicCatalogResponse,
} from "@/contracts/catalog";
import { isDatabaseConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

function emptyCounts() {
  return {
    HEALTH: { reviewedFixtures: 0, realDrafts: 0 },
    TERM_LIFE: { reviewedFixtures: 0, realDrafts: 0 },
    MOTOR: { reviewedFixtures: 0, realDrafts: 0 },
  };
}

export async function getPublicCatalog(options?: {
  category?: PolicyCategory;
  journey?: "find" | "existing";
}): Promise<PublicCatalogResponse | null> {
  if (!isDatabaseConfigured()) {
    return null;
  }

  const prisma = getPrisma();
  const journey = options?.journey ?? "find";
  const categoryFilter = options?.category;

  const versions = await prisma.policyVersion.findMany({
    where: categoryFilter
      ? { product: { category: categoryFilter } }
      : undefined,
    include: {
      product: {
        include: { insurer: true },
      },
      documents: {
        orderBy: { revision: "desc" },
        select: { sourceUrl: true },
      },
      variants: {
        include: {
          _count: { select: { rules: true } },
        },
        orderBy: { variantKey: "asc" },
      },
    },
    orderBy: [{ product: { category: "asc" } }, { product: { name: "asc" } }],
  });

  const counts = emptyCounts();
  const eligibleVersions: PublicCatalogResponse["eligibleVersions"] = [];
  const draftCandidates: PublicCatalogResponse["draftCandidates"] = [];

  for (const version of versions) {
    const category = version.product.category;
    const isReviewed = version.reviewState === "REVIEWED";
    const isEligibleForFind =
      isReviewed && version.newBusinessStatus === "OPEN" && !version.isArchived;
    const isEligibleForExisting = isReviewed;

    if (isReviewed && version.product.isSynthetic) {
      counts[category].reviewedFixtures += 1;
    } else if (!isReviewed) {
      counts[category].realDrafts += 1;
    }

    const showAsEligible =
      journey === "find" ? isEligibleForFind : isEligibleForExisting;

    if (showAsEligible) {
      eligibleVersions.push({
        id: version.id,
        productKey: version.product.productKey,
        productName: version.product.name,
        category,
        insurerName: version.product.insurer.name,
        isSynthetic: version.product.isSynthetic,
        uin: version.uin,
        versionLabel: version.versionLabel,
        reviewState: version.reviewState,
        newBusinessStatus: version.newBusinessStatus,
        isArchived: version.isArchived,
        variants: version.variants.map((variant) => ({
          id: variant.id,
          variantKey: variant.variantKey,
          name: variant.name,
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
          ruleCount: variant._count.rules,
        })),
      });
    } else {
      draftCandidates.push({
        id: version.id,
        productKey: version.product.productKey,
        productName: version.product.name,
        category,
        insurerName: version.product.insurer.name,
        sourceUrl:
          version.documents[0]?.sourceUrl ?? version.product.insurer.websiteUrl,
        versionLabel: version.versionLabel,
        reviewState: version.reviewState,
        newBusinessStatus: version.newBusinessStatus,
      });
    }
  }

  return {
    category: categoryFilter ?? "ALL",
    journey,
    counts,
    eligibleVersions,
    draftCandidates,
  };
}
