import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { BookmarkButton } from "@/components/bookmark-button";
import { MatchComparePanel } from "@/components/match-compare-panel";
import { getServerSession } from "@/server/http/session";
import { getPrisma } from "@/server/lib/db";
import { getOwnedMatchSnapshot } from "@/server/recommendation/matches";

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

  const bookmarkByVariant = new Map<string, string>();
  if (!session.isAnonymous) {
    const existingBookmarks = await getPrisma().bookmark.findMany({
      where: { ownerId: session.userId },
      select: { id: true, policyVariantId: true },
    });
    for (const row of existingBookmarks) {
      bookmarkByVariant.set(row.policyVariantId, row.id);
    }
  }

  const shortlisted = snapshot.results.filter(
    (item) => item.status === "PASS" && item.rank !== null,
  );
  const needsVerification = snapshot.results.filter(
    (item) => item.status === "NEEDS_VERIFICATION",
  );
  const failed = snapshot.results.filter((item) => item.status === "FAIL");

  const compareOptions = snapshot.results.map((item) => ({
    policyVariantId: item.policyVariantId,
    productName: item.productName,
    variantName: item.variantName,
    status: item.status,
  }));

  return (
    <div className="flex flex-col gap-8">
      <section className="brutal-card flex flex-col gap-3 bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <span className="brutal-badge bg-accent-yellow">
              {snapshot.category}
            </span>
            <span className="brutal-badge bg-accent-sky">
              Immutable Snapshot
            </span>
            {snapshot.isDemo && (
              <span className="brutal-badge bg-accent-sky">
                Sample Data Demo
              </span>
            )}
            {!snapshot.budgetAssessed && (
              <span className="brutal-badge bg-accent-amber">
                Budget not assessed
              </span>
            )}
          </div>
          <Link
            href={`/questionnaire?category=${snapshot.category}&fromMatchId=${encodeURIComponent(snapshot.id)}`}
            className="brutal-button bg-surface px-4 py-1.5 text-sm"
          >
            Edit Questionnaire
          </Link>
        </div>
        <p className="font-mono text-xs text-muted">
          Snapshot ID: {snapshot.id} · Weights: {snapshot.weightsVersion} ·
          Catalog: {snapshot.catalogVersion}
        </p>
        {snapshot.clarifications.map((note, idx) => (
          <p
            key={idx}
            className="border-2 border-foreground bg-accent-amber px-3 py-2 text-xs font-semibold"
          >
            {note}
          </p>
        ))}
      </section>

      {snapshot.zeroMatchExplanation && (
        <section className="brutal-card bg-accent-coral p-6">
          <h2 className="text-xl font-extrabold">No passing matches</h2>
          <p className="mt-2 text-sm leading-6">
            {snapshot.zeroMatchExplanation}
          </p>
        </section>
      )}

      {shortlisted.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-black">
            Shortlist (PASS · Ranked up to 5)
          </h2>
          <div className="grid gap-4">
            {shortlisted.map((item) => (
              <article
                key={item.id}
                className="brutal-card flex flex-col gap-4 bg-surface p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <span className="brutal-badge bg-accent-mint">
                        #{item.rank} · PASS
                      </span>
                      {item.isSynthetic && (
                        <span className="brutal-badge bg-accent-sky">
                          Sample Data
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-xl font-extrabold">
                      {item.productName} — {item.variantName}
                    </h3>
                    <p className="text-xs font-semibold text-muted">
                      {item.insurerName} · UIN {item.uin ?? "N/A"} · Reviewed{" "}
                      {item.reviewedAt?.slice(0, 10) ?? "N/A"}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <div className="border-2 border-foreground bg-accent-yellow px-4 py-2 text-center font-mono">
                      <div className="text-xs font-bold uppercase">Score</div>
                      <div className="text-2xl font-black">
                        {item.score !== null ? `${item.score}%` : "Unranked"}
                      </div>
                      <div className="text-[11px]">
                        Evidence: {Math.round(item.evidenceCoverage * 100)}%
                      </div>
                    </div>
                    <BookmarkButton
                      policyVersionId={item.policyVersionId}
                      policyVariantId={item.policyVariantId}
                      initialBookmarkId={
                        bookmarkByVariant.get(item.policyVariantId) ?? null
                      }
                      canBookmark={!session.isAnonymous}
                    />
                  </div>
                </div>

                {item.componentScores.length > 0 && (
                  <div className="border-2 border-foreground bg-background p-3">
                    <div className="font-mono text-xs font-bold uppercase">
                      Why Matched
                    </div>
                    <ul className="mt-1 flex flex-col gap-1 text-xs">
                      {item.componentScores.map((comp) => (
                        <li key={comp.dimension}>
                          <span className="font-mono font-bold">
                            {comp.dimension} ({comp.weight}w →{" "}
                            {Math.round(comp.matchValue * 100)}%):
                          </span>{" "}
                          {comp.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {item.matchedPreferences.length > 0 && (
                  <div className="text-sm">
                    <span className="font-bold">Matched:</span>{" "}
                    {item.matchedPreferences.join(" · ")}
                  </div>
                )}
                {item.drawbacks.length > 0 && (
                  <div className="text-sm">
                    <span className="font-bold">Drawbacks:</span>{" "}
                    {item.drawbacks.join(" · ")}
                  </div>
                )}
                {item.missingEvidence.length > 0 && (
                  <div className="border-2 border-foreground bg-accent-amber px-3 py-2 text-xs font-semibold">
                    Missing evidence: {item.missingEvidence.join(" · ")}
                  </div>
                )}

                <div className="border-t-2 border-foreground pt-3 font-mono text-xs">
                  <div className="font-bold uppercase">Rule Sources</div>
                  <ul className="mt-2 flex flex-col gap-1">
                    {item.ruleChecks.map((check) => (
                      <li key={check.ruleKey}>
                        [{check.status}] {check.reason}
                        {check.documentId && check.evidencePage !== null && (
                          <Link
                            href={`/evidence/${check.documentId}?page=${check.evidencePage}`}
                            className="ml-2 font-bold underline"
                          >
                            Open p.{check.evidencePage}, §
                            {check.evidenceSection}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {needsVerification.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-black">
            Needs Verification (Kept Separate)
          </h2>
          <div className="grid gap-4">
            {needsVerification.map((item) => (
              <article
                key={item.id}
                className="brutal-card flex flex-col gap-2 bg-accent-amber p-5"
              >
                <div className="flex flex-wrap gap-2">
                  <span className="brutal-badge bg-surface">
                    NEEDS_VERIFICATION
                  </span>
                  {item.isSynthetic && (
                    <span className="brutal-badge bg-accent-sky">
                      Sample Data
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-extrabold">
                  {item.productName} — {item.variantName}
                </h3>
                <ul className="font-mono text-xs">
                  {item.ruleChecks
                    .filter((c) => c.status === "UNKNOWN")
                    .map((check) => (
                      <li key={check.ruleKey}>• {check.reason}</li>
                    ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      )}

      {failed.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-black">Excluded (Failed Hard Rules)</h2>
          <div className="grid gap-4">
            {failed.map((item) => (
              <article
                key={item.id}
                className="brutal-card flex flex-col gap-2 bg-surface p-5"
              >
                <div className="flex flex-wrap gap-2">
                  <span className="brutal-badge bg-accent-coral">FAIL</span>
                  {item.isSynthetic && (
                    <span className="brutal-badge bg-accent-sky">
                      Sample Data
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-extrabold">
                  {item.productName} — {item.variantName}
                </h3>
                <ul className="font-mono text-xs">
                  {item.ruleChecks
                    .filter((c) => c.status === "FAIL")
                    .map((check) => (
                      <li key={check.ruleKey}>
                        • {check.reason}
                        {check.documentId && check.evidencePage !== null && (
                          <Link
                            href={`/evidence/${check.documentId}?page=${check.evidencePage}`}
                            className="ml-2 font-bold underline"
                          >
                            p.{check.evidencePage}, §{check.evidenceSection}
                          </Link>
                        )}
                      </li>
                    ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      )}

      <MatchComparePanel matchId={snapshot.id} options={compareOptions} />
    </div>
  );
}

export default function MatchSnapshotPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-12">
      <header className="border-b-2 border-foreground pb-4">
        <h1 className="text-3xl font-black tracking-tight">
          Preliminary Match Snapshot
        </h1>
      </header>
      <Suspense
        fallback={
          <div className="brutal-card p-6 font-mono text-sm">
            Loading match snapshot...
          </div>
        }
      >
        <MatchSnapshotBody params={params} />
      </Suspense>
    </main>
  );
}
