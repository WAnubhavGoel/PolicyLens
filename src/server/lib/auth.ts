import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins/anonymous";
import {
  getAuthBaseUrl,
  getAuthSecret,
  getGoogleOAuthConfig,
  getTrustedOrigins,
  isAuthConfigured,
} from "./config";
import { getPrisma } from "./db";

const TRANSFER_OFFER_TTL_MS = 30 * 60 * 1000;

function createAuth() {
  const secret = getAuthSecret();

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set to at least 32 characters.",
    );
  }

  const prisma = getPrisma();
  const google = getGoogleOAuthConfig();

  return betterAuth({
    appName: "PolicyLens",
    baseURL: getAuthBaseUrl(),
    secret,
    trustedOrigins: getTrustedOrigins(),
    database: prismaAdapter(prisma, {
      provider: "postgresql",
    }),
    emailAndPassword: {
      enabled: false,
    },
    socialProviders: google
      ? {
          google: {
            clientId: google.clientId,
            clientSecret: google.clientSecret,
          },
        }
      : {},
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    account: {
      encryptOAuthTokens: true,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
    },
    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
      defaultCookieAttributes: {
        sameSite: "lax",
      },
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
      },
    },
    plugins: [
      anonymous({
        // Keep the guest account until the registered user explicitly confirms transfer.
        disableDeleteAnonymousUser: true,
        generateName: () => "Guest",
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          if (
            !anonymousUser.user.isAnonymous ||
            newUser.user.isAnonymous ||
            anonymousUser.user.id === newUser.user.id
          ) {
            return;
          }

          const existing = await prisma.guestTransferOffer.findUnique({
            where: {
              anonymousUserId_targetUserId: {
                anonymousUserId: anonymousUser.user.id,
                targetUserId: newUser.user.id,
              },
            },
          });

          // Repeated OAuth callbacks must stay safe and never reopen a finished transfer.
          if (existing?.completedAt) {
            return;
          }

          const expiresAt = new Date(Date.now() + TRANSFER_OFFER_TTL_MS);

          await prisma.guestTransferOffer.upsert({
            where: {
              anonymousUserId_targetUserId: {
                anonymousUserId: anonymousUser.user.id,
                targetUserId: newUser.user.id,
              },
            },
            create: {
              anonymousUserId: anonymousUser.user.id,
              targetUserId: newUser.user.id,
              expiresAt,
            },
            update: {
              expiresAt,
            },
          });
        },
      }),
      // Keep nextCookies last so Server Actions/Route Handlers forward auth cookies.
      nextCookies(),
    ],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as {
  policylensAuth?: AuthInstance;
};

export function getAuth(): AuthInstance {
  if (!isAuthConfigured()) {
    throw new Error(
      "Auth is not configured. Check DATABASE_URL and BETTER_AUTH_SECRET.",
    );
  }

  if (!globalForAuth.policylensAuth) {
    globalForAuth.policylensAuth = createAuth();
  }

  return globalForAuth.policylensAuth;
}
