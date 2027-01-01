import { z } from "zod";
import type { PolicyCategory } from "./catalog.ts";

export const QUESTIONNAIRE_VERSION = "q-2026-12-30-v1";
export const WEIGHTS_VERSION = "weights-v1";
export const CATALOG_VERSION = "catalog-2026-12-30";

export type QuestionnaireFieldDef = {
  name: string;
  label: string;
  unit: string;
  whyItMatters: string;
  required: boolean;
};

export type CategoryQuestionnaire = {
  version: string;
  category: PolicyCategory;
  title: string;
  fields: QuestionnaireFieldDef[];
};

export const QUESTIONNAIRE_DEFINITIONS: {
  HEALTH: CategoryQuestionnaire;
  TERM_LIFE: CategoryQuestionnaire;
  MOTOR: CategoryQuestionnaire;
} = {
  HEALTH: {
    version: QUESTIONNAIRE_VERSION,
    category: "HEALTH",
    title: "Health Insurance Screening",
    fields: [
      {
        name: "coverType",
        label: "Cover type",
        unit: "choice",
        whyItMatters:
          "Plans restrict whether one person or a family floater can be covered.",
        required: true,
      },
      {
        name: "members",
        label: "Insured members (keep proposer separate)",
        unit: "years",
        whyItMatters:
          "Entry-age limits apply to every insured person covered by the plan.",
        required: true,
      },
      {
        name: "preferredCoverInr",
        label: "Preferred sum insured",
        unit: "INR",
        whyItMatters:
          "Plans only offer specific minimum and maximum sums insured.",
        required: true,
      },
      {
        name: "maxWaitingMonths",
        label: "Maximum acceptable waiting period",
        unit: "months",
        whyItMatters:
          "Optional preference or mandatory limit for specified-disease waiting periods.",
        required: false,
      },
      {
        name: "wantNoRoomRentLimit",
        label: "Prefer no single private AC room-rent cap",
        unit: "yes/no/unknown",
        whyItMatters:
          "Room-rent caps can cause proportionate deductions on hospital bills.",
        required: false,
      },
      {
        name: "budgetInr",
        label: "Optional annual budget",
        unit: "INR",
        whyItMatters:
          "Stored only for context. Until comparable quotes exist, budget is labelled 'Budget not assessed'.",
        required: false,
      },
    ],
  },
  TERM_LIFE: {
    version: QUESTIONNAIRE_VERSION,
    category: "TERM_LIFE",
    title: "Term Life Screening",
    fields: [
      {
        name: "insuredAgeYears",
        label: "Insured age",
        unit: "years",
        whyItMatters:
          "Used to check entry-age limits and maturity age (age + term).",
        required: true,
      },
      {
        name: "desiredCoverInr",
        label: "Desired sum assured",
        unit: "INR",
        whyItMatters: "Filters variants that support your target cover amount.",
        required: true,
      },
      {
        name: "durationYears",
        label: "Policy duration",
        unit: "years",
        whyItMatters:
          "Checked against both allowed term bands and maximum maturity age.",
        required: true,
      },
      {
        name: "annualIncomeBand",
        label: "Optional annual income band",
        unit: "INR band",
        whyItMatters:
          "Never used for a made-up salary multiplier; spanning bands ask for clarification.",
        required: false,
      },
      {
        name: "tobaccoStatus",
        label: "Tobacco use",
        unit: "yes/no/unknown",
        whyItMatters:
          "Recorded only as optional context; never used to infer acceptance.",
        required: false,
      },
      {
        name: "wantMonthlyIncomePayout",
        label: "Prefer monthly income payout option",
        unit: "yes/no/unknown",
        whyItMatters:
          "Matches payout preference facts when reviewed evidence exists.",
        required: false,
      },
    ],
  },
  MOTOR: {
    version: QUESTIONNAIRE_VERSION,
    category: "MOTOR",
    title: "Motor (Private Car) Screening",
    fields: [
      {
        name: "coverType",
        label: "Cover type",
        unit: "choice",
        whyItMatters:
          "Separates Comprehensive package policies from Standalone Own Damage.",
        required: true,
      },
      {
        name: "vehicleAgeYears",
        label: "Vehicle age",
        unit: "years",
        whyItMatters: "Many plans cap eligibility based on vehicle age.",
        required: true,
      },
      {
        name: "desiredIdvInr",
        label: "Desired IDV / cover amount",
        unit: "INR",
        whyItMatters: "Checked against supported IDV cover bands.",
        required: true,
      },
      {
        name: "wantZeroDepAddon",
        label: "Prefer zero depreciation add-on",
        unit: "yes/no/unknown",
        whyItMatters:
          "Checks whether the reviewed wording supports zero-dep add-on.",
        required: false,
      },
      {
        name: "budgetInr",
        label: "Optional annual budget",
        unit: "INR",
        whyItMatters:
          "Until comparable quotes exist, budget is labelled 'Budget not assessed'.",
        required: false,
      },
    ],
  },
};

const triStateSchema = z.enum(["yes", "no", "unknown"]).default("unknown");

