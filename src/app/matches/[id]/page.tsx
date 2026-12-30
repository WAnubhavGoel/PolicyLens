import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BookmarkButton } from "@/components/bookmark-button";
import { MatchComparePanel } from "@/components/match-compare-panel";
import { PolicyChat } from "@/components/policy-chat";
import { getServerSession } from "@/server/http/session";
import { getPrisma } from "@/server/lib/db";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

function categoryLabel(category: string): string {
  if (category === "TERM_LIFE") return "Term Life";
  if (category === "MOTOR") return "Motor";
  return "Health";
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
  const others = snapshot.results.filter((item) => item.status !== "PASS");

  const compareOptions = snapshot.results.map((item) => ({
    policyVariantId: item.policyVariantId,
    productName: item.productName,
    variantName: item.variantName,
    status: item.status,
  }));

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
            {shortlisted.length} plan{shortlisted.length === 1 ? "" : "s"}{" "}
            matched all your requirements. Ask anything in the chatbox below.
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

      <MatchComparePanel matchId={snapshot.id} options={compareOptions} />

      {others.length > 0 && (
        <details className="rounded-xl border-2 border-foreground/40 bg-surface p-4">
          <summary className="cursor-pointer text-sm font-bold text-muted">
            Other plans ({others.length} needs review or didn&apos;t match)
          </summary>
          <div className="mt-4 flex flex-col gap-3">
            {others.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1 rounded-lg border border-foreground/30 bg-background p-4 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold">
                    {item.productName} — {item.variantName}
                  </span>
                  <span
                    className={`brutal-badge ${
                      item.status === "NEEDS_VERIFICATION"
                        ? "bg-accent-amber"
                        : "bg-accent-coral"
                    }`}
                  >
                    {item.status === "NEEDS_VERIFICATION"
                      ? "Needs review"
                      : "Excluded"}
                  </span>
                </div>
                <p className="text-xs text-muted">
                  {item.ruleChecks
                    .filter((c) => c.status !== "PASS")
                    .map((c) => c.reason)
                    .join(" · ")}
                </p>
              </div>
            ))}
          </div>
        </details>
      )}

      <section className="border-t-2 border-foreground/15 pt-6">
        <PolicyChat matchId={snapshot.id} hasSession={true} />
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
