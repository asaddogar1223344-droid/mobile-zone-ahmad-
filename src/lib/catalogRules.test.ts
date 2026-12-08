import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCheckoutTotals,
  calculateDiscountPercent,
  extractCompatibleModels,
  getEffectivePrice,
  getStockStatus,
  parseAndValidateBulkRows,
  RINGER_MIN_PRICE_PKR,
  searchAndFilterProducts,
  stripAdminOnlyProductFields,
  validateDiscountPrice,
  validateProductPrice,
} from './catalogRules';
import { INITIAL_84_RINGERS, RAW_84_RINGER_ENTRIES } from '../data/ringerCatalog';
import { INITIAL_CATEGORIES } from '../data/taxonomySeed';
import type { Product } from './types';

test('imports exactly 84 Ringers verbatim with no invented prices', () => {
  assert.equal(RAW_84_RINGER_ENTRIES.length, 84);
  assert.equal(INITIAL_84_RINGERS.length, 84);

  const serials = INITIAL_84_RINGERS.map((p) => p.serialNo);
  assert.equal(serials[0], 1);
  assert.equal(serials[83], 84);

  // Verify verbatim preservation of unusual / inconsistent entries
  const entry13 = INITIAL_84_RINGERS.find((p) => p.serialNo === 13);
  assert.ok(entry13);
  assert.equal(entry13.sourceBrand, 'Huawei');
  assert.equal(entry13.originalDescription, 'Ringer-Tecno-Spark-8-C');
  assert.equal(entry13.needsReview, true);

  const entry15 = INITIAL_84_RINGERS.find((p) => p.serialNo === 15);
  assert.equal(entry15?.originalDescription, 'Ringer-Infinix--X-612');

  const entry20 = INITIAL_84_RINGERS.find((p) => p.serialNo === 20);
  assert.equal(entry20?.originalDescription, 'Ringer-Infinix-X-657-Samrt-5');

  const entry72 = INITIAL_84_RINGERS.find((p) => p.serialNo === 72);
  assert.equal(entry72?.sourceBrand, 'Tool KIt');
  assert.equal(entry72?.originalDescription, 'Ringer-3310-Redmi-A-5');
  assert.equal(entry72?.needsReview, true);

  const entry84 = INITIAL_84_RINGERS.find((p) => p.serialNo === 84);
  assert.equal(entry84?.sourceBrand, 'VIVO');
  assert.equal(entry84?.originalDescription, 'Ringer-VIVO-Y-90-93-95');

  // Verify zero invented prices (never uses 572.90 inventory total)
  for (const ringer of INITIAL_84_RINGERS) {
    assert.equal(ringer.price, null);
    assert.equal(ringer.priceStatus, 'needs_setup');
  }
});

test('supports all spare-part categories dynamically without inventing products', () => {
  assert.ok(INITIAL_CATEGORIES.length >= 25);
  const requiredNames = [
    'Ringer',
    'LCD / Display',
    'Battery',
    'Charging Connector',
    'Back Camera',
    'Front Camera',
    'Microphone',
    'Flex Cable',
    'Fingerprint Components',
    'Other Spare Parts',
  ];
  for (const req of requiredNames) {
    assert.ok(
      INITIAL_CATEGORIES.some((c) => c.name === req),
      `Missing expected category ${req}`,
    );
  }
  // Catalog still seeds ONLY the authentic 84 Ringers
  assert.equal(INITIAL_84_RINGERS.length, 84);
});

