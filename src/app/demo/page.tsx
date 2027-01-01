import Link from "next/link";

function CategoryIcon({ category }: { category: string }) {
  if (category === "TERM_LIFE") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6"
        aria-hidden="true"
      >
        <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" />
        <path d="M9.5 12l1.8 1.8 3.4-3.6" />
      </svg>
    );
  }

  if (category === "MOTOR") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-6 w-6"
        aria-hidden="true"
      >
        <path d="M4 13l1.6-4.5A2 2 0 0 1 7.5 7h9a2 2 0 0 1 1.9 1.5L20 13" />
        <path d="M3 13h18v4a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H6v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4z" />
        <circle cx="7.5" cy="14.5" r="0.75" />
        <circle cx="16.5" cy="14.5" r="0.75" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6"
      aria-hidden="true"
    >
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
      <path d="M12 9.5v4" />
      <path d="M10 11.5h4" />
    </svg>
  );
}

const DEMO_OPTIONS = [
  {
    category: "HEALTH",
    title: "Health Insurance",
    accent: "bg-accent-mint",
  },
  {
    category: "TERM_LIFE",
    title: "Term Life Insurance",
    accent: "bg-accent-yellow",
  },
  {
    category: "MOTOR",
    title: "Motor Insurance",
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
            className="brutal-card flex flex-col gap-4 p-6 transition-transform hover:-translate-y-0.5"
          >
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-xl border-2 border-foreground shadow-[2px_2px_0px_#141414] ${option.accent}`}
            >
              <CategoryIcon category={option.category} />
            </span>
            <h2 className="text-xl font-black">{option.title}</h2>
            <span className="mt-auto pt-2 text-sm font-bold underline">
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
