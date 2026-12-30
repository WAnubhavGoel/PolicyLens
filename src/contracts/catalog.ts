import { z } from "zod";

export const policyCategorySchema = z.enum(["HEALTH", "TERM_LIFE", "MOTOR"]);
export type PolicyCategory = z.infer<typeof policyCategorySchema>;

export const reviewStateSchema = z.enum(["DRAFT", "REVIEWED", "REJECTED"]);
export const newBusinessStatusSchema = z.enum(["OPEN", "CLOSED", "UNKNOWN"]);
export const documentTypeSchema = z.enum([
  "WORDING",
  "PROSPECTUS",
  "CIS",
  "SERVICING_GUIDE",
  "CLAIMS_GUIDE",
  "GLOSSARY",
]);
export const ruleKindSchema = z.enum(["HARD_RULE", "BENEFIT_FACT"]);
export const ruleOperatorSchema = z.enum([
  "MIN_AGE",
  "MAX_AGE",
  "MIN_COVER",
  "MAX_COVER",
  "MIN_TERM_YEARS",
  "MAX_TERM_YEARS",
  "MAX_MATURITY_AGE",
  "MIN_INCOME",
  "MAX_VEHICLE_AGE",
  "WAITING_PERIOD_MONTHS",
  "ALLOWED_VALUES",
  "BOOLEAN_FLAG",
]);

const isoDateString = z
  .string()
  .refine(
    (value) => !Number.isNaN(Date.parse(value)),
    "Must be a valid ISO date string",
  );

export const manifestDocumentSchema = z.object({
  docType: documentTypeSchema,
  revision: z.number().int().min(1),
  file: z.string().min(1).nullable(),
  sourceUrl: z.string().url(),
  checksumSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/, "Must be a lowercase 64-char SHA-256 hex digest")
    .nullable(),
  language: z.string().min(2).default("en"),
  permittedUsage: z.enum([
    "SELF_AUTHORED_FIXTURE",
    "LINK_ONLY",
    "INTERNAL_REVIEW",
    "PUBLIC_EXCERPT",
    "UNKNOWN",
  ]),
  retrievedAt: isoDateString.nullable(),
  reviewState: reviewStateSchema,
  reviewedAt: isoDateString.nullable(),
  reviewedBy: z.string().min(1).nullable(),
});

export const manifestRuleSchema = z.object({
  ruleKey: z.string().min(1),
  docType: documentTypeSchema,
  docRevision: z.number().int().min(1),
  kind: ruleKindSchema,
  operator: ruleOperatorSchema,
  subject: z.string().min(1),
  valueNumber: z.number().int().nonnegative().nullable().default(null),
  valueBoolean: z.boolean().nullable().default(null),
  valueText: z.string().nullable().default(null),
  valueList: z.array(z.string()).default([]),
  unit: z.string().nullable().default(null),
  applicability: z.string().nullable().default(null),
  evidencePage: z.number().int().min(1),
  evidenceSection: z.string().min(1),
  reviewState: reviewStateSchema,
  reviewedAt: isoDateString.nullable(),
  reviewedBy: z.string().min(1).nullable(),
});

export const manifestVariantSchema = z.object({
  variantKey: z.string().min(1),
  name: z.string().min(1),
  minCoverInr: z.number().int().nonnegative().nullable().default(null),
  maxCoverInr: z.number().int().nonnegative().nullable().default(null),
  minTermYears: z.number().int().positive().nullable().default(null),
  maxTermYears: z.number().int().positive().nullable().default(null),
  minEntryAge: z.number().int().nonnegative().nullable().default(null),
  maxEntryAge: z.number().int().nonnegative().nullable().default(null),
  maxMaturityAge: z.number().int().positive().nullable().default(null),
  maxVehicleAgeYears: z.number().int().nonnegative().nullable().default(null),
  supportedCoverTypes: z.array(z.string().min(1)).default([]),
  rules: z.array(manifestRuleSchema).default([]),
});

