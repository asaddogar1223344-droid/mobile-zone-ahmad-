import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { INITIAL_84_RINGERS } from '../data/ringerCatalog';
import { stripAdminOnlyProductFields } from '../lib/catalogRules';
import {
  computeOrderCreationAndStockDeltas,
  computeStatusTransitionStockAdjustments,
} from '../lib/checkoutTx';
import {
  hashTrackingRef,
  maskCustomerName,
  verifyOrderTrackingMatch,
} from '../lib/trackingCrypto';
import type {
  CartItem,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
} from '../lib/types';

export interface FirebaseAppletConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
export const firebaseAppletConfig: FirebaseAppletConfig = fs.existsSync(configPath)
  ? JSON.parse(fs.readFileSync(configPath, 'utf-8'))
  : {};

if (firebaseAppletConfig.projectId && getApps().length === 0) {
  initializeApp({ projectId: firebaseAppletConfig.projectId });
}

let cachedDb: Firestore | null = null;

export function getAdminFirestore(): Firestore | null {
  if (!firebaseAppletConfig.projectId || getApps().length === 0) return null;
  if (!cachedDb) {
    cachedDb = firebaseAppletConfig.firestoreDatabaseId
      ? getFirestore(firebaseAppletConfig.firestoreDatabaseId)
      : getFirestore();
  }
  return cachedDb;
}

export function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const msg = String((err as { message?: unknown }).message || '');
  return (
    code === 7 ||
    code === 'permission-denied' ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Missing or insufficient permissions')
  );
}

export class CheckoutTxError extends Error {
  status: number;
  errors?: string[];

  constructor(status: number, message: string, errors?: string[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export interface AdminFirestoreProbeResult {
  available: boolean;
  reason: 'ok' | 'permission_denied' | 'unconfigured' | 'error';
}

export async function probeAdminFirestore(): Promise<AdminFirestoreProbeResult> {
  const adminDb = getAdminFirestore();
  if (!adminDb) return { available: false, reason: 'unconfigured' };
  try {
    await adminDb.collection('orders').limit(1).get();
    return { available: true, reason: 'ok' };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { available: false, reason: 'permission_denied' };
    }
    return { available: false, reason: 'error' };
  }
}

function toIsoString(val: unknown): string {
  if (typeof val === 'string' && val) return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function decodeRestValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const values = (val.arrayValue as { values?: Array<Record<string, unknown>> })?.values;
    return Array.isArray(values) ? values.map((v) => decodeRestValue(v)) : [];
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeRestValue(v);
    }
    return out;
  }
  return undefined;
}

/**
 * Public Firestore REST read fallback for catalog search/checkout validation when the
 * runtime sandbox service account does not have IAM permission for Admin SDK reads.
 */
export async function fetchPublicFirestoreProductsViaRest(): Promise<Product[] | null> {
  const { projectId, firestoreDatabaseId, apiKey } = firebaseAppletConfig;
  if (!projectId || !apiKey) return null;
  const dbId = firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId,
  )}/databases/${encodeURIComponent(dbId)}/documents/products?pageSize=500&key=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, Record<string, unknown>> }>;
    };
    if (!Array.isArray(data.documents) || data.documents.length === 0) return [];

    return data.documents
      .map((docSnap) => {
        const fields = docSnap.fields || {};
        const decoded: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(fields)) {
          decoded[k] = decodeRestValue(v);
        }
        if (!decoded.id && docSnap.name) {
          decoded.id = docSnap.name.split('/').pop();
        }
        return decoded as unknown as Product;
      })
      .filter((p) => Boolean(p && p.id && p.title));
  } catch {
    return null;
  }
}

function mergeCatalogWithRingers(firestoreProducts: Product[], localFallback: Product[]): Product[] {
  if (firestoreProducts.length >= INITIAL_84_RINGERS.length) {
    return firestoreProducts;
  }
  const byId = new Map<string, Product>();
  for (const p of INITIAL_84_RINGERS) byId.set(p.id, p);
  for (const p of localFallback) byId.set(p.id, p);
  for (const p of firestoreProducts) byId.set(p.id, p);
  return Array.from(byId.values());
}

