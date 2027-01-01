import { EtsyAuthError, EtsyClient, EtsyRateLimiter } from '@profplum700/etsy-v3-api-client';
import { cookies } from 'next/headers';
import { COOKIE_NAMES, tokenCookieWrites } from './cookies';

export interface EtsyServerClientConfig {
  apiKey: string;
  sharedSecret: string;
  redirectUri?: string;
  scopes?: string[];
  cookieName?: string;
  encryptionKey?: string;
}

export let serverClientConfig: EtsyServerClientConfig | null = null;

// One rate limiter per API key for this server process. Clients are built per
// request, so without this each request would start with a fresh local quota.
// It can't see other processes or serverless instances: Etsy's own limits and
// 429 responses still apply across them.
const rateLimiters = new Map<string, EtsyRateLimiter>();

function getSharedRateLimiter(keystring: string): EtsyRateLimiter {
  let limiter = rateLimiters.get(keystring);
  if (!limiter) {
    limiter = new EtsyRateLimiter();
    rateLimiters.set(keystring, limiter);
  }
  return limiter;
}

/**
 * Configure the Etsy server client
 * Call this once in your app, typically in a configuration file or at the root
 */
export function configureEtsyServerClient(config: EtsyServerClientConfig): void {
  serverClientConfig = config;
}

/**
 * Create an Etsy client for the current request, from the configuration set by
 * `configureEtsyServerClient()` and the tokens in this request's cookies.
 *
 * Each call returns a new client. A Next.js server handles many users in one
 * process, so a client must never be shared between requests: it would carry
 * one user's tokens into another user's request.
 */
export async function getEtsyServerClient(): Promise<EtsyClient> {
  if (!serverClientConfig) {
    throw new Error(
      'Etsy server client not configured. Call configureEtsyServerClient() first.'
    );
  }

  return createEtsyServerClient(serverClientConfig);
}

/**
 * Create a new Etsy client instance with custom configuration
 * Useful when you need multiple clients or custom settings
 */
export async function createEtsyServerClient(config: EtsyServerClientConfig): Promise<EtsyClient> {
  const { apiKey, sharedSecret, cookieName } = config;

  // Load tokens from cookies
  const cookieStore = await cookies();
  const tokenCookieName = cookieName || COOKIE_NAMES.TOKENS;
  const tokenData = cookieStore.get(tokenCookieName);

  if (!tokenData) {
    throw new EtsyAuthError('No authentication tokens found in cookies', 'NO_TOKENS');
  }

  let tokens: { accessToken: string; refreshToken: string; expiresAt: string };
  try {
    tokens = JSON.parse(tokenData.value);
  } catch {
    throw new EtsyAuthError('Invalid token data in cookies', 'NO_TOKENS');
  }

  // Etsy invalidates a refresh token once it's used, so a refresh must update
  // the OAuth routes' separate cookies as well as the combined one. Those
  // belong to the configured `cookieName`: a client that keeps its tokens under
  // another name may hold a different Etsy account, so it saves only its own.
  const sharesOAuthCookies = tokenCookieName === (serverClientConfig?.cookieName || COOKIE_NAMES.TOKENS);
  const refreshSave = async (accessToken: string, refreshToken: string, expiresAt: Date): Promise<void> => {
    const cookieStore = await cookies();
    const writes = tokenCookieWrites({ accessToken, refreshToken, tokenType: 'Bearer', expiresAt }, tokenCookieName);
    for (const [name, value, options] of writes) {
      if (sharesOAuthCookies || name === tokenCookieName) cookieStore.set(name, value, options);
    }
  };

  return new EtsyClient({
    keystring: apiKey,
    sharedSecret,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: new Date(tokens.expiresAt),
    refreshSave,
    rateLimiting: { enabled: true, limiter: getSharedRateLimiter(apiKey) },
  });
}