export const manifestVersionSchema = z.object({
  productKey: z.string().min(1),
  productName: z.string().min(1),
  category: policyCategorySchema,
  insurerKey: z.string().min(1),
  insurerName: z.string().min(1),
  insurerWebsiteUrl: z.string().url(),
  isSynthetic: z.boolean(),
  uin: z.string().min(1).nullable(),
  versionLabel: z.string().min(1),
  effectiveFrom: isoDateString.nullable(),
  effectiveTo: isoDateString.nullable(),
  reviewState: reviewStateSchema,
  newBusinessStatus: newBusinessStatusSchema,
  reviewedAt: isoDateString.nullable(),
  reviewedBy: z.string().min(1).nullable(),
  isArchived: z.boolean().default(false),
  documents: z.array(manifestDocumentSchema).min(1),
  variants: z.array(manifestVariantSchema).min(1),
});

export const catalogManifestSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: isoDateString,
  versions: z.array(manifestVersionSchema),
});

export type CatalogManifest = z.infer<typeof catalogManifestSchema>;
export type ManifestVersion = z.infer<typeof manifestVersionSchema>;

export function validateCatalogManifest(
  rawData: unknown,
  nowDate: Date = new Date(),
): { ok: true; data: CatalogManifest } | { ok: false; errors: string[] } {
  const parsed = catalogManifestSchema.safeParse(rawData);

  if (!parsed.success) {
    const errors = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "manifest"}: ${issue.message}`,
    );
    return { ok: false, errors };
  }

  const errors: string[] = [];
  const seenVersions = new Set<string>();

  for (const version of parsed.data.versions) {
    const versionId = `${version.productKey}@${version.versionLabel}`;

    if (seenVersions.has(versionId)) {
      errors.push(`${versionId}: duplicate product version.`);
      continue;
    }
    seenVersions.add(versionId);

    // Date range and stale-term checks.
    if (version.effectiveFrom && version.effectiveTo) {
      const fromMs = Date.parse(version.effectiveFrom);
      const toMs = Date.parse(version.effectiveTo);

      if (toMs < fromMs) {
        errors.push(`${versionId}: effectiveTo is earlier than effectiveFrom.`);
      }
    }

    if (
      version.effectiveTo &&
      Date.parse(version.effectiveTo) < nowDate.getTime() &&
      version.newBusinessStatus === "OPEN" &&
      !version.isArchived
    ) {
      errors.push(
        `${versionId}: stale terms (effectiveTo is in the past) cannot be OPEN and unarchived.`,
      );
    }

    // Real reviewed versions require UIN and reviewer metadata.
    if (version.reviewState === "REVIEWED") {
      if (!version.reviewedAt || !version.reviewedBy) {
        errors.push(
          `${versionId}: REVIEWED version requires reviewedAt and reviewedBy.`,
        );
      }
      if (!version.uin) {
        errors.push(`${versionId}: REVIEWED version requires a UIN.`);
      }
    }

    // Documents check: prevent duplicate (docType, revision) and unreviewed real files.
    const docKeys = new Set<string>();
    const reviewedDocKeys = new Set<string>();

    for (const doc of version.documents) {
      const docKey = `${doc.docType}@r${doc.revision}`;

      if (docKeys.has(docKey)) {
        errors.push(`${versionId} ${docKey}: duplicate document revision.`);
        continue;
      }
      docKeys.add(docKey);

      if (doc.reviewState === "REVIEWED") {
        if (!doc.reviewedAt || !doc.reviewedBy) {
          errors.push(
            `${versionId} ${docKey}: REVIEWED document requires reviewedAt and reviewedBy.`,
          );
        }
        if (!doc.file || !doc.checksumSha256) {
          errors.push(
            `${versionId} ${docKey}: REVIEWED document requires local file and checksumSha256.`,
          );
        }
        reviewedDocKeys.add(docKey);
      }

      if (
        !version.isSynthetic &&
        version.reviewState === "REVIEWED" &&
        !doc.checksumSha256
      ) {
        errors.push(
          `${versionId} ${docKey}: real REVIEWED version requires checksumSha256.`,
        );
      }
    }

    // Variants and rules checks.
    const seenVariants = new Set<string>();

    for (const variant of version.variants) {
      const variantId = `${versionId}/${variant.variantKey}`;

      if (seenVariants.has(variant.variantKey)) {
        errors.push(`${variantId}: duplicate variantKey.`);
        continue;
      }
      seenVariants.add(variant.variantKey);

      if (
        variant.minCoverInr !== null &&
        variant.maxCoverInr !== null &&
        variant.minCoverInr > variant.maxCoverInr
      ) {
        errors.push(`${variantId}: minCoverInr cannot exceed maxCoverInr.`);
      }

      if (
        variant.minTermYears !== null &&
        variant.maxTermYears !== null &&
        variant.minTermYears > variant.maxTermYears
      ) {
        errors.push(`${variantId}: minTermYears cannot exceed maxTermYears.`);
      }

      if (
        variant.minEntryAge !== null &&
        variant.maxEntryAge !== null &&
        variant.minEntryAge > variant.maxEntryAge
      ) {
        errors.push(`${variantId}: minEntryAge cannot exceed maxEntryAge.`);
      }

      if (
        variant.maxMaturityAge !== null &&
        variant.minEntryAge !== null &&
        variant.maxMaturityAge < variant.minEntryAge
      ) {
        errors.push(
          `${variantId}: maxMaturityAge cannot be lower than minEntryAge.`,
        );
      }

      const seenRules = new Set<string>();

      for (const rule of variant.rules) {
        const ruleId = `${variantId}#${rule.ruleKey}`;

        if (seenRules.has(rule.ruleKey)) {
          errors.push(`${ruleId}: duplicate ruleKey.`);
          continue;
        }
        seenRules.add(rule.ruleKey);

        const targetDocKey = `${rule.docType}@r${rule.docRevision}`;
        if (!docKeys.has(targetDocKey)) {
          errors.push(
            `${ruleId}: references missing document ${targetDocKey}.`,
          );
        }

        if (rule.reviewState === "REVIEWED") {
          if (!rule.reviewedAt || !rule.reviewedBy) {
            errors.push(
              `${ruleId}: REVIEWED rule requires reviewedAt and reviewedBy.`,
            );
          }
          if (!reviewedDocKeys.has(targetDocKey)) {
            errors.push(
              `${ruleId}: REVIEWED rule cannot cite unreviewed document ${targetDocKey}.`,
            );
          }
        }

        if (
          version.reviewState === "REVIEWED" &&
          rule.reviewState !== "REVIEWED"
        ) {
          errors.push(
            `${ruleId}: REVIEWED version cannot contain unreviewed rule evidence.`,
          );
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, data: parsed.data };
}

