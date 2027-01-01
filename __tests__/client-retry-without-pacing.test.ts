/**
 * rateLimiting.enabled: false turns off local pacing only. The retry options
 * next to it still decide how a 429 on a read is handled (issue #103).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EtsyClient } from '../src/client';
import { EtsyRateLimitError } from '../src/types';
import type { EtsyClientConfig } from '../src/types';

type RateLimiting = NonNullable<EtsyClientConfig['rateLimiting']>;

const START = new Date('2027-01-01T00:00:00Z').getTime();

describe('429 retries with rateLimiting.enabled: false', () => {
  let sentAt: number[];
  let answer: () => Response;

  beforeEach(() => {
    vi.useFakeTimers({ now: START });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    sentAt = [];
    answer = () => new Response('slow down', { status: 429, statusText: 'Too Many Requests' });
    vi.stubGlobal('fetch', vi.fn(async () => {
      sentAt.push(Date.now() - START);
      return answer();
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function clientWith(options: Omit<RateLimiting, 'enabled'>): EtsyClient {
    return new EtsyClient({
      keystring: 'test-api-key',
      sharedSecret: 'test-shared-secret',
      accessToken: 'test-access-token',
      refreshToken: 'test-refresh-token',
      expiresAt: new Date(START + 3_600_000),
      caching: { enabled: false },
      rateLimiting: { enabled: false, ...options },
    });
  }

  async function settle(call: Promise<unknown>): Promise<unknown> {
    const outcome = call.catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    return outcome;
  }

  it('sends a read once when maxRetries is 0', async () => {
    const error = await settle(clientWith({ maxRetries: 0 }).getUser());

    expect(error).toBeInstanceOf(EtsyRateLimitError);
    expect(sentAt).toEqual([0]);
  });

  it('spaces its retries by baseDelayMs, maxDelayMs and jitter', async () => {
    const client = clientWith({ maxRetries: 3, baseDelayMs: 10, maxDelayMs: 25, jitter: 0 });
    const error = await settle(client.getUser());

    expect(error).toBeInstanceOf(EtsyRateLimitError);
    // Waits of 10, 20, then 40 capped at 25.
    expect(sentAt).toEqual([0, 10, 30, 55]);
  });

  it('retries 3 times when no retry option is set', async () => {
    const error = await settle(clientWith({}).getUser());

    expect(error).toBeInstanceOf(EtsyRateLimitError);
    expect(sentAt).toHaveLength(4);
  });

  it('still ignores the pacing options', async () => {
    answer = () => Response.json({ user_id: 1 });
    const client = clientWith({ maxRetries: 0, maxRequestsPerDay: 1, minRequestInterval: 5000 });

    await settle(Promise.all([client.getUser(), client.getUser()]));

    expect(sentAt).toEqual([0, 0]);
  });
});