export async function listCatalogProducts(localFallback: Product[]): Promise<{
  products: Product[];
  source: 'firestore_admin' | 'firestore_rest' | 'local_fallback';
}> {
  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = await adminDb.collection('products').limit(1000).get();
      if (!snap.empty) {
        const fsProducts = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            ...(data as unknown as Product),
            id: String(data.id || d.id),
            createdAt: data.createdAt ? toIsoString(data.createdAt) : undefined,
            updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
          };
        });
        return {
          products: mergeCatalogWithRingers(fsProducts, localFallback),
          source: 'firestore_admin',
        };
      }
      // Firestore collection is empty — do NOT overwrite Firestore; return safe fallback
      return {
        products: localFallback.length > 0 ? localFallback : INITIAL_84_RINGERS,
        source: 'local_fallback',
      };
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        console.warn('Firestore Admin catalog read failed, checking REST fallback:', err);
      }
    }
  }

  const restProducts = await fetchPublicFirestoreProductsViaRest();
  if (restProducts && restProducts.length > 0) {
    return {
      products: mergeCatalogWithRingers(restProducts, localFallback),
      source: 'firestore_rest',
    };
  }

  return {
    products: localFallback.length > 0 ? localFallback : INITIAL_84_RINGERS,
    source: 'local_fallback',
  };
}

function cleanAdminDocData(obj: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return cleaned;
}

