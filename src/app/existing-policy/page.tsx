import Link from "next/link";
import { Suspense } from "react";
import { PolicyChat } from "@/components/policy-chat";
import { getServerSession } from "@/server/http/session";
import { isDatabaseConfigured } from "@/server/lib/config";
import { getPrisma } from "@/server/lib/db";
import { loadLatestConversation } from "@/server/rag/search";

async function ExistingPolicyBody({
  searchParams,
}: {
  searchParams: Promise<{ versionId?: string }>;
}) {
  if (!isDatabaseConfigured()) {
    return (
      <div className="brutal-card bg-accent-coral p-6 text-sm">
        Database URL is missing from <code>.env</code>.
      </div>
    );
  }

  const params = await searchParams;
  const prisma = getPrisma();
  const session = await getServerSession();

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
  const selectedVariantId = selected?.variants[0]?.id ?? null;
  const chatHistory =
    session && selectedVariantId
      ? await loadLatestConversation({
          ownerId: session.userId,
          existingVariantId: selectedVariantId,
        })
      : { conversationId: null, messages: [] };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {versions.map((version) => {
          const isSelected = selected?.id === version.id;
          return (
            <Link
              key={version.id}
              href={`/existing-policy?versionId=${encodeURIComponent(version.id)}`}
              className={`rounded-xl border-2 border-foreground p-4 ${
                isSelected
                  ? "bg-accent-yellow shadow-[3px_3px_0px_#141414]"
                  : "bg-surface"
              }`}
            >
              <div className="text-xs font-bold uppercase text-muted">
                {version.product.category}
                {version.isArchived ? " · Archived" : ""}
              </div>
              <div className="mt-1 font-black">{version.product.name}</div>
              <div className="text-xs text-muted">
                {version.product.insurer.name}
              </div>
            </Link>
          );
        })}
      </div>

      {selected && (
        <section className="flex flex-col gap-6">
          <div className="brutal-card flex flex-col gap-4 p-6">
            <div>
              <h2 className="text-2xl font-black">{selected.product.name}</h2>
              <p className="text-xs text-muted">
                {selected.product.insurer.name} · UIN {selected.uin ?? "N/A"}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              {selected.documents.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/evidence/${doc.id}?page=1`}
                  className="rounded-lg border-2 border-foreground bg-background px-3 py-1.5 text-xs font-bold hover:underline"
                >
                  Open wording document →
                </Link>
              ))}
            </div>
          </div>

          {selectedVariantId && (
            <PolicyChat
              key={selectedVariantId}
              existingVariantId={selectedVariantId}
              hasSession={session !== null}
              initialConversationId={chatHistory.conversationId}
              initialMessages={chatHistory.messages}
            />
          )}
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
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 pb-20 pt-10">
      <header className="flex flex-col gap-1">
        <Link href="/" className="text-sm font-bold text-muted underline">
          ← Back home
        </Link>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
          Understand an Existing Policy
        </h1>
        <p className="text-sm text-muted">
          Choose your plan below, then ask any question in the chatbox.
        </p>
      </header>
      <Suspense
        fallback={
          <div className="brutal-card p-6 text-sm text-muted">Loading...</div>
        }
      >
        <ExistingPolicyBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
