import Link from "next/link";

const DEMO_OPTIONS = [
  {
    category: "HEALTH",
    title: "Health Insurance",
    sample: "Family floater · Self (34), Spouse (32), Parent (55) · ₹10L cover",
    accent: "bg-accent-mint",
  },
  {
    category: "TERM_LIFE",
    title: "Term Life Insurance",
    sample: "Individual · Age 32 · ₹1 Crore cover · 30-year duration",
    accent: "bg-accent-yellow",
  },
  {
    category: "MOTOR",
    title: "Motor Insurance",
    sample: "Comprehensive · 3-year-old private car · ₹8L IDV · Zero-dep",
    accent: "bg-accent-sky",
  },
];

export default function DemoPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-16">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="brutal-badge bg-accent-sky">Interactive Demo</span>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
          Which insurance do you want to try?
        </h1>
        <p className="max-w-lg text-sm leading-6 text-muted sm:text-base">
          Pick one below. We&apos;ll open its short questionnaire with editable
          sample answers so you can see matching plans, compare them, and ask
          questions right away.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {DEMO_OPTIONS.map((option) => (
          <Link
            key={option.category}
            href={`/questionnaire?category=${option.category}&demo=true`}
            className="brutal-card flex flex-col gap-3 p-6 transition-transform hover:-translate-y-0.5"
          >
            <span
              className={`h-3 w-12 rounded-full border border-foreground ${option.accent}`}
            />
            <h2 className="text-xl font-black">{option.title}</h2>
            <p className="text-sm leading-6 text-muted">{option.sample}</p>
            <span className="mt-auto pt-3 text-sm font-bold underline">
              Try {option.title.replace(" Insurance", "")} →
            </span>
          </Link>
        ))}
      </div>

      <div className="text-center">
        <Link href="/" className="text-sm font-bold text-muted underline">
          ← Back home
        </Link>
      </div>
    </main>
  );
}
