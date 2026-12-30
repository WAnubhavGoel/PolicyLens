"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function TransferOfferCard({
  offerId,
  expiresAtLabel,
}: {
  offerId: string;
  expiresAtLabel: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submitAction(action: "accept" | "dismiss") {
    setLoading(true);
    setMessage(null);

    const response = await fetch("/api/v1/account/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offerId, action }),
    });

    const data = await response.json();

    if (!response.ok) {
      setMessage(data.message ?? "Could not complete request.");
      setLoading(false);
      return;
    }

    setLoading(false);
    router.refresh();
  }

  return (
    <div className="brutal-card flex flex-col gap-3 bg-accent-sky p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-extrabold">
          Carry over your previous guest session?
        </h3>
        <span className="brutal-badge bg-surface font-mono">
          Expires {expiresAtLabel}
        </span>
      </div>
      <p className="text-sm leading-6">
        Nothing is merged automatically. Confirm to transfer owned data to this
        account, rotate your session, and invalidate guest access.
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => submitAction("accept")}
          disabled={loading}
          className="brutal-button bg-accent-mint text-foreground disabled:opacity-60"
        >
          Carry Over &amp; Remove Guest
        </button>
        <button
          type="button"
          onClick={() => submitAction("dismiss")}
          disabled={loading}
          className="brutal-button bg-surface text-foreground disabled:opacity-60"
        >
          Skip Carryover
        </button>
      </div>
      {message && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
          {message}
        </p>
      )}
    </div>
  );
}

export function DeleteMyDataControl() {
  const router = useRouter();
  const [confirmText, setConfirmText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const response = await fetch("/api/v1/me/data", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: confirmText }),
    });

    const data = await response.json();

    if (!response.ok) {
      setError(data.message ?? "Could not delete account data.");
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <form
      onSubmit={handleDelete}
      className="brutal-card flex flex-col gap-3 border-foreground bg-surface p-6"
    >
      <h2 className="text-lg font-extrabold">Delete My Data</h2>
      <p className="text-sm leading-6 text-muted">
        Immediately deletes your user record, sessions, and any pending transfer
        offers. Type <code className="font-mono font-bold">DELETE</code> to
        confirm.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="delete-confirm" className="sr-only">
          Type DELETE to confirm
        </label>
        <input
          id="delete-confirm"
          type="text"
          value={confirmText}
          onChange={(event) => setConfirmText(event.target.value)}
          placeholder="Type DELETE"
          className="border-2 border-foreground bg-background px-3 py-2 font-mono text-sm focus-visible:outline-3 focus-visible:outline-offset-2"
        />
        <button
          type="submit"
          disabled={loading || confirmText !== "DELETE"}
          className="brutal-button bg-accent-coral text-foreground disabled:opacity-50"
        >
          {loading ? "Deleting..." : "Delete Account Data"}
        </button>
      </div>
      {error && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}
    </form>
  );
}
