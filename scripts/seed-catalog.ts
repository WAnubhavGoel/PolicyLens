import "dotenv/config";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { validateCatalogManifest } from "../src/contracts/catalog.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";

const connectionString =
  process.env.DATABASE_URL?.trim() || process.env.DIRECT_URL?.trim();

if (!connectionString) {
  console.error("Set DATABASE_URL (or DIRECT_URL) in .env before seeding.");
  process.exit(1);
}

const manifestPath = path.resolve(process.cwd(), "data/manifest.json");
const rawJson: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
const validation = validateCatalogManifest(rawJson);

if (!validation.ok) {
  console.error("Refusing to seed invalid manifest:");
  for (const err of validation.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

for (const version of validation.data.versions) {
  for (const doc of version.documents) {
    if (!doc.file || !doc.checksumSha256) {
      continue;
    }

    const fullPath = path.resolve(process.cwd(), "data", doc.file);
    if (!existsSync(fullPath)) {
      console.error(`Missing file data/${doc.file}`);
      process.exit(1);
    }

    const actualHash = createHash("sha256")
      .update(readFileSync(fullPath))
      .digest("hex");

    if (actualHash !== doc.checksumSha256) {
      console.error(`Checksum mismatch for data/${doc.file}`);
      process.exit(1);
    }
  }
}

const pool = new Pool({ connectionString, max: 3 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

try {
  for (const entry of validation.data.versions) {
    const insurer = await prisma.insurer.upsert({
      where: { key: entry.insurerKey },
      create: {
        key: entry.insurerKey,
        name: entry.insurerName,
        isSynthetic: entry.isSynthetic,
        websiteUrl: entry.insurerWebsiteUrl,
      },
      update: {
        name: entry.insurerName,
        isSynthetic: entry.isSynthetic,
        websiteUrl: entry.insurerWebsiteUrl,
      },
    });

    const product = await prisma.product.upsert({
      where: { productKey: entry.productKey },
      create: {
        productKey: entry.productKey,
        name: entry.productName,
        category: entry.category,
        insurerId: insurer.id,
        isSynthetic: entry.isSynthetic,
      },
      update: {
        name: entry.productName,
        category: entry.category,
        insurerId: insurer.id,
        isSynthetic: entry.isSynthetic,
      },
    });

    const version = await prisma.policyVersion.upsert({
      where: {
        productId_versionLabel: {
          productId: product.id,
          versionLabel: entry.versionLabel,
        },
      },
      create: {
        productId: product.id,
        uin: entry.uin,
        versionLabel: entry.versionLabel,
        effectiveFrom: entry.effectiveFrom
          ? new Date(entry.effectiveFrom)
          : null,
        effectiveTo: entry.effectiveTo ? new Date(entry.effectiveTo) : null,
        reviewState: entry.reviewState,
        newBusinessStatus: entry.newBusinessStatus,
        reviewedAt: entry.reviewedAt ? new Date(entry.reviewedAt) : null,
        reviewedBy: entry.reviewedBy,
        isArchived: entry.isArchived,
      },
      update: {
        uin: entry.uin,
        effectiveFrom: entry.effectiveFrom
          ? new Date(entry.effectiveFrom)
          : null,
        effectiveTo: entry.effectiveTo ? new Date(entry.effectiveTo) : null,
        reviewState: entry.reviewState,
        newBusinessStatus: entry.newBusinessStatus,
        reviewedAt: entry.reviewedAt ? new Date(entry.reviewedAt) : null,
        reviewedBy: entry.reviewedBy,
        isArchived: entry.isArchived,
      },
    });

    const documentIds = new Map<string, string>();

    for (const doc of entry.documents) {
      const savedDoc = await prisma.policyDocument.upsert({
        where: {
          policyVersionId_docType_revision: {
            policyVersionId: version.id,
            docType: doc.docType,
            revision: doc.revision,
          },
        },
        create: {
          policyVersionId: version.id,
          docType: doc.docType,
          revision: doc.revision,
          filePath: doc.file,
          sourceUrl: doc.sourceUrl,
          checksumSha256: doc.checksumSha256,
          language: doc.language,
          permittedUsage: doc.permittedUsage,
          retrievedAt: doc.retrievedAt ? new Date(doc.retrievedAt) : null,
          reviewState: doc.reviewState,
          reviewedAt: doc.reviewedAt ? new Date(doc.reviewedAt) : null,
          reviewedBy: doc.reviewedBy,
        },
        update: {
          filePath: doc.file,
          sourceUrl: doc.sourceUrl,
          checksumSha256: doc.checksumSha256,
          language: doc.language,
          permittedUsage: doc.permittedUsage,
          retrievedAt: doc.retrievedAt ? new Date(doc.retrievedAt) : null,
          reviewState: doc.reviewState,
          reviewedAt: doc.reviewedAt ? new Date(doc.reviewedAt) : null,
          reviewedBy: doc.reviewedBy,
        },
      });

      documentIds.set(`${doc.docType}@r${doc.revision}`, savedDoc.id);
    }

    for (const variant of entry.variants) {
      const savedVariant = await prisma.policyVariant.upsert({
        where: {
          policyVersionId_variantKey: {
            policyVersionId: version.id,
            variantKey: variant.variantKey,
          },
        },
        create: {
          policyVersionId: version.id,
          variantKey: variant.variantKey,
          name: variant.name,
          minCoverInr:
            variant.minCoverInr !== null ? BigInt(variant.minCoverInr) : null,
          maxCoverInr:
            variant.maxCoverInr !== null ? BigInt(variant.maxCoverInr) : null,
          minTermYears: variant.minTermYears,
          maxTermYears: variant.maxTermYears,
          minEntryAge: variant.minEntryAge,
          maxEntryAge: variant.maxEntryAge,
          maxMaturityAge: variant.maxMaturityAge,
          maxVehicleAgeYears: variant.maxVehicleAgeYears,
          supportedCoverTypes: variant.supportedCoverTypes,
        },
        update: {
          name: variant.name,
          minCoverInr:
            variant.minCoverInr !== null ? BigInt(variant.minCoverInr) : null,
          maxCoverInr:
            variant.maxCoverInr !== null ? BigInt(variant.maxCoverInr) : null,
          minTermYears: variant.minTermYears,
          maxTermYears: variant.maxTermYears,
          minEntryAge: variant.minEntryAge,
          maxEntryAge: variant.maxEntryAge,
          maxMaturityAge: variant.maxMaturityAge,
          maxVehicleAgeYears: variant.maxVehicleAgeYears,
          supportedCoverTypes: variant.supportedCoverTypes,
        },
      });

      for (const rule of variant.rules) {
        const documentId = documentIds.get(
          `${rule.docType}@r${rule.docRevision}`,
        );
        if (!documentId) {
          throw new Error(`Missing document for rule ${rule.ruleKey}`);
        }

        await prisma.ruleFact.upsert({
          where: {
            policyVariantId_ruleKey: {
              policyVariantId: savedVariant.id,
              ruleKey: rule.ruleKey,
            },
          },
          create: {
            policyVariantId: savedVariant.id,
            documentId,
            ruleKey: rule.ruleKey,
            kind: rule.kind,
            operator: rule.operator,
            subject: rule.subject,
            valueNumber:
              rule.valueNumber !== null ? BigInt(rule.valueNumber) : null,
            valueBoolean: rule.valueBoolean,
            valueText: rule.valueText,
            valueList: rule.valueList,
            unit: rule.unit,
            applicability: rule.applicability,
            evidencePage: rule.evidencePage,
            evidenceSection: rule.evidenceSection,
            reviewState: rule.reviewState,
            reviewedAt: rule.reviewedAt ? new Date(rule.reviewedAt) : null,
            reviewedBy: rule.reviewedBy,
          },
          update: {
            documentId,
            kind: rule.kind,
            operator: rule.operator,
            subject: rule.subject,
            valueNumber:
              rule.valueNumber !== null ? BigInt(rule.valueNumber) : null,
            valueBoolean: rule.valueBoolean,
            valueText: rule.valueText,
            valueList: rule.valueList,
            unit: rule.unit,
            applicability: rule.applicability,
            evidencePage: rule.evidencePage,
            evidenceSection: rule.evidenceSection,
            reviewState: rule.reviewState,
            reviewedAt: rule.reviewedAt ? new Date(rule.reviewedAt) : null,
            reviewedBy: rule.reviewedBy,
          },
        });
      }
    }
  }

  console.log(
    `Seeded ${validation.data.versions.length} catalog versions idempotently.`,
  );
} finally {
  await prisma.$disconnect();
  await pool.end();
}
