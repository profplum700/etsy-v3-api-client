/**
 * Receipts and Transactions tests
 */

import { EtsyApiError } from '../src/types';
import { setupClientMocks, MockClientContext } from './helpers/client-test-setup';

describe('EtsyClient Receipts & Transactions', () => {
  let ctx: MockClientContext;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = setupClientMocks();
  });

  describe('getShopReceipts', () => {
    it('should get shop receipts', async () => {
      const mockReceipts = {
        count: 2,
        results: [
          { receipt_id: 1, status: 'completed' },
          { receipt_id: 2, status: 'open' }
        ]
      };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockReceipts)
      });

      const result = await ctx.client.getShopReceipts('123');

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/shops/123/receipts'),
        expect.any(Object)
      );
      expect(result).toEqual(mockReceipts.results);
    });

    it('should get receipts with filters', async () => {
      const mockReceipts = { count: 1, results: [{ receipt_id: 1, status: 'completed' }] };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockReceipts)
      });

      const result = await ctx.client.getShopReceipts('123', {
        was_paid: true,
        was_shipped: true,
        limit: 10
      });

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('was_paid=true'),
        expect.any(Object)
      );
      expect(result).toEqual(mockReceipts.results);
    });
  });

  describe('getShopReceipt', () => {
    it('should get a specific receipt', async () => {
      const mockReceipt = { receipt_id: 1, status: 'completed' };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockReceipt)
      });

      const result = await ctx.client.getShopReceipt('123', '1');

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        'https://api.etsy.com/v3/application/shops/123/receipts/1',
        expect.any(Object)
      );
      expect(result).toEqual(mockReceipt);
    });
  });

  describe('updateShopReceipt', () => {
    it('should update a receipt', async () => {
      const mockReceipt = { receipt_id: 1, was_shipped: true };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockReceipt)
      });

      const result = await ctx.client.updateShopReceipt('123', '1', { was_shipped: true });

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        'https://api.etsy.com/v3/application/shops/123/receipts/1',
        expect.objectContaining({
          method: 'PUT',
          body: 'was_shipped=true'
        })
      );
      expect(result).toEqual(mockReceipt);
    });
  });

  describe('getShopReceiptTransactions', () => {
    it('should get receipt transactions', async () => {
      const mockTransactions = {
        count: 2,
        results: [
          { transaction_id: 1, title: 'Item 1' },
          { transaction_id: 2, title: 'Item 2' }
        ]
      };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockTransactions)
      });

      const result = await ctx.client.getShopReceiptTransactions('123', '1');

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        'https://api.etsy.com/v3/application/shops/123/receipts/1/transactions',
        expect.any(Object)
      );
      expect(result).toEqual(mockTransactions.results);
    });
  });

  describe('getShopTransaction', () => {
    it('should get a specific transaction', async () => {
      const mockTransaction = { transaction_id: 1, title: 'Item 1' };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockTransaction)
      });

      const result = await ctx.client.getShopTransaction('123', '1');

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        'https://api.etsy.com/v3/application/shops/123/transactions/1',
        expect.any(Object)
      );
      expect(result).toEqual(mockTransaction);
    });
  });

  describe('Shipments', () => {
    describe('createReceiptShipment', () => {
      it('should create a receipt shipment', async () => {
        const shipmentParams = {
          tracking_code: '1Z999AA10123456784',
          carrier_name: 'UPS'
        };
        const mockShipment = { receipt_shipping_id: 1, ...shipmentParams };
        ctx.mockFetch.mockResolvedValue({
          ok: true,
          json: vi.fn().mockResolvedValue(mockShipment)
        });

        const result = await ctx.client.createReceiptShipment('123', '456', shipmentParams);

        expect(ctx.mockFetch).toHaveBeenCalledWith(
          'https://api.etsy.com/v3/application/shops/123/receipts/456/tracking',
          expect.objectContaining({
            method: 'POST',
            body: 'tracking_code=1Z999AA10123456784&carrier_name=UPS'
          })
        );
        expect(result).toEqual(mockShipment);
      });

      it('should create shipment with optional params', async () => {
        const shipmentParams = {
          tracking_code: '1Z999AA10123456784',
          carrier_name: 'UPS',
          send_bcc: true,
          note_to_buyer: 'Your package is on the way!'
        };
        const mockShipment = { receipt_shipping_id: 1, ...shipmentParams };
        ctx.mockFetch.mockResolvedValue({
          ok: true,
          json: vi.fn().mockResolvedValue(mockShipment)
        });

        const result = await ctx.client.createReceiptShipment('123', '456', shipmentParams);

        expect(result).toEqual(mockShipment);
      });

      it('should explain a Preferred Partner 403', async () => {
        ctx.mockFetch.mockResolvedValue({
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          text: vi.fn().mockResolvedValue('{"error": "Forbidden"}'),
          headers: new Headers()
        });

        const error = await ctx.client
          .createReceiptShipment('123', '456', { tracking_code: 'TH123', carrier_name: 'other' })
          .catch((e: unknown) => e);

        expect(error).toBeInstanceOf(EtsyApiError);
        expect((error as EtsyApiError).statusCode).toBe(403);
        expect((error as EtsyApiError).endpoint).toBe('/shops/123/receipts/456/tracking');
        expect(
          (error as EtsyApiError).suggestions.some(s => s.includes('Preferred Partner Program'))
        ).toBe(true);
      });

      it('should name the endpoint without its query', async () => {
        ctx.mockFetch.mockResolvedValue({
          ok: false,
          status: 403,
          statusText: 'Forbidden',
          text: vi.fn().mockResolvedValue('{"error": "Forbidden"}'),
          headers: new Headers()
        });

        const error = await ctx.client
          .getShopReceipts('123', { limit: 5 })
          .catch((e: unknown) => e);

        expect(String(ctx.mockFetch.mock.calls[0]?.[0])).toContain('limit=5');
        expect((error as EtsyApiError).endpoint).toBe('/shops/123/receipts');
      });

      it('should name the endpoint when the request never reaches Etsy', async () => {
        ctx.mockFetch.mockRejectedValue(new TypeError('fetch failed'));

        const error = await ctx.client
          .createReceiptShipment('123', '456', { tracking_code: 'TH123', carrier_name: 'other' })
          .catch((e: unknown) => e);

        expect((error as EtsyApiError).statusCode).toBe(0);
        expect((error as EtsyApiError).endpoint).toBe('/shops/123/receipts/456/tracking');
      });
    });
  });

  describe('getShopReceiptTransactionsByListing', () => {
    it('should get transactions by listing', async () => {
      const mockTransactions = {
        count: 2,
        results: [
          { transaction_id: 1, title: 'Item 1' },
          { transaction_id: 2, title: 'Item 2' }
        ]
      };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockTransactions)
      });

      const result = await ctx.client.getShopReceiptTransactionsByListing('123', '789');

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        'https://api.etsy.com/v3/application/shops/123/listings/789/transactions',
        expect.any(Object)
      );
      expect(result).toEqual(mockTransactions.results);
    });

    it('should get transactions by listing with pagination', async () => {
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ count: 0, results: [] })
      });

      await ctx.client.getShopReceiptTransactionsByListing('123', '789', {
        limit: 10,
        offset: 5
      });

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('limit=10'),
        expect.any(Object)
      );
      expect(ctx.mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('offset=5'),
        expect.any(Object)
      );
    });
  });

  describe('getShopReceiptTransactionsByShop', () => {
    it('should get all transactions for a shop', async () => {
      const mockTransactions = {
        count: 1,
        results: [{ transaction_id: 1, title: 'Shop Transaction' }]
      };
      ctx.mockFetch.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue(mockTransactions)
      });

      const result = await ctx.client.getShopReceiptTransactionsByShop('123');

      expect(ctx.mockFetch).toHaveBeenCalledWith(
        'https://api.etsy.com/v3/application/shops/123/transactions',
        expect.any(Object)
      );
      expect(result).toEqual(mockTransactions.results);
    });
  });
});
