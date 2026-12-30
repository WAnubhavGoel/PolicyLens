import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getEvidenceDetail } from "@/server/catalog/evidence";

async function EvidenceBody({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const parsedPage =
    query.page && Number.isInteger(Number(query.page)) && Number(query.page) > 0
      ? Number(query.page)
      : null;

  const evidence = await getEvidenceDetail(id, parsedPage);

  if (!evidence) {
    notFound();
  }

  return (
    <article className="brutal-card flex flex-col gap-5 bg-surface p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-2">
        <span className="brutal-badge bg-accent-yellow">{evidence.kind}</span>
        <span className="brutal-badge bg-accent-mint">
          {evidence.reviewState}
        </span>
        {evidence.isSynthetic && (
          <span className="brutal-badge bg-accent-sky">Sample Data</span>
        )}
      </div>

      <div>
        <h1 className="text-3xl font-black">{evidence.productName}</h1>
        <p className="mt-1 font-mono text-xs text-muted">
          {evidence.insurerName} · UIN {evidence.uin ?? "N/A"} ·{" "}
          {evidence.docType} r{evidence.revision} · Version{" "}
          {evidence.versionLabel}
        </p>
      </div>

      <dl className="grid gap-3 border-y-2 border-foreground py-4 font-mono text-xs sm:grid-cols-3">
        <div>
          <dt className="font-bold uppercase text-muted">PDF Page</dt>
          <dd className="mt-1 font-bold">{evidence.pageNumber ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-bold uppercase text-muted">Section</dt>
          <dd className="mt-1 font-bold">{evidence.section ?? "—"}</dd>
        </div>
        <div>
          <dt className="font-bold uppercase text-muted">Reviewed Date</dt>
          <dd className="mt-1 font-bold">
            {evidence.reviewedAt?.slice(0, 10) ?? "Pending review"}
          </dd>
        </div>
      </dl>

      {evidence.ruleSummary && (
        <div className="border-2 border-foreground bg-accent-yellow p-4 font-mono text-sm font-bold">
          {evidence.ruleSummary}
        </div>
      )}

      {evidence.pageText ? (
        <div>
          <h2 className="text-sm font-black uppercase">
            Extracted Page Excerpt (p. {evidence.pageNumber})
          </h2>
          <pre className="mt-2 whitespace-pre-wrap border-2 border-foreground bg-background p-4 font-mono text-xs leading-6">
            {evidence.pageText}
          </pre>
        </div>
      ) : (
        <p className="border-2 border-foreground bg-accent-amber p-4 text-sm">
          No reviewed page excerpt is stored for this item. Open the official
          insurer source below.
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <a
          href={evidence.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brutal-button bg-accent-yellow text-sm"
        >
          Open Official Source Link
        </a>
        <Link
          href="/existing-policy"
          className="brutal-button bg-surface text-sm"
        >
          Back to Policy Inspector
        </Link>
      </div>
    </article>
  );
}

export default function EvidencePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <Suspense
        fallback={
          <div className="brutal-card p-6 font-mono text-sm">
            Loading evidence...
          </div>
        }
      >
        <EvidenceBody params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
