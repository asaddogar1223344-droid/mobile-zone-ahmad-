import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWishlistToggle,
  GUEST_ORDERS_STORAGE_KEY,
  GUEST_WISHLIST_STORAGE_KEY,
  LEGACY_WISHLIST_STORAGE_KEY,
  loadGuestWishlistIds,
  resolveOrdersForUid,
  resolveWishlistOnAuthChange,
  resolveWishlistOnLogout,
  saveGuestOrders,
  type MinimalStorage,
} from './wishlistRules';
import type { Order } from './types';

class MemoryStorage implements MinimalStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const makeOrder = (id: string, userId: string): Order => ({
  id,
  orderNumber: `MZ-2026-${id}`,
  userId,
  customerName: 'Test Customer',
  customerPhone: '03001234567',
  items: [],
  subtotalPkr: 500,
  totalPkr: 500,
  paymentMethod: 'cash_at_shop',
  paymentStatus: 'pending',
  orderStatus: 'Pending',
  pickupLocation: 'Phoolnagar',
  createdAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-08T10:00:00.000Z',
});

test('guest wishlist persists independently and does not merge into signed-in customer account', () => {
  const storage = new MemoryStorage();
  let guestIds: string[] = [];

  guestIds = applyWishlistToggle({
    currentIds: guestIds,
    productId: 'ringer-001',
    uid: null,
    guestStorage: storage,
  }).nextIds;
  assert.deepEqual(guestIds, ['ringer-001']);
  assert.deepEqual(loadGuestWishlistIds(storage), ['ringer-001']);

  // Sign in as User A who has an empty Firestore wishlist -> MUST see [] (no silent guest merge)
  const userAIds = resolveWishlistOnAuthChange({
    nextUid: 'user-a',
    remoteFirestoreIds: [],
    guestStorage: storage,
  });
  assert.deepEqual(userAIds, []);
  // Guest storage untouched
  assert.deepEqual(JSON.parse(storage.getItem(GUEST_WISHLIST_STORAGE_KEY) || '[]'), ['ringer-001']);
});

test('switching accounts never leaks Account A wishlist into Account B (even when Account B is empty)', () => {
  const storage = new MemoryStorage();
  const userA = resolveWishlistOnAuthChange({
    nextUid: 'user-a',
    remoteFirestoreIds: ['ringer-077', 'prod-lcd-1'],
    guestStorage: storage,
  });
  assert.deepEqual(userA, ['ringer-077', 'prod-lcd-1']);

  // Authenticated toggle must NOT touch guest storage
  const toggled = applyWishlistToggle({
    currentIds: userA,
    productId: 'ringer-010',
    uid: 'user-a',
    guestStorage: storage,
  });
  assert.equal(toggled.nextIds.includes('ringer-010'), true);
  assert.equal(storage.getItem(GUEST_WISHLIST_STORAGE_KEY), null);

  // Switch to User B with empty Firestore wishlist -> must strictly clear to []
  const userB = resolveWishlistOnAuthChange({
    nextUid: 'user-b',
    remoteFirestoreIds: [],
    guestStorage: storage,
  });
  assert.deepEqual(userB, []);
});

test('logout clears previous authenticated user private wishlist state cleanly', () => {
  const storage = new MemoryStorage();
  storage.setItem(LEGACY_WISHLIST_STORAGE_KEY, JSON.stringify(['stale-legacy-id']));

  // Authenticated Account A had items in React state; on logout, clear private state & legacy key
  const afterLogout = resolveWishlistOnLogout(storage);
  assert.equal(storage.getItem(LEGACY_WISHLIST_STORAGE_KEY), null);
  // First logout migrated legacy key to guest key; clear guest key explicitly to test pure empty guest state
  storage.removeItem(GUEST_WISHLIST_STORAGE_KEY);
  assert.deepEqual(resolveWishlistOnLogout(storage), []);
});

test('customer orders remain strictly isolated per Firebase UID and guest pickup storage', () => {
  const storage = new MemoryStorage();
  const guestOrder = makeOrder('g1', 'guest-pickup');
  const orderA = makeOrder('a1', 'uid-a');
  const orderB = makeOrder('b1', 'uid-b');

  saveGuestOrders(storage, [guestOrder, orderA]); // should ignore authenticated orderA
  const guestRead = JSON.parse(storage.getItem(GUEST_ORDERS_STORAGE_KEY) || '[]');
  assert.equal(guestRead.length, 1);
  assert.equal(guestRead[0].id, 'g1');

  const ordersForA = resolveOrdersForUid({
    uid: 'uid-a',
    firestoreOrders: [orderA, orderB, guestOrder],
    guestStorage: storage,
  });
  assert.deepEqual(ordersForA.map((o) => o.id), ['a1']);

  const ordersForB = resolveOrdersForUid({
    uid: 'uid-b',
    firestoreOrders: [orderA], // stale / mismatched check
    guestStorage: storage,
  });
  assert.deepEqual(ordersForB, []);
});
