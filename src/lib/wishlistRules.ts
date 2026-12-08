import type { Order } from './types';

export const GUEST_WISHLIST_STORAGE_KEY = 'mz_wishlist_guest_v1';
export const LEGACY_WISHLIST_STORAGE_KEY = 'mz_wishlist_v1';
export const GUEST_ORDERS_STORAGE_KEY = 'mz_guest_orders_v1';
export const LEGACY_ORDERS_STORAGE_KEY = 'mz_local_orders_v1';

export interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function normalizeIdList(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of ids) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

/**
 * Reads guest wishlist ONLY from isolated guest key.
 * Safely migrates legacy mz_wishlist_v1 once when unauthenticated, then clears the legacy key
 * so authenticated sessions can never inherit guest items.
 */
export function loadGuestWishlistIds(storage: MinimalStorage | null | undefined): string[] {
  if (!storage) return [];
  try {
    const rawGuest = storage.getItem(GUEST_WISHLIST_STORAGE_KEY);
    if (rawGuest !== null) {
      return normalizeIdList(JSON.parse(rawGuest));
    }
    const rawLegacy = storage.getItem(LEGACY_WISHLIST_STORAGE_KEY);
    if (rawLegacy !== null) {
      const parsed = normalizeIdList(JSON.parse(rawLegacy));
      storage.setItem(GUEST_WISHLIST_STORAGE_KEY, JSON.stringify(parsed));
      storage.removeItem(LEGACY_WISHLIST_STORAGE_KEY);
      return parsed;
    }
  } catch {
    return [];
  }
  return [];
}

export function saveGuestWishlistIds(storage: MinimalStorage | null | undefined, ids: string[]): void {
  if (!storage) return;
  try {
    const clean = normalizeIdList(ids);
    storage.setItem(GUEST_WISHLIST_STORAGE_KEY, JSON.stringify(clean));
    storage.removeItem(LEGACY_WISHLIST_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Resolves the active wishlist whenever auth state changes.
 * - Authenticated users ONLY see their Firestore UID-scoped items (including empty []!).
 * - Guest items are NEVER merged into an authenticated user's account.
 * - Guests ONLY see guest-scoped items.
 */
export function resolveWishlistOnAuthChange(params: {
  nextUid: string | null | undefined;
  remoteFirestoreIds: string[];
  guestStorage?: MinimalStorage | null;
}): string[] {
  if (params.nextUid) {
    return normalizeIdList(params.remoteFirestoreIds);
  }
  return loadGuestWishlistIds(params.guestStorage);
}

/**
 * Clears previous authenticated user's private wishlist state on logout
 * and removes any legacy un-scoped wishlist key.
 */
export function resolveWishlistOnLogout(guestStorage?: MinimalStorage | null): string[] {
  try {
    guestStorage?.removeItem(LEGACY_WISHLIST_STORAGE_KEY);
  } catch {
    // ignore
  }
  return loadGuestWishlistIds(guestStorage);
}

/**
 * Computes next wishlist IDs on toggle and persists to localStorage ONLY when unauthenticated.
 */
export function applyWishlistToggle(params: {
  currentIds: string[];
  productId: string;
  uid: string | null | undefined;
  guestStorage?: MinimalStorage | null;
}): { nextIds: string[]; removed: boolean } {
  const exists = params.currentIds.includes(params.productId);
  const nextIds = exists
    ? params.currentIds.filter((id) => id !== params.productId)
    : [params.productId, ...params.currentIds.filter((id) => id !== params.productId)];

  if (!params.uid) {
    saveGuestWishlistIds(params.guestStorage, nextIds);
  }
  return { nextIds, removed: exists };
}

export function loadGuestOrders(storage: MinimalStorage | null | undefined): Order[] {
  if (!storage) return [];
  try {
    const rawGuest = storage.getItem(GUEST_ORDERS_STORAGE_KEY);
    if (rawGuest !== null) {
      const parsed = JSON.parse(rawGuest);
      return Array.isArray(parsed) ? parsed.filter((o) => o && (!o.userId || o.userId === 'guest-pickup')) : [];
    }
    // Never import legacy global mz_local_orders_v1 into signed-in users; clean it after extracting guest-only entries
    const rawLegacy = storage.getItem(LEGACY_ORDERS_STORAGE_KEY);
    if (rawLegacy !== null) {
      const parsed = JSON.parse(rawLegacy);
      const guestOnly = Array.isArray(parsed)
        ? parsed.filter((o) => o && (!o.userId || o.userId === 'guest-pickup'))
        : [];
      storage.setItem(GUEST_ORDERS_STORAGE_KEY, JSON.stringify(guestOnly));
      storage.removeItem(LEGACY_ORDERS_STORAGE_KEY);
      return guestOnly;
    }
  } catch {
    return [];
  }
  return [];
}

export function saveGuestOrders(storage: MinimalStorage | null | undefined, orders: Order[]): void {
  if (!storage) return;
  try {
    const guestOnly = orders.filter((o) => !o.userId || o.userId === 'guest-pickup').slice(0, 40);
    storage.setItem(GUEST_ORDERS_STORAGE_KEY, JSON.stringify(guestOnly));
    storage.removeItem(LEGACY_ORDERS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Ensures Account A's orders never leak to Account B or guests.
 */
export function resolveOrdersForUid(params: {
  uid: string | null | undefined;
  firestoreOrders: Order[];
  guestStorage?: MinimalStorage | null;
}): Order[] {
  if (params.uid) {
    return params.firestoreOrders
      .filter((o) => o.userId === params.uid)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  }
  return loadGuestOrders(params.guestStorage);
}
