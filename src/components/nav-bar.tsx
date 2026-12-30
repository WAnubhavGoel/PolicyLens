import Link from "next/link";
import { getServerSession } from "@/server/http/session";

export async function NavBar() {
  const session = await getServerSession();
  const isRegistered = session !== null && !session.isAnonymous;

  return (
    <header className="border-b-2 border-foreground bg-surface">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-4"
      >
        <Link href="/" className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-foreground bg-accent-yellow text-sm font-black shadow-[2px_2px_0px_#141414]">
            PL
          </span>
          <span className="text-xl font-black tracking-tight">PolicyLens</span>
        </Link>

        <div className="flex items-center gap-3">
          {isRegistered ? (
            <>
              <Link
                href="/saved"
                className="text-sm font-bold text-foreground hover:underline"
              >
                Saved
              </Link>
              <Link
                href="/account"
                className="brutal-button bg-accent-mint px-4 py-1.5 text-sm"
              >
                {session.name}
              </Link>
            </>
          ) : (
            <Link
              href="/sign-in"
              className="brutal-button bg-surface px-4 py-1.5 text-sm"
            >
              Sign In
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}
