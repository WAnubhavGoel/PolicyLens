"use client";

import Link from "next/link";
import { useState } from "react";
import type { RuleCheckRecord } from "@/contracts/matching";

type CompareOption = {
  policyVariantId: string;
  productName: string;
  variantName: string;
  status: "PASS" | "FAIL" | "NEEDS_VERIFICATION";
};

type ComparedVariant = {
  policyVariantId: string;
  productName: string;
  variantName: string;
  status: string;
  score: number | null;
  matchedPreferences: string[];
  drawbacks: string[];
  ruleChecks: RuleCheckRecord[];
};

export function MatchComparePanel({
  matchId,
  options,
}: {
  matchId: string;
  options: CompareOption[];
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [matrix, setMatrix] = useState<ComparedVariant[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (options.length < 2) {
    return null;
  }

  function toggleVariant(variantId: string) {
    setError(null);
    if (selectedIds.includes(variantId)) {
      setSelectedIds(selectedIds.filter((id) => id !== variantId));
      return;
    }
    if (selectedIds.length >= 3) {
      setError("Pick up to 3 plans to compare.");
      return;
    }
    setSelectedIds([...selectedIds, variantId]);
  }

  async function runCompare() {
    if (selectedIds.length < 2) {
      setError("Pick at least 2 plans to compare.");
      return;
    }

    setLoading(true);
    setError(null);

    const response = await fetch(`/api/v1/matches/${matchId}/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantIds: selectedIds }),
    });

    const data = await response.json();
    if (!response.ok) {
      setError(data.message ?? "Could not compare selected plans.");
      setLoading(false);
      return;
    }

    setMatrix(data.variants);
    setLoading(false);
  }

  return (
    <section className="brutal-card flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black">Compare plans</h2>
          <p className="text-xs text-muted">Pick 2 or 3 plans side by side.</p>
        </div>
        <button
          type="button"
          onClick={runCompare}
          disabled={loading || selectedIds.length < 2}
          className="brutal-button bg-accent-yellow px-4 py-1.5 text-sm disabled:opacity-50"
        >
          {loading ? "Comparing..." : `Compare (${selectedIds.length})`}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = selectedIds.includes(option.policyVariantId);
          return (
            <label
              key={option.policyVariantId}
              className={`flex cursor-pointer items-center gap-2 rounded-full border-2 border-foreground px-3.5 py-1.5 text-xs font-bold ${
                checked ? "bg-accent-sky" : "bg-background"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleVariant(option.policyVariantId)}
                className="h-3.5 w-3.5"
              />
              {option.productName}
            </label>
          );
        })}
      </div>

      {error && (
        <p className="rounded-lg border-2 border-foreground bg-accent-coral px-3 py-2 text-xs font-semibold">
          {error}
        </p>
      )}

      {matrix && (
        <div className="overflow-x-auto rounded-lg border-2 border-foreground">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b-2 border-foreground bg-accent-yellow">
                <th className="p-3 font-bold">Detail</th>
                {matrix.map((variant) => (
                  <th key={variant.policyVariantId} className="p-3 font-black">
                    {variant.productName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-foreground/15">
                <td className="p-3 font-bold">Match Score</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3 font-bold">
                    {v.score !== null ? `${v.score}%` : v.status}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-foreground/15">
                <td className="p-3 font-bold">What matches</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    {v.matchedPreferences.join(" · ") || "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-foreground/15">
                <td className="p-3 font-bold">Watch out</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    {v.drawbacks.join(" · ") || "—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-bold">Sources</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    <div className="flex flex-wrap gap-2">
                      {v.ruleChecks
                        .filter((c) => c.documentId && c.evidencePage !== null)
                        .map((check) => (
                          <Link
                            key={check.ruleKey}
                            href={`/evidence/${check.documentId}?page=${check.evidencePage}`}
                            className="font-semibold underline"
                          >
                            p.{check.evidencePage}
                          </Link>
                        ))}
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