export async function syncCatalogProductsToFirestore(products: Product[]): Promise<{
  persistedToFirestore: boolean;
  permissionDenied?: boolean;
}> {
  // Safety guard: never wipe Firestore with an empty list
  if (!Array.isArray(products) || products.length === 0) {
    return { persistedToFirestore: false };
  }

  const adminDb = getAdminFirestore();
  if (!adminDb) return { persistedToFirestore: false };

  try {
    const existingSnap = await adminDb.collection('products').select('id').get();
    const incomingIds = new Set(products.map((p) => p.id));

    const ops: Array<{ type: 'set' | 'delete'; ref: FirebaseFirestore.DocumentReference; data?: Record<string, unknown> }> = [];
    for (const p of products) {
      const publicOnly = stripAdminOnlyProductFields(p);
      ops.push({
        type: 'set',
        ref: adminDb.collection('products').doc(p.id),
        data: cleanAdminDocData({
          ...publicOnly,
          updatedAt: FieldValue.serverTimestamp(),
        }),
      });
      if (p.purchasePrice !== undefined) {
        ops.push({
          type: 'set',
          ref: adminDb.collection('products').doc(p.id).collection('private').doc('cost'),
          data: {
            productId: p.id,
            purchasePrice: p.purchasePrice,
            updatedAt: FieldValue.serverTimestamp(),
          },
        });
      }
    }

    for (const existingDoc of existingSnap.docs) {
      if (!incomingIds.has(existingDoc.id)) {
        ops.push({ type: 'delete', ref: existingDoc.ref });
      }
    }

    for (let i = 0; i < ops.length; i += 400) {
      const batch = adminDb.batch();
      for (const op of ops.slice(i, i + 400)) {
        if (op.type === 'set' && op.data) {
          batch.set(op.ref, op.data, { merge: true });
        } else if (op.type === 'delete') {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
    }

    return { persistedToFirestore: true };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      return { persistedToFirestore: false, permissionDenied: true };
    }
    throw err;
  }
}

// Serialized fallback mutex so concurrent preview checkouts cannot oversell local catalog state either
let localTxLock = Promise.resolve();

async function withLocalTxLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const prev = localTxLock;
  let release!: () => void;
  localTxLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function placeOrderWithFirestoreTransaction(params: {
  userId: string;
  actorEmail?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  cartItems: CartItem[];
  catalogFallback: Product[];
  onLocalPersist?: (order: Order, nextCatalog: Product[]) => void;
}): Promise<{
  order: Order;
  persistedToFirestore: boolean;
  storageMode: 'firestore_transaction' | 'local_preview_pending_iam';
  updatedCatalog: Product[];
}> {
  const nowIso = new Date().toISOString();
  const orderId = `ord-${crypto.randomUUID().slice(0, 12)}`;
  const orderNumber = `MZ-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

  const requestedIds = Array.from(
    new Set(params.cartItems.map((i) => String(i?.productId || '').trim()).filter(Boolean)),
  );
  if (requestedIds.length === 0) {
    throw new CheckoutTxError(400, 'Your shopping cart is empty.');
  }

  const fallbackById = new Map<string, Product>();
  for (const p of INITIAL_84_RINGERS) fallbackById.set(p.id, p);
  for (const p of params.catalogFallback) fallbackById.set(p.id, p);

  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const createdOrder = await adminDb.runTransaction(async (tx) => {
        const productRefs = requestedIds.map((id) => adminDb.collection('products').doc(id));
        const productSnaps = await tx.getAll(...productRefs);

        const txProductsById = new Map<string, Product>();
        const existingInFirestore = new Set<string>();

        productSnaps.forEach((snap, idx) => {
          const id = requestedIds[idx];
          if (snap.exists) {
            existingInFirestore.add(id);
            const raw = snap.data() as Record<string, unknown>;
            txProductsById.set(id, {
              ...(raw as unknown as Product),
              id: String(raw.id || snap.id),
            });
          } else {
            const fb = fallbackById.get(id);
            if (fb) txProductsById.set(id, fb);
          }
        });

        const computed = computeOrderCreationAndStockDeltas(
          {
            orderId,
            orderNumber,
            userId: params.userId || 'guest-pickup',
            customerName: params.customerName,
            customerPhone: params.customerPhone,
            customerEmail: params.customerEmail,
            notes: params.notes,
            paymentMethod: params.paymentMethod,
            cartItems: params.cartItems,
            nowIso,
          },
          txProductsById,
        );

        if (!computed.ok) {
          throw new CheckoutTxError(computed.status, computed.error, computed.errors);
        }

        // Apply atomic product stock deductions
        for (const delta of computed.stockDeltas) {
          const pRef = adminDb.collection('products').doc(delta.productId);
          if (existingInFirestore.has(delta.productId)) {
            tx.update(pRef, {
              stock: delta.newStock,
              salesCount: delta.nextSalesCount,
              updatedAt: FieldValue.serverTimestamp(),
            });
          } else {
            const seed = txProductsById.get(delta.productId);
            if (seed) {
              const publicOnly = stripAdminOnlyProductFields(seed);
              tx.set(
                pRef,
                cleanAdminDocData({
                  ...publicOnly,
                  stock: delta.newStock,
                  salesCount: delta.nextSalesCount,
                  updatedAt: FieldValue.serverTimestamp(),
                }),
              );
            }
          }

          if (delta.delta !== 0) {
            const mvId = `stk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
            tx.set(adminDb.collection('stockMovements').doc(mvId), {
              id: mvId,
              productId: delta.productId,
              sku: delta.sku,
              delta: delta.delta,
              previousStock: delta.previousStock,
              newStock: delta.newStock,
              reason: `Order ${computed.order.orderNumber} reserved`,
              actorEmail: params.actorEmail || 'customer-checkout',
              createdAt: FieldValue.serverTimestamp(),
            });
          }
        }

        // Write Order doc (strictly respecting firestore.rules order field allowlist)
        const orderRef = adminDb.collection('orders').doc(computed.order.id);
        tx.set(orderRef, {
          id: computed.order.id,
          orderNumber: computed.order.orderNumber,
          userId: computed.order.userId,
          customerName: computed.order.customerName,
          customerPhone: computed.order.customerPhone,
          customerEmail: computed.order.customerEmail || '',
          notes: computed.order.notes || '',
          subtotalPkr: computed.order.subtotalPkr,
          totalPkr: computed.order.totalPkr,
          paymentMethod: computed.order.paymentMethod,
          paymentStatus: computed.order.paymentStatus,
          orderStatus: computed.order.orderStatus,
          pickupLocation: computed.order.pickupLocation,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        for (const item of computed.order.items) {
          tx.set(orderRef.collection('items').doc(item.productId), {
            productId: item.productId,
            sku: item.sku,
            title: item.title,
            quantity: item.quantity,
            unitPricePkr: item.unitPricePkr,
            lineTotalPkr: item.lineTotalPkr,
          });
        }

        // Store hashed guest tracking reference separately from public order fields
        tx.set(orderRef.collection('private').doc('tracking'), {
          orderId: computed.order.id,
          orderNumber: computed.order.orderNumber,
          trackingCodeHash: computed.trackingCodeHash,
          createdAt: FieldValue.serverTimestamp(),
        });

        return computed.order;
      });

      const nextCatalog = applyDeltasLocally(params.catalogFallback, createdOrder);
      return {
        order: createdOrder,
        persistedToFirestore: true,
        storageMode: 'firestore_transaction',
        updatedCatalog: nextCatalog,
      };
    } catch (err) {
      if (err instanceof CheckoutTxError) {
        throw err;
      }
      if (!isPermissionDeniedError(err)) {
        throw err;
      }
      // Fall through to serialized local preview fallback ONLY on Firestore IAM permission denied
    }
  }

  // Serialized local preview fallback (e.g., before Cloud Firestore IAM is granted)
  // Also merges any REST-published prices so owner updates from client SDK are respected.
  const restProducts = await fetchPublicFirestoreProductsViaRest();
  return withLocalTxLock(() => {
    const mergedMap = new Map<string, Product>();
    for (const p of INITIAL_84_RINGERS) mergedMap.set(p.id, p);
    for (const p of params.catalogFallback) mergedMap.set(p.id, p);
    if (restProducts) {
      for (const p of restProducts) mergedMap.set(p.id, p);
    }

    const computed = computeOrderCreationAndStockDeltas(
      {
        orderId,
        orderNumber,
        userId: params.userId || 'guest-pickup',
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        customerEmail: params.customerEmail,
        notes: params.notes,
        paymentMethod: params.paymentMethod,
        cartItems: params.cartItems,
        nowIso,
      },
      mergedMap,
    );

    if (!computed.ok) {
      throw new CheckoutTxError(computed.status, computed.error, computed.errors);
    }

    for (const delta of computed.stockDeltas) {
      const existing = mergedMap.get(delta.productId);
      if (existing) {
        mergedMap.set(delta.productId, {
          ...existing,
          stock: delta.newStock,
          salesCount: delta.nextSalesCount,
          updatedAt: nowIso,
        });
      }
    }

    const nextCatalog = Array.from(mergedMap.values());
    const localStoredOrder = {
      ...computed.order,
      trackingCodeHash: computed.trackingCodeHash,
    } as Order & { trackingCodeHash?: string };
    // Never retain plaintext trackingRef on disk after response
    const sanitizedForStorage: Order & { trackingCodeHash?: string } = {
      ...localStoredOrder,
    };
    delete sanitizedForStorage.trackingRef;

    params.onLocalPersist?.(sanitizedForStorage, nextCatalog);

    return {
      order: computed.order,
      persistedToFirestore: false,
      storageMode: 'local_preview_pending_iam',
      updatedCatalog: nextCatalog,
    };
  });
}

