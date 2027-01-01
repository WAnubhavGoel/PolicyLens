import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BookmarkButton } from "@/components/bookmark-button";
import { PolicyChat } from "@/components/policy-chat";
import { getServerSession } from "@/server/http/session";
import { getPrisma } from "@/server/lib/db";
import { loadLatestConversation } from "@/server/rag/search";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

function categoryLabel(category: string): string {
  if (category === "TERM_LIFE") return "Term Life";
  if (category === "MOTOR") return "Motor";
  return "Health";
}

function dimensionLabel(dimension: string): string {
  if (dimension === "cover_fit") return "Cover fit";
  if (dimension === "benefits") return "Room-rent cap";
  if (dimension === "restoration") return "Unlimited restoration";
  if (dimension === "maternity") return "Maternity cover";
  if (dimension === "waiting") return "Waiting period";
  if (dimension === "duration_fit") return "Policy duration";
  if (dimension === "payout_features") return "Payout options";
  if (dimension === "addons") return "Add-ons";
  return dimension.replaceAll("_", " ");
}

async function MatchSnapshotBody({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/sign-in");
  }

  const { id } = await params;
  const snapshot = await getOwnedMatchSnapshot({
    matchId: id,
    ownerId: session.userId,
  });

  if (!snapshot) {
    notFound();
  }

  const isRegistered = !session.isAnonymous;
  const bookmarkByVariant = new Map<string, string>();
  if (isRegistered) {
    const rows = await getPrisma().bookmark.findMany({
      where: { ownerId: session.userId },
      select: { id: true, policyVariantId: true },
    });
    for (const row of rows) {
      bookmarkByVariant.set(row.policyVariantId, row.id);
    }
  }

  const shortlisted = snapshot.results.filter(
    (item) => item.status === "PASS" && item.rank !== null,
  );
  const chatHistory = await loadLatestConversation({
    ownerId: session.userId,
    matchSessionId: snapshot.id,
  });

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
              Matching {categoryLabel(snapshot.category)} Plans
            </h1>
            {snapshot.isDemo && (
              <span className="brutal-badge bg-accent-sky">Sample</span>
            )}
          </div>
          <p className="text-sm text-muted">
            {shortlisted.length} matching plan
            {shortlisted.length === 1 ? "" : "s"} found. Ask to compare or
            explain any plan in the chatbox below.
          </p>
        </div>

        <Link
          href={`/questionnaire?category=${snapshot.category}&fromMatchId=${encodeURIComponent(snapshot.id)}`}
          className="brutal-button bg-surface px-4 py-2 text-sm"
        >
          Edit Answers
        </Link>
      </header>

      {snapshot.zeroMatchExplanation && (
        <div className="brutal-card bg-accent-amber p-6">
          <h2 className="text-lg font-extrabold">No exact matches found</h2>
          <p className="mt-1 text-sm leading-6">
            {snapshot.zeroMatchExplanation}
          </p>
          {snapshot.results.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2 border-t border-foreground/20 pt-3 text-xs leading-5">
              {snapshot.results.map((item) => {
                const reasons = item.ruleChecks
                  .filter((check) => check.status !== "PASS")
                  .map((check) => check.reason);
                return (
                  <li key={item.id}>
                    <span className="font-bold">{item.productName}:</span>{" "}
                    {reasons.length > 0
                      ? reasons.join(" · ")
                      : "Did not meet all required rules."}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {shortlisted.length > 0 && (
        <section className="flex flex-col gap-4">
          {shortlisted.map((item) => (
            <article
              key={item.id}
              className="brutal-card flex flex-col gap-4 p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="brutal-badge bg-accent-mint">
                      #{item.rank} Match
                    </span>
                    <span className="text-xs font-semibold text-muted">
                      {item.insurerName}
                    </span>
                  </div>
                  <h2 className="text-2xl font-black">{item.productName}</h2>
                  <p className="text-xs text-muted">{item.variantName}</p>
                </div>

                <div className="flex items-center gap-3">
                  {isRegistered && (
                    <BookmarkButton
                      policyVersionId={item.policyVersionId}
                      policyVariantId={item.policyVariantId}
                      initialBookmarkId={
                        bookmarkByVariant.get(item.policyVariantId) ?? null
                      }
                      canBookmark={true}
                    />
                  )}
                  <div className="rounded-lg border-2 border-foreground bg-accent-yellow px-4 py-2 text-center">
                    <div className="text-2xl font-black leading-none">
                      {item.score !== null ? `${item.score}%` : "—"}
                    </div>
                    <div className="mt-0.5 text-[10px] font-bold uppercase text-muted">
                      Score
                    </div>
                  </div>
                </div>
              </div>

              {(item.matchedPreferences.length > 0 ||
                item.drawbacks.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {item.matchedPreferences.map((pref) => (
                    <span
                      key={pref}
                      className="rounded-full border border-foreground bg-accent-mint/60 px-3 py-1 text-xs font-semibold"
                    >
                      ✓ {pref}
                    </span>
                  ))}
                  {item.drawbacks.map((drawback) => (
                    <span
                      key={drawback}
                      className="rounded-full border border-foreground bg-accent-coral/60 px-3 py-1 text-xs font-semibold"
                    >
                      ! {drawback}
                    </span>
                  ))}
                </div>
              )}

              {item.componentScores.length > 0 && (
                <details className="rounded-lg border border-foreground/25 bg-background/60 px-4 py-2.5 text-xs">
                  <summary className="cursor-pointer font-bold">
                    Why recommended? (score breakdown)
                  </summary>
                  <div className="mt-3 flex flex-col gap-2">
                    {item.componentScores.map((part) => {
                      const earned = Math.round(part.weight * part.matchValue);
                      return (
                        <div
                          key={part.dimension}
                          className="flex flex-wrap items-start justify-between gap-2 border-b border-foreground/10 pb-1.5 last:border-b-0 last:pb-0"
                        >
                          <div>
                            <div className="font-bold">
                              {dimensionLabel(part.dimension)}
                            </div>
                            <div className="text-muted">{part.reason}</div>
                          </div>
                          <span className="rounded-full border border-foreground bg-surface px-2.5 py-0.5 font-black">
                            {earned} / {part.weight}
                          </span>
                        </div>
                      );
                    })}
                    {item.missingEvidence.length > 0 && (
                      <p className="pt-1 text-muted">
                        Not yet verified: {item.missingEvidence.join(" · ")}
                      </p>
                    )}
                    {!snapshot.budgetAssessed && (
                      <p className="text-muted">
                        Budget not assessed (live insurer quotes unavailable).
                      </p>
                    )}
                  </div>
                </details>
              )}

              <div className="flex flex-wrap gap-3 border-t border-foreground/15 pt-3 text-xs">
                {item.ruleChecks
                  .filter((c) => c.documentId && c.evidencePage !== null)
                  .slice(0, 3)
                  .map((check) => (
                    <Link
                      key={check.ruleKey}
                      href={`/evidence/${check.documentId}?page=${check.evidencePage}`}
                      className="font-semibold text-muted underline hover:text-foreground"
                    >
                      Source p.{check.evidencePage}
                      {check.evidenceSection
                        ? `, §${check.evidenceSection}`
                        : ""}
                    </Link>
                  ))}
              </div>
            </article>
          ))}
        </section>
      )}

      <section className="border-t-2 border-foreground/15 pt-6">
        <PolicyChat
          matchId={snapshot.id}
          hasSession={true}
          hasWinner={shortlisted.length >= 1}
          canCompare={shortlisted.length >= 2}
          initialConversationId={chatHistory.conversationId}
          initialMessages={chatHistory.messages}
        />
      </section>
    </div>
  );
}

export default function MatchSnapshotPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 pb-20 pt-10">
      <Suspense
        fallback={
          <div className="brutal-card p-6 text-sm text-muted">
            Loading your matches...
          </div>
        }
      >
        <MatchSnapshotBody params={params} />
      </Suspense>
    </main>
  );
}
