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
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">Your Searches</h2>
          <Link href="/" className="text-sm font-bold underline">
            + New search
          </Link>
        </div>

        {matches.length === 0 ? (
          <div className="brutal-card p-6 text-sm text-muted">
            No saved searches yet.
          </div>
        ) : (
          <div className="grid gap-3">
            {matches.map((match) => (
              <Link
                key={match.id}
                href={`/matches/${match.id}`}
                className="brutal-card flex items-center justify-between gap-3 p-4"
              >
                <div className="flex items-center gap-2">
                  <span className="brutal-badge bg-accent-yellow">
                    {match.category}
                  </span>
                  <span className="text-xs text-muted">
                    {match.createdAt.slice(0, 10)}
                  </span>
                </div>
                <span className="text-xs font-bold">
                  {match.shortlistedCount} match
                  {match.shortlistedCount === 1 ? "" : "es"} →
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {!session.isAnonymous && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-black">Bookmarked Plans</h2>
          {bookmarks.length === 0 ? (
            <div className="brutal-card p-6 text-sm text-muted">
              No bookmarks saved yet.
            </div>
          ) : (
            <div className="grid gap-3">
              {bookmarks.map((bookmark) => (
                <div
                  key={bookmark.id}
                  className="brutal-card flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div>
                    <div className="font-extrabold">
                      {bookmark.policyVersion.product.name}
                    </div>
                    <div className="text-xs text-muted">
                      {bookmark.policyVersion.product.insurer.name} ·{" "}
                      {bookmark.policyVariant.name}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Link
                      href={`/existing-policy?versionId=${encodeURIComponent(bookmark.policyVersionId)}`}
                      className="text-xs font-bold underline"
                    >
                      View
                    </Link>
                    <RemoveBookmarkButton bookmarkId={bookmark.id} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default function SavedPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <h1 className="text-3xl font-black tracking-tight">Saved</h1>
      <Suspense
        fallback={
          <div className="brutal-card p-6 text-sm text-muted">Loading...</div>
        }
      >
        <SavedBody />
      </Suspense>
    </main>
  );
}