function applyDeltasLocally(catalog: Product[], order: Order): Product[] {
  const qtyMap = new Map<string, number>();
  for (const item of order.items) {
    qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.quantity);
  }
  return catalog.map((p) => {
    const qty = qtyMap.get(p.id);
    if (!qty) return p;
    const trackStock = p.trackStock !== false;
    return {
      ...p,
      stock: trackStock ? Math.max(0, p.stock - qty) : p.stock,
      salesCount: (p.salesCount || 0) + qty,
    };
  });
}

function sanitizeOrderForClient(raw: Record<string, unknown>, id: string, items: OrderItem[]): Order {
  const { trackingCodeHash: _h, trackingRef: _r, ...rest } = raw;
  return {
    ...(rest as unknown as Order),
    id: String(raw.id || id),
    items,
    createdAt: toIsoString(raw.createdAt),
    updatedAt: toIsoString(raw.updatedAt),
  };
}

async function hydrateOrderItemsFromFirestore(
  adminDb: Firestore,
  orderDoc: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot,
): Promise<OrderItem[]> {
  const raw = orderDoc.data() as Record<string, unknown> | undefined;
  if (raw && Array.isArray(raw.items) && raw.items.length > 0) {
    return raw.items as OrderItem[];
  }
  const itemsSnap = await adminDb.collection('orders').doc(orderDoc.id).collection('items').limit(100).get();
  return itemsSnap.docs.map((d) => d.data() as OrderItem);
}

