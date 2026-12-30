import Link from "next/link";

const POLICY_OPTIONS = [
  {
    category: "HEALTH",
    title: "Health Insurance",
    description:
      "Individual or family cover with waiting period and room-rent checks.",
    accent: "bg-accent-mint",
  },
  {
    category: "TERM_LIFE",
    title: "Term Life Insurance",
    description:
      "Pure life protection matched by age, cover amount, and duration.",
    accent: "bg-accent-yellow",
  },
  {
    category: "MOTOR",
    title: "Motor Insurance",
    description:
      "Private car cover matched by vehicle age, IDV, and zero-dep add-on.",
    accent: "bg-accent-sky",
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-6 py-16 sm:py-20">
      <section className="flex flex-col items-center gap-4 text-center">
        <h1 className="max-w-2xl text-4xl font-black tracking-tight sm:text-5xl">
          Find the right policy. Ask anything about it.
        </h1>
        <p className="max-w-xl text-base leading-7 text-muted sm:text-lg">
          Choose the insurance you need, answer a few quick questions, compare
          matching plans, and ask our assistant with real document citations.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <Link
            href="/demo"
            className="brutal-button bg-accent-yellow text-foreground"
          >
            Try Demo
          </Link>
          <Link
            href="/existing-policy"
            className="brutal-button bg-surface text-foreground"
          >
            Understand an Existing Policy
          </Link>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-center text-sm font-bold uppercase tracking-wider text-muted">
          Choose a policy type to begin
        </h2>
        <div className="grid gap-5 md:grid-cols-3">
          {POLICY_OPTIONS.map((option) => (
            <Link
              key={option.category}
              href={`/questionnaire?category=${option.category}`}
              className="brutal-card flex flex-col gap-3 p-6 transition-transform hover:-translate-y-0.5"
            >
              <span
                className={`h-3 w-12 rounded-full border border-foreground ${option.accent}`}
              />
              <h3 className="text-xl font-black">{option.title}</h3>
              <p className="text-sm leading-6 text-muted">
                {option.description}
              </p>
              <span className="mt-auto pt-3 text-sm font-bold underline">
                Start questionnaire →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
