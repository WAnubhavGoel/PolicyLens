import Link from "next/link";
import { Suspense } from "react";
import { TryDemoButton } from "@/components/try-demo-button";
import { getServerSession } from "@/server/http/session";

async function DemoAction() {
  const session = await getServerSession();
  return <TryDemoButton hasSession={session !== null} />;
}

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-4 border-b-2 border-foreground pb-8">
        <div className="flex flex-wrap items-center gap-3">
          <span className="brutal-badge bg-accent-yellow">PolicyLens</span>
          <span className="brutal-badge bg-accent-mint">Phase 5 Complete</span>
          <span className="brutal-badge bg-surface font-mono">
            India · Health, Term Life &amp; Motor
          </span>
        </div>

        <h1 className="max-w-3xl text-4xl font-black tracking-tight sm:text-5xl">
          Shortlist policies and check clauses with clear source evidence.
        </h1>

        <p className="max-w-2xl text-lg leading-7 text-muted">
          Built for private Indian Health, Term Life, and Motor plans. Every
          rule and explanation links back to reviewed official documents—never
          invented quotes or unverified claims.
        </p>

        <div className="flex flex-wrap items-start gap-4 pt-2">
          <Suspense
            fallback={
              <span className="brutal-button bg-accent-sky opacity-60">
                Try Demo (Sample Data)
              </span>
            }
          >
            <DemoAction />
          </Suspense>
          <Link
            href="/questionnaire"
            className="brutal-button bg-accent-yellow text-foreground"
          >
            Find a Policy
          </Link>
          <Link
            href="/existing-policy"
            className="brutal-button bg-surface text-foreground"
          >
            Understand an Existing Policy
          </Link>
          <Link
            href="/sign-in"
            className="brutal-button bg-surface text-foreground"
          >
            Sign In
          </Link>
        </div>
      </header>

      <section className="grid gap-6 md:grid-cols-2">
        <article className="brutal-card flex flex-col gap-3 p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">Find a New Policy</h2>
            <span className="brutal-badge bg-accent-mint">Live</span>
          </div>
          <p className="text-sm leading-6 text-muted">
            Start with the editable sample household demo or fill the 3-step
            questionnaire. Hard rules filter passing variants first, then
            transparent weights rank up to 5 plans into an immutable snapshot.
          </p>
          <div className="mt-auto flex flex-wrap gap-2 pt-2 font-mono text-xs">
            <span className="brutal-badge bg-accent-mint">PASS</span>
            <span className="brutal-badge bg-accent-amber">
              NEEDS_VERIFICATION
            </span>
            <span className="brutal-badge bg-accent-coral">FAIL</span>
          </div>
        </article>

        <article className="brutal-card flex flex-col gap-3 p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">
              Understand an Existing Policy
            </h2>
            <span className="brutal-badge bg-accent-sky">Inspector Live</span>
          </div>
          <p className="text-sm leading-6 text-muted">
            Pick an insurer, product, UIN, and version to inspect official links
            and reviewed clause excerpts without uploading personal policies.
            Grounded chat arrives in Phases 6–7.
          </p>
          <p className="mt-auto pt-2 font-mono text-xs font-semibold">
            Scope-locked citations · Archived versions clearly labelled
          </p>
        </article>
      </section>

      <section className="brutal-card p-6">
        <h2 className="text-lg font-extrabold">Platform Status</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 font-mono text-sm">
          <div className="border-2 border-foreground bg-accent-mint p-3">
            <div className="font-bold">Demo &amp; Compare</div>
            <div className="text-xs">2–3 plan fact matrix</div>
          </div>
          <div className="border-2 border-foreground bg-accent-mint p-3">
            <div className="font-bold">Bookmarks &amp; Saved</div>
            <div className="text-xs">Signed-in persistence</div>
          </div>
          <div className="border-2 border-foreground bg-accent-sky p-3">
            <div className="font-bold">Evidence Viewer</div>
            <div className="text-xs">PDF page &amp; section links</div>
          </div>
          <div className="border-2 border-foreground bg-accent-yellow p-3">
            <div className="font-bold">15 Real Drafts</div>
            <div className="text-xs">5 Health · 5 Term · 5 Motor</div>
          </div>
        </div>
      </section>
    </main>
  );
}
