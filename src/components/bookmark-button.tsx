"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function BookmarkButton({
  policyVersionId,
  policyVariantId,
  initialBookmarkId,
  canBookmark,
}: {
  policyVersionId: string;
  policyVariantId: string;
  initialBookmarkId: string | null;
  canBookmark: boolean;
}) {
  const router = useRouter();
  const [bookmarkId, setBookmarkId] = useState<string | null>(
    initialBookmarkId,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canBookmark) {
    return (
      <Link
        href="/sign-in"
        className="border-2 border-foreground bg-surface px-3 py-1 text-xs font-bold underline"
      >
        Sign in to bookmark
      </Link>
    );
  }

  async function toggleBookmark() {
    setLoading(true);
    setError(null);

    if (bookmarkId) {
      const response = await fetch(
        `/api/v1/bookmarks?id=${encodeURIComponent(bookmarkId)}`,
        { method: "DELETE" },
      );

      if (!response.ok) {
        setError("Could not remove bookmark.");
        setLoading(false);
        return;
      }

      setBookmarkId(null);
      setLoading(false);
      router.refresh();
      return;
    }

    const response = await fetch("/api/v1/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ policyVersionId, policyVariantId }),
    });

    const data = await response.json();

    if (!response.ok) {
      setError(data.message ?? "Could not save bookmark.");
      setLoading(false);
      return;
    }

    setBookmarkId(data.bookmark.id);
    setLoading(false);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={toggleBookmark}
        disabled={loading}
        className={`border-2 border-foreground px-3 py-1 text-xs font-bold disabled:opacity-50 ${
          bookmarkId ? "bg-accent-mint" : "bg-surface"
        }`}
      >
        {loading ? "Saving..." : bookmarkId ? "Bookmarked" : "Bookmark"}
      </button>
      {error && <span className="text-xs font-bold text-red-700">{error}</span>}
    </div>
  );
}

export function RemoveBookmarkButton({ bookmarkId }: { bookmarkId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function remove() {
    setLoading(true);
    await fetch(`/api/v1/bookmarks?id=${encodeURIComponent(bookmarkId)}`, {
      method: "DELETE",
    });
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={remove}
      disabled={loading}
      className="border-2 border-foreground bg-accent-coral px-3 py-1 text-xs font-bold disabled:opacity-50"
    >
      {loading ? "Removing..." : "Remove"}
    </button>
  );
}
