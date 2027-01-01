import "server-only";
import type {
  ComponentScoreRecord,
  HealthMatchInput,
  MatchInput,
  MotorMatchInput,
  RuleCheckRecord,
  TermMatchInput,
} from "@/contracts/matching";

export type CandidateRule = {
  ruleKey: string;
  kind: "HARD_RULE" | "BENEFIT_FACT";
  operator: string;
  subject: string;
  valueNumber: number | null;
  valueBoolean: boolean | null;
  valueText: string | null;
  unit: string | null;
  evidencePage: number;
  evidenceSection: string;
  documentId: string;
  reviewState: "DRAFT" | "REVIEWED" | "REJECTED";
};

export type CandidateVariant = {
  policyVersionId: string;
  policyVariantId: string;
  productId: string;
  productKey: string;
  productName: string;
  insurerName: string;
  variantName: string;
  uin: string | null;
  isSynthetic: boolean;
  reviewedAt: string | null;
  minCoverInr: number | null;
  maxCoverInr: number | null;
  minTermYears: number | null;
  maxTermYears: number | null;
  minEntryAge: number | null;
  maxEntryAge: number | null;
  maxMaturityAge: number | null;
  maxVehicleAgeYears: number | null;
  supportedCoverTypes: string[];
  rules: CandidateRule[];
};

export type EvaluatedVariant = {
  policyVersionId: string;
  policyVariantId: string;
  productId: string;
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
};

function makeCheck(
  ruleKey: string,
  status: "PASS" | "FAIL" | "UNKNOWN",
  reason: string,
  evidence?: { page: number; section: string; documentId: string | null },
): RuleCheckRecord {
  return {
    ruleKey,
    status,
    reason,
    evidencePage: evidence?.page ?? null,
    evidenceSection: evidence?.section ?? null,
    documentId: evidence?.documentId ?? null,
  };
}

