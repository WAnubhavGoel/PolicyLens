import Link from "next/link";
import { Suspense } from "react";
import { QuestionnaireForm } from "@/components/questionnaire-form";
import { policyCategorySchema, type PolicyCategory } from "@/contracts/catalog";
import type { MatchInput } from "@/contracts/matching";
import { getServerSession } from "@/server/http/session";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

function getDemoInput(category: PolicyCategory): MatchInput {
  if (category === "TERM_LIFE") {
    return {
      category: "TERM_LIFE",
      insuredAgeYears: 32,
      gender: "UNKNOWN",
      desiredCoverInr: 10000000,
      durationYears: 30,
      annualIncomeBand: "10L_TO_25L",
      tobaccoStatus: "no",
      wantMonthlyIncomePayout: "yes",
      mandatoryRequirements: [],
      budgetInr: 15000,
      notes: "",
    };
  }

  if (category === "MOTOR") {
    return {
      category: "MOTOR",
      coverType: "COMPREHENSIVE",
      vehicleAgeYears: 3,
      desiredIdvInr: 800000,
      wantZeroDepAddon: "yes",
      mandatoryRequirements: [],
      budgetInr: 18000,
      notes: "",
    };
  }

  return {
    category: "HEALTH",
    coverType: "FAMILY_FLOATER",
    members: [
      { relationship: "SELF", ageYears: 34, gender: "UNKNOWN" },
      { relationship: "SPOUSE", ageYears: 32, gender: "UNKNOWN" },
      { relationship: "PARENT", ageYears: 55, gender: "UNKNOWN" },
    ],
    preferredCoverInr: 1000000,
    maxWaitingMonths: 24,
    wantNoRoomRentLimit: "yes",
    wantUnlimitedRestore: "yes",
    wantMaternityCover: "yes",
    mandatoryRequirements: ["NO_ROOM_RENT_LIMIT"],
    budgetInr: 25000,
    notes: "",
  };
}

function categoryHeading(category: PolicyCategory): string {
  if (category === "TERM_LIFE") return "Term Life Insurance";
  if (category === "MOTOR") return "Motor Insurance";
  return "Health Insurance";
}

async function QuestionnaireBody({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    demo?: string;
    fromMatchId?: string;
  }>;
}) {
  const params = await searchParams;
  const parsed = policyCategorySchema.safeParse(params.category);
  const initialCategory: PolicyCategory = parsed.success
    ? parsed.data
    : "HEALTH";
  const isDemo = params.demo === "true";
  const session = await getServerSession();

  const previousSnapshot =
    session && params.fromMatchId
      ? await getOwnedMatchSnapshot({
          matchId: params.fromMatchId,
          ownerId: session.userId,
        })
      : null;

  const activeCategory = previousSnapshot?.category ?? initialCategory;
  const initialInput =
    previousSnapshot?.inputs ?? (isDemo ? getDemoInput(activeCategory) : null);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link
          href={isDemo ? "/demo" : "/"}
          className="text-sm font-bold text-muted underline"
        >
          ← Change policy type
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
            {categoryHeading(activeCategory)}
          </h1>
          {isDemo && (
            <span className="brutal-badge bg-accent-sky">Sample answers</span>
          )}
        </div>
        <p className="text-sm text-muted">
          Answer a few quick questions so we can match plans that fit you.
        </p>
      </header>

      <QuestionnaireForm
        key={params.fromMatchId ?? `${activeCategory}-${isDemo}`}
        initialCategory={activeCategory}
        initialInput={initialInput}
        isDemo={previousSnapshot?.isDemo ?? isDemo}
        hasSession={session !== null}
      />
    </div>
  );
}

export default function QuestionnairePage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    demo?: string;
    fromMatchId?: string;
  }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <Suspense
        fallback={
          <div className="brutal-card p-6 text-sm text-muted">
            Loading questionnaire...
          </div>
        }
      >
        <QuestionnaireBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
