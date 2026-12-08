import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AdminDenialReason } from '../lib/adminAuth';
import {
  getEffectivePrice,
  stripAdminOnlyProductFields,
  validateDiscountPrice,
  validateProductPrice,
} from '../lib/catalogRules';
import {
  applyWishlistToggle,
  loadGuestOrders,
  loadGuestWishlistIds,
  resolveOrdersForUid,
  resolveWishlistOnAuthChange,
  resolveWishlistOnLogout,
  saveGuestOrders,
} from '../lib/wishlistRules';
import {
  DEFAULT_STOREFRONT_SETTINGS,
  INITIAL_BANNERS,
  INITIAL_BRANDS,
  INITIAL_CATEGORIES,
} from '../data/taxonomySeed';
import { INITIAL_84_RINGERS, INITIAL_MODELS } from '../data/ringerCatalog';
import type {
  ActivityLog,
  Banner,
  Brand,
  CartItem,
  Category,
  DeviceModel,
  LanguageCode,
  Order,
  PriceHistoryEntry,
  Product,
  StockMovement,
  StorefrontSettings,
} from '../lib/types';

interface StoreContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  adminCheckLoading: boolean;
  adminEnvConfigured: boolean;
  adminSessionError: { reason?: AdminDenialReason; message?: string } | null;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  brands: Brand[];
  models: DeviceModel[];
  categories: Category[];
  products: Product[];
  publicProducts: Product[];
  banners: Banner[];
  settings: StorefrontSettings;
  cart: CartItem[];
  wishlistIds: string[];
  compareIds: string[];
  recentIds: string[];
  customerOrders: Order[];
  firestoreSeeded: boolean;
  loadingCatalog: boolean;
  signInWithGoogle: () => Promise<void>;
  signInAdminWithEmailPassword: (email: string, password: string) => Promise<boolean>;
  sendOwnerVerificationEmail: () => Promise<void>;
  refreshAdminSession: () => Promise<boolean>;
  logout: () => Promise<void>;
  addToCart: (productId: string, quantity?: number) => { ok: boolean; message?: string };
  updateCartQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  toggleWishlist: (product: Product) => Promise<void>;
  toggleCompare: (productId: string) => void;
  recordProductView: (product: Product) => void;
  refreshCatalog: () => Promise<void>;
  seedInitialCatalogToFirestore: () => Promise<void>;
  saveProduct: (product: Product, reason?: string) => Promise<void>;
  bulkUpdateProducts: (updates: Array<{ product: Product; reason: string }>) => Promise<void>;
  duplicateProduct: (product: Product) => Promise<Product>;
  deleteProduct: (productId: string) => Promise<void>;
  loadProductPrivateCost: (productId: string) => Promise<number | null>;
  uploadProductImage: (productId: string, dataUrl: string) => Promise<string>;
  uploadCategoryImage: (categoryId: string, dataUrl: string) => Promise<string>;
  saveBrand: (brand: Brand) => Promise<void>;
  deleteBrand: (brandId: string) => Promise<void>;
  saveModel: (model: DeviceModel) => Promise<void>;
  deleteModel: (modelId: string) => Promise<void>;
  saveCategory: (category: Category) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;
  saveSettings: (next: StorefrontSettings) => Promise<void>;
  saveBanner: (banner: Banner) => Promise<void>;
  deleteBanner: (bannerId: string) => Promise<void>;
  logAdminActivity: (action: string, target: string, details: string) => Promise<void>;
  syncServerCatalog: (nextProducts: Product[]) => Promise<void>;
  loadCustomerOrders: () => Promise<void>;
  registerLocalOrder: (order: Order) => void;
  stockMovements: StockMovement[];
  priceHistory: PriceHistoryEntry[];
  activityLogs: ActivityLog[];
  loadAdminAuditData: () => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const CART_STORAGE_KEY = 'mz_cart_v1';