function findReviewedRule(
  variant: CandidateVariant,
  ruleKey: string,
): CandidateRule | null {
  return (
    variant.rules.find(
      (rule) => rule.ruleKey === ruleKey && rule.reviewState === "REVIEWED",
    ) ?? null
  );
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function buildClarifications(
  input: MatchInput,
  budgetAssessed: boolean,
): string[] {
  const notes: string[] = [];

  if (input.budgetInr !== null && !budgetAssessed) {
    notes.push(
      "Budget not assessed: comparable live insurer quotes are not available in PolicyLens.",
    );
  }

  if (input.notes.trim().length > 0) {
    notes.push(
      "Free-text notes are saved for context only and were not converted into mandatory rules.",
    );
  }

  if (input.category === "TERM_LIFE" && input.annualIncomeBand !== "UNKNOWN") {
    notes.push(
      "Income band recorded for review only. PolicyLens never applies a made-up salary multiplier.",
    );
  }

  return notes;
}

export function buildZeroMatchExplanation(
  results: Array<{
    status: "PASS" | "FAIL" | "NEEDS_VERIFICATION";
    rank: number | null;
  }>,
): string | null {
  const shortlistedCount = results.filter(
    (item) => item.status === "PASS" && item.rank !== null,
  ).length;

  if (shortlistedCount > 0) {
    return null;
  }

  const failCount = results.filter((item) => item.status === "FAIL").length;
  const reviewCount = results.filter(
    (item) => item.status === "NEEDS_VERIFICATION",
  ).length;

  return (
    `0 reviewed plans passed all hard rules (${failCount} failed, ${reviewCount} need verification). ` +
    "PolicyLens never widens hard rules automatically. Use Edit Questionnaire to adjust cover, age, duration, or mandatory constraints."
  );
}

function checkCoverType(
  variant: CandidateVariant,
  requestedType: string,
  section: string,
): RuleCheckRecord {
  const docId = variant.rules[0]?.documentId ?? null;

  if (variant.supportedCoverTypes.length === 0) {
    return makeCheck(
      "cover-type",
      "UNKNOWN",
      "Supported cover types are missing from reviewed catalog data.",
    );
  }

  if (variant.supportedCoverTypes.includes(requestedType)) {
    return makeCheck("cover-type", "PASS", `Supports ${requestedType} cover.`, {
      page: 1,
      section,
      documentId: docId,
    });
  }

  return makeCheck(
    "cover-type",
    "FAIL",
    `Does not support ${requestedType} cover.`,
    { page: 1, section, documentId: docId },
  );
}

function checkNumberBand(args: {
  ruleKey: string;
  label: string;
  requested: number;
  min: number | null;
  max: number | null;
  format: (n: number) => string;
  section: string;
  documentId: string | null;
}): { check: RuleCheckRecord; passed: boolean } {
  if (args.min === null || args.max === null) {
    return {
      passed: false,
      check: makeCheck(
        args.ruleKey,
        "UNKNOWN",
        `Reviewed ${args.label} band is missing.`,
      ),
    };
  }

  const passed = args.requested >= args.min && args.requested <= args.max;
  const range = `${args.format(args.min)}–${args.format(args.max)}`;
  const reason = passed
    ? `${args.label} ${args.format(args.requested)} fits ${range}.`
    : `${args.label} ${args.format(args.requested)} is outside ${range}.`;

  return {
    passed,
    check: makeCheck(args.ruleKey, passed ? "PASS" : "FAIL", reason, {
      page: 1,
      section: args.section,
      documentId: args.documentId,
    }),
  };
}

function scoreBooleanFeature(args: {
  variant: CandidateVariant;
  ruleKey: string;
  dimension: string;
  weight: number;
  label: string;
  isMandatory: boolean;
  ruleChecks: RuleCheckRecord[];
  componentScores: ComponentScoreRecord[];
  matchedPreferences: string[];
  missingEvidence: string[];
  drawbacks: string[];
}): boolean {
  const rule = findReviewedRule(args.variant, args.ruleKey);

  if (!rule || rule.valueBoolean === null) {
    args.missingEvidence.push(`${args.label} fact not reviewed`);
    if (args.isMandatory) {
      args.ruleChecks.push(
        makeCheck(
          args.ruleKey,
          "UNKNOWN",
          `Marked mandatory, but ${args.label} evidence is missing.`,
        ),
      );
    }
    return false;
  }

  const supported = rule.valueBoolean;
  if (supported) {
    args.matchedPreferences.push(`${args.label} confirmed`);
  } else {
    args.drawbacks.push(`${args.label} unavailable`);
  }

  args.componentScores.push({
    dimension: args.dimension,
    weight: args.weight,
    matchValue: supported ? 1 : 0,
    reason: supported
      ? `Confirmed ${args.label}.`
      : `${args.label} not offered in reviewed wording.`,
  });

  if (args.isMandatory) {
    args.ruleChecks.push(
      makeCheck(
        args.ruleKey,
        supported ? "PASS" : "FAIL",
        supported
          ? `Meets mandatory ${args.label} requirement.`
          : `Fails mandatory ${args.label} requirement.`,
        {
          page: rule.evidencePage,
          section: rule.evidenceSection,
          documentId: rule.documentId,
        },
      ),
    );
  }

  return true;
}

function finalizeVariant(args: {
  variant: CandidateVariant;
  ruleChecks: RuleCheckRecord[];
  componentScores: ComponentScoreRecord[];
  matchedPreferences: string[];
  missingEvidence: string[];
  drawbacks: string[];
  requestedChecks: number;
  evidencedChecks: number;
}): EvaluatedVariant {
  const hasFail = args.ruleChecks.some((check) => check.status === "FAIL");
  const hasUnknown = args.ruleChecks.some(
    (check) => check.status === "UNKNOWN",
  );

  let status: "PASS" | "FAIL" | "NEEDS_VERIFICATION" = "PASS";
  if (hasFail) {
    status = "FAIL";
  } else if (hasUnknown) {
    status = "NEEDS_VERIFICATION";
  }

  let score: number | null = null;
  if (status === "PASS") {
    const totalWeight = args.componentScores.reduce(
      (sum, item) => sum + item.weight,
      0,
    );
    if (totalWeight > 0) {
      const weightedSum = args.componentScores.reduce(
        (sum, item) => sum + item.weight * item.matchValue,
        0,
      );
      score = Math.round((100 * weightedSum) / totalWeight);
    }
  }

  const coverage =
    args.requestedChecks > 0 ? args.evidencedChecks / args.requestedChecks : 1;

  return {
    policyVersionId: args.variant.policyVersionId,
    policyVariantId: args.variant.policyVariantId,
    productId: args.variant.productId,
    productKey: args.variant.productKey,
    productName: args.variant.productName,
    insurerName: args.variant.insurerName,
    variantName: args.variant.variantName,
    uin: args.variant.uin,
    isSynthetic: args.variant.isSynthetic,
    reviewedAt: args.variant.reviewedAt,
    status,
    rank: null,
    score,
    evidenceCoverage: Number(coverage.toFixed(2)),
    componentScores: args.componentScores,
    ruleChecks: args.ruleChecks,
    matchedPreferences: args.matchedPreferences,
    missingEvidence: args.missingEvidence,
    drawbacks: args.drawbacks,
  };
}

function evaluateHealthVariant(
  variant: CandidateVariant,
  input: HealthMatchInput,
): EvaluatedVariant {
  const ruleChecks: RuleCheckRecord[] = [];
  const componentScores: ComponentScoreRecord[] = [];
  const matchedPreferences: string[] = [];
  const missingEvidence: string[] = [];
  const drawbacks: string[] = [];
  const docId = variant.rules[0]?.documentId ?? null;

  ruleChecks.push(checkCoverType(variant, input.coverType, "1.2"));

  // Check every insured member's age (proposer kept separate).
  const minAgeRule = findReviewedRule(variant, "min-entry-age-adult");
  const maxAgeRule = findReviewedRule(variant, "max-entry-age-adult");
  const minAge = variant.minEntryAge;
  const maxAge = variant.maxEntryAge;
  if (minAge === null || maxAge === null) {
    ruleChecks.push(
      makeCheck(
        "insured-entry-age",
        "UNKNOWN",
        "Reviewed insured entry-age bounds are missing.",
      ),
    );
  } else {
    let hasUnverifiedChildAge = false;
    const outOfRange = input.members.filter((m) => {
      if (m.relationship === "CHILD") {
        if (m.ageYears > maxAge) {
          return true;
        }
        if (m.ageYears < minAge) {
          hasUnverifiedChildAge = true;
        }
        return false;
      }
      return m.ageYears < minAge || m.ageYears > maxAge;
    });
    const evidence = {
      page: maxAgeRule?.evidencePage ?? minAgeRule?.evidencePage ?? 1,
      section:
        maxAgeRule?.evidenceSection ?? minAgeRule?.evidenceSection ?? "1.1",
      documentId: maxAgeRule?.documentId ?? minAgeRule?.documentId ?? docId,
    };

    if (hasUnverifiedChildAge) {
      missingEvidence.push(
        "Child minimum entry age not yet verified in reviewed PDF",
      );
    }

    if (outOfRange.length > 0) {
      const ages = outOfRange.map((m) => `${m.relationship} (${m.ageYears})`);
      ruleChecks.push(
        makeCheck(
          "insured-entry-age",
          "FAIL",
          `Age outside ${minAge}–${maxAge} yrs for: ${ages.join(", ")}.`,
          evidence,
        ),
      );
    } else {
      ruleChecks.push(
        makeCheck(
          "insured-entry-age",
          "PASS",
          `All checked insured member ages fall within ${minAge}–${maxAge} yrs.`,
          evidence,
        ),
      );
    }
  }

  const cover = checkNumberBand({
    ruleKey: "cover-band",
    label: "Sum insured",
    requested: input.preferredCoverInr,
    min: variant.minCoverInr,
    max: variant.maxCoverInr,
    format: formatInr,
    section: "1.3",
    documentId: docId,
  });
  ruleChecks.push(cover.check);
  if (cover.passed) {
    matchedPreferences.push("Preferred sum insured fits band");
  }
  componentScores.push({
    dimension: "cover_fit",
    weight: 25,
    matchValue: cover.passed ? 1 : 0,
    reason: cover.check.reason,
  });

  let requestedChecks = 1;
  let evidencedChecks = variant.minCoverInr !== null ? 1 : 0;

  if (input.wantNoRoomRentLimit === "yes") {
    requestedChecks += 1;
    const found = scoreBooleanFeature({
      variant,
      ruleKey: "no-single-private-ac-room-limit",
      dimension: "benefits",
      weight: 20,
      label: "No single private AC room-rent cap",
      isMandatory: input.mandatoryRequirements.includes("NO_ROOM_RENT_LIMIT"),
      ruleChecks,
      componentScores,
      matchedPreferences,
      missingEvidence,
      drawbacks,
    });
    if (found) {
      evidencedChecks += 1;
    }
  }

  if (input.wantUnlimitedRestore === "yes") {
    requestedChecks += 1;
    const found = scoreBooleanFeature({
      variant,
      ruleKey: "unlimited-restoration-base",
      dimension: "restoration",
      weight: 15,
      label: "Unlimited restoration (base plan)",
      isMandatory: false,
      ruleChecks,
      componentScores,
      matchedPreferences,
      missingEvidence,
      drawbacks,
    });
    if (found) {
      evidencedChecks += 1;
    }
  }

  if (input.wantMaternityCover === "yes") {
    requestedChecks += 1;
    const found = scoreBooleanFeature({
      variant,
      ruleKey: "base-maternity-cover",
      dimension: "maternity",
      weight: 10,
      label: "Maternity cover (base plan)",
      isMandatory: false,
      ruleChecks,
      componentScores,
      matchedPreferences,
      missingEvidence,
      drawbacks,
    });
    if (found) {
      evidencedChecks += 1;
    }
  }

  const seniorCopayRule = findReviewedRule(variant, "no-senior-entry-copay");
  if (
    seniorCopayRule?.valueBoolean === false &&
    input.members.some((m) => m.ageYears >= 61)
  ) {
    drawbacks.push("10% mandatory co-payment applies for entry age 61+");
  }

  if (input.maxWaitingMonths !== null) {
    requestedChecks += 1;
    const waitingRule = findReviewedRule(variant, "specified-disease-waiting");
    const isMandatory =
      input.mandatoryRequirements.includes("MAX_WAITING_MONTHS");

    if (!waitingRule || waitingRule.valueNumber === null) {
      missingEvidence.push("Specified-disease waiting period not reviewed");
      if (isMandatory) {
        ruleChecks.push(
          makeCheck(
            "specified-disease-waiting",
            "UNKNOWN",
            "Marked mandatory, but waiting-period evidence is missing.",
          ),
        );
      }
    } else {
      evidencedChecks += 1;
      const meets = waitingRule.valueNumber <= input.maxWaitingMonths;
      if (meets) {
        matchedPreferences.push(
          `Waiting period ${waitingRule.valueNumber} mo <= ${input.maxWaitingMonths} mo`,
        );
      } else {
        drawbacks.push(
          `Waiting period (${waitingRule.valueNumber} mo) exceeds preference (${input.maxWaitingMonths} mo)`,
        );
      }
      componentScores.push({
        dimension: "waiting",
        weight: 20,
        matchValue: meets ? 1 : 0,
        reason: `Specified-disease waiting period is ${waitingRule.valueNumber} months.`,
      });
      if (isMandatory) {
        ruleChecks.push(
          makeCheck(
            "specified-disease-waiting",
            meets ? "PASS" : "FAIL",
            meets
              ? `Meets mandatory waiting limit (${waitingRule.valueNumber} mo).`
              : `Fails mandatory waiting limit (${waitingRule.valueNumber} mo > ${input.maxWaitingMonths} mo).`,
            {
              page: waitingRule.evidencePage,
              section: waitingRule.evidenceSection,
              documentId: waitingRule.documentId,
            },
          ),
        );
      }
    }
  }

  return finalizeVariant({
    variant,
    ruleChecks,
    componentScores,
    matchedPreferences,
    missingEvidence,
    drawbacks,
    requestedChecks,
    evidencedChecks,
  });
}

function evaluateTermVariant(
  variant: CandidateVariant,
  input: TermMatchInput,
): EvaluatedVariant {
  const ruleChecks: RuleCheckRecord[] = [];
  const componentScores: ComponentScoreRecord[] = [];
  const matchedPreferences: string[] = [];
  const missingEvidence: string[] = [];
  const drawbacks: string[] = [];
  const docId = variant.rules[0]?.documentId ?? null;

  const entryAge = checkNumberBand({
    ruleKey: "entry-age",
    label: "Insured age",
    requested: input.insuredAgeYears,
    min: variant.minEntryAge,
    max: variant.maxEntryAge,
    format: (n) => `${n} yrs`,
    section: "1.1",
    documentId: docId,
  });
  ruleChecks.push(entryAge.check);

  const maturityAge = input.insuredAgeYears + input.durationYears;
  const maturityRule = findReviewedRule(variant, "max-maturity-age");
  if (variant.maxMaturityAge === null) {
    ruleChecks.push(
      makeCheck(
        "max-maturity-age",
        "UNKNOWN",
        "Reviewed max maturity age is missing.",
      ),
    );
  } else {
    const ok = maturityAge <= variant.maxMaturityAge;
    ruleChecks.push(
      makeCheck(
        "max-maturity-age",
        ok ? "PASS" : "FAIL",
        ok
          ? `Maturity age ${maturityAge} yrs <= max ${variant.maxMaturityAge} yrs.`
          : `Maturity age ${maturityAge} yrs exceeds max ${variant.maxMaturityAge} yrs.`,
        {
          page: maturityRule?.evidencePage ?? 1,
          section: maturityRule?.evidenceSection ?? "1.2",
          documentId: maturityRule?.documentId ?? docId,
        },
      ),
    );
  }

  const duration = checkNumberBand({
    ruleKey: "term-duration",
    label: "Duration",
    requested: input.durationYears,
    min: variant.minTermYears,
    max: variant.maxTermYears,
    format: (n) => `${n} yrs`,
    section: "1.3",
    documentId: docId,
  });
  ruleChecks.push(duration.check);
  if (duration.passed) {
    matchedPreferences.push("Policy duration fits term band");
  }
  componentScores.push({
    dimension: "duration_fit",
    weight: 30,
    matchValue: duration.passed ? 1 : 0,
    reason: duration.check.reason,
  });

  const cover = checkNumberBand({
    ruleKey: "cover-band",
    label: "Sum assured",
    requested: input.desiredCoverInr,
    min: variant.minCoverInr,
    max: variant.maxCoverInr,
    format: formatInr,
    section: "1.4",
    documentId: docId,
  });
  ruleChecks.push(cover.check);
  if (cover.passed) {
    matchedPreferences.push("Sum assured fits band");
  }
  componentScores.push({
    dimension: "cover_fit",
    weight: 35,
    matchValue: cover.passed ? 1 : 0,
    reason: cover.check.reason,
  });

  let requestedChecks = 2;
  let evidencedChecks =
    (variant.minTermYears !== null ? 1 : 0) +
    (variant.minCoverInr !== null ? 1 : 0);

  if (input.wantMonthlyIncomePayout === "yes") {
    requestedChecks += 1;
    const found = scoreBooleanFeature({
      variant,
      ruleKey: "monthly-income-payout",
      dimension: "payout_features",
      weight: 25,
      label: "Monthly income payout option",
      isMandatory: input.mandatoryRequirements.includes(
        "MONTHLY_INCOME_PAYOUT",
      ),
      ruleChecks,
      componentScores,
      matchedPreferences,
      missingEvidence,
      drawbacks,
    });
    if (found) {
      evidencedChecks += 1;
    }
  }

  return finalizeVariant({
    variant,
    ruleChecks,
    componentScores,
    matchedPreferences,
    missingEvidence,
    drawbacks,
    requestedChecks,
    evidencedChecks,
  });
}

function evaluateMotorVariant(
  variant: CandidateVariant,
  input: MotorMatchInput,
): EvaluatedVariant {
  const ruleChecks: RuleCheckRecord[] = [];
  const componentScores: ComponentScoreRecord[] = [];
  const matchedPreferences: string[] = [];
  const missingEvidence: string[] = [];
  const drawbacks: string[] = [];
  const docId = variant.rules[0]?.documentId ?? null;

  ruleChecks.push(checkCoverType(variant, input.coverType, "1.2"));

  const vehicleAgeRule = findReviewedRule(variant, "max-vehicle-age");
  if (variant.maxVehicleAgeYears === null) {
    ruleChecks.push(
      makeCheck(
        "max-vehicle-age",
        "UNKNOWN",
        "Reviewed vehicle age limit is missing.",
      ),
    );
  } else {
    const ok = input.vehicleAgeYears <= variant.maxVehicleAgeYears;
    ruleChecks.push(
      makeCheck(
        "max-vehicle-age",
        ok ? "PASS" : "FAIL",
        ok
          ? `Vehicle age ${input.vehicleAgeYears} yrs <= max ${variant.maxVehicleAgeYears} yrs.`
          : `Vehicle age ${input.vehicleAgeYears} yrs exceeds max ${variant.maxVehicleAgeYears} yrs.`,
        {
          page: vehicleAgeRule?.evidencePage ?? 1,
          section: vehicleAgeRule?.evidenceSection ?? "1.1",
          documentId: vehicleAgeRule?.documentId ?? docId,
        },
      ),
    );
  }

  const cover = checkNumberBand({
    ruleKey: "idv-band",
    label: "IDV",
    requested: input.desiredIdvInr,
    min: variant.minCoverInr,
    max: variant.maxCoverInr,
    format: formatInr,
    section: "1.3",
    documentId: docId,
  });
  ruleChecks.push(cover.check);
  if (cover.passed) {
    matchedPreferences.push("Desired IDV fits band");
  }
  componentScores.push({
    dimension: "cover_fit",
    weight: 45,
    matchValue: cover.passed ? 1 : 0,
    reason: cover.check.reason,
  });

  let requestedChecks = 1;
  let evidencedChecks = variant.minCoverInr !== null ? 1 : 0;

  if (input.wantZeroDepAddon === "yes") {
    requestedChecks += 1;
    const found = scoreBooleanFeature({
      variant,
      ruleKey: "zero-dep-addon-available",
      dimension: "addons",
      weight: 45,
      label: "Zero depreciation add-on",
      isMandatory: input.mandatoryRequirements.includes("ZERO_DEP_ADDON"),
      ruleChecks,
      componentScores,
      matchedPreferences,
      missingEvidence,
      drawbacks,
    });
    if (found) {
      evidencedChecks += 1;
    }
  }

  return finalizeVariant({
    variant,
    ruleChecks,
    componentScores,
    matchedPreferences,
    missingEvidence,
    drawbacks,
    requestedChecks,
    evidencedChecks,
  });
}

export function evaluateCatalogMatches(
  variants: CandidateVariant[],
  input: MatchInput,
): {
  results: EvaluatedVariant[];
  clarifications: string[];
  zeroMatchExplanation: string | null;
} {
  const clarifications = buildClarifications(input, false);

  const evaluated = variants.map((variant) => {
    if (input.category === "HEALTH") {
      return evaluateHealthVariant(variant, input);
    }
    if (input.category === "TERM_LIFE") {
      return evaluateTermVariant(variant, input);
    }
    return evaluateMotorVariant(variant, input);
  });

  // Sort passing variants by score desc, then evidenceCoverage desc, then productKey asc.
  const passing = evaluated
    .filter((item) => item.status === "PASS")
    .sort((a, b) => {
      const scoreDiff = (b.score ?? -1) - (a.score ?? -1);
      if (scoreDiff !== 0) {
        return scoreDiff;
      }
      const coverageDiff = b.evidenceCoverage - a.evidenceCoverage;
      if (coverageDiff !== 0) {
        return coverageDiff;
      }
      return a.productKey.localeCompare(b.productKey);
    });

  // Deduplicate by productId and shortlist up to 5 distinct passing products.
  const seenProducts = new Set<string>();
  let nextRank = 1;

  for (const item of passing) {
    if (seenProducts.has(item.productId) || nextRank > 5) {
      continue;
    }
    seenProducts.add(item.productId);
    item.rank = nextRank;
    nextRank += 1;
  }

  return {
    results: evaluated,
    clarifications,
    zeroMatchExplanation: buildZeroMatchExplanation(evaluated),
  };
}