test('enforces PKR 250 minimum selling and discount price for Ringers only', () => {
  assert.equal(RINGER_MIN_PRICE_PKR, 250);
  assert.equal(validateProductPrice('Ringer', 249).valid, false);
  assert.equal(validateProductPrice('ringer', 100).valid, false);
  assert.equal(validateProductPrice('Ringer', 0).valid, false);
  assert.equal(validateProductPrice('Ringer', -50).valid, false);
  assert.equal(validateProductPrice('Ringer', 250).valid, true);
  assert.equal(validateProductPrice('Ringer', 450).valid, true);
  assert.equal(validateProductPrice('Ringer', null).valid, true);

  // Discount validation: Ringer cannot discount below PKR 250, must be < sellingPrice
  assert.equal(validateDiscountPrice('Ringer', 400, 240).valid, false);
  assert.equal(validateDiscountPrice('Ringer', 400, 400).valid, false);
  assert.equal(validateDiscountPrice('Ringer', 400, 450).valid, false);
  assert.equal(validateDiscountPrice('Ringer', null, 300).valid, false);
  assert.equal(validateDiscountPrice('Ringer', 400, 300).valid, true);
  assert.equal(calculateDiscountPercent(400, 300), 25);

  // Non-ringer categories can be priced or discounted under 250 (must be > 0)
  assert.equal(validateProductPrice('Charging Connector', 150).valid, true);
  assert.equal(validateDiscountPrice('Charging Connector', 150, 120).valid, true);
  assert.equal(validateProductPrice('Charging Connector', 0).valid, false);
});

test('computes effective price, stock status, and strips admin-only purchasePrice', () => {
  const discounted: Product = {
    ...INITIAL_84_RINGERS[0],
    purchasePrice: 180,
    price: 400,
    discountPrice: 320,
    priceStatus: 'active',
    stock: 2,
    lowStockThreshold: 2,
    trackStock: true,
    isActive: true,
  };

  assert.equal(getEffectivePrice(discounted), 320);
  assert.equal(getStockStatus(discounted.stock, discounted.lowStockThreshold, discounted.trackStock), 'low_stock');
  assert.equal(getStockStatus(0, 2, true), 'out_of_stock');
  assert.equal(getStockStatus(0, 2, false), 'in_stock');
  assert.equal(getStockStatus(5, 2, true), 'in_stock');

  const safe = stripAdminOnlyProductFields(discounted);
  assert.equal('purchasePrice' in safe, false);
  assert.equal(safe.price, 400);
  assert.equal(safe.discountPrice, 320);
});

test('extracts multi-model compatibility accurately', () => {
  const oppoCombo = extractCompatibleModels('Ringer-Oppo-A-16/C-25/A-54');
  assert.deepEqual(oppoCombo, ['Oppo A 16', 'Oppo C 25', 'Oppo A 54']);

  const huaweiCombo = extractCompatibleModels('Ringer-Huawei-Y-6-2018/A-8');
  assert.deepEqual(huaweiCombo, ['Huawei Y 6 2018', 'Huawei A 8']);
});

test('calculates authoritative checkout totals using discount price and blocks inactive/invalid/over-stock items', () => {
  const pricedRinger: Product = {
    ...INITIAL_84_RINGERS[76], // VIVO Y-200
    price: 450,
    discountPrice: 350,
    priceStatus: 'active',
    stock: 5,
    isActive: true,
  };
  const inactiveItem: Product = {
    ...INITIAL_84_RINGERS[75],
    price: 400,
    priceStatus: 'active',
    stock: 10,
    isActive: false,
  };
  const unpricedRinger: Product = INITIAL_84_RINGERS[0];
  const invalidSub250Ringer: Product = {
    ...INITIAL_84_RINGERS[1],
    price: 200,
    priceStatus: 'active',
    stock: 5,
  };

  const catalogMap = new Map<string, Product>([
    [pricedRinger.id, pricedRinger],
    [inactiveItem.id, inactiveItem],
    [unpricedRinger.id, unpricedRinger],
    [invalidSub250Ringer.id, invalidSub250Ringer],
  ]);

  const validOrder = calculateCheckoutTotals([{ productId: pricedRinger.id, quantity: 3 }], catalogMap);
  assert.equal(validOrder.valid, true);
  assert.equal(validOrder.verifiedItems[0].unitPricePkr, 350);
  assert.equal(validOrder.subtotalPkr, 1050);
  assert.equal(validOrder.totalPkr, 1050);

  const inactiveAttempt = calculateCheckoutTotals([{ productId: inactiveItem.id, quantity: 1 }], catalogMap);
  assert.equal(inactiveAttempt.valid, false);
  assert.ok(inactiveAttempt.errors[0].includes('inactive'));

  const overStock = calculateCheckoutTotals([{ productId: pricedRinger.id, quantity: 6 }], catalogMap);
  assert.equal(overStock.valid, false);

  const unpriced = calculateCheckoutTotals([{ productId: unpricedRinger.id, quantity: 1 }], catalogMap);
  assert.equal(unpriced.valid, false);

  const sub250 = calculateCheckoutTotals([{ productId: invalidSub250Ringer.id, quantity: 1 }], catalogMap);
  assert.equal(sub250.valid, false);
});

