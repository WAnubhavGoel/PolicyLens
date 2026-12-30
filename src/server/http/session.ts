import "server-only";
import { headers } from "next/headers";
import { getAuth } from "@/server/lib/auth";
import { getTrustedOrigins, isAuthConfigured } from "@/server/lib/config";

export type AppSession = {
  userId: string;
  isAnonymous: boolean;
  name: string;
  email: string;
  image: string | null;
  sessionId: string;
  sessionToken: string;
};

export async function getSessionFromHeaders(
  requestHeaders: Headers,
): Promise<AppSession | null> {
  if (!isAuthConfigured()) {
    return null;
  }

  const auth = getAuth();
  const result = await auth.api.getSession({
    headers: requestHeaders,
  });

  if (!result?.user || !result.session) {
    return null;
  }

  return {
    userId: result.user.id,
    isAnonymous: Boolean(result.user.isAnonymous),
    name: result.user.name,
    email: result.user.email,
    image: result.user.image ?? null,
    sessionId: result.session.id,
    sessionToken: result.session.token,
  };
}

export async function getServerSession(): Promise<AppSession | null> {
  const requestHeaders = await headers();
  return getSessionFromHeaders(requestHeaders);
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");

  if (!origin) {
    return request.headers.get("sec-fetch-site") !== "cross-site";
  }

  const requestOrigin = new URL(request.url).origin;
  const allowedOrigins = new Set([requestOrigin, ...getTrustedOrigins()]);

  try {
    return allowedOrigins.has(new URL(origin).origin);
  } catch {
    return false;
  }
}
