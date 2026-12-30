import Link from "next/link";
import { Suspense } from "react";
import {
  GoogleSignInButton,
  GuestSignInButton,
} from "@/components/auth-actions";
import { getServerSession } from "@/server/http/session";
import { getGoogleOAuthConfig, isAuthConfigured } from "@/server/lib/config";

async function SignInBody() {
  const authReady = isAuthConfigured();
  const googleEnabled = getGoogleOAuthConfig() !== null;
  const session = await getServerSession();

  return (
    <div className="brutal-card flex flex-col gap-6 p-6 sm:p-8">
      <div className="flex flex-col gap-2">
        <span className="brutal-badge w-fit bg-accent-yellow">
          Identity · Phase 1
        </span>
        <h1 className="text-3xl font-black tracking-tight">
          Start as a guest or sign in with Google.
        </h1>
        <p className="text-sm leading-6 text-muted">
          Guest sessions stay isolated and are automatically cleaned up after 24
          hours. If you later sign in with Google, PolicyLens asks for explicit
          consent before carrying over guest data.
        </p>
      </div>

      {!authReady && (
        <div className="border-2 border-foreground bg-accent-coral p-4 text-sm">
          <p className="font-bold">Auth environment variables missing</p>
          <p className="mt-1">
            Set <code>DATABASE_URL</code> and <code>BETTER_AUTH_SECRET</code>{" "}
            (32+ characters) in <code>.env</code>, then restart the dev server.
          </p>
        </div>
      )}

      {session ? (
        <div className="flex flex-col gap-4 border-2 border-foreground bg-accent-mint p-4">
          <p className="text-sm font-bold">
            You already have an active{" "}
            {session.isAnonymous ? "guest" : "registered"} session.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/account"
              className="brutal-button bg-surface text-foreground"
            >
              Go to Account
            </Link>
          </div>
          {session.isAnonymous && authReady && (
            <div className="pt-2">
              <p className="mb-2 text-xs font-semibold">
                Upgrade this guest session:
              </p>
              <GoogleSignInButton enabled={googleEnabled} />
            </div>
          )}
        </div>
      ) : (
        authReady && (
          <div className="flex flex-col gap-4">
            <GuestSignInButton />
            <div className="border-t-2 border-foreground pt-4">
              <GoogleSignInButton enabled={googleEnabled} />
            </div>
          </div>
        )
      )}
    </div>
  );
}

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <Suspense
        fallback={
          <div className="brutal-card p-8 font-mono text-sm">
            Loading sign-in options...
          </div>
        }
      >
        <SignInBody />
      </Suspense>
    </main>
  );
}
