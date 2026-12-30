import { redirect } from "next/navigation";
import { Suspense } from "react";
import {
  DeleteMyDataControl,
  TransferOfferCard,
} from "@/components/account-controls";
import { GoogleSignInButton, SignOutButton } from "@/components/auth-actions";
import { getServerSession } from "@/server/http/session";
import { getPendingTransferOffers } from "@/server/identity/transfer";
import { getGoogleOAuthConfig } from "@/server/lib/config";

async function AccountBody() {
  const session = await getServerSession();

  if (!session) {
    redirect("/sign-in");
  }

  const googleEnabled = getGoogleOAuthConfig() !== null;
  const offers = session.isAnonymous
    ? []
    : await getPendingTransferOffers(session.userId);

  return (
    <div className="flex flex-col gap-6">
      <section className="brutal-card flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-black tracking-tight">Your Account</h1>
          <span
            className={`brutal-badge ${
              session.isAnonymous ? "bg-accent-sky" : "bg-accent-mint"
            }`}
          >
            {session.isAnonymous ? "Guest Session" : "Registered"}
          </span>
        </div>

        <dl className="grid gap-3 border-t-2 border-foreground pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-mono text-xs font-bold uppercase text-muted">
              Display Name
            </dt>
            <dd className="mt-1 font-semibold">{session.name}</dd>
          </div>
          <div>
            <dt className="font-mono text-xs font-bold uppercase text-muted">
              Email
            </dt>
            <dd className="mt-1 font-semibold">
              {session.isAnonymous
                ? "Not required for guest sessions"
                : session.email}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-xs font-bold uppercase text-muted">
              Retention
            </dt>
            <dd className="mt-1 font-semibold">
              {session.isAnonymous
                ? "Up to 24 hours (auto-cleaned)"
                : "Kept until you delete your data"}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-xs font-bold uppercase text-muted">
              Bookmarks &amp; Saved Results
            </dt>
            <dd className="mt-1 font-semibold">
              {session.isAnonymous
                ? "Sign in with Google to persist (Phases 4–5)"
                : "Enabled when matching launches (Phases 4–5)"}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-3 pt-2">
          <SignOutButton />
        </div>
      </section>

      {session.isAnonymous && (
        <section className="brutal-card flex flex-col gap-3 bg-accent-yellow p-6">
          <h2 className="text-lg font-extrabold">
            Save Results Across Devices
          </h2>
          <p className="text-sm leading-6">
            Upgrade your guest session with Google. You will be asked for
            explicit consent before any guest data is transferred.
          </p>
          <GoogleSignInButton enabled={googleEnabled} />
        </section>
      )}

      {offers.map((offer) => (
        <TransferOfferCard
          key={offer.id}
          offerId={offer.id}
          expiresAtLabel={offer.expiresAt.toISOString().slice(11, 16) + " UTC"}
        />
      ))}

      <DeleteMyDataControl />
    </div>
  );
}

export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-12">
      <Suspense
        fallback={
          <div className="brutal-card p-8 font-mono text-sm">
            Loading account...
          </div>
        }
      >
        <AccountBody />
      </Suspense>
    </main>
  );
}