export const genderSchema = z
  .enum(["MALE", "FEMALE", "OTHER", "UNKNOWN"])
  .default("UNKNOWN");

export const healthMemberSchema = z.object({
  relationship: z.enum(["SELF", "SPOUSE", "CHILD", "PARENT"]),
  ageYears: z.number().int().min(0).max(120),
  gender: genderSchema,
});

export const healthMatchInputSchema = z.object({
  category: z.literal("HEALTH"),
  coverType: z.enum(["INDIVIDUAL", "FAMILY_FLOATER"]),
  members: z.array(healthMemberSchema).min(1).max(10),
  preferredCoverInr: z.number().int().positive(),
  maxWaitingMonths: z.number().int().min(0).max(120).nullable().default(null),
  wantNoRoomRentLimit: triStateSchema,
  wantUnlimitedRestore: triStateSchema,
  wantMaternityCover: triStateSchema,
  mandatoryRequirements: z
    .array(z.enum(["NO_ROOM_RENT_LIMIT", "MAX_WAITING_MONTHS"]))
    .default([]),
  budgetInr: z.number().int().positive().nullable().default(null),
  notes: z.string().max(500).default(""),
});

export const termMatchInputSchema = z.object({
  category: z.literal("TERM_LIFE"),
  insuredAgeYears: z.number().int().min(0).max(120),
  gender: genderSchema,
  desiredCoverInr: z.number().int().positive(),
  durationYears: z.number().int().min(1).max(80),
  annualIncomeBand: z
    .enum(["UNKNOWN", "UNDER_5L", "5L_TO_10L", "10L_TO_25L", "ABOVE_25L"])
    .default("UNKNOWN"),
  tobaccoStatus: triStateSchema,
  wantMonthlyIncomePayout: triStateSchema,
  mandatoryRequirements: z.array(z.enum(["MONTHLY_INCOME_PAYOUT"])).default([]),
  budgetInr: z.number().int().positive().nullable().default(null),
  notes: z.string().max(500).default(""),
});

export const motorMatchInputSchema = z.object({
  category: z.literal("MOTOR"),
  coverType: z.enum(["COMPREHENSIVE", "OWN_DAMAGE"]),
  vehicleAgeYears: z.number().int().min(0).max(50),
  desiredIdvInr: z.number().int().positive(),
  wantZeroDepAddon: triStateSchema,
  mandatoryRequirements: z.array(z.enum(["ZERO_DEP_ADDON"])).default([]),
  budgetInr: z.number().int().positive().nullable().default(null),
  notes: z.string().max(500).default(""),
});

export type HealthMatchInput = z.infer<typeof healthMatchInputSchema>;
export type TermMatchInput = z.infer<typeof termMatchInputSchema>;
export type MotorMatchInput = z.infer<typeof motorMatchInputSchema>;

export const matchInputSchema = z.discriminatedUnion("category", [
  healthMatchInputSchema,
  termMatchInputSchema,
  motorMatchInputSchema,
]);

export type MatchInput = z.infer<typeof matchInputSchema>;

export const ruleCheckSchema = z.object({
  ruleKey: z.string(),
  status: z.enum(["PASS", "FAIL", "UNKNOWN"]),
  reason: z.string(),
  evidencePage: z.number().nullable(),
  evidenceSection: z.string().nullable(),
  documentId: z.string().nullable(),
});

export const componentScoreSchema = z.object({
  dimension: z.string(),
  weight: z.number(),
  matchValue: z.number(),
  reason: z.string(),
});

export const submitMatchRequestSchema = z.object({
  idempotencyKey: z.string().min(8).max(100),
  isDemo: z.boolean().default(false),
  input: matchInputSchema,
});

export type RuleCheckRecord = {
  ruleKey: string;
  status: "PASS" | "FAIL" | "UNKNOWN";
  reason: string;
  evidencePage: number | null;
  evidenceSection: string | null;
  documentId: string | null;
};

export type ComponentScoreRecord = {
  dimension: string;
  weight: number;
  matchValue: number;
  reason: string;
};

export type MatchSnapshotDto = {
  id: string;
  category: PolicyCategory;
  catalogVersion: string;
  weightsVersion: string;
  budgetAssessed: boolean;
  isDemo: boolean;
  createdAt: string;
  expiresAt: string;
  inputs: MatchInput;
  clarifications: string[];
  zeroMatchExplanation: string | null;
  results: Array<{
    id: string;
    policyVersionId: string;
    policyVariantId: string;
    productKey: string;
    productName: string;
    insurerName: string;
    variantName: string;
    uin: string | null;
    isSynthetic: boolean;
    reviewedAt: string | null;
    status: "PASS" | "FAIL" | "NEEDS_VERIFICATION";
    rank: number | null;
    score: number | null;
    evidenceCoverage: number;
    componentScores: ComponentScoreRecord[];
    ruleChecks: RuleCheckRecord[];
    matchedPreferences: string[];
    missingEvidence: string[];
    drawbacks: string[];
  }>;
};
