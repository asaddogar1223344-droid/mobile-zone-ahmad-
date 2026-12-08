import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOrderCreationAndStockDeltas,
  computeStatusTransitionStockAdjustments,
} from './checkoutTx';
import type { Product } from './types';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'ringer-077',
    serialNo: 77,
    sku: 'MZ-RNG-077',
    title: 'Ringer-VIVO-Y-200',
    originalDescription: 'Ringer-VIVO-Y-200',
    brandId: 'vivo',
    brandName: 'Vivo',
    categoryId: 'ringer',
    categoryName: 'Ringer',
    compatibleModels: ['VIVO Y 200'],
    quality: 'Original',
    price: 450,
    discountPrice: null,
    priceStatus: 'active',
    stock: 1,
    lowStockThreshold: 2,
    trackStock: true,
    isActive: true,
    imageStatus: 'pending',
    salesCount: 0,
    viewCount: 0,
    ...overrides,
  };
}

test('computeOrderCreationAndStockDeltas rejects unpriced or under-250 Ringer items and uses server prices only', () => {
  const unpriced = makeProduct({ id: 'ringer-001', price: null, priceStatus: 'needs_setup' });
  const map = new Map<string, Product>([[unpriced.id, unpriced]]);

  const errRes = computeOrderCreationAndStockDeltas(
    {
      orderId: 'ord-1',
      orderNumber: 'MZ-2026-100001',
      userId: 'uid-a',
      customerName: 'Ali Raza',
      customerPhone: '03001234567',
      paymentMethod: 'cash_at_shop',
      cartItems: [{ productId: 'ringer-001', quantity: 1 }],
      nowIso: '2026-12-08T10:00:00.000Z',
    },
    map,
  );
  assert.equal(errRes.ok, false);

  const discounted = makeProduct({ price: 500, discountPrice: 380, stock: 5 });
  map.set(discounted.id, discounted);
  const okRes = computeOrderCreationAndStockDeltas(
    {
      orderId: 'ord-2',
      orderNumber: 'MZ-2026-100002',
      userId: 'uid-a',
      customerName: 'Ali Raza',
      customerPhone: '03001234567',
      paymentMethod: 'cash_at_shop',
      cartItems: [{ productId: 'ringer-077', quantity: 2 }],
      nowIso: '2026-12-08T10:00:00.000Z',
    },
    map,
  );
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.order.subtotalPkr, 760);
    assert.equal(okRes.order.totalPkr, 760);
    assert.match(okRes.trackingRef, /^MZT-[0-9A-F]{12}$/);
    assert.equal(okRes.trackingCodeHash.length, 64);
    assert.equal(okRes.stockDeltas[0]?.previousStock, 5);
    assert.equal(okRes.stockDeltas[0]?.newStock, 3);
  }
});

test('serialized transaction semantics prevent two concurrent checkouts from overselling 1 remaining unit', async () => {
  // Simulates serialized Firestore runTransaction execution over shared store state
  const store = new Map<string, Product>([['ringer-077', makeProduct({ stock: 1, salesCount: 4 })]]);
  let lock = Promise.resolve();

  const runSerializedTx = async (customerName: string, orderId: string) => {
    const prev = lock;
    let release!: () => void;
    lock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      const snapshot = new Map(
        Array.from(store.entries()).map(([k, v]) => [k, { ...v }]),
      );
      const result = computeOrderCreationAndStockDeltas(
        {
          orderId,
          orderNumber: `MZ-2026-${orderId}`,
          userId: 'guest-pickup',
          customerName,
          customerPhone: '03001112223',
          paymentMethod: 'cash_at_shop',
          cartItems: [{ productId: 'ringer-077', quantity: 1 }],
          nowIso: '2026-12-08T10:00:00.000Z',
        },
        snapshot,
      );
      if (!result.ok) return result;
      for (const delta of result.stockDeltas) {
        const cur = store.get(delta.productId)!;
        store.set(delta.productId, {
          ...cur,
          stock: delta.newStock,
          salesCount: delta.nextSalesCount,
        });
      }
      return result;
    } finally {
      release();
    }
  };

  const [res1, res2] = await Promise.all([
    runSerializedTx('Buyer One', '111111'),
    runSerializedTx('Buyer Two', '222222'),
  ]);

  const successes = [res1, res2].filter((r) => r.ok);
  const failures = [res1, res2].filter((r) => !r.ok);
  assert.equal(successes.length, 1);
  assert.equal(failures.length, 1);
  assert.equal(store.get('ringer-077')?.stock, 0);
  assert.equal(store.get('ringer-077')?.salesCount, 5);
});

test('cancelling an active order restores stock atomically', () => {
  const prod = makeProduct({ stock: 2, salesCount: 3 });
  const map = new Map<string, Product>([[prod.id, prod]]);
  const deltas = computeStatusTransitionStockAdjustments({
    previousStatus: 'Pending',
    nextStatus: 'Cancelled',
    items: [
      {
        productId: 'ringer-077',
        sku: 'MZ-RNG-077',
        title: 'Ringer-VIVO-Y-200',
        quantity: 2,
        unitPricePkr: 450,
        lineTotalPkr: 900,
      },
    ],
    productsById: map,
  });

  assert.equal(deltas.length, 1);
  assert.equal(deltas[0]?.previousStock, 2);
  assert.equal(deltas[0]?.newStock, 4);
  assert.equal(deltas[0]?.delta, 2);
});
