/**
 * Shop Economic Operators (GPSR) and the GPSR listing fields.
 * Etsy requires a manufacturer and an EU responsible person on affected physical
 * listings from 1 February 2027 (etsy/open-api discussion #1845).
 */

import type { UpdateListingParams } from '../src/types';
import { setupClientMocks, MockClientContext } from './helpers/client-test-setup';

const operator = {
  economic_operator_id: 77,
  shop_id: 123,
  operator_name: 'EU Rep GmbH',
  email: 'rep@example.com',
  trademark_name: null,
  first_line: 'Hauptstrasse 1',
  second_line: null,
  city: 'Berlin',
  state: null,
  zip: '10115',
  country_iso: 'DE',
  phone: '+49 30 123456',
  phone_country_iso: 'DE',
  create_date: 1796000000,
  update_date: 1796000000
};

type FetchInit = { method?: string; headers: Record<string, string>; body: string };

function firstCall(ctx: MockClientContext): [string, FetchInit] {
  const call = ctx.mockFetch.mock.calls[0];
  if (!call) throw new Error('fetch was not called');
  return call as [string, FetchInit];
}

function ok(body: unknown) {
  return { ok: true, json: vi.fn().mockResolvedValue(body) };
}

describe('EtsyClient Shop Economic Operators', () => {
  let ctx: MockClientContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = setupClientMocks();
  });

  it('lists the shop economic operators', async () => {
    ctx.mockFetch.mockResolvedValue(ok({ count: 1, results: [operator] }));

    const result = await ctx.client.getShopEconomicOperators('123');

    expect(ctx.mockFetch).toHaveBeenCalledWith(
      'https://api.etsy.com/v3/application/shops/123/economic-operators',
      expect.any(Object)
    );
    expect(result).toEqual([operator]);
  });

  it('gets one economic operator', async () => {
    ctx.mockFetch.mockResolvedValue(ok(operator));

    const result = await ctx.client.getShopEconomicOperator('123', '77');

    expect(ctx.mockFetch).toHaveBeenCalledWith(
      'https://api.etsy.com/v3/application/shops/123/economic-operators/77',
      expect.any(Object)
    );
    expect(result).toEqual(operator);
  });

  it('creates an economic operator with a form body', async () => {
    ctx.mockFetch.mockResolvedValue(ok(operator));

    const result = await ctx.client.createShopEconomicOperator('123', {
      operator_name: 'EU Rep GmbH',
      email: 'rep@example.com',
      first_line: 'Hauptstrasse 1',
      city: 'Berlin',
      zip: '10115',
      country_iso: 'DE',
      phone: '+49 30 123456'
    });

    const [url, init] = firstCall(ctx);
    expect(url).toBe('https://api.etsy.com/v3/application/shops/123/economic-operators');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const body = new URLSearchParams(init.body);
    expect(body.get('operator_name')).toBe('EU Rep GmbH');
    expect(body.get('country_iso')).toBe('DE');
    expect(body.get('phone')).toBe('+49 30 123456');
    expect(result).toEqual(operator);
  });

  it('updates an economic operator with PATCH and only the fields given', async () => {
    ctx.mockFetch.mockResolvedValue(ok({ ...operator, city: 'Munich' }));

    await ctx.client.updateShopEconomicOperator('123', '77', { city: 'Munich' });

    expect(ctx.mockFetch).toHaveBeenCalledWith(
      'https://api.etsy.com/v3/application/shops/123/economic-operators/77',
      expect.objectContaining({ method: 'PATCH', body: 'city=Munich' })
    );
  });

  it('clears an economic operator field with null in a JSON body', async () => {
    ctx.mockFetch.mockResolvedValue(ok(operator));

    await ctx.client.updateShopEconomicOperator('123', '77', {
      city: 'Munich',
      second_line: null,
      state: undefined
    });

    const [, init] = firstCall(ctx);
    expect(init.method).toBe('PATCH');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ city: 'Munich', second_line: null });
  });

  it('encodes the economic operator id in the path', async () => {
    ctx.mockFetch.mockResolvedValue(ok(operator));

    await ctx.client.getShopEconomicOperator('123', '../../listings/1');

    expect(firstCall(ctx)[0]).toBe(
      'https://api.etsy.com/v3/application/shops/123/economic-operators/..%2F..%2Flistings%2F1'
    );
  });
});

