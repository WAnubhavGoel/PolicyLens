import Link from "next/link";
import { getServerSession } from "@/server/http/session";

export async function NavBar() {
  const session = await getServerSession();

  return (
    <header className="border-b-2 border-foreground bg-surface">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4"
      >
        <Link href="/" className="flex items-center gap-3 font-black text-xl">
          <span className="brutal-badge bg-accent-yellow text-sm">PL</span>
          <span>PolicyLens</span>
        </Link>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/questionnaire"
            className="brutal-button bg-accent-yellow px-4 py-1.5 text-sm"
          >
            Find a Policy
          </Link>
          <Link
            href="/existing-policy"
            className="brutal-button bg-surface px-4 py-1.5 text-sm"
          >
            Existing Policy
          </Link>
          <Link
            href="/catalog"
            className="brutal-button bg-surface px-4 py-1.5 text-sm"
          >
            Catalog
          </Link>
          {session ? (
            <>
              <Link
                href="/saved"
                className="brutal-button bg-surface px-4 py-1.5 text-sm"
              >
                Saved
              </Link>
              <span
                className={`brutal-badge ${
                  session.isAnonymous ? "bg-accent-sky" : "bg-accent-mint"
                }`}
              >
                {session.isAnonymous ? "Guest Session" : session.name}
              </span>
              <Link
                href="/account"
                className="brutal-button bg-surface px-4 py-1.5 text-sm"
              >
                Account
              </Link>
            </>
          ) : (
            <Link
              href="/sign-in"
              className="brutal-button bg-accent-yellow px-4 py-1.5 text-sm"
            >
              Sign In
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
