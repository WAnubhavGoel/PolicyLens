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
          <h1 className="text-3xl font-black tracking-tight">Account</h1>
          <SignOutButton />
        </div>

        {!session.isAnonymous && (
          <dl className="grid gap-3 border-t border-foreground/15 pt-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-bold uppercase text-muted">Name</dt>
              <dd className="mt-1 font-semibold">{session.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase text-muted">Email</dt>
              <dd className="mt-1 font-semibold">{session.email}</dd>
            </div>
          </dl>
        )}

        {session.isAnonymous && (
          <div className="flex flex-col gap-3 border-t border-foreground/15 pt-4">
            <p className="text-sm text-muted">
              Sign in with Google to save your shortlisted plans and bookmarks
              across devices.
            </p>
            <GoogleSignInButton enabled={googleEnabled} />
          </div>
        )}
      </section>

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
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-12">
      <Suspense
        fallback={
          <div className="brutal-card p-6 text-sm text-muted">Loading...</div>
        }
      >
        <AccountBody />
      </Suspense>
    </main>
  );
}