describe('EtsyClient GPSR listing fields', () => {
  let ctx: MockClientContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = setupClientMocks();
  });

  it('sends the GPSR fields on updateListing', async () => {
    ctx.mockFetch.mockResolvedValue(ok({ listing_id: 456 }));

    await ctx.client.updateListing('123', '456', {
      gpsr_manufacturer_type: 'economic_operator',
      gpsr_manufacturer_id: 78,
      gpsr_responsible_person_type: 'economic_operator',
      gpsr_responsible_person_id: 77,
      gpsr_safety_warnings: 'Glass: handle with care.',
      gpsr_serial_number: 'LOT-1'
    });

    const [, init] = firstCall(ctx);
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const body = new URLSearchParams(init.body);
    expect(body.get('gpsr_manufacturer_type')).toBe('economic_operator');
    expect(body.get('gpsr_manufacturer_id')).toBe('78');
    expect(body.get('gpsr_responsible_person_type')).toBe('economic_operator');
    expect(body.get('gpsr_responsible_person_id')).toBe('77');
    expect(body.get('gpsr_safety_warnings')).toBe('Glass: handle with care.');
    expect(body.get('gpsr_serial_number')).toBe('LOT-1');
  });

  it('clears a GPSR listing field with null in a JSON body', async () => {
    ctx.mockFetch.mockResolvedValue(ok({ listing_id: 456 }));

    await ctx.client.updateListing('123', '456', {
      tags: ['print', 'poster'],
      gpsr_manufacturer_type: 'seller',
      gpsr_serial_number: null,
      gpsr_safety_warnings: undefined
    });

    const [, init] = firstCall(ctx);
    expect(init.method).toBe('PATCH');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      tags: ['print', 'poster'],
      gpsr_manufacturer_type: 'seller',
      gpsr_serial_number: null
    });
  });

  it('still leaves out a null in any other listing field', async () => {
    ctx.mockFetch.mockResolvedValue(ok({ listing_id: 456 }));

    const params = { title: 'Print', description: null } as unknown as UpdateListingParams;
    await ctx.client.updateListing('123', '456', params);

    const [, init] = firstCall(ctx);
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(init.body).toBe('title=Print');
  });

  it('sends the GPSR fields on createDraftListing', async () => {
    ctx.mockFetch.mockResolvedValue(ok({ listing_id: 456 }));

    await ctx.client.createDraftListing('123', {
      quantity: 1,
      title: 'Print',
      description: 'A print',
      price: 10,
      who_made: 'i_did',
      when_made: 'made_to_order',
      taxonomy_id: 1,
      gpsr_manufacturer_type: 'seller',
      gpsr_responsible_person_type: 'economic_operator',
      gpsr_responsible_person_id: 77
    });

    const body = new URLSearchParams(firstCall(ctx)[1].body);
    expect(body.get('gpsr_manufacturer_type')).toBe('seller');
    expect(body.has('gpsr_manufacturer_id')).toBe(false);
    expect(body.get('gpsr_responsible_person_type')).toBe('economic_operator');
    expect(body.get('gpsr_responsible_person_id')).toBe('77');
  });

  it('types the shop EEA trader flags returned by getShop', async () => {
    ctx.mockFetch.mockResolvedValue(
      ok({ shop_id: 123, is_eea_trader_for_physical_listings: true, is_eea_trader_for_digital_listings: false })
    );

    const shop = await ctx.client.getShop('123');

    expect(shop.is_eea_trader_for_physical_listings).toBe(true);
    expect(shop.is_eea_trader_for_digital_listings).toBe(false);
  });
});