export async function listUserOrdersFromFirestore(
  uid: string,
  localOrders: Order[],
): Promise<{ orders: Order[]; source: 'firestore_admin' | 'local_fallback' }> {
  const cleanLocal = localOrders
    .filter((o) => o.userId === uid)
    .map((o) => sanitizeOrderForClient(o as unknown as Record<string, unknown>, o.id, o.items));

  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return { orders: cleanLocal, source: 'local_fallback' };
  }

  try {
    const snap = await adminDb.collection('orders').where('userId', '==', uid).limit(100).get();
    const byId = new Map<string, Order>();
    for (const o of cleanLocal) byId.set(o.id, o);

    for (const d of snap.docs) {
      const raw = d.data() as Record<string, unknown>;
      if (raw.userId !== uid) continue;
      const items = await hydrateOrderItemsFromFirestore(adminDb, d);
      byId.set(d.id, sanitizeOrderForClient(raw, d.id, items));
    }

    const sorted = Array.from(byId.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    );
    return { orders: sorted, source: 'firestore_admin' };
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      console.warn('Firestore user order query error:', err);
    }
    return { orders: cleanLocal, source: 'local_fallback' };
  }
}

export async function listAllOrdersFromFirestore(localOrders: Order[]): Promise<{
  orders: Order[];
  source: 'firestore_admin' | 'local_fallback';
}> {
  const cleanLocal = localOrders.map((o) =>
    sanitizeOrderForClient(o as unknown as Record<string, unknown>, o.id, o.items),
  );
  const adminDb = getAdminFirestore();
  if (!adminDb) {
    return { orders: cleanLocal, source: 'local_fallback' };
  }

  try {
    const snap = await adminDb.collection('orders').orderBy('createdAt', 'desc').limit(150).get();
    const byId = new Map<string, Order>();
    for (const o of cleanLocal) byId.set(o.id, o);

    for (const d of snap.docs) {
      const items = await hydrateOrderItemsFromFirestore(adminDb, d);
      byId.set(d.id, sanitizeOrderForClient(d.data() as Record<string, unknown>, d.id, items));
    }

    const sorted = Array.from(byId.values()).sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    );
    return { orders: sorted, source: 'firestore_admin' };
  } catch (err) {
    if (!isPermissionDeniedError(err)) {
      console.warn('Firestore admin orders list error:', err);
    }
    return { orders: cleanLocal, source: 'local_fallback' };
  }
}

