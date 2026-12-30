import { Suspense } from "react";
import { QuestionnaireForm } from "@/components/questionnaire-form";
import { policyCategorySchema, type PolicyCategory } from "@/contracts/catalog";
import { getServerSession } from "@/server/http/session";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

async function QuestionnaireBody({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; fromMatchId?: string }>;
}) {
  const params = await searchParams;
  const parsed = policyCategorySchema.safeParse(params.category);
  const initialCategory: PolicyCategory = parsed.success
    ? parsed.data
    : "HEALTH";
  const session = await getServerSession();

  const previousSnapshot =
    session && params.fromMatchId
      ? await getOwnedMatchSnapshot({
          matchId: params.fromMatchId,
          ownerId: session.userId,
        })
      : null;

  return (
    <div className="flex flex-col gap-4">
      {previousSnapshot && (
        <p className="border-2 border-foreground bg-accent-sky px-4 py-3 text-xs font-bold">
          Editing answers from snapshot <code>{previousSnapshot.id}</code>.
          Submitting creates a new snapshot and keeps the earlier snapshot
          unchanged.
        </p>
      )}
      <QuestionnaireForm
        initialCategory={previousSnapshot?.category ?? initialCategory}
        initialInput={previousSnapshot?.inputs ?? null}
        hasSession={session !== null}
      />
    </div>
  );
}

export default function QuestionnairePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; fromMatchId?: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-2 border-b-2 border-foreground pb-6">
        <span className="brutal-badge w-fit bg-accent-yellow">
          Find a Policy · Phases 4–5
        </span>
        <h1 className="text-4xl font-black tracking-tight">
          Preliminary Screening Questionnaire
        </h1>
        <p className="text-sm leading-6 text-muted">
          Screening uses typed rules linked to reviewed pages. Unknown values
          and missing evidence stay visible instead of being guessed.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="brutal-card p-6 font-mono text-sm">
            Loading questionnaire...
          </div>
        }
      >
        <QuestionnaireBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
