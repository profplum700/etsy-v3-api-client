/**
 * Clients that share one CacheStorage share entries only within one Etsy account.
 */

import { EtsyClient } from '../src/client';
import type { CacheStorage, EtsyClientConfig } from '../src/types';
import { vi, type Mock } from 'vitest';

const ALICE = '1001.alice-access-secret';
const BOB = '2002.bob-access-secret';

function sharedStorage() {
  const entries = new Map<string, string>();
  const storage: CacheStorage = {
    get: async (key) => entries.get(key) ?? null,
    set: async (key, value) => { entries.set(key, value); },
    delete: async (key) => { entries.delete(key); },
    clear: async () => { entries.clear(); }
  };
  return { entries, storage };
}

function client(storage: CacheStorage, accessToken: string, overrides: Partial<EtsyClientConfig> = {}) {
  return new EtsyClient({
    keystring: 'test-keystring',
    sharedSecret: 'test-shared-secret',
    accessToken,
    refreshToken: `${accessToken}-refresh`,
    expiresAt: new Date(Date.now() + 3600000),
    rateLimiting: { enabled: false },
    caching: { enabled: true, storage },
    ...overrides
  });
}

describe('response cache shared between clients', () => {
  let apiCalls: string[];

  beforeEach(() => {
    apiCalls = [];
    const fetchMock: Mock = vi.fn(async (url: string, options: { body?: unknown; headers?: unknown }) => {
      if (url.endsWith('/oauth/token')) {
        const userId = new URLSearchParams(options.body as string).get('refresh_token')?.split('.')[0];
        return Response.json({
          access_token: `${userId}.rotated-access-secret`,
          refresh_token: `${userId}.rotated-refresh-secret`,
          token_type: 'Bearer',
          expires_in: 3600
        });
      }
      // Like Etsy, answer for the account the bearer token belongs to.
      const token = (options.headers as { Authorization: string }).Authorization.replace('Bearer ', '');
      apiCalls.push(token);
      return Response.json({ user_id: token });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('never serves one account the entries of another', async () => {
    const { storage } = sharedStorage();
    const alice = client(storage, ALICE);
    const bob = client(storage, BOB);

    await expect(alice.getUser()).resolves.toEqual({ user_id: ALICE });
    await expect(bob.getUser()).resolves.toEqual({ user_id: BOB });
    // Both now come from the cache, each from its own entry.
    await expect(alice.getUser()).resolves.toEqual({ user_id: ALICE });
    await expect(bob.getUser()).resolves.toEqual({ user_id: BOB });
    expect(apiCalls).toEqual([ALICE, BOB]);
  });

  it('does not confuse accounts whose user IDs start alike', async () => {
    const { storage } = sharedStorage();
    await client(storage, '100.a').getUser();
    await expect(client(storage, '1001.a').getUser()).resolves.toEqual({ user_id: '1001.a' });
  });

  it('shares entries between clients for the same account', async () => {
    const { storage } = sharedStorage();
    await client(storage, ALICE).getUser();

    await expect(client(storage, '1001.another-session').getUser()).resolves.toEqual({ user_id: ALICE });
    expect(apiCalls).toEqual([ALICE]);
  });

  it('keeps finding its entries after a token refresh', async () => {
    const { storage } = sharedStorage();
    const alice = client(storage, ALICE);
    await alice.getUser();

    await alice.refreshToken();

    expect(alice.getCurrentTokens()?.access_token).toBe('1001.rotated-access-secret');
    await expect(alice.getUser()).resolves.toEqual({ user_id: ALICE });
    expect(apiCalls).toEqual([ALICE]);
  });

  it('stores an answer under the account of the token that fetched it', async () => {
    const { storage } = sharedStorage();
    // An expired token naming Alice, refreshed with Bob's refresh token.
    const mixed = client(storage, ALICE, { refreshToken: BOB, expiresAt: new Date(0) });
    await mixed.getUser();

    await expect(client(storage, ALICE).getUser()).resolves.toEqual({ user_id: ALICE });
  });

  it.each(['opaque-token', '.no-id', 'abc.def', '1001', ''])(
    'keeps entries private to the client when the token %j names no account',
    async (token) => {
      const { storage } = sharedStorage();
      const first = client(storage, token);
      await first.getUser();
      await first.getUser();
      expect(apiCalls).toHaveLength(1);

      await client(storage, token).getUser();
      expect(apiCalls).toHaveLength(2);
    }
  );

  it.each([ALICE, 'opaque-access-secret'])('puts no token or secret in a cache key (%s)', async (token) => {
    const { entries, storage } = sharedStorage();
    await client(storage, token).getUser();

    const keys = [...entries.keys()];
    expect(keys).toHaveLength(1);
    for (const secret of ['secret', 'test-keystring', 'Bearer', token]) {
      expect(keys[0]).not.toContain(secret);
    }
  });
});
