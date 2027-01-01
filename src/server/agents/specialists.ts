import "server-only";
import type { GroundedAnswerResult } from "@/contracts/chat";
import type { SpecialistName } from "@/server/agents/plan";
import {
  ABSTENTION_MESSAGE,
  generateGroundedAnswer,
} from "@/server/rag/answer";
import { searchScopedChunks, type PermittedScope } from "@/server/rag/search";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

export type SpecialistClaim = GroundedAnswerResult["claims"][number];

export type SpecialistOutput = {
  agent: SpecialistName;
  ok: boolean;
  action: GroundedAnswerResult["action"];
  text: string;
  claims: SpecialistClaim[];
  resolvedWinnerVariantId: string | null;
  winnerIsTie: boolean;
  indexVersion: string | null;
  retrievedCount: number;
  modelName: string;
  provider: "fake" | "gemini";
  errorCode: string | null;
};

const GLOSSARY_DEFINITIONS: Array<{
  keywords: string[];
  term: string;
  definition: string;
}> = [
  {
    keywords: ["deductible"],
    term: "Deductible",
    definition:
      "A deductible is the fixed amount you agree to pay yourself before the insurer starts paying an eligible claim.",
  },
  {
    keywords: ["waiting period"],
    term: "Waiting Period",
    definition:
      "A waiting period is the time after a policy starts during which certain illnesses or procedures are not yet covered.",
  },
  {
    keywords: ["room rent"],
    term: "Room Rent Limit",
    definition:
      "A room-rent limit caps the hospital room charge covered per day. Exceeding it can reduce other linked hospital bill payouts.",
  },
  {
    keywords: ["co-payment", "copay", "co-pay"],
    term: "Co-payment",
    definition:
      "A co-payment is a percentage of every eligible claim bill that you pay out of pocket.",
  },
  {
    keywords: ["family floater"],
    term: "Family Floater",
    definition:
      "A single health cover amount shared across all insured family members during the policy year.",
  },
  {
    keywords: ["idv", "insured declared value"],
    term: "IDV (Insured Declared Value)",
    definition:
      "IDV is the maximum market-based payout your motor insurer pays if your vehicle is stolen or damaged beyond repair.",
  },
  {
    keywords: ["sum assured", "sum insured"],
    term: "Sum Insured / Sum Assured",
    definition:
      "The maximum coverage amount payable under the policy for eligible claims according to the policy wording.",
  },
  {
    keywords: ["zero dep", "zero depreciation"],
    term: "Zero Depreciation",
    definition:
      "A motor add-on that removes depreciation deductions on eligible replaced parts during a claim.",
  },
  {
    keywords: ["no claim bonus", "ncb"],
    term: "No Claim Bonus (NCB)",
    definition:
      "A renewal discount earned when you complete a policy year without making an own-damage claim.",
  },
];

