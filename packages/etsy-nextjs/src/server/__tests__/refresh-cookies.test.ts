/**
 * A refresh by the server client must leave every token cookie current. Etsy
 * accepts each refresh token once, so a cookie that still holds the old one
 * makes the OAuth route's POST /refresh fail.
 */

import { vi } from 'vitest';
import { NextRequest } from 'next/server';

type StoredCookie = { value: string; options?: { maxAge?: number; path?: string; httpOnly?: boolean } };
const cookieStore = new Map<string, StoredCookie>();

vi.mock('next/headers', () => ({
  cookies: vi.fn(() =>
    Promise.resolve({
      get: (name: string) => cookieStore.get(name),
      set: (name: string, value: string, options?: StoredCookie['options']) => {
        cookieStore.set(name, { value, options });
      },
      delete: (name: string) => cookieStore.delete(name),
    })
  ),
}));

import { configureEtsyServerClient, createEtsyServerClient, getEtsyServerClient } from '../client';
import { createOAuthRoute } from '../oauth';

const config = { apiKey: 'key', sharedSecret: 'secret' };
const THIRTY_DAYS = 60 * 60 * 24 * 30;

/** Stands in for Etsy: each refresh token works once, then it is refused. */
let validRefreshToken: string;
let refreshTokensSent: Array<string | null>;

function signIn(combinedCookieName: string, refreshToken: string): void {
  const expiresAt = new Date(Date.now() - 1000).toISOString();
  const combined = JSON.stringify({ accessToken: 'old-access', refreshToken, expiresAt });
  cookieStore.set('etsy_access_token', { value: 'old-access' });
  cookieStore.set('etsy_refresh_token', { value: refreshToken });
  cookieStore.set('etsy_token_type', { value: 'Bearer' });
  cookieStore.set('etsy_expires_at', { value: expiresAt });
  cookieStore.set(combinedCookieName, { value: combined });
}

function callRefreshRoute(): Promise<Response> {
  return createOAuthRoute()(new NextRequest('http://localhost:3000/api/etsy/auth/refresh', { method: 'POST' }));
}

const cookieValues = (): Record<string, string> =>
  Object.fromEntries([...cookieStore].map(([name, { value }]) => [name, value]));

describe('token cookies after the server client refreshes', () => {
  beforeEach(() => {
    cookieStore.clear();
    validRefreshToken = 'refresh-0';
    refreshTokensSent = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: { body?: unknown }) => {
        if (!String(url).endsWith('/oauth/token')) return Response.json({ user_id: 1, shop_id: 2 });
        const sent = new URLSearchParams(String(init?.body)).get('refresh_token');
        refreshTokensSent.push(sent);
        if (sent !== validRefreshToken) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        const count = refreshTokensSent.length;
        validRefreshToken = `refresh-${count}`;
        return Response.json({
          access_token: `access-${count}`,
          refresh_token: validRefreshToken,
          token_type: 'Bearer',
          expires_in: 3600,
        });
      })
    );
    configureEtsyServerClient(config);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['the default cookie name', undefined, 'etsy-tokens'],
    ['a custom cookie name', 'my-tokens', 'my-tokens'],
  ])('updates all five cookies with %s', async (_case, cookieName, combinedCookieName) => {
    configureEtsyServerClient({ ...config, cookieName });
    signIn(combinedCookieName, 'refresh-0');

    await (await getEtsyServerClient()).getUser();

    const expiresAt = cookieStore.get('etsy_expires_at')?.value;
    expect(Date.parse(String(expiresAt))).toBeGreaterThan(Date.now());
    expect(cookieValues()).toEqual({
      etsy_access_token: 'access-1',
      etsy_refresh_token: 'refresh-1',
      etsy_token_type: 'Bearer',
      etsy_expires_at: expiresAt,
      [combinedCookieName]: JSON.stringify({ accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt }),
    });
    for (const name of ['etsy_refresh_token', combinedCookieName]) {
      expect(cookieStore.get(name)?.options).toMatchObject({ httpOnly: true, path: '/', maxAge: THIRTY_DAYS });
    }
  });

  it('lets the OAuth refresh route refresh again', async () => {
    signIn('etsy-tokens', 'refresh-0');
    await (await getEtsyServerClient()).getUser();

    const response = await callRefreshRoute();

    expect(response.status).toBe(200);
    expect(refreshTokensSent).toEqual(['refresh-0', 'refresh-1']);
    expect(cookieStore.get('etsy_refresh_token')?.value).toBe('refresh-2');
    expect(JSON.parse(String(cookieStore.get('etsy-tokens')?.value))).toMatchObject({ refreshToken: 'refresh-2' });
  });

  it("leaves the OAuth route's cookies alone when a client keeps its tokens in another cookie", async () => {
    signIn('etsy-tokens', 'first-account-refresh');
    const firstAccount = cookieValues();
    cookieStore.set('second-account', {
      value: JSON.stringify({
        accessToken: 'second-access',
        refreshToken: 'refresh-0',
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    });

    await (await createEtsyServerClient({ ...config, cookieName: 'second-account' })).getUser();

    const { 'second-account': secondAccount, ...others } = cookieValues();
    expect(JSON.parse(secondAccount)).toMatchObject({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    expect(others).toEqual(firstAccount);
  });
});