export async function updateOrderStatusInFirestore(params: {
  orderId: string;
  nextOrderStatus?: OrderStatus;
  nextPaymentStatus?: PaymentStatus;
  actorEmail?: string;
  localOrders: Order[];
  localCatalog: Product[];
  onLocalUpdate?: (updatedOrder: Order, nextCatalog: Product[]) => void;
}): Promise<{ order: Order | null; persistedToFirestore: boolean; nextCatalog: Product[] }> {
  const adminDb = getAdminFirestore();

  if (adminDb) {
    try {
      const result = await adminDb.runTransaction(async (tx) => {
        const orderRef = adminDb.collection('orders').doc(params.orderId);
        const orderSnap = await tx.get(orderRef);
        if (!orderSnap.exists) return null;

        const raw = orderSnap.data() as Record<string, unknown>;
        const itemsSnap = await tx.get(orderRef.collection('items').limit(100));
        const items =
          Array.isArray(raw.items) && raw.items.length > 0
            ? (raw.items as OrderItem[])
            : itemsSnap.docs.map((d) => d.data() as OrderItem);

        const prevStatus = raw.orderStatus as OrderStatus;
        const nextStatus = params.nextOrderStatus || prevStatus;
        const nextPay = params.nextPaymentStatus || (raw.paymentStatus as PaymentStatus);

        const itemRefs = items.map((i) => adminDb.collection('products').doc(i.productId));
        const prodSnaps = itemRefs.length > 0 ? await tx.getAll(...itemRefs) : [];
        const prodMap = new Map<string, Product>();
        prodSnaps.forEach((ps, idx) => {
          if (ps.exists) {
            const pRaw = ps.data() as Record<string, unknown>;
            prodMap.set(items[idx].productId, { ...(pRaw as unknown as Product), id: ps.id });
          }
        });

        const deltas = computeStatusTransitionStockAdjustments({
          previousStatus: prevStatus,
          nextStatus,
          items,
          productsById: prodMap,
        });

        for (const d of deltas) {
          tx.update(adminDb.collection('products').doc(d.productId), {
            stock: d.newStock,
            salesCount: d.nextSalesCount,
            updatedAt: FieldValue.serverTimestamp(),
          });
          if (d.delta !== 0) {
            const mvId = `stk-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
            tx.set(adminDb.collection('stockMovements').doc(mvId), {
              id: mvId,
              productId: d.productId,
              sku: d.sku,
              delta: d.delta,
              previousStock: d.previousStock,
              newStock: d.newStock,
              reason: `Order ${raw.orderNumber || params.orderId} -> ${nextStatus}`,
              actorEmail: params.actorEmail || 'owner',
              createdAt: FieldValue.serverTimestamp(),
            });
          }
        }

        tx.update(orderRef, {
          orderStatus: nextStatus,
          paymentStatus: nextPay,
          updatedAt: FieldValue.serverTimestamp(),
        });

        const updated: Order = {
          ...sanitizeOrderForClient(raw, orderSnap.id, items),
          orderStatus: nextStatus,
          paymentStatus: nextPay,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      });

      if (result) {
        return { order: result, persistedToFirestore: true, nextCatalog: params.localCatalog };
      }
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        throw err;
      }
    }
  }

  // Fallback for local preview orders
  const idx = params.localOrders.findIndex((o) => o.id === params.orderId);
  if (idx < 0) {
    return { order: null, persistedToFirestore: false, nextCatalog: params.localCatalog };
  }

  const prev = params.localOrders[idx];
  const nextStatus = params.nextOrderStatus || prev.orderStatus;
  const nextPay = params.nextPaymentStatus || prev.paymentStatus;
  const prodMap = new Map(params.localCatalog.map((p) => [p.id, p]));
  const deltas = computeStatusTransitionStockAdjustments({
    previousStatus: prev.orderStatus,
    nextStatus,
    items: prev.items,
    productsById: prodMap,
  });

  const nextCatalog = params.localCatalog.map((p) => {
    const d = deltas.find((x) => x.productId === p.id);
    return d ? { ...p, stock: d.newStock, salesCount: d.nextSalesCount } : p;
  });

  const updatedOrder: Order = {
    ...sanitizeOrderForClient(prev as unknown as Record<string, unknown>, prev.id, prev.items),
    orderStatus: nextStatus,
    paymentStatus: nextPay,
    updatedAt: new Date().toISOString(),
  };
  params.onLocalUpdate?.(updatedOrder, nextCatalog);
  return { order: updatedOrder, persistedToFirestore: false, nextCatalog };
}

export async function trackOrderInFirestore(params: {
  queryRef: string;
  queryPhone: string;
  localOrders: Array<Order & { trackingCodeHash?: string }>;
}): Promise<{
  id: string;
  orderNumber: string;
  customerNameMasked: string;
  items: OrderItem[];
  subtotalPkr: number;
  totalPkr: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  pickupLocation: string;
  createdAt: string;
  updatedAt: string;
} | null> {
  const refInput = String(params.queryRef || '').trim().toUpperCase();
  const adminDb = getAdminFirestore();

  if (adminDb && refInput) {
    try {
      let candidateOrderDoc: FirebaseFirestore.DocumentSnapshot | null = null;
      let trackingCodeHash: string | undefined;

      if (refInput.startsWith('MZT-')) {
        const expectedHash = hashTrackingRef(refInput);
        const privSnap = await adminDb
          .collectionGroup('private')
          .where('trackingCodeHash', '==', expectedHash)
          .limit(1)
          .get();
        if (!privSnap.empty) {
          const privData = privSnap.docs[0].data() as { orderId?: string; trackingCodeHash?: string };
          trackingCodeHash = privData.trackingCodeHash;
          const parentOrderRef = privSnap.docs[0].ref.parent.parent;
          if (parentOrderRef) {
            candidateOrderDoc = await parentOrderRef.get();
          } else if (privData.orderId) {
            candidateOrderDoc = await adminDb.collection('orders').doc(privData.orderId).get();
          }
        }
      } else {
        const orderSnap = await adminDb.collection('orders').where('orderNumber', '==', refInput).limit(1).get();
        if (!orderSnap.empty) {
          candidateOrderDoc = orderSnap.docs[0];
        }
      }

      if (candidateOrderDoc && candidateOrderDoc.exists) {
        const raw = candidateOrderDoc.data() as Record<string, unknown>;
        const matched = verifyOrderTrackingMatch({
          orderNumber: String(raw.orderNumber || ''),
          customerPhone: String(raw.customerPhone || ''),
          trackingCodeHash,
          queryRef: refInput,
          queryPhone: params.queryPhone,
        });
        if (matched) {
          const items = await hydrateOrderItemsFromFirestore(adminDb, candidateOrderDoc);
          return {
            id: String(raw.id || candidateOrderDoc.id),
            orderNumber: String(raw.orderNumber || ''),
            customerNameMasked: maskCustomerName(String(raw.customerName || 'Customer')),
            items,
            subtotalPkr: Number(raw.subtotalPkr || 0),
            totalPkr: Number(raw.totalPkr || 0),
            paymentMethod: (raw.paymentMethod as PaymentMethod) || 'cash_at_shop',
            paymentStatus: (raw.paymentStatus as PaymentStatus) || 'pending',
            orderStatus: (raw.orderStatus as OrderStatus) || 'Pending',
            pickupLocation: String(raw.pickupLocation || ''),
            createdAt: toIsoString(raw.createdAt),
            updatedAt: toIsoString(raw.updatedAt),
          };
        }
      }
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        console.warn('Firestore order tracking lookup error:', err);
      }
    }
  }

  // Fallback search across local preview orders
  for (const o of params.localOrders) {
    const matched = verifyOrderTrackingMatch({
      orderNumber: o.orderNumber,
      customerPhone: o.customerPhone,
      trackingCodeHash: o.trackingCodeHash,
      queryRef: refInput,
      queryPhone: params.queryPhone,
    });
    if (matched) {
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        customerNameMasked: maskCustomerName(o.customerName),
        items: o.items,
        subtotalPkr: o.subtotalPkr,
        totalPkr: o.totalPkr,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        orderStatus: o.orderStatus,
        pickupLocation: o.pickupLocation,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
      };
    }
  }

  return null;
}