export type PublicCatalogResponse = {
  category: PolicyCategory | "ALL";
  journey: "find" | "existing";
  counts: {
    HEALTH: { reviewedFixtures: number; realDrafts: number };
    TERM_LIFE: { reviewedFixtures: number; realDrafts: number };
    MOTOR: { reviewedFixtures: number; realDrafts: number };
  };
  eligibleVersions: Array<{
    id: string;
    productKey: string;
    productName: string;
    category: PolicyCategory;
    insurerName: string;
    isSynthetic: boolean;
    uin: string | null;
    versionLabel: string;
    reviewState: string;
    newBusinessStatus: string;
    isArchived: boolean;
    variants: Array<{
      id: string;
      variantKey: string;
      name: string;
      minCoverInr: number | null;
      maxCoverInr: number | null;
      minTermYears: number | null;
      maxTermYears: number | null;
      minEntryAge: number | null;
      maxEntryAge: number | null;
      maxMaturityAge: number | null;
      maxVehicleAgeYears: number | null;
      supportedCoverTypes: string[];
      ruleCount: number;
    }>;
  }>;
  draftCandidates: Array<{
    id: string;
    productKey: string;
    productName: string;
    category: PolicyCategory;
    insurerName: string;
    sourceUrl: string;
    versionLabel: string;
    reviewState: string;
    newBusinessStatus: string;
  }>;
};
