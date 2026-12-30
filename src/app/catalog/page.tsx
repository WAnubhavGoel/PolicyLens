import Link from "next/link";
import { Suspense } from "react";
import { policyCategorySchema, type PolicyCategory } from "@/contracts/catalog";
import { getPublicCatalog } from "@/server/catalog/queries";

const CATEGORY_TABS: Array<{ label: string; value: PolicyCategory | "ALL" }> = [
  { label: "All Categories", value: "ALL" },
  { label: "Health", value: "HEALTH" },
  { label: "Term Life", value: "TERM_LIFE" },
  { label: "Motor", value: "MOTOR" },
];

function categoryLabel(category: PolicyCategory): string {
  if (category === "TERM_LIFE") {
    return "Term Life";
  }
  if (category === "MOTOR") {
    return "Motor";
  }
  return "Health";
}

function formatInr(amount: number | null): string {
  if (amount === null) {
    return "—";
  }
  return `₹${amount.toLocaleString("en-IN")}`;
}

async function CatalogContent({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  const params = await searchParams;
  const parsedCategory = policyCategorySchema.safeParse(params.category);
  const selectedCategory = parsedCategory.success
    ? parsedCategory.data
    : undefined;

  const catalog = await getPublicCatalog({
    category: selectedCategory,
    journey: "find",
  });

  if (!catalog) {
    return (
      <div className="brutal-card bg-accent-coral p-6">
        <h2 className="text-xl font-extrabold">Database URL not configured</h2>
        <p className="mt-2 text-sm">
          Add <code>DATABASE_URL</code> to <code>.env</code>, run{" "}
          <code>npm run catalog:seed</code>, and refresh this page.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="grid gap-4 sm:grid-cols-3">
        {(["HEALTH", "TERM_LIFE", "MOTOR"] satisfies PolicyCategory[]).map(
          (category) => (
            <div key={category} className="brutal-card bg-surface p-4">
              <div className="font-mono text-xs font-bold uppercase text-muted">
                {categoryLabel(category)}
              </div>
              <div className="mt-2 text-2xl font-black">
                {catalog.counts[category].realDrafts} Drafts
              </div>
              <div className="mt-1 text-xs font-semibold">
                + {catalog.counts[category].reviewedFixtures} Synthetic Fixture
                {catalog.counts[category].reviewedFixtures === 1 ? "" : "s"}
              </div>
            </div>
          ),
        )}
      </section>

      <nav aria-label="Category filter" className="flex flex-wrap gap-3">
        {CATEGORY_TABS.map((tab) => {
          const isActive = (selectedCategory ?? "ALL") === tab.value;
          const href =
            tab.value === "ALL" ? "/catalog" : `/catalog?category=${tab.value}`;

          return (
            <Link
              key={tab.value}
              href={href}
              className={`brutal-button text-sm ${
                isActive ? "bg-accent-yellow" : "bg-surface"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-black">
            Eligible Reviewed Entries (Fixtures)
          </h2>
          <span className="brutal-badge bg-accent-sky">Sample Data Only</span>
        </div>

        {catalog.eligibleVersions.length === 0 ? (
          <div className="brutal-card p-6 text-sm text-muted">
            No reviewed entries loaded yet. Run{" "}
            <code>npm run catalog:seed</code> to seed the catalog.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {catalog.eligibleVersions.map((entry) => (
              <article
                key={entry.id}
                className="brutal-card flex flex-col gap-3 bg-surface p-5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="brutal-badge bg-accent-sky">
                    Sample Data
                  </span>
                  <span className="brutal-badge bg-accent-mint">
                    {categoryLabel(entry.category)}
                  </span>
                </div>
                <div>
                  <h3 className="text-lg font-extrabold">
                    {entry.productName}
                  </h3>
                  <p className="text-xs font-semibold text-muted">
                    {entry.insurerName} · UIN {entry.uin ?? "N/A"}
                  </p>
                </div>
                {entry.variants.map((variant) => (
                  <div
                    key={variant.id}
                    className="border-t-2 border-foreground pt-3 font-mono text-xs"
                  >
                    <div className="font-bold">{variant.name}</div>
                    <div className="mt-1">
                      Cover: {formatInr(variant.minCoverInr)} –{" "}
                      {formatInr(variant.maxCoverInr)}
                    </div>
                    <div>Rules reviewed: {variant.ruleCount}</div>
                  </div>
                ))}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-black">
            Real Private Insurer Drafts (Excluded From Matches)
          </h2>
          <span className="brutal-badge bg-accent-amber">
            Draft · Unverified
          </span>
        </div>
        <p className="text-sm text-muted">
          These official candidates are listed for download and manual review.
          Unknown review or sales status strictly excludes them from matching.
        </p>

        <div className="overflow-x-auto brutal-card bg-surface">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-foreground bg-accent-yellow font-mono text-xs uppercase">
                <th className="p-3">Category</th>
                <th className="p-3">Insurer</th>
                <th className="p-3">Product</th>
                <th className="p-3">Status</th>
                <th className="p-3">Official Source</th>
              </tr>
            </thead>
            <tbody>
              {catalog.draftCandidates.map((draft) => (
                <tr
                  key={draft.id}
                  className="border-b border-foreground/20 last:border-b-0"
                >
                  <td className="p-3 font-mono text-xs font-bold">
                    {categoryLabel(draft.category)}
                  </td>
                  <td className="p-3 font-semibold">{draft.insurerName}</td>
                  <td className="p-3">{draft.productName}</td>
                  <td className="p-3">
                    <span className="brutal-badge bg-accent-amber">
                      {draft.reviewState} / {draft.newBusinessStatus}
                    </span>
                  </td>
                  <td className="p-3">
                    <a
                      href={draft.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-xs font-bold underline"
                    >
                      Open source
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-12">
      <header className="flex flex-col gap-2 border-b-2 border-foreground pb-6">
        <span className="brutal-badge w-fit bg-accent-yellow">
          Catalog · Phase 2
        </span>
        <h1 className="text-4xl font-black tracking-tight">
          Private Insurer Catalog (Health, Term Life &amp; Motor)
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-muted">
          Target v1 corpus: 5 Health, 5 Term Life, and 5 Motor private insurer
          products. Only reviewed entries with confirmed sales status are
          eligible for matching.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="brutal-card p-6 font-mono text-sm">
            Loading catalog...
          </div>
        }
      >
        <CatalogContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
