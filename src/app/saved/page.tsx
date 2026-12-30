import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RemoveBookmarkButton } from "@/components/bookmark-button";
import { getServerSession } from "@/server/http/session";
import { getPrisma } from "@/server/lib/db";
import { listOwnedMatches } from "@/server/recommendation/matches";

async function SavedBody() {
  const session = await getServerSession();

  if (!session) {
    redirect("/sign-in");
  }

  const matches = await listOwnedMatches(session.userId);
  const bookmarks = session.isAnonymous
    ? []
    : await getPrisma().bookmark.findMany({
        where: { ownerId: session.userId },
        orderBy: { createdAt: "desc" },
        include: {
          policyVersion: {
            include: {
              product: { include: { insurer: true } },
            },
          },
          policyVariant: { select: { name: true } },
        },
      });

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-black">Saved Match Snapshots</h2>
          <Link
            href="/questionnaire"
            className="brutal-button bg-accent-yellow px-4 py-1.5 text-sm"
          >
            New Screening
          </Link>
        </div>

        {matches.length === 0 ? (
          <div className="brutal-card bg-surface p-6 text-sm text-muted">
            No match snapshots yet. Start a screening or try the sample demo.
          </div>
        ) : (
          <div className="grid gap-3">
            {matches.map((match) => (
              <Link
                key={match.id}
                href={`/matches/${match.id}`}
                className="brutal-card flex flex-wrap items-center justify-between gap-3 bg-surface p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="brutal-badge bg-accent-yellow">
                    {match.category}
                  </span>
                  {match.isDemo && (
                    <span className="brutal-badge bg-accent-sky">
                      Sample Data
                    </span>
                  )}
                  <span className="font-mono text-xs text-muted">
                    {match.createdAt.slice(0, 16).replace("T", " ")} UTC
                  </span>
                </div>
                <div className="font-mono text-xs font-bold">
                  {match.shortlistedCount} PASS · {match.needsVerificationCount}{" "}
                  review
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-black">Bookmarked Variants</h2>
        {session.isAnonymous ? (
          <div className="brutal-card bg-accent-amber p-5 text-sm">
            Bookmarks persist only for signed-in Google accounts.{" "}
            <Link href="/sign-in" className="font-bold underline">
              Sign in with Google
            </Link>{" "}
            to keep bookmarks across devices.
          </div>
        ) : bookmarks.length === 0 ? (
          <div className="brutal-card bg-surface p-6 text-sm text-muted">
            No bookmarks saved yet. Open a match snapshot to bookmark a plan
            variant.
          </div>
        ) : (
          <div className="grid gap-3">
            {bookmarks.map((bookmark) => (
              <div
                key={bookmark.id}
                className="brutal-card flex flex-wrap items-center justify-between gap-3 bg-surface p-4"
              >
                <div>
                  <div className="flex flex-wrap gap-2">
                    <span className="brutal-badge bg-accent-mint">
                      {bookmark.policyVersion.product.category}
                    </span>
                    {bookmark.policyVersion.product.isSynthetic && (
                      <span className="brutal-badge bg-accent-sky">
                        Sample Data
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-extrabold">
                    {bookmark.policyVersion.product.name} —{" "}
                    {bookmark.policyVariant.name}
                  </div>
                  <div className="font-mono text-xs text-muted">
                    {bookmark.policyVersion.product.insurer.name} · UIN{" "}
                    {bookmark.policyVersion.uin ?? "N/A"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={`/existing-policy?versionId=${encodeURIComponent(bookmark.policyVersionId)}`}
                    className="font-mono text-xs font-bold underline"
                  >
                    Inspect Version
                  </Link>
                  <RemoveBookmarkButton bookmarkId={bookmark.id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function SavedPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-12">
      <header className="border-b-2 border-foreground pb-4">
        <span className="brutal-badge bg-accent-mint">Saved · Phase 5</span>
        <h1 className="mt-2 text-3xl font-black tracking-tight">
          Saved Results &amp; Bookmarks
        </h1>
      </header>
      <Suspense
        fallback={
          <div className="brutal-card p-6 font-mono text-sm">
            Loading saved items...
          </div>
        }
      >
        <SavedBody />
      </Suspense>
    </main>
  );
}