test('searches and paginates catalog excluding inactive products unless explicitly requested', () => {
  const withInactive: Product[] = [
    ...INITIAL_84_RINGERS,
    {
      ...INITIAL_84_RINGERS[0],
      id: 'inactive-test-item',
      sku: 'MZ-INACTIVE-1',
      title: 'Hidden Inactive Battery',
      categoryId: 'battery',
      categoryName: 'Battery',
      price: 1500,
      priceStatus: 'active',
      stock: 4,
      isActive: false,
    },
  ];

  const publicSearch = searchAndFilterProducts(withInactive, { q: 'Hidden Inactive Battery' });
  assert.equal(publicSearch.totalItems, 0);

  const adminSearch = searchAndFilterProducts(withInactive, {
    q: 'Hidden Inactive Battery',
    includeInactive: true,
  });
  assert.equal(adminSearch.totalItems, 1);

  const res1 = searchAndFilterProducts(INITIAL_84_RINGERS, { q: 'Y-200' });
  assert.equal(res1.totalItems, 1);
  assert.equal(res1.items[0].originalDescription, 'Ringer-VIVO-Y-200');

  const paged = searchAndFilterProducts(INITIAL_84_RINGERS, { page: 2, pageSize: 20 });
  assert.equal(paged.totalItems, 84);
  assert.equal(paged.totalPages, 5);
  assert.equal(paged.items.length, 20);
  assert.equal(paged.items[0].serialNo, 21);
});

test('bulk import validator enforces Ringer PKR 250 floor, discount check, duplicate SKUs, and taxonomy warnings', () => {
  const existingSkus = new Set(['MZ-RNG-001']);
  const result = parseAndValidateBulkRows(
    [
      { sku: 'MZ-RNG-001', title: 'Duplicate', brandName: 'Vivo', categoryName: 'Ringer', price: 300, stock: 5 },
      { sku: 'MZ-RNG-901', title: 'Too Cheap Ringer', brandName: 'Vivo', categoryName: 'Ringer', price: 199, stock: 5 },
      {
        sku: 'MZ-RNG-902',
        title: 'Valid Ringer',
        brandName: 'Vivo',
        categoryName: 'Ringer',
        purchasePrice: 200,
        price: 400,
        discountPrice: 350,
        stock: 12,
        quality: 'A+ Quality',
      },
      {
        sku: 'MZ-LCD-101',
        title: 'Valid LCD',
        brandName: 'NewUnknownBrand',
        categoryName: 'LCD / Display',
        price: 2400,
        stock: 4,
        compatibleModels: 'Samsung S99 Test',
      },
    ],
    existingSkus,
    {
      knownBrands: new Set(['vivo', 'samsung']),
      knownCategories: new Set(['ringer', 'lcd-display']),
      knownModels: new Set(['vivo-y-200']),
    },
  );

  assert.equal(result.validRows.length, 2);
  assert.equal(result.errors.length, 2);
  assert.deepEqual(result.duplicateSkus, ['MZ-RNG-001']);
  assert.ok(result.errors[1].reason.includes('250'));
  assert.equal(result.validRows[0].discountPrice, 350);
  assert.equal(result.validRows[0].purchasePrice, 200);
  assert.equal(result.validRows[0].quality, 'A+ Quality');
  assert.ok(result.warnings.some((w) => w.warning.includes('NewUnknownBrand')));
});

