import { Suspense } from "react";
import { GoogleSignInButton } from "@/components/auth-actions";
import { getServerSession } from "@/server/http/session";
import { getGoogleOAuthConfig, isAuthConfigured } from "@/server/lib/config";
import Link from "next/link";

async function SignInBody() {
  const authReady = isAuthConfigured();
  const googleEnabled = getGoogleOAuthConfig() !== null;
  const session = await getServerSession();
  const isRegistered = session !== null && !session.isAnonymous;

  return (
    <div className="brutal-card flex flex-col gap-5 p-8 text-center">
      <h1 className="text-3xl font-black tracking-tight">
        Sign in to PolicyLens
      </h1>
      <p className="text-sm leading-6 text-muted">
        Save your shortlisted plans and bookmarks across devices. You can also
        browse and try the demo without signing in.
      </p>

      {!authReady && (
        <p className="rounded-lg border-2 border-foreground bg-accent-coral p-3 text-xs font-semibold">
          Add <code>DATABASE_URL</code> and <code>BETTER_AUTH_SECRET</code> in{" "}
          <code>.env</code> to enable sign-in.
        </p>
      )}

      {isRegistered ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-bold">Signed in as {session.name}.</p>
          <Link href="/account" className="brutal-button bg-accent-mint">
            Go to Account
          </Link>
        </div>
      ) : (
        authReady && <GoogleSignInButton enabled={googleEnabled} />
      )}

      <Link href="/demo" className="text-sm font-bold text-muted underline">
        Or try the demo without an account →
      </Link>
    </div>
  );
}

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col justify-center px-6 py-20">
      <Suspense
        fallback={
          <div className="brutal-card p-8 text-center text-sm text-muted">
            Loading...
          </div>
        }
      >
        <SignInBody />
      </Suspense>
    </main>
  );
}
