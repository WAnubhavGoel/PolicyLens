import Link from "next/link";
import { Suspense } from "react";
import { isDatabaseConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";

async function ExistingPolicyBody({
  searchParams,
}: {
  searchParams: Promise<{ versionId?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return (
      <div className="brutal-card bg-accent-coral p-6">
        <h2 className="text-xl font-extrabold">Database URL not configured</h2>
        <p className="mt-2 text-sm">
          Add <code>DATABASE_URL</code> to <code>.env</code> to browse supported
          policy versions.
        </p>
      </div>
    );
  }

  const params = await searchParams;
  const prisma = getPrisma();

  // Supports archived versions when clearly labelled (per PolicyLens Section 2).
  const versions = await prisma.policyVersion.findMany({
    where: { reviewState: "REVIEWED" },
    include: {
      product: { include: { insurer: true } },
      documents: { orderBy: { revision: "desc" } },
      variants: {
        include: {
          rules: {
            where: { reviewState: "REVIEWED" },
            orderBy: { evidencePage: "asc" },
          },
        },
        orderBy: { variantKey: "asc" },
      },
    },
    orderBy: [{ product: { category: "asc" } }, { product: { name: "asc" } }],
  });

  const selected =
    versions.find((item) => item.id === params.versionId) ??
    versions[0] ??
    null;

  return (
    <div className="flex flex-col gap-6">
      <section className="brutal-card flex flex-col gap-4 bg-surface p-6">
        <h2 className="text-xl font-extrabold">
          1. Select your supported policy version
        </h2>
        <p className="text-xs text-muted">
          No personal policy upload, eligibility check, or questionnaire. Select
          insurer, product, UIN, and version to lock answers and evidence.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          {versions.map((version) => {
            const isSelected = selected?.id === version.id;
            return (
              <Link
                key={version.id}
                href={`/existing-policy?versionId=${encodeURIComponent(version.id)}`}
                className={`border-2 border-foreground p-4 text-left ${
                  isSelected ? "bg-accent-yellow" : "bg-background"
                }`}
              >
                <div className="flex flex-wrap gap-2">
                  <span className="brutal-badge bg-accent-mint">
                    {version.product.category}
                  </span>
                  {version.product.isSynthetic && (
                    <span className="brutal-badge bg-accent-sky">
                      Sample Data
                    </span>
                  )}
                  {version.isArchived && (
                    <span className="brutal-badge bg-accent-amber">
                      Archived
                    </span>
                  )}
                </div>
                <div className="mt-2 font-extrabold">
                  {version.product.insurer.name} — {version.product.name}
                </div>
                <div className="mt-1 font-mono text-xs">
                  UIN: {version.uin ?? "N/A"} · Version: {version.versionLabel}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {selected && (
        <section className="brutal-card flex flex-col gap-5 bg-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-foreground pb-4">
            <div>
              <h2 className="text-2xl font-black">{selected.product.name}</h2>
              <p className="font-mono text-xs text-muted">
                {selected.product.insurer.name} · UIN {selected.uin ?? "N/A"} ·
                Version {selected.versionLabel} · Reviewed{" "}
                {selected.reviewedAt?.toISOString().slice(0, 10) ?? "N/A"}
              </p>
            </div>
            <span className="brutal-badge bg-accent-sky">
              Grounded chat arrives in Phases 6–7
            </span>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase">Documents</h3>
            <div className="mt-2 flex flex-col gap-2">
              {selected.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-2 border-foreground p-3 font-mono text-xs"
                >
                  <span>
                    {doc.docType} r{doc.revision} ({doc.reviewState})
                  </span>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href={`/evidence/${doc.id}?page=1`}
                      className="font-bold underline"
                    >
                      Open Evidence View
                    </Link>
                    <a
                      href={doc.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline"
                    >
                      Official Source
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-black uppercase">
              Variants &amp; Reviewed Clause Facts
            </h3>
            <div className="mt-2 flex flex-col gap-4">
              {selected.variants.map((variant) => (
                <div
                  key={variant.id}
                  className="border-2 border-foreground bg-background p-4"
                >
                  <div className="font-extrabold">{variant.name}</div>
                  {variant.rules.length === 0 ? (
                    <p className="mt-1 text-xs text-muted">
                      No reviewed rule facts recorded for this variant yet.
                    </p>
                  ) : (
                    <ul className="mt-2 flex flex-col gap-1 font-mono text-xs">
                      {variant.rules.map((rule) => (
                        <li
                          key={rule.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span>
                            [{rule.kind}] {rule.ruleKey}
                          </span>
                          <Link
                            href={`/evidence/${rule.id}`}
                            className="font-bold underline"
                          >
                            PDF p.{rule.evidencePage}, §{rule.evidenceSection}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default function ExistingPolicyPage({
  searchParams,
}: {
  searchParams: Promise<{ versionId?: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-2 border-b-2 border-foreground pb-6">
        <span className="brutal-badge w-fit bg-accent-sky">
          Understand an Existing Policy · Phase 5
        </span>
        <h1 className="text-4xl font-black tracking-tight">
          Inspect a Supported Policy Version
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted">
          Restricts documentation and clause references strictly to one chosen
          insurer, product, UIN, and version. Real private insurer drafts are
          excluded until reviewed.
        </p>
      </header>
      <Suspense
        fallback={
          <div className="brutal-card p-6 font-mono text-sm">
            Loading supported policies...
          </div>
        }
      >
        <ExistingPolicyBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
