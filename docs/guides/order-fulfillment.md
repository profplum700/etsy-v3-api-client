# Order Fulfillment Guide

This guide covers how to manage orders (receipts) and fulfill them using the Etsy v3 API client.

## Table of Contents

- [Overview](#overview)
- [Turn Off Response Caching](#turn-off-response-caching)
- [Getting Orders](#getting-orders)
- [Order Details](#order-details)
- [Shipping & Tracking](#shipping--tracking)
- [Fulfillment Workflow](#fulfillment-workflow)
- [Best Practices](#best-practices)

## Overview

In Etsy's terminology:
- **Receipt**: An order containing one or more items
- **Transaction**: Individual items within a receipt
- **Shipment**: Shipping information for a receipt

## Turn Off Response Caching

By default the client answers a repeated GET from its cache for an hour, and shipping an order does not clear that. An order you have just shipped can still read as unshipped, and shipping it again emails the buyer again. Use a client with the cache off for fulfillment. The samples below assume this one:

```typescript
import { EtsyClient } from '@profplum700/etsy-v3-api-client';

const client = new EtsyClient({
  ...config, // Your keys and tokens
  caching: { enabled: false }
});
```

## Getting Orders

### Get All Shop Receipts

`getShopReceipts` returns one page of at most 100 receipts. This helper reads every page, and the samples below use it. It returns only after the last page, so shipping the orders it returns cannot move the ones still to be read. If something else ships or cancels orders while it reads, it can miss some until the next run.

```typescript
import { EtsyClient, EtsyShopReceipt, GetShopReceiptsParams } from '@profplum700/etsy-v3-api-client';

async function getAllReceipts(
  client: EtsyClient,
  shopId: string,
  filters: GetShopReceiptsParams
): Promise<EtsyShopReceipt[]> {
  const limit = 100;
  const byId = new Map<number, EtsyShopReceipt>();

  for (let offset = 0; ; offset += limit) {
    const page = await client.getShopReceipts(shopId, { ...filters, limit, offset });

    // A new order pushes the others along, so a receipt can appear on two pages
    page.forEach(receipt => byId.set(receipt.receipt_id, receipt));

    if (page.length < limit) {
      return [...byId.values()];
    }
  }
}

const shopId = '12345';

// Get all paid receipts
const receipts = await getAllReceipts(client, shopId, { was_paid: true });

console.log(`Found ${receipts.length} paid orders`);
receipts.forEach(receipt => {
  console.log(`Order #${receipt.receipt_id}: ${receipt.buyer_email}`);
  console.log(`  Total: ${receipt.grandtotal.amount / receipt.grandtotal.divisor} ${receipt.grandtotal.currency_code}`);
  console.log(`  Status: ${receipt.status}`);
});
```

### Filter by Status

```typescript
// Get open/unfulfilled orders
const openOrders = await getAllReceipts(client, shopId, {
  was_paid: true,
  was_shipped: false,
  was_canceled: false
});

// Get shipped orders
const shippedOrders = await getAllReceipts(client, shopId, { was_shipped: true });
```

### Get Single Receipt

```typescript
const receiptId = '1234567890';

const receipt = await client.getShopReceipt(shopId, receiptId);
console.log('Order details:', {
  id: receipt.receipt_id,
  buyer: receipt.name,
  email: receipt.buyer_email,
  total: receipt.grandtotal.amount / receipt.grandtotal.divisor,
  items: receipt.transactions?.length || 0,
  shipped: receipt.is_shipped
});
```

## Order Details

### Get Transaction Details

```typescript
const transactions = await client.getShopReceiptTransactions(
  shopId,
  receiptId
);

transactions.forEach(tx => {
  console.log(`Item: ${tx.title}`);
  console.log(`  Quantity: ${tx.quantity}`);
  console.log(`  Price: ${tx.price.amount / tx.price.divisor} ${tx.price.currency_code}`);
  console.log(`  SKU: ${tx.sku || 'N/A'}`);
});
```

### Get Shipping Address

```typescript
const receipt = await client.getShopReceipt(shopId, receiptId);

const shipping = {
  name: receipt.name,
  address1: receipt.first_line,
  address2: receipt.second_line,
  city: receipt.city,
  state: receipt.state,
  zip: receipt.zip,
  country: receipt.country_iso
};

console.log('Ship to:', shipping);
```

In some regions Etsy withholds the address fields. See [Regions With Restricted Access](#regions-with-restricted-access).

## Shipping & Tracking

### Add Tracking Information

```typescript
// Add tracking to a receipt
await client.createReceiptShipment(shopId, receiptId, {
  tracking_code: '1Z999AA10123456784',
  carrier_name: 'ups',
  send_bcc: true // Email the seller too. Etsy always emails the buyer.
});

console.log('Tracking information added');
```

### Regions With Restricted Access

Where Etsy enforces its Preferred Partner Program, `createReceiptShipment` returns a 403 even when the key is valid and the token has the `transactions_w` scope. Receipts come back without `first_line`, `second_line`, `city`, `state`, `zip`, `country_iso` and `formatted_address`.

Since 7 December 2026 this applies in Thailand ([etsy/open-api#1820](https://github.com/etsy/open-api/issues/1820)) to:

- new personal keys for shops in Thailand
- new sellers in Thailand who use a commercial application, unless that application is an Etsy Preferred Partner or in an approved category

Existing keys and sellers keep their access. If you are affected, ask Etsy API support about partner eligibility. The `suggestions` on the `EtsyApiError` say the same.

### Supported Carriers

Common carrier names:
- `usps`
- `ups`
- `fedex`
- `dhl`
- `canadapost`
- `royal-mail`
- `other`

### Correct a Tracking Code

Etsy's API has no call that changes a shipment. Submit the right tracking details again: Etsy adds another shipment to the receipt and emails the buyer again.

```typescript
await client.createReceiptShipment(shopId, receiptId, {
  tracking_code: '1Z999AA10123456785',
  carrier_name: 'ups'
});
```

### Mark as Shipped Without Tracking

```typescript
await client.updateShopReceipt(shopId, receiptId, { was_shipped: true });
```

## Fulfillment Workflow

### Complete Fulfillment Example

```typescript
async function fulfillOrder(
  shopId: string,
  receiptId: string,
  trackingCode: string,
  carrier: string
) {
  try {
    // 1. Get order details
    const receipt = await client.getShopReceipt(shopId, receiptId);

    console.log(`Processing order #${receipt.receipt_id}`);
    console.log(`Customer: ${receipt.name}`);

    // 2. Get items in order
    const transactions = await client.getShopReceiptTransactions(
      shopId,
      receiptId
    );

    console.log(`Items to ship: ${transactions.length}`);

    // 3. Verify payment
    if (!receipt.is_paid) {
      throw new Error('Order not paid');
    }

    // 4. Check if already shipped
    if (receipt.is_shipped) {
      return { success: false, error: 'Order already shipped' };
    }

    // 5. Check if canceled
    if (receipt.status === 'canceled') {
      return { success: false, error: 'Order canceled' };
    }

    // 6. Add tracking information
    await client.createReceiptShipment(shopId, receiptId, {
      tracking_code: trackingCode,
      carrier_name: carrier,
      send_bcc: true // Email the seller too. Etsy always emails the buyer.
    });

    console.log('Order fulfilled successfully');

    return { success: true };
  } catch (error) {
    console.error('Fulfillment failed:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

// Usage
await fulfillOrder(shopId, '1234567890', '1Z999AA10123456784', 'ups');
```

### Batch Fulfillment

```typescript
interface OrderToFulfill {
  receiptId: string;
  trackingCode: string;
  carrier: string;
}

async function batchFulfillOrders(
  shopId: string,
  orders: OrderToFulfill[]
) {
  const results = [];

  for (const order of orders) {
    const result = await fulfillOrder(
      shopId,
      order.receiptId,
      order.trackingCode,
      order.carrier
    );

    results.push({
      receiptId: order.receiptId,
      ...result
    });

    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  // Summary
  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;

  console.log(`Fulfilled: ${successful}, Failed: ${failed}`);

  return results;
}

// Usage
const orders = [
  { receiptId: '123', trackingCode: 'TRACK1', carrier: 'usps' },
  { receiptId: '456', trackingCode: 'TRACK2', carrier: 'ups' },
  { receiptId: '789', trackingCode: 'TRACK3', carrier: 'fedex' }
];

await batchFulfillOrders(shopId, orders);
```

### Webhook-Based Fulfillment

```typescript
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import crypto from 'crypto';

const app = express();

// Limit each caller to 100 requests a minute (express-rate-limit 7 or later).
// Behind a proxy, also set Express's 'trust proxy', or every caller shares one limit.
app.use(rateLimit({ windowMs: 60 * 1000, limit: 100 }));

app.use(express.json());

// Webhook endpoint for new orders
app.post('/webhooks/etsy/order-created', async (req, res) => {
  try {
    // Verify webhook signature (if configured)
    const signature = req.headers['x-etsy-signature'];
    if (!verifyWebhookSignature(req.body, signature)) {
      return res.status(401).send('Invalid signature');
    }

    const { shop_id, receipt_id } = req.body;

    // Get full order details
    const receipt = await client.getShopReceipt(shop_id, receipt_id);

    // Process order (e.g., send to fulfillment center)
    await processOrder(receipt);

    res.status(200).send('OK');
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).send('Error');
  }
});

function verifyWebhookSignature(payload: any, signature: string): boolean {
  const secret = process.env.WEBHOOK_SECRET!;
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(payload))
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}
```

## Best Practices

### 1. Verify Payment Status

```typescript
async function canFulfillOrder(shopId: string, receiptId: string): Promise<boolean> {
  const receipt = await client.getShopReceipt(shopId, receiptId);

  if (!receipt.is_paid) {
    console.log('Order not paid yet');
    return false;
  }

  if (receipt.is_shipped) {
    console.log('Order already shipped');
    return false;
  }

  if (receipt.status === 'canceled') {
    console.log('Order canceled');
    return false;
  }

  return true;
}
```

### 2. Handle Cancellations

```typescript
async function checkForCancellations(shopId: string) {
  const receipts = await getAllReceipts(client, shopId, { was_canceled: true });

  for (const receipt of receipts) {
    console.log(`Order #${receipt.receipt_id} was canceled`);
    // Handle cancellation (refund, update inventory, etc.)
  }
}
```

### 3. Track Fulfillment Metrics

```typescript
async function getFulfillmentMetrics(shopId: string) {
  const paid = await getAllReceipts(client, shopId, {
    was_paid: true,
    was_canceled: false
  });
  const shipped = paid.filter(receipt => receipt.is_shipped);

  return {
    totalOrders: paid.length,
    shippedOrders: shipped.length,
    pendingOrders: paid.length - shipped.length,
    fulfillmentRate: paid.length ? (shipped.length / paid.length) * 100 : 0
  };
}

const metrics = await getFulfillmentMetrics(shopId);
console.log('Fulfillment Rate:', metrics.fulfillmentRate.toFixed(2) + '%');
console.log('Pending Orders:', metrics.pendingOrders);
```

### 4. Error Handling

```typescript
import { EtsyApiError } from '@profplum700/etsy-v3-api-client';

async function safeFulfillOrder(
  shopId: string,
  receiptId: string,
  trackingInfo: any
) {
  try {
    await client.createReceiptShipment(shopId, receiptId, trackingInfo);
    return { success: true };
  } catch (error) {
    if (error instanceof EtsyApiError) {
      if (error.statusCode === 404) {
        return { success: false, error: 'Order not found' };
      } else if (error.statusCode === 400) {
        return { success: false, error: 'Invalid tracking information' };
      } else if (error.statusCode === 409) {
        return { success: false, error: 'Order already shipped' };
      } else if (error.statusCode === 403) {
        // Missing scope, or a region limited to Preferred Partners
        return { success: false, error: error.suggestions.join('\n') };
      }
    }
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}
```

### 5. Automated Fulfillment System

```typescript
import { EtsyClient, EtsyShopReceipt } from '@profplum700/etsy-v3-api-client';

class FulfillmentSystem {
  private client: EtsyClient;
  private shopId: string;
  private isRunning = false;

  constructor(client: EtsyClient, shopId: string) {
    this.client = client;
    this.shopId = shopId;
  }

  async processPendingOrders() {
    // Two runs at once could ship the same order twice
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;
    try {
      const orders = await this.getPendingOrders();

      for (const order of orders) {
        try {
          await this.fulfillOrder(order);
        } catch (error) {
          // Carry on, so one failing order does not hold up the rest
          console.error(`Order #${order.receipt_id} failed:`, error);
        }
        await new Promise(r => setTimeout(r, 500)); // Rate limiting
      }
    } finally {
      this.isRunning = false;
    }
  }

  private async getPendingOrders() {
    return getAllReceipts(this.client, this.shopId, {
      was_paid: true,
      was_shipped: false,
      was_canceled: false
    });
  }

  private async fulfillOrder(receipt: EtsyShopReceipt) {
    // Get tracking from your fulfillment system
    const tracking = await this.getTrackingFromFulfillmentCenter(
      receipt.receipt_id
    );

    if (tracking) {
      // The list can be minutes old by now, so check again
      const current = await this.client.getShopReceipt(
        this.shopId,
        receipt.receipt_id.toString()
      );
      if (current.is_shipped || current.status === 'canceled') {
        return;
      }

      await this.client.createReceiptShipment(
        this.shopId,
        receipt.receipt_id.toString(),
        {
          tracking_code: tracking.code,
          carrier_name: tracking.carrier,
          send_bcc: true
        }
      );

      console.log(`Fulfilled order #${receipt.receipt_id}`);
    }
  }

  private async getTrackingFromFulfillmentCenter(
    receiptId: number
  ): Promise<{ code: string; carrier: string } | null> {
    // Integration with your fulfillment center
    // Return tracking information
    return null;
  }

  // Run every 15 minutes
  startAutoFulfillment(intervalMs = 15 * 60 * 1000) {
    setInterval(() => {
      this.processPendingOrders().catch(console.error);
    }, intervalMs);
  }
}

// Usage: pass the client that has caching turned off
const fulfillment = new FulfillmentSystem(client, shopId);
fulfillment.startAutoFulfillment();
```

## Next Steps

- [Shipping Profiles](./shipping-profiles.md)
- [Webhooks](./webhooks.md)
- [Troubleshooting](../troubleshooting/common-issues.md)
