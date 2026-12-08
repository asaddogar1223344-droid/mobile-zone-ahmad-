import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateUnpredictableTrackingRef,
  hashTrackingRef,
  maskCustomerName,
  verifyOrderTrackingMatch,
} from './trackingCrypto';

test('generates high-entropy MZT tracking reference and verifies securely', () => {
  const ref = generateUnpredictableTrackingRef();
  assert.match(ref, /^MZT-[0-9A-F]{12}$/);
  const hash = hashTrackingRef(ref);

  assert.equal(
    verifyOrderTrackingMatch({
      orderNumber: 'MZ-2026-123456',
      customerPhone: '0300-1234567',
      trackingCodeHash: hash,
      queryRef: ref.toLowerCase(),
      queryPhone: '4567',
    }),
    true,
  );

  // Wrong tracking code fails
  assert.equal(
    verifyOrderTrackingMatch({
      orderNumber: 'MZ-2026-123456',
      customerPhone: '0300-1234567',
      trackingCodeHash: hash,
      queryRef: 'MZT-000000000000',
      queryPhone: '4567',
    }),
    false,
  );

  // Predictable orderNumber with only 4 phone digits MUST be rejected (requires >= 7 full phone digits)
  assert.equal(
    verifyOrderTrackingMatch({
      orderNumber: 'MZ-2026-123456',
      customerPhone: '0300-1234567',
      trackingCodeHash: hash,
      queryRef: 'MZ-2026-123456',
      queryPhone: '4567',
    }),
    false,
  );

  // Predictable orderNumber with exact full phone succeeds
  assert.equal(
    verifyOrderTrackingMatch({
      orderNumber: 'MZ-2026-123456',
      customerPhone: '0300-1234567',
      trackingCodeHash: hash,
      queryRef: 'MZ-2026-123456',
      queryPhone: '03001234567',
    }),
    true,
  );
});

test('masks customer name cleanly for public guest tracking responses', () => {
  assert.equal(maskCustomerName('Asad Dogar'), 'As*****r');
  assert.equal(maskCustomerName('Al'), 'A*');
});
