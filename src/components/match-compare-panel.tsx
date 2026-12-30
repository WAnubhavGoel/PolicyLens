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
  policyVersionId: string;
  policyVariantId: string;
  productName: string;
  variantName: string;
  insurerName: string;
  uin: string | null;
  isSynthetic: boolean;
  status: string;
  rank: number | null;
  score: number | null;
  evidenceCoverage: number;
  matchedPreferences: string[];
  missingEvidence: string[];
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
      setError("Select at most 3 plans to compare.");
      return;
    }
    setSelectedIds([...selectedIds, variantId]);
  }

  async function runCompare() {
    if (selectedIds.length < 2) {
      setError("Select 2 or 3 plans to compare.");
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
    <section className="brutal-card flex flex-col gap-4 bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">Compare 2–3 Plans Side by Side</h2>
          <p className="text-xs text-muted">
            Select plans from this saved snapshot to compare facts and source
            pages.
          </p>
        </div>
        <button
          type="button"
          onClick={runCompare}
          disabled={loading || selectedIds.length < 2}
          className="brutal-button bg-accent-yellow text-sm disabled:opacity-50"
        >
          {loading
            ? "Comparing..."
            : `Compare Selected (${selectedIds.length}/3)`}
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        {options.map((option) => {
          const checked = selectedIds.includes(option.policyVariantId);
          return (
            <label
              key={option.policyVariantId}
              className={`flex cursor-pointer items-center gap-2 border-2 border-foreground px-3 py-2 text-xs font-bold ${
                checked ? "bg-accent-sky" : "bg-background"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleVariant(option.policyVariantId)}
                className="h-4 w-4"
              />
              <span>
                {option.productName} ({option.status})
              </span>
            </label>
          );
        })}
      </div>

      {error && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-xs font-semibold">
          {error}
        </p>
      )}

      {matrix && (
        <div className="overflow-x-auto border-2 border-foreground">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b-2 border-foreground bg-accent-yellow">
                <th className="p-3 font-mono uppercase">Field</th>
                {matrix.map((variant) => (
                  <th key={variant.policyVariantId} className="p-3 font-black">
                    {variant.productName} — {variant.variantName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-foreground/20">
                <td className="p-3 font-bold">Status / Score</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3 font-mono">
                    {v.status} · {v.score !== null ? `${v.score}%` : "Unranked"}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-foreground/20">
                <td className="p-3 font-bold">Evidence Coverage</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3 font-mono">
                    {Math.round(v.evidenceCoverage * 100)}%
                  </td>
                ))}
              </tr>
              <tr className="border-b border-foreground/20">
                <td className="p-3 font-bold">Matched Preferences</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    {v.matchedPreferences.join(" · ") || "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-foreground/20">
                <td className="p-3 font-bold">Drawbacks</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    {v.drawbacks.join(" · ") || "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-foreground/20">
                <td className="p-3 font-bold">Missing Evidence</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    {v.missingEvidence.join(" · ") || "None"}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-bold">Rule Evidence Links</td>
                {matrix.map((v) => (
                  <td key={v.policyVariantId} className="p-3">
                    <ul className="flex flex-col gap-1 font-mono">
                      {v.ruleChecks.map((check) => (
                        <li key={check.ruleKey}>
                          [{check.status}] {check.ruleKey}{" "}
                          {check.documentId && check.evidencePage !== null && (
                            <Link
                              href={`/evidence/${check.documentId}?page=${check.evidencePage}`}
                              className="underline"
                            >
                              p.{check.evidencePage}
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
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
