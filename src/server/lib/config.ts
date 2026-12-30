import "server-only";

export function getDatabaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();

  if (!url) {
    return null;
  }

  return url;
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl() !== null;
}

export function getAuthSecret(): string | null {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();

  if (!secret || secret.length < 32) {
    return null;
  }

  return secret;
}

export function getAuthBaseUrl(): string {
  const url = process.env.BETTER_AUTH_URL?.trim();
  return url || "http://localhost:3000";
}

export function getGoogleOAuthConfig(): {
  clientId: string;
  clientSecret: string;
} | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    return null;
  }

  return { clientId, clientSecret };
}

export function getTrustedOrigins(): string[] {
  const baseUrl = getAuthBaseUrl();
  const extra = process.env.BETTER_AUTH_TRUSTED_ORIGINS?.trim();

  if (!extra) {
    return [baseUrl];
  }

  const parsedExtra = extra
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

  return [baseUrl, ...parsedExtra];
}

export function getCleanupSecret(): string | null {
  const secret = process.env.CLEANUP_SECRET?.trim();
  return secret || null;
}

export function isAuthConfigured(): boolean {
  return isDatabaseConfigured() && getAuthSecret() !== null;
}