function pickStrictWinner(
  items: Array<{
    policyVariantId: string;
    status: string;
    score: number | null;
  }>,
): { winnerId: string | null; isTie: boolean } {
  const passing = items
    .filter((item) => item.status === "PASS" && item.score !== null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  if (passing.length === 0) {
    return { winnerId: null, isTie: false };
  }

  if (passing.length >= 2 && passing[0].score === passing[1].score) {
    return { winnerId: null, isTie: true };
  }

  return { winnerId: passing[0].policyVariantId, isTie: false };
}

export async function runGlossarySpecialist(args: {
  scope: PermittedScope;
  query: string;
}): Promise<SpecialistOutput> {
  const lowered = args.query.toLowerCase();
  const definition = GLOSSARY_DEFINITIONS.find((entry) =>
    entry.keywords.some((kw) => lowered.includes(kw)),
  );

  if (definition) {
    return {
      agent: "GLOSSARY",
      ok: true,
      action: "ANSWER",
      text: `${definition.term}: ${definition.definition}`,
      claims: [],
      resolvedWinnerVariantId: null,
      winnerIsTie: false,
      indexVersion: null,
      retrievedCount: 0,
      modelName: "specialist-glossary-v1",
      provider: "fake",
      errorCode: null,
    };
  }

  const retrieval = await searchScopedChunks({
    scope: args.scope,
    query: args.query,
    mode: "rrf",
    documentTypes: ["GLOSSARY"],
  });

  const answer = await generateGroundedAnswer({
    query: args.query,
    chunks: retrieval.chunks,
    isMatchScoped: args.scope.matchSessionId !== null,
  });

  return {
    agent: "GLOSSARY",
    ok: true,
    action: answer.action,
    text: answer.text,
    claims: answer.claims,
    resolvedWinnerVariantId: null,
    winnerIsTie: false,
    indexVersion: retrieval.indexVersion,
    retrievedCount: retrieval.chunks.length,
    modelName: answer.modelName,
    provider: answer.provider,
    errorCode: answer.errorCode,
  };
}

export async function runAdvisorSpecialist(args: {
  ownerId: string;
  scope: PermittedScope;
  targetVariantIds: string[];
  query: string;
}): Promise<SpecialistOutput> {
  const wantsRanking =
    /rank|first|score|best|top|suits|better|recommend|compare|which/i.test(
      args.query,
    );

  if (args.scope.matchSessionId && wantsRanking) {
    const snapshot = await getOwnedMatchSnapshot({
      matchId: args.scope.matchSessionId,
      ownerId: args.ownerId,
    });

    const considered = (snapshot?.results ?? []).filter((item) =>
      args.targetVariantIds.includes(item.policyVariantId),
    );
    const { winnerId, isTie } = pickStrictWinner(considered);

    if (winnerId) {
      const winner = considered.find(
        (item) => item.policyVariantId === winnerId,
      );
      if (winner) {
        const matched = winner.matchedPreferences.join(", ");
        const drawbacks = winner.drawbacks.join(", ");
        const parts = [
          `${winner.productName} ranked #${winner.rank ?? "—"} with a ${winner.score ?? "—"}% match.`,
        ];
        if (matched) {
          parts.push(`Matched: ${matched}.`);
        }
        if (drawbacks) {
          parts.push(`Watch out for: ${drawbacks}.`);
        }

        return {
          agent: "ADVISOR",
          ok: true,
          action: "ANSWER",
          text: parts.join(" "),
          claims: [],
          resolvedWinnerVariantId: winnerId,
          winnerIsTie: false,
          indexVersion: null,
          retrievedCount: 0,
          modelName: "specialist-advisor-v1",
          provider: "fake",
          errorCode: null,
        };
      }
    }

    if (isTie) {
      return {
        agent: "ADVISOR",
        ok: true,
        action: "CLARIFY",
        text: "The compared plans are tied on match score, so I cannot pick a single winner without your priority.",
        claims: [],
        resolvedWinnerVariantId: null,
        winnerIsTie: true,
        indexVersion: null,
        retrievedCount: 0,
        modelName: "specialist-advisor-v1",
        provider: "fake",
        errorCode: null,
      };
    }
  }

  const wantsOverview =
    /tell me more|more about|in detail|summari[sz]e|overview|all details|explain this/i.test(
      args.query,
    );

  const retrieval = await searchScopedChunks({
    scope: args.scope,
    query: args.query,
    mode: "rrf",
    variantIds: args.targetVariantIds,
    documentTypes: ["WORDING", "PROSPECTUS", "CIS"],
    maxChunksPerPolicy: wantsOverview ? 8 : 4,
  });

  const answer = await generateGroundedAnswer({
    query: args.query,
    chunks: retrieval.chunks,
    isMatchScoped: args.scope.matchSessionId !== null,
  });

  return {
    agent: "ADVISOR",
    ok: answer.errorCode !== "PROVIDER_ERROR",
    action: answer.action,
    text: answer.text,
    claims: answer.claims,
    resolvedWinnerVariantId: null,
    winnerIsTie: false,
    indexVersion: retrieval.indexVersion,
    retrievedCount: retrieval.chunks.length,
    modelName: answer.modelName,
    provider: answer.provider,
    errorCode: answer.errorCode,
  };
}

export async function runComparisonSpecialist(args: {
  ownerId: string;
  scope: PermittedScope;
  targetVariantIds: string[];
  query: string;
}): Promise<SpecialistOutput> {
  if (!args.scope.matchSessionId) {
    return {
      agent: "COMPARISON",
      ok: true,
      action: "CLARIFY",
      text: "Open a match shortlist to compare two or three plans side by side.",
      claims: [],
      resolvedWinnerVariantId: null,
      winnerIsTie: false,
      indexVersion: null,
      retrievedCount: 0,
      modelName: "specialist-compare-v1",
      provider: "fake",
      errorCode: null,
    };
  }

  const snapshot = await getOwnedMatchSnapshot({
    matchId: args.scope.matchSessionId,
    ownerId: args.ownerId,
  });

  const compared = (snapshot?.results ?? [])
    .filter((item) => args.targetVariantIds.includes(item.policyVariantId))
    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
    .slice(0, 3);

  if (compared.length < 2) {
    return {
      agent: "COMPARISON",
      ok: true,
      action: "CLARIFY",
      text: "I need at least two matching plans inside this session to run a comparison.",
      claims: [],
      resolvedWinnerVariantId: null,
      winnerIsTie: false,
      indexVersion: null,
      retrievedCount: 0,
      modelName: "specialist-compare-v1",
      provider: "fake",
      errorCode: null,
    };
  }

  const lines = compared.map((item) => {
    const score = item.score !== null ? `${item.score}%` : "—";
    const summary =
      item.status === "PASS"
        ? item.matchedPreferences.join(", ") || "All hard rules passed"
        : item.status === "NEEDS_VERIFICATION"
          ? "Missing required evidence"
          : item.ruleChecks
              .filter((check) => check.status === "FAIL")
              .map((check) => check.reason)
              .join(", ");
    return `• ${item.productName} (${item.status}, ${score}): ${summary}`;
  });

  // Retrieve clause evidence per policy separately in parallel so one policy's
  // chunk can never be cited as support for another policy.
  const claims: SpecialistClaim[] = [];
  let retrievedCount = 0;
  let indexVersion: string | null = null;

  if (/room rent|waiting|exclusion|clause/i.test(args.query)) {
    const perPolicyResults = await Promise.all(
      compared.map(async (item) => {
        const retrieval = await searchScopedChunks({
          scope: args.scope,
          query: args.query,
          mode: "rrf",
          variantIds: [item.policyVariantId],
          documentTypes: ["WORDING", "PROSPECTUS", "CIS"],
        });

        let ownClaim: SpecialistClaim | null = null;
        if (retrieval.chunks.length > 0) {
          const grounded = await generateGroundedAnswer({
            query: args.query,
            chunks: retrieval.chunks,
            isMatchScoped: args.scope.matchSessionId !== null,
          });
          ownClaim =
            grounded.claims.find(
              (claim) => claim.variantId === item.policyVariantId,
            ) ?? null;
        }

        return {
          retrieved: retrieval.chunks.length,
          indexVersion: retrieval.indexVersion,
          ownClaim,
        };
      }),
    );

    for (const result of perPolicyResults) {
      retrievedCount += result.retrieved;
      if (!indexVersion && result.indexVersion) {
        indexVersion = result.indexVersion;
      }
      if (result.ownClaim) {
        claims.push(result.ownClaim);
      }
    }
  }

  const { winnerId, isTie } = pickStrictWinner(compared);

  return {
    agent: "COMPARISON",
    ok: true,
    action: "ANSWER",
    text: lines.join("\n"),
    claims,
    resolvedWinnerVariantId: winnerId,
    winnerIsTie: isTie,
    indexVersion,
    retrievedCount,
    modelName: "specialist-compare-v1",
    provider: "fake",
    errorCode: null,
  };
}

export async function runSupportSpecialist(args: {
  scope: PermittedScope;
  targetVariantIds: string[];
  query: string;
}): Promise<SpecialistOutput> {
  const retrieval = await searchScopedChunks({
    scope: args.scope,
    query: args.query,
    mode: "rrf",
    variantIds: args.targetVariantIds,
    documentTypes: ["SERVICING_GUIDE"],
  });

  if (retrieval.chunks.length > 0) {
    const answer = await generateGroundedAnswer({
      query: args.query,
      chunks: retrieval.chunks,
      isMatchScoped: args.scope.matchSessionId !== null,
    });

    return {
      agent: "SUPPORT",
      ok: answer.errorCode !== "PROVIDER_ERROR",
      action: answer.action,
      text: answer.text,
      claims: answer.claims,
      resolvedWinnerVariantId: null,
      winnerIsTie: false,
      indexVersion: retrieval.indexVersion,
      retrievedCount: retrieval.chunks.length,
      modelName: answer.modelName,
      provider: answer.provider,
      errorCode: answer.errorCode,
    };
  }

  const policy = args.scope.policies.find((item) =>
    args.targetVariantIds.includes(item.variantId),
  );
  const websiteNote = policy
    ? ` Official website on record: ${policy.insurerName} (${policy.insurerWebsiteUrl}).`
    : "";

  return {
    agent: "SUPPORT",
    ok: true,
    action: "ABSTAIN",
    text: `${ABSTENTION_MESSAGE}${websiteNote}`,
    claims: [],
    resolvedWinnerVariantId: null,
    winnerIsTie: false,
    indexVersion: retrieval.indexVersion,
    retrievedCount: 0,
    modelName: "specialist-support-v1",
    provider: "fake",
    errorCode: null,
  };
}

export async function runClaimsSpecialist(args: {
  scope: PermittedScope;
  targetVariantIds: string[];
  query: string;
}): Promise<SpecialistOutput> {
  // Keep compound queries focused on claim terms so comparison words don't dilute retrieval.
  const isCompound = /compare|difference|\bvs\b|best|rank/i.test(args.query);
  const retrievalQuery = isCompound
    ? "claim procedure reimbursement cashless required documents"
    : args.query;

  const retrieval = await searchScopedChunks({
    scope: args.scope,
    query: retrievalQuery,
    mode: "rrf",
    variantIds: args.targetVariantIds,
    documentTypes: ["CLAIMS_GUIDE", "WORDING"],
  });

  const answer = await generateGroundedAnswer({
    query: retrievalQuery,
    chunks: retrieval.chunks,
    isMatchScoped: args.scope.matchSessionId !== null,
  });

  return {
    agent: "CLAIMS",
    ok: answer.errorCode !== "PROVIDER_ERROR",
    action: answer.action,
    text: answer.text,
    claims: answer.claims,
    resolvedWinnerVariantId: null,
    winnerIsTie: false,
    indexVersion: retrieval.indexVersion,
    retrievedCount: retrieval.chunks.length,
    modelName: answer.modelName,
    provider: answer.provider,
    errorCode: answer.errorCode,
  };
}