const RECENT_STORAGE_KEY = 'mz_recent_v1';
const LANG_STORAGE_KEY = 'mz_lang_v1';

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckLoading, setAdminCheckLoading] = useState(false);
  const [adminEnvConfigured, setAdminEnvConfigured] = useState(true);
  const [adminSessionError, setAdminSessionError] = useState<{
    reason?: AdminDenialReason;
    message?: string;
  } | null>(null);

  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      return localStorage.getItem(LANG_STORAGE_KEY) === 'ur' ? 'ur' : 'en';
    } catch {
      return 'en';
    }
  });

  const [brands, setBrands] = useState<Brand[]>(INITIAL_BRANDS);
  const [models, setModels] = useState<DeviceModel[]>(INITIAL_MODELS);
  const [categories, setCategories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(INITIAL_84_RINGERS);
  const [banners, setBanners] = useState<Banner[]>(INITIAL_BANNERS);
  const [settings, setSettings] = useState<StorefrontSettings>(DEFAULT_STOREFRONT_SETTINGS);
  const [firestoreSeeded, setFirestoreSeeded] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    typeof window !== 'undefined' ? loadGuestWishlistIds(window.localStorage) : [],
  );

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(RECENT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [customerOrders, setCustomerOrders] = useState<Order[]>(() =>
    typeof window !== 'undefined' ? loadGuestOrders(window.localStorage) : [],
  );

  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [priceHistory, setPriceHistory] = useState<PriceHistoryEntry[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage error
    }
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, []);

  useEffect(() => {
    document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentIds));
    } catch {
      // ignore
    }
  }, [recentIds]);

  useEffect(() => {
    fetch('/api/admin/config-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.ownerEmailConfigured === 'boolean') {
          setAdminEnvConfigured(d.ownerEmailConfigured);
        }
      })
      .catch(() => undefined);
  }, []);

  const verifyServerAdminSession = useCallback(async (firebaseUser: User | null, forceRefresh = false): Promise<boolean> => {
    if (!firebaseUser) {
      setIsAdmin(false);
      setAdminSessionError(null);
      return false;
    }
    setAdminCheckLoading(true);
    try {
      const token = await firebaseUser.getIdToken(forceRefresh);
      const resp = await fetch('/api/admin/session', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.isAdmin === true) {
        setIsAdmin(true);
        setAdminSessionError(null);
        setAdminEnvConfigured(true);
        return true;
      }
      setIsAdmin(false);
      if (data?.reason === 'env_missing') {
        setAdminEnvConfigured(false);
      }
      setAdminSessionError({
        reason: data?.reason,
        message: data?.error || 'Owner authorization could not be verified on the server.',
      });
      return false;
    } catch {
      setIsAdmin(false);
      setAdminSessionError({
        message: 'Could not verify owner session with the backend server.',
      });
      return false;
    } finally {
      setAdminCheckLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      void verifyServerAdminSession(nextUser);
    });
    return unsubscribe;
  }, [verifyServerAdminSession]);

  const cleanFirestoreObject = useCallback((obj: Record<string, unknown>): Record<string, unknown> => {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj)) {
      if (val !== undefined) {
        cleaned[key] = val;
      }
    }
    return cleaned;
  }, []);

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [brandsSnap, modelsSnap, catsSnap, prodsSnap, bannersSnap, settingsDoc] = await Promise.all([
        getDocs(query(collection(db, 'brands'), orderBy('displayOrder', 'asc'), limit(200))),
        getDocs(query(collection(db, 'models'), limit(500))),
        getDocs(query(collection(db, 'categories'), orderBy('displayOrder', 'asc'), limit(200))),
        getDocs(query(collection(db, 'products'), limit(500))),
        getDocs(query(collection(db, 'banners'), orderBy('displayOrder', 'asc'), limit(30))),
        getDoc(doc(db, 'settings', 'storefront')),
      ]);

      const fullySeeded = settingsDoc.exists();

      if (!brandsSnap.empty) {
        const fsBrands = brandsSnap.docs.map((d) => d.data() as Brand);
        if (fullySeeded) {
          setBrands(fsBrands);
        } else {
          const map = new Map(INITIAL_BRANDS.map((b) => [b.id, b]));
          fsBrands.forEach((b) => map.set(b.id, b));
          setBrands(Array.from(map.values()).sort((a, b) => a.displayOrder - b.displayOrder));
        }
      }

      if (!modelsSnap.empty) {
        const fsModels = modelsSnap.docs.map((d) => d.data() as DeviceModel);
        if (fullySeeded) {
          setModels(fsModels);
        } else {
          const map = new Map(INITIAL_MODELS.map((m) => [m.id, m]));
          fsModels.forEach((m) => map.set(m.id, m));
          setModels(Array.from(map.values()));
        }
      }

      if (!catsSnap.empty) {
        const fsCats = catsSnap.docs.map((d) => d.data() as Category);
        if (fullySeeded) {
          setCategories(fsCats);
        } else {
          const map = new Map(INITIAL_CATEGORIES.map((c) => [c.id, c]));
          fsCats.forEach((c) => map.set(c.id, c));
          setCategories(Array.from(map.values()).sort((a, b) => a.displayOrder - b.displayOrder));
        }
      }

      if (!prodsSnap.empty) {
        const fsProds = prodsSnap.docs.map((d) => d.data() as Product);
        if (fullySeeded || prodsSnap.size >= INITIAL_84_RINGERS.length) {
          setProducts(fsProds);
          setFirestoreSeeded(true);
        } else {
          const map = new Map(INITIAL_84_RINGERS.map((p) => [p.id, p]));
          fsProds.forEach((p) => map.set(p.id, p));
          setProducts(Array.from(map.values()));
          setFirestoreSeeded(false);
        }
      } else {
        setFirestoreSeeded(false);
      }

      if (!bannersSnap.empty) {
        setBanners(bannersSnap.docs.map((d) => d.data() as Banner));
      }
      if (settingsDoc.exists()) {
        setSettings(settingsDoc.data() as StorefrontSettings);
      }
    } catch (error) {
      console.warn('Using bundled catalog fallback until Firestore is seeded:', error);
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const publicProducts = useMemo(
    () => products.filter((p) => p.isActive !== false).map(stripAdminOnlyProductFields),
    [products],
  );

  const formatOrderTimestamp = (val: unknown): string => {
    if (typeof val === 'string' && val) return val;
    if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    return new Date().toISOString();
  };

  // Load user orders strictly scoped to the authenticated UID (never merging another user's state)
  const loadCustomerOrders = useCallback(async () => {
    if (!authReady) return;
    if (!user) {
      setCustomerOrders(typeof window !== 'undefined' ? loadGuestOrders(window.localStorage) : []);
      return;
    }
    const currentUid = user.uid;
    try {
      const mergedById = new Map<string, Order>();

      // 1. Try server-verified endpoint first (reads Firestore via Admin SDK when IAM available)
      try {
        const token = await user.getIdToken();
        const apiResp = await fetch('/api/orders/mine', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (apiResp.ok) {
          const data = await apiResp.json();
          if (Array.isArray(data?.orders)) {
            for (const o of data.orders as Order[]) {
              if (o && o.userId === currentUid) mergedById.set(o.id, o);
            }
          }
        }
      } catch {
        // fallback to direct Firestore SDK below
      }

      // 2. Also query client Firestore SDK directly under strict security rules
      const q = query(
        collection(db, 'orders'),
        where('userId', '==', currentUid),
        limit(50),
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        const raw = d.data() as Record<string, unknown>;
        if (raw.userId !== currentUid) continue;
        let items = Array.isArray(raw.items) ? raw.items : [];
        if (items.length === 0) {
          try {
            const itemsSnap = await getDocs(query(collection(db, 'orders', d.id, 'items'), limit(50)));
            items = itemsSnap.docs.map((itemDoc) => itemDoc.data());
          } catch {
            // keep empty if unreadable
          }
        }
        const existing = mergedById.get(d.id);
        mergedById.set(d.id, {
          ...(raw as unknown as Order),
          id: String(raw.id || d.id),
          items: items.length > 0 ? items : existing?.items || [],
          createdAt: formatOrderTimestamp(raw.createdAt),
          updatedAt: formatOrderTimestamp(raw.updatedAt),
        });
      }

      if (auth.currentUser?.uid === currentUid) {
        setCustomerOrders(
          resolveOrdersForUid({
            uid: currentUid,
            firestoreOrders: Array.from(mergedById.values()),
            guestStorage: typeof window !== 'undefined' ? window.localStorage : null,
          }),
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
    }
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setWishlistIds(typeof window !== 'undefined' ? loadGuestWishlistIds(window.localStorage) : []);
      setCustomerOrders(typeof window !== 'undefined' ? loadGuestOrders(window.localStorage) : []);
      return;
    }

    // Immediately clear previous session's private state before loading new UID's Firestore docs
    const targetUid = user.uid;
    setWishlistIds([]);
    setCustomerOrders([]);

    let cancelled = false;
    const syncUserWishlist = async () => {
      try {
        const snap = await getDocs(query(collection(db, `users/${targetUid}/wishlist`), limit(100)));
        if (cancelled || auth.currentUser?.uid !== targetUid) return;
        const remoteIds = snap.docs.map((d) => d.id);
        setWishlistIds(
          resolveWishlistOnAuthChange({
            nextUid: targetUid,
            remoteFirestoreIds: remoteIds,
            guestStorage: typeof window !== 'undefined' ? window.localStorage : null,
          }),
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `users/${targetUid}/wishlist`);
      }
    };
    void syncUserWishlist();
    void loadCustomerOrders();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, loadCustomerOrders]);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    const signedUser = result.user;
    if (signedUser) {
      try {
        const profileRef = doc(db, 'users', signedUser.uid);
        const existingProfile = await getDoc(profileRef);
        if (!existingProfile.exists()) {
          await setDoc(profileRef, {
            uid: signedUser.uid,
            displayName: signedUser.displayName || 'Customer',
            language,
            createdAt: serverTimestamp(),
          });
        }
        const privateRef = doc(db, 'users', signedUser.uid, 'private', 'info');
        const existingPrivate = await getDoc(privateRef);
        if (!existingPrivate.exists()) {
          await setDoc(privateRef, {
            uid: signedUser.uid,
            email: signedUser.email || '',
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        console.warn('Profile sync note:', error);
      }
      await verifyServerAdminSession(signedUser);
    }
  }, [language, verifyServerAdminSession]);

  const signInAdminWithEmailPassword = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      return await verifyServerAdminSession(cred.user, true);
    },
    [verifyServerAdminSession],
  );

  const sendOwnerVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('No authenticated Firebase session found.');
    }
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAdminSession = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) {
      setIsAdmin(false);
      setAdminSessionError(null);
      return false;
    }
    await auth.currentUser.reload();
    return await verifyServerAdminSession(auth.currentUser, true);
  }, [verifyServerAdminSession]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setIsAdmin(false);
    setAdminSessionError(null);
    const guestStorage = typeof window !== 'undefined' ? window.localStorage : null;
    setWishlistIds(resolveWishlistOnLogout(guestStorage));
    setCustomerOrders(loadGuestOrders(guestStorage));
  }, []);

  const syncServerCatalog = useCallback(
    async (nextProducts: Product[]) => {
      if (!user || !isAdmin) return;
      const token = await user.getIdToken();
      const resp = await fetch('/api/admin/catalog/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ products: nextProducts }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => null);
        throw new Error(err?.error || 'Server catalog synchronization failed.');
      }
    },
    [isAdmin, user],
  );

  const logAdminActivity = useCallback(
    async (action: string, target: string, details: string) => {
      if (!user || !isAdmin) return;
      const id = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'activityLogs', id), {
          id,
          action: action.slice(0, 120),
          target: target.slice(0, 200),
          actorEmail: user.email || 'owner',
          details: details.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `activityLogs/${id}`);
      }
    },
    [isAdmin, user],
  );

  const seedInitialCatalogToFirestore = useCallback(async () => {
    if (!user || !isAdmin) throw new Error('Owner authorization required.');
    const allOps: Array<{ path: string; id: string; data: Record<string, unknown> }> = [];

    for (const b of INITIAL_BRANDS) {
      allOps.push({ path: 'brands', id: b.id, data: cleanFirestoreObject({ ...b, updatedAt: serverTimestamp() }) });
    }
    for (const c of INITIAL_CATEGORIES) {
      allOps.push({ path: 'categories', id: c.id, data: cleanFirestoreObject({ ...c, updatedAt: serverTimestamp() }) });
    }
    for (const m of INITIAL_MODELS) {
      allOps.push({ path: 'models', id: m.id, data: cleanFirestoreObject({ ...m, updatedAt: serverTimestamp() }) });
    }
    for (const p of INITIAL_84_RINGERS) {
      const publicOnly = stripAdminOnlyProductFields(p);
      allOps.push({
        path: 'products',
        id: p.id,
        data: cleanFirestoreObject({ ...publicOnly, updatedAt: serverTimestamp() }),
      });
    }
    for (const bn of INITIAL_BANNERS) {
      allOps.push({ path: 'banners', id: bn.id, data: cleanFirestoreObject({ ...bn }) });
    }

    for (let i = 0; i < allOps.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of allOps.slice(i, i + 400)) {
        batch.set(doc(db, item.path, item.id), item.data);
      }
      await batch.commit();
    }

    await setDoc(doc(db, 'settings', 'storefront'), {
      ...DEFAULT_STOREFRONT_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    setFirestoreSeeded(true);
    await syncServerCatalog(INITIAL_84_RINGERS);
    await logAdminActivity('SEED_CATALOG', '84 Ringers + Taxonomy', 'Seeded initial 84 Ringer entries from Ringer Stock.pdf');
    await refreshCatalog();
  }, [cleanFirestoreObject, isAdmin, logAdminActivity, refreshCatalog, syncServerCatalog, user]);

  const loadProductPrivateCost = useCallback(
    async (productId: string): Promise<number | null> => {
      if (!user || !isAdmin) return null;
      try {
        const snap = await getDoc(doc(db, 'products', productId, 'private', 'cost'));
        if (!snap.exists()) return null;
        const data = snap.data();
        const cost = typeof data?.purchasePrice === 'number' ? data.purchasePrice : null;
        setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, purchasePrice: cost } : p)));
        return cost;
      } catch {
        return null;
      }
    },
    [isAdmin, user],
  );

  const uploadProductImage = useCallback(
    async (productId: string, dataUrl: string): Promise<string> => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      const token = await user.getIdToken();
      const resp = await fetch('/api/admin/products/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ productId, dataUrl }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.imageUrl) {
        throw new Error(data?.error || 'Product image upload failed.');
      }
      return String(data.imageUrl);
    },
    [isAdmin, user],
  );

  const uploadCategoryImage = useCallback(
    async (categoryId: string, dataUrl: string): Promise<string> => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      const token = await user.getIdToken();
      const resp = await fetch('/api/admin/categories/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ categoryId, dataUrl }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.imageUrl) {
        throw new Error(data?.error || 'Category image upload failed.');
      }
      return String(data.imageUrl);
    },
    [isAdmin, user],
  );

  const saveProduct = useCallback(
    async (product: Product, reason = 'Catalog update') => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      const token = await user.getIdToken();
      const valResp = await fetch('/api/admin/products/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          categoryName: product.categoryName,
          price: product.price,
          discountPrice: product.discountPrice ?? null,
        }),
      });
      if (!valResp.ok) {
        const errBody = await valResp.json().catch(() => null);
        throw new Error(errBody?.error || 'Product validation failed.');
      }

      const prev = products.find((p) => p.id === product.id);
      const nowIso = new Date().toISOString();
      const normalizedDiscount =
        product.price !== null &&
        product.discountPrice !== null &&
        product.discountPrice !== undefined &&
        product.discountPrice > 0 &&
        product.discountPrice < product.price
          ? Math.round(product.discountPrice)
          : null;

      const nextProd: Product = {
        ...product,
        discountPrice: normalizedDiscount,
        priceStatus: product.price !== null && product.price > 0 ? 'active' : 'needs_setup',
        isActive: product.isActive !== false,
        trackStock: product.trackStock !== false,
        lowStockThreshold: product.lowStockThreshold ?? 2,
        createdAt: product.createdAt || prev?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const publicOnly = stripAdminOnlyProductFields(nextProd);

      try {
        await setDoc(
          doc(db, 'products', nextProd.id),
          cleanFirestoreObject({
            ...publicOnly,
            updatedAt: serverTimestamp(),
          }),
        );

        if (product.purchasePrice !== undefined) {
          await setDoc(doc(db, 'products', nextProd.id, 'private', 'cost'), {
            productId: nextProd.id,
            purchasePrice: product.purchasePrice,
            updatedAt: serverTimestamp(),
          });
        }

        const prevStock = prev?.stock ?? 0;
        if (prev ? prev.stock !== nextProd.stock : nextProd.stock > 0) {
          const mvId = `stk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          const mvRecord: StockMovement = {
            id: mvId,
            productId: nextProd.id,
            sku: nextProd.sku,
            delta: nextProd.stock - prevStock,
            previousStock: prevStock,
            newStock: nextProd.stock,
            reason,
            actorEmail: user.email || 'owner',
            createdAt: nowIso,
          };
          await setDoc(doc(db, 'stockMovements', mvId), {
            ...mvRecord,
            createdAt: serverTimestamp(),
          });
          setStockMovements((old) => [mvRecord, ...old].slice(0, 100));
        }

        if (nextProd.price !== null && prev?.price !== nextProd.price) {
          const phId = `prc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          const phRecord: PriceHistoryEntry = {
            id: phId,
            productId: nextProd.id,
            sku: nextProd.sku,
            previousPrice: prev?.price ?? null,
            newPrice: nextProd.price,
            reason,
            actorEmail: user.email || 'owner',
            createdAt: nowIso,
          };
          await setDoc(doc(db, 'priceHistory', phId), {
            ...phRecord,
            createdAt: serverTimestamp(),
          });
          setPriceHistory((old) => [phRecord, ...old].slice(0, 100));
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `products/${nextProd.id}`);
      }

      const updatedList = products.some((p) => p.id === nextProd.id)
        ? products.map((p) => (p.id === nextProd.id ? nextProd : p))
        : [nextProd, ...products];
      setProducts(updatedList);
      await syncServerCatalog(updatedList);
    },
    [cleanFirestoreObject, isAdmin, products, syncServerCatalog, user],
  );

  const bulkUpdateProducts = useCallback(
    async (updates: Array<{ product: Product; reason: string }>) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      if (updates.length === 0) return;

      const nowIso = new Date().toISOString();
      const prevById = new Map(products.map((p) => [p.id, p]));
      const nextById = new Map(products.map((p) => [p.id, p]));
      const allOps: Array<{ path: string[]; data: Record<string, unknown> }> = [];
      const newMovements: StockMovement[] = [];
      const newPrices: PriceHistoryEntry[] = [];

      for (const { product, reason } of updates) {
        const pCheck = validateProductPrice(product.categoryName, product.price);
        if (!pCheck.valid) {
          throw new Error(`${product.sku}: ${pCheck.error}`);
        }
        const dCheck = validateDiscountPrice(product.categoryName, pCheck.normalizedPrice, product.discountPrice);
        if (!dCheck.valid) {
          throw new Error(`${product.sku}: ${dCheck.error}`);
        }

        const prev = prevById.get(product.id);
        const nextProd: Product = {
          ...product,
          price: pCheck.normalizedPrice,
          discountPrice: dCheck.normalizedDiscountPrice,
          priceStatus: pCheck.normalizedPrice !== null && pCheck.normalizedPrice > 0 ? 'active' : 'needs_setup',
          isActive: product.isActive !== false,
          trackStock: product.trackStock !== false,
          lowStockThreshold: product.lowStockThreshold ?? 2,
          createdAt: product.createdAt || prev?.createdAt || nowIso,
          updatedAt: nowIso,
        };

        nextById.set(nextProd.id, nextProd);
        const publicOnly = stripAdminOnlyProductFields(nextProd);
        allOps.push({
          path: ['products', nextProd.id],
          data: cleanFirestoreObject({ ...publicOnly, updatedAt: serverTimestamp() }),
        });

        if (product.purchasePrice !== undefined) {
          allOps.push({
            path: ['products', nextProd.id, 'private', 'cost'],
            data: {
              productId: nextProd.id,
              purchasePrice: product.purchasePrice,
              updatedAt: serverTimestamp(),
            },
          });
        }

        const prevStock = prev?.stock ?? 0;
        if (prev ? prev.stock !== nextProd.stock : nextProd.stock > 0) {
          const mvId = `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const mvRecord: StockMovement = {
            id: mvId,
            productId: nextProd.id,
            sku: nextProd.sku,
            delta: nextProd.stock - prevStock,
            previousStock: prevStock,
            newStock: nextProd.stock,
            reason,
            actorEmail: user.email || 'owner',
            createdAt: nowIso,
          };
          newMovements.push(mvRecord);
          allOps.push({
            path: ['stockMovements', mvId],
            data: { ...mvRecord, createdAt: serverTimestamp() },
          });
        }

        if (nextProd.price !== null && prev?.price !== nextProd.price) {
          const phId = `prc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const phRecord: PriceHistoryEntry = {
            id: phId,
            productId: nextProd.id,
            sku: nextProd.sku,
            previousPrice: prev?.price ?? null,
            newPrice: nextProd.price,
            reason,
            actorEmail: user.email || 'owner',
            createdAt: nowIso,
          };
          newPrices.push(phRecord);
          allOps.push({
            path: ['priceHistory', phId],
            data: { ...phRecord, createdAt: serverTimestamp() },
          });
        }
      }

      const updatedList = Array.from(nextById.values());
      try {
        for (let i = 0; i < allOps.length; i += 380) {
          const batch = writeBatch(db);
          for (const op of allOps.slice(i, i + 380)) {
            const ref =
              op.path.length === 2
                ? doc(db, op.path[0], op.path[1])
                : doc(db, op.path[0], op.path[1], op.path[2], op.path[3]);
            batch.set(ref, op.data);
          }
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'products/bulk');
      }

      setProducts(updatedList);
      if (newMovements.length > 0) setStockMovements((old) => [...newMovements, ...old].slice(0, 100));
      if (newPrices.length > 0) setPriceHistory((old) => [...newPrices, ...old].slice(0, 100));
      await syncServerCatalog(updatedList);
      await logAdminActivity('BULK_UPDATE_PRODUCTS', `${updates.length} products`, updates[0]?.reason || 'Bulk product update');
    },
    [cleanFirestoreObject, isAdmin, logAdminActivity, products, syncServerCatalog, user],
  );

  const duplicateProduct = useCallback(
    async (product: Product): Promise<Product> => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
      const baseSku = product.sku.replace(/-COPY(?:-[A-Z0-9]+)?$/i, '');
      const nextSku = `${baseSku}-COPY-${suffix}`.slice(0, 75);
      const { serialNo: _serialNo, ...rest } = product;
      const cloned: Product = {
        ...rest,
        id: `prod-${Date.now()}-${suffix.toLowerCase()}`,
        sku: nextSku,
        title: `${product.title} (Copy)`.slice(0, 195),
        salesCount: 0,
        viewCount: 0,
        isFeatured: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await saveProduct(cloned, `Duplicated from ${product.sku}`);
      return cloned;
    },
    [isAdmin, saveProduct, user],
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await deleteDoc(doc(db, 'products', productId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
      }
      const next = products.filter((p) => p.id !== productId);
      setProducts(next);
      await syncServerCatalog(next);
      await logAdminActivity('DELETE_PRODUCT', productId, 'Deleted product from catalog');
    },
    [isAdmin, logAdminActivity, products, syncServerCatalog, user],
  );

  const saveBrand = useCallback(
    async (brand: Brand) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await setDoc(doc(db, 'brands', brand.id), cleanFirestoreObject({ ...brand, updatedAt: serverTimestamp() }));
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `brands/${brand.id}`);
      }
      setBrands((prev) =>
        prev.some((b) => b.id === brand.id) ? prev.map((b) => (b.id === brand.id ? brand : b)) : [...prev, brand],
      );
    },
    [cleanFirestoreObject, isAdmin, user],
  );

  const deleteBrand = useCallback(
    async (brandId: string) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await deleteDoc(doc(db, 'brands', brandId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `brands/${brandId}`);
      }
      setBrands((prev) => prev.filter((b) => b.id !== brandId));
    },
    [isAdmin, user],
  );

  const saveModel = useCallback(
    async (model: DeviceModel) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await setDoc(doc(db, 'models', model.id), cleanFirestoreObject({ ...model, updatedAt: serverTimestamp() }));
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `models/${model.id}`);
      }
      setModels((prev) =>
        prev.some((m) => m.id === model.id) ? prev.map((m) => (m.id === model.id ? model : m)) : [...prev, model],
      );
    },
    [cleanFirestoreObject, isAdmin, user],
  );

  const deleteModel = useCallback(
    async (modelId: string) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await deleteDoc(doc(db, 'models', modelId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `models/${modelId}`);
      }
      setModels((prev) => prev.filter((m) => m.id !== modelId));
    },
    [isAdmin, user],
  );

  const saveCategory = useCallback(
    async (category: Category) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await setDoc(
          doc(db, 'categories', category.id),
          cleanFirestoreObject({ ...category, updatedAt: serverTimestamp() }),
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `categories/${category.id}`);
      }
      setCategories((prev) =>
        prev.some((c) => c.id === category.id)
          ? prev.map((c) => (c.id === category.id ? category : c))
          : [...prev, category],
      );
    },
    [cleanFirestoreObject, isAdmin, user],
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await deleteDoc(doc(db, 'categories', categoryId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
      }
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
    },
    [isAdmin, user],
  );

  const saveSettings = useCallback(
    async (next: StorefrontSettings) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await setDoc(doc(db, 'settings', 'storefront'), cleanFirestoreObject({ ...next, updatedAt: serverTimestamp() }));
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'settings/storefront');
      }
      setSettings(next);
      await logAdminActivity('UPDATE_SETTINGS', 'settings/storefront', 'Updated storefront configuration');
    },
    [cleanFirestoreObject, isAdmin, logAdminActivity, user],
  );

  const saveBanner = useCallback(
    async (banner: Banner) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await setDoc(doc(db, 'banners', banner.id), cleanFirestoreObject({ ...banner }));
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `banners/${banner.id}`);
      }
      setBanners((prev) =>
        prev.some((b) => b.id === banner.id) ? prev.map((b) => (b.id === banner.id ? banner : b)) : [...prev, banner],
      );
    },
    [cleanFirestoreObject, isAdmin, user],
  );

  const deleteBanner = useCallback(
    async (bannerId: string) => {
      if (!user || !isAdmin) throw new Error('Owner authorization required.');
      try {
        await deleteDoc(doc(db, 'banners', bannerId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `banners/${bannerId}`);
      }
      setBanners((prev) => prev.filter((b) => b.id !== bannerId));
    },
    [isAdmin, user],
  );

  const loadAdminAuditData = useCallback(async () => {
    if (!user || !isAdmin) return;
    try {
      const [mvSnap, phSnap, logSnap] = await Promise.all([
        getDocs(query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(80))),
        getDocs(query(collection(db, 'priceHistory'), orderBy('createdAt', 'desc'), limit(80))),
        getDocs(query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(80))),
      ]);
      setStockMovements(mvSnap.docs.map((d) => d.data() as StockMovement));
      setPriceHistory(phSnap.docs.map((d) => d.data() as PriceHistoryEntry));
      setActivityLogs(logSnap.docs.map((d) => d.data() as ActivityLog));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'activityLogs');
    }
  }, [isAdmin, user]);

  const addToCart = useCallback(
    (productId: string, quantity = 1): { ok: boolean; message?: string } => {
      const prod = products.find((p) => p.id === productId);
      if (!prod || prod.isActive === false) {
        return { ok: false, message: 'Product is inactive or unavailable.' };
      }
      if (getEffectivePrice(prod) === null) {
        return { ok: false, message: 'This item is awaiting owner price setup. Use WhatsApp Inquiry.' };
      }
      if (prod.trackStock !== false && prod.stock <= 0) {
        return { ok: false, message: 'Currently out of stock.' };
      }

      const existing = cart.find((c) => c.productId === productId);
      const nextQty = (existing?.quantity || 0) + quantity;
      if (prod.trackStock !== false && nextQty > prod.stock) {
        return { ok: false, message: `Only ${prod.stock} unit(s) available in shop stock.` };
      }

      setCart((prev) =>
        existing
          ? prev.map((c) => (c.productId === productId ? { ...c, quantity: nextQty } : c))
          : [...prev, { productId, quantity }],
      );
      return { ok: true };
    },
    [cart, products],
  );

  const updateCartQuantity = useCallback(
    (productId: string, quantity: number) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod) return;
      if (quantity <= 0) {
        setCart((prev) => prev.filter((c) => c.productId !== productId));
        return;
      }
      const clamped = prod.trackStock === false ? quantity : Math.min(quantity, prod.stock);
      setCart((prev) => prev.map((c) => (c.productId === productId ? { ...c, quantity: clamped } : c)));
    },
    [products],
  );

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback(
    async (product: Product) => {
      const prevIds = wishlistIds;
      const { nextIds, removed } = applyWishlistToggle({
        currentIds: wishlistIds,
        productId: product.id,
        uid: user?.uid || null,
        guestStorage: typeof window !== 'undefined' ? window.localStorage : null,
      });
      setWishlistIds(nextIds);
      if (user) {
        const path = `users/${user.uid}/wishlist/${product.id}`;
        try {
          if (removed) {
            await deleteDoc(doc(db, 'users', user.uid, 'wishlist', product.id));
          } else {
            await setDoc(doc(db, 'users', user.uid, 'wishlist', product.id), {
              productId: product.id,
              userId: user.uid,
              sku: product.sku,
              title: product.title,
              createdAt: serverTimestamp(),
            });
          }
        } catch (error) {
          setWishlistIds(prevIds);
          handleFirestoreError(error, OperationType.WRITE, path);
        }
      }
    },
    [user, wishlistIds],
  );

  const toggleCompare = useCallback((productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 4) return [...prev.slice(1), productId];
      return [...prev, productId];
    });
  }, []);

  const recordProductView = useCallback((product: Product) => {
    setRecentIds((prev) => [product.id, ...prev.filter((id) => id !== product.id)].slice(0, 10));
  }, []);

  const registerLocalOrder = useCallback(
    (order: Order) => {
      setCustomerOrders((prev) => {
        const next = [order, ...prev.filter((o) => o.id !== order.id)];
        if (!user) {
          saveGuestOrders(typeof window !== 'undefined' ? window.localStorage : null, next);
        }
        return next;
      });
    },
    [user],
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      user,
      authReady,
      isAdmin,
      adminCheckLoading,
      adminEnvConfigured,
      adminSessionError,
      language,
      setLanguage,
      brands,
      models,
      categories,
      products,
      publicProducts,
      banners,
      settings,
      cart,
      wishlistIds,
      compareIds,
      recentIds,
      customerOrders,
      firestoreSeeded,
      loadingCatalog,
      signInWithGoogle,
      signInAdminWithEmailPassword,
      sendOwnerVerificationEmail,
      refreshAdminSession,
      logout,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      toggleCompare,
      recordProductView,
      refreshCatalog,
      seedInitialCatalogToFirestore,
      saveProduct,
      bulkUpdateProducts,
      duplicateProduct,
      deleteProduct,
      loadProductPrivateCost,
      uploadProductImage,
      uploadCategoryImage,
      saveBrand,
      deleteBrand,
      saveModel,
      deleteModel,
      saveCategory,
      deleteCategory,
      saveSettings,
      saveBanner,
      deleteBanner,
      logAdminActivity,
      syncServerCatalog,
      loadCustomerOrders,
      registerLocalOrder,
      stockMovements,
      priceHistory,
      activityLogs,
      loadAdminAuditData,
    }),
    [
      user,
      authReady,
      isAdmin,
      adminCheckLoading,
      adminEnvConfigured,
      adminSessionError,
      language,
      setLanguage,
      brands,
      models,
      categories,
      products,
      publicProducts,
      banners,
      settings,
      cart,
      wishlistIds,
      compareIds,
      recentIds,
      customerOrders,
      firestoreSeeded,
      loadingCatalog,
      signInWithGoogle,
      signInAdminWithEmailPassword,
      sendOwnerVerificationEmail,
      refreshAdminSession,
      logout,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      toggleCompare,
      recordProductView,
      refreshCatalog,
      seedInitialCatalogToFirestore,
      saveProduct,
      bulkUpdateProducts,
      duplicateProduct,
      deleteProduct,
      loadProductPrivateCost,
      uploadProductImage,
      uploadCategoryImage,
      saveBrand,
      deleteBrand,
      saveModel,
      deleteModel,
      saveCategory,
      deleteCategory,
      saveSettings,
      saveBanner,
      deleteBanner,
      logAdminActivity,
      syncServerCatalog,
      loadCustomerOrders,
      registerLocalOrder,
      stockMovements,
      priceHistory,
      activityLogs,
      loadAdminAuditData,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
