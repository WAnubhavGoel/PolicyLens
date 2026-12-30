"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function TryDemoButton({ hasSession }: { hasSession: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function startDemo() {
    setLoading(true);
    setError(null);

    if (!hasSession) {
      const guest = await authClient.signIn.anonymous();
      if (guest.error) {
        setError(guest.error.message ?? "Could not start demo guest session.");
        setLoading(false);
        return;
      }
    }

    const response = await fetch("/api/v1/matches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(),
        isDemo: true,
        input: {
          category: "HEALTH",
          coverType: "FAMILY_FLOATER",
          members: [
            { relationship: "SELF", ageYears: 34 },
            { relationship: "SPOUSE", ageYears: 32 },
            { relationship: "PARENT", ageYears: 55 },
          ],
          preferredCoverInr: 1000000,
          maxWaitingMonths: 24,
          wantNoRoomRentLimit: "yes",
          mandatoryRequirements: ["NO_ROOM_RENT_LIMIT"],
          budgetInr: 25000,
          notes: "Fictional sample household demo (editable on next step).",
        },
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      setError(data.message ?? "Could not create demo snapshot.");
      setLoading(false);
      return;
    }

    router.push(`/matches/${data.snapshot.id}`);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={startDemo}
        disabled={loading}
        className="brutal-button bg-accent-sky text-foreground disabled:opacity-60"
      >
        {loading ? "Starting demo..." : "Try Demo (Sample Data)"}
      </button>
      {error && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-xs font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
