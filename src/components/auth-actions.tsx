"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function GuestSignInButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGuestSignIn() {
    setLoading(true);
    setError(null);

    const result = await authClient.signIn.anonymous();

    if (result.error) {
      setError(result.error.message ?? "Could not start guest session.");
      setLoading(false);
      return;
    }

    router.push("/account");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleGuestSignIn}
        disabled={loading}
        className="brutal-button bg-accent-sky text-foreground disabled:opacity-60"
      >
        {loading ? "Starting guest session..." : "Continue as Guest"}
      </button>
      {error && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}

export function GoogleSignInButton({ enabled }: { enabled: boolean }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setLoading(true);
    setError(null);

    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/account",
    });

    if (result.error) {
      setError(result.error.message ?? "Google sign-in failed.");
      setLoading(false);
    }
  }

  if (!enabled) {
    return (
      <div className="border-2 border-foreground bg-accent-amber px-4 py-3 text-sm">
        <p className="font-bold">Google Sign-In not configured yet</p>
        <p className="mt-1 text-xs">
          Add <code>GOOGLE_CLIENT_ID</code> and{" "}
          <code>GOOGLE_CLIENT_SECRET</code> to <code>.env</code> to enable
          Google login. Guest sessions work right now.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleGoogleSignIn}
        disabled={loading}
        className="brutal-button bg-accent-yellow text-foreground disabled:opacity-60"
      >
        {loading ? "Redirecting to Google..." : "Continue with Google"}
      </button>
      {error && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}

export function SignOutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setLoading(true);
    setError(null);

    const result = await authClient.signOut();

    if (result.error) {
      setError(result.error.message ?? "Could not sign out.");
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={loading}
        className="brutal-button bg-surface text-foreground disabled:opacity-60"
      >
        {loading ? "Signing out..." : "Sign Out"}
      </button>
      {error && (
        <p className="border-2 border-foreground bg-accent-coral px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
