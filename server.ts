import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createServer as createViteServer } from 'vite';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';
import { evaluateAdminClaims, normalizeEmail } from './src/lib/adminAuth';
import {
  calculateCheckoutTotals,
  parseAndValidateBulkRows,
  searchAndFilterProducts,
  SHOP_LOCATION,
  stripAdminOnlyProductFields,
  validateDiscountPrice,
  validateProductPrice,
} from './src/lib/catalogRules';
import { isValidOrderStatus, isValidPaymentStatus } from './src/lib/checkoutTx';
import {
  CheckoutTxError,
  listAllOrdersFromFirestore,
  listCatalogProducts,
  listUserOrdersFromFirestore,
  placeOrderWithFirestoreTransaction,
  probeAdminFirestore,
  syncCatalogProductsToFirestore,
  trackOrderInFirestore,
  updateOrderStatusInFirestore,
} from './src/server/firestoreStore';
import { INITIAL_84_RINGERS } from './src/data/ringerCatalog';
import type { Order, PaymentMethod, Product, StockStatus } from './src/lib/types';

const PORT = Number(process.env.PORT || 3000);
function getOwnerEmail(): string {
  return normalizeEmail(process.env.ADMIN_OWNER_EMAIL);
}

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : {};

if (firebaseConfig.projectId && getApps().length === 0) {
  initializeApp({ projectId: firebaseConfig.projectId });
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'pickup-orders.json');
const CATALOG_FILE = path.join(DATA_DIR, 'catalog-index.json');
const GENERATED_DIR = path.resolve(process.cwd(), 'public', 'generated', 'products');
const UPLOADS_PRODUCTS_DIR = path.resolve(process.cwd(), 'public', 'uploads', 'products');
const UPLOADS_CATEGORIES_DIR = path.resolve(process.cwd(), 'public', 'uploads', 'categories');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(GENERATED_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_PRODUCTS_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_CATEGORIES_DIR, { recursive: true });

function loadCatalogIndex(): Product[] {
  try {
    if (fs.existsSync(CATALOG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (err) {
    console.warn('Could not read catalog-index.json, using initial 84 Ringers:', err);
  }
  return INITIAL_84_RINGERS;
}

function saveCatalogIndex(products: Product[]): void {
  fs.writeFileSync(CATALOG_FILE, JSON.stringify(products, null, 2));
}

function loadOrders(): Order[] {
  try {
    if (fs.existsSync(ORDERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore corrupt file
  }
  return [];
}

function saveOrders(orders: Order[]): void {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2));
}

let catalogIndex: Product[] = loadCatalogIndex();
let serverOrders: Order[] = loadOrders();

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

async function verifyBearerToken(req: AuthenticatedRequest): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const decoded = await getAuth().verifyIdToken(token);
    return decoded;
  } catch {
    return null;
  }
}

async function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const ownerEmail = getOwnerEmail();
  if (!ownerEmail) {
    const missingEval = evaluateAdminClaims(null, ownerEmail);
    res.status(missingEval.status).json({
      isAdmin: false,
      reason: missingEval.reason,
      error: missingEval.error,
    });
    return;
  }
  const decoded = await verifyBearerToken(req);
  const evalResult = evaluateAdminClaims(decoded, ownerEmail);
  if (!evalResult.authorized || !decoded) {
    res.status(evalResult.status).json({
      isAdmin: false,
      reason: evalResult.reason,
      error: evalResult.error,
    });
    return;
  }
  req.user = decoded;
  next();
}

function getPaymentGatewayConfig() {
  const safepayConfigured = Boolean(process.env.SAFEPAY_API_KEY && process.env.SAFEPAY_SECRET_KEY);
  const jazzcashConfigured = Boolean(
    process.env.JAZZCASH_MERCHANT_ID && process.env.JAZZCASH_PASSWORD && process.env.JAZZCASH_INTEGRITY_SALT,
  );
  const easypaisaConfigured = Boolean(process.env.EASYPAISA_STORE_ID && process.env.EASYPAISA_HASH_KEY);
  return {
    provider: process.env.PAYMENT_GATEWAY_PROVIDER || (safepayConfigured ? 'safepay' : jazzcashConfigured ? 'jazzcash' : easypaisaConfigured ? 'easypaisa' : null),
    safepayConfigured,
    jazzcashConfigured,
    easypaisaConfigured,
    anyOnlineConfigured: safepayConfigured || jazzcashConfigured || easypaisaConfigured,
  };
}

function parseAndSaveImageUpload(
  targetDir: string,
  publicPrefix: string,
  entityId: string,
  dataUrl: string,
): { ok: true; imageUrl: string } | { ok: false; status: number; error: string } {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported image format. Upload a PNG, JPEG, or WebP image file.',
    };
  }
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    return {
      ok: false,
      status: 400,
      error: 'Image size must be between 1 byte and 4 MB.',
    };
  }
  const safeId = String(entityId || 'upload').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'upload';
  const fileName = `${safeId}-${Date.now()}-${crypto.randomInt(100, 999)}.${ext}`;
  fs.writeFileSync(path.join(targetDir, fileName), buffer);
  return { ok: true, imageUrl: `${publicPrefix}/${fileName}` };
}

const TRACK_WINDOW_MS = 60_000;
const TRACK_MAX_REQUESTS = 20;
const trackRateBuckets = new Map<string, number[]>();

function isTrackRateLimited(req: Request): boolean {
  const key = String(req.ip || req.headers['x-forwarded-for'] || 'local').split(',')[0].trim();
  const now = Date.now();
  const recent = (trackRateBuckets.get(key) || []).filter((ts) => now - ts < TRACK_WINDOW_MS);
  if (recent.length >= TRACK_MAX_REQUESTS) {
    trackRateBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  trackRateBuckets.set(key, recent);
  return false;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  // Serve generated product images, admin uploads & attached public assets
  app.use('/generated', express.static(path.resolve(process.cwd(), 'public', 'generated')));
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'public', 'uploads')));
  app.use('/assets', express.static(path.resolve(process.cwd(), 'public', 'assets')));

  app.get('/api/health', async (_req, res) => {
    const [cat, probe] = await Promise.all([
      listCatalogProducts(catalogIndex),
      probeAdminFirestore(),
    ]);
    res.json({
      ok: true,
      catalogCount: cat.products.length,
      catalogSource: cat.source,
      firestoreAdminAvailable: probe.available,
      firestoreStatus: probe.reason,
      shopLocation: SHOP_LOCATION,
    });
  });

  // --- Server-Side Scalable Search & Pagination (Public: hides inactive & admin-only purchasePrice) ---
  app.get('/api/catalog/search', async (req, res) => {
    const { products: liveCatalog } = await listCatalogProducts(catalogIndex);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const brandId = typeof req.query.brandId === 'string' && req.query.brandId ? req.query.brandId : undefined;
    const modelSlug = typeof req.query.modelSlug === 'string' && req.query.modelSlug ? req.query.modelSlug : undefined;
    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId ? req.query.categoryId : undefined;
    const subcategoryId = typeof req.query.subcategoryId === 'string' && req.query.subcategoryId ? req.query.subcategoryId : undefined;
    const quality = typeof req.query.quality === 'string' && req.query.quality ? req.query.quality : undefined;
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const inStockOnly = req.query.inStockOnly === 'true';
    const pricedOnly = req.query.pricedOnly === 'true';
    const stockStatus = typeof req.query.stockStatus === 'string' && req.query.stockStatus
      ? (req.query.stockStatus as StockStatus)
      : undefined;
    const sort = (typeof req.query.sort === 'string' ? req.query.sort : 'serial_asc') as
      | 'featured'
      | 'price_asc'
      | 'price_desc'
      | 'newest'
      | 'name_asc'
      | 'serial_asc';
    const page = req.query.page ? Number(req.query.page) : 1;
    const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 24;

    const result = searchAndFilterProducts(liveCatalog, {
      q,
      brandId,
      modelSlug,
      categoryId,
      subcategoryId,
      quality,
      minPrice: Number.isFinite(minPrice) ? minPrice : undefined,
      maxPrice: Number.isFinite(maxPrice) ? maxPrice : undefined,
      inStockOnly,
      pricedOnly,
      includeInactive: false,
      stockStatus,
      sort,
      page,
      pageSize,
    });

    res.json({
      ...result,
      items: result.items.map(stripAdminOnlyProductFields),
    });
  });

  // --- Live Search Suggestions (Public: active products only, no purchasePrice) ---
  app.get('/api/catalog/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.json({ suggestions: [] });
      return;
    }
    const { products: liveCatalog } = await listCatalogProducts(catalogIndex);
    const result = searchAndFilterProducts(liveCatalog, {
      q,
      includeInactive: false,
      page: 1,
      pageSize: 8,
    });
    res.json({
      suggestions: result.items.map((p) => ({
        id: p.id,
        sku: p.sku,
        title: p.title,
        brandName: p.brandName,
        categoryName: p.categoryName,
        price: p.price,
        discountPrice: p.discountPrice ?? null,
        priceStatus: p.priceStatus,
        stock: p.stock,
        imageUrl: p.imageUrl,
      })),
    });
  });

  // --- Payment Gateway Honest Configuration Status ---
  app.get('/api/payments/status', (_req, res) => {
    res.json(getPaymentGatewayConfig());
  });

  // --- Server-Side Checkout Price & Stock Validation + Transactional Pickup Order Placement ---
  app.post('/api/checkout/validate', async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const { products: liveCatalog } = await listCatalogProducts(catalogIndex);
    const productsById = new Map(liveCatalog.map((p) => [p.id, p]));
    const result = calculateCheckoutTotals(items, productsById);
    if (!result.valid) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  app.post('/api/orders/place', async (req: AuthenticatedRequest, res) => {
    const decoded = await verifyBearerToken(req);
    const { customerName, customerPhone, customerEmail, notes, paymentMethod, items } = req.body || {};

    const method: PaymentMethod = paymentMethod === 'online_gateway' ? 'online_gateway' : 'cash_at_shop';
    if (method === 'online_gateway') {
      const gw = getPaymentGatewayConfig();
      if (!gw.anyOnlineConfigured) {
        res.status(503).json({
          error:
            'Online Payment Gateway credentials (Safepay, JazzCash, or EasyPaisa) are not configured on the server yet. Please select Cash at Shop / Cash on Collection or configure merchant credentials.',
          requiresGatewayConfig: true,
        });
        return;
      }
    }

    try {
      const txResult = await placeOrderWithFirestoreTransaction({
        userId: decoded?.uid || 'guest-pickup',
        actorEmail: decoded?.email || undefined,
        customerName: String(customerName || ''),
        customerPhone: String(customerPhone || ''),
        customerEmail: customerEmail ? String(customerEmail) : decoded?.email || '',
        notes: notes ? String(notes) : '',
        paymentMethod: method,
        cartItems: Array.isArray(items) ? items : [],
        catalogFallback: catalogIndex,
        onLocalPersist: (sanitizedOrder, nextCatalog) => {
          catalogIndex = nextCatalog;
          saveCatalogIndex(catalogIndex);
          serverOrders = [sanitizedOrder, ...serverOrders];
          saveOrders(serverOrders);
        },
      });

      if (txResult.persistedToFirestore) {
        catalogIndex = txResult.updatedCatalog;
      }

      res.status(201).json({
        order: txResult.order,
        persistedToFirestore: txResult.persistedToFirestore,
        storageMode: txResult.storageMode,
      });
    } catch (err) {
      if (err instanceof CheckoutTxError) {
        res.status(err.status).json({ error: err.message, errors: err.errors });
        return;
      }
      console.error('Order placement error:', err);
      res.status(500).json({ error: 'Unable to place pickup order right now.' });
    }
  });

  // --- Strict Authenticated User Orders (Scoped Strictly by Firebase UID) ---
  app.get('/api/orders/mine', async (req: AuthenticatedRequest, res) => {
    const decoded = await verifyBearerToken(req);
    if (!decoded) {
      res.status(401).json({ error: 'Authentication required to view personal orders.' });
      return;
    }
    const { orders, source } = await listUserOrdersFromFirestore(decoded.uid, serverOrders);
    res.json({ orders, source });
  });

  // --- Guest Order Tracking (Unpredictable Tracking Ref Hash + Rate Limited + Masked PII) ---
  app.get('/api/orders/track', async (req, res) => {
    if (isTrackRateLimited(req)) {
      res.status(429).json({ error: 'Too many order tracking attempts. Please wait a minute before trying again.' });
      return;
    }
    const queryRef = String(req.query.ref || req.query.orderNumber || '').trim().toUpperCase();
    const queryPhone = String(req.query.phone || '').replace(/[^0-9]/g, '');

    if (!queryRef || queryPhone.length < 4) {
      res.status(400).json({
        error: 'Provide your Tracking Reference (MZT-...) and last 4 phone digits, or full Order Number and full phone.',
      });
      return;
    }

    const match = await trackOrderInFirestore({
      queryRef,
      queryPhone,
      localOrders: serverOrders as Array<Order & { trackingCodeHash?: string }>,
    });

    if (!match) {
      res.status(404).json({ error: 'No matching pickup order found for those verification details.' });
      return;
    }

    res.json({ order: match });
  });

  // --- Non-Sensitive Owner Config Status (Boolean Only, Never Exposes Email or Metadata) ---
  app.get('/api/admin/config-status', async (_req, res) => {
    const probe = await probeAdminFirestore();
    res.json({
      ownerEmailConfigured: Boolean(getOwnerEmail()),
      firestoreAdminAvailable: probe.available,
      firestoreStatus: probe.reason,
    });
  });

  // --- Protected Owner Admin Endpoints ---
  app.get('/api/admin/session', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({
      isAdmin: true,
      email: req.user?.email,
      uid: req.user?.uid,
      provider: req.user?.firebase?.sign_in_provider || 'password',
    });
  });

  app.get('/api/admin/products', requireAdmin, async (req, res) => {
    const { products: liveCatalog } = await listCatalogProducts(catalogIndex);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const brandId = typeof req.query.brandId === 'string' && req.query.brandId ? req.query.brandId : undefined;
    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId ? req.query.categoryId : undefined;
    const stockStatus = typeof req.query.stockStatus === 'string' && req.query.stockStatus
      ? (req.query.stockStatus as StockStatus)
      : undefined;
    const sort = (typeof req.query.sort === 'string' ? req.query.sort : 'serial_asc') as
      | 'featured'
      | 'price_asc'
      | 'price_desc'
      | 'newest'
      | 'name_asc'
      | 'serial_asc';
    const page = req.query.page ? Number(req.query.page) : 1;
    const pageSize = req.query.pageSize ? Number(req.query.pageSize) : 50;

    const result = searchAndFilterProducts(liveCatalog, {
      q,
      brandId,
      categoryId,
      stockStatus,
      includeInactive: true,
      sort,
      page,
      pageSize,
    });
    res.json(result);
  });

  app.post('/api/admin/products/validate', requireAdmin, (req, res) => {
    const { categoryName, price, discountPrice } = req.body || {};
    const numPrice = price === null || price === undefined ? null : Number(price);
    const numDiscount = discountPrice === null || discountPrice === undefined ? null : Number(discountPrice);

    const validation = validateProductPrice(String(categoryName || ''), numPrice);
    if (!validation.valid) {
      res.status(400).json({ valid: false, error: validation.error });
      return;
    }

    const discountValidation = validateDiscountPrice(
      String(categoryName || ''),
      validation.normalizedPrice,
      numDiscount,
    );
    if (!discountValidation.valid) {
      res.status(400).json({ valid: false, error: discountValidation.error });
      return;
    }

    res.json({
      valid: true,
      normalizedPrice: validation.normalizedPrice,
      normalizedDiscountPrice: discountValidation.normalizedDiscountPrice,
    });
  });

  app.post('/api/admin/products/upload-image', requireAdmin, (req, res) => {
    const { productId, dataUrl } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Image dataUrl is required.' });
      return;
    }
    const saved = parseAndSaveImageUpload(
      UPLOADS_PRODUCTS_DIR,
      '/uploads/products',
      String(productId || 'product'),
      dataUrl,
    );
    if (saved.ok === false) {
      res.status(saved.status).json({ error: saved.error });
      return;
    }
    res.json({ imageUrl: saved.imageUrl, imageStatus: 'manual' });
  });

  app.post('/api/admin/categories/upload-image', requireAdmin, (req, res) => {
    const { categoryId, dataUrl } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Image dataUrl is required.' });
      return;
    }
    const saved = parseAndSaveImageUpload(
      UPLOADS_CATEGORIES_DIR,
      '/uploads/categories',
      String(categoryId || 'category'),
      dataUrl,
    );
    if (saved.ok === false) {
      res.status(saved.status).json({ error: saved.error });
      return;
    }
    res.json({ imageUrl: saved.imageUrl });
  });

  app.post('/api/admin/catalog/sync', requireAdmin, async (req, res) => {
    const products = req.body?.products;
    if (!Array.isArray(products) || products.length === 0) {
      res.status(400).json({ error: 'Non-empty products array is required.' });
      return;
    }
    for (const p of products) {
      const numPrice = p.price === null || p.price === undefined ? null : Number(p.price);
      const check = validateProductPrice(String(p.categoryName || ''), numPrice);
      if (!check.valid) {
        res.status(400).json({ error: `Validation failed on ${p.sku || p.id}: ${check.error}` });
        return;
      }
      const numDiscount = p.discountPrice === null || p.discountPrice === undefined ? null : Number(p.discountPrice);
      const dCheck = validateDiscountPrice(String(p.categoryName || ''), check.normalizedPrice, numDiscount);
      if (!dCheck.valid) {
        res.status(400).json({ error: `Discount validation failed on ${p.sku || p.id}: ${dCheck.error}` });
        return;
      }
    }
    catalogIndex = products;
    saveCatalogIndex(catalogIndex);
    const fsSync = await syncCatalogProductsToFirestore(products).catch(() => ({
      persistedToFirestore: false,
    }));
    res.json({
      synced: catalogIndex.length,
      persistedToFirestore: fsSync.persistedToFirestore,
    });
  });

  app.post('/api/admin/import/validate', requireAdmin, async (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    const { products: liveCatalog } = await listCatalogProducts(catalogIndex);
    const existingSkus = new Set(liveCatalog.map((p) => p.sku));
    const existingTitles = new Set(liveCatalog.map((p) => p.title.toLowerCase()));
    const knownBrands = Array.isArray(req.body?.knownBrands) ? new Set<string>(req.body.knownBrands) : undefined;
    const knownCategories = Array.isArray(req.body?.knownCategories)
      ? new Set<string>(req.body.knownCategories)
      : undefined;
    const knownModels = Array.isArray(req.body?.knownModels) ? new Set<string>(req.body.knownModels) : undefined;
    const report = parseAndValidateBulkRows(rows, existingSkus, {
      existingTitles,
      knownBrands,
      knownCategories,
      knownModels,
    });
    res.json(report);
  });

  app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
    const { orders, source } = await listAllOrdersFromFirestore(serverOrders);
    res.json({ orders, source });
  });

  app.patch('/api/admin/orders/:orderId', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { orderId } = req.params;
    const { orderStatus, paymentStatus } = req.body || {};
    if (orderStatus !== undefined && !isValidOrderStatus(orderStatus)) {
      res.status(400).json({ error: 'Invalid orderStatus value.' });
      return;
    }
    if (paymentStatus !== undefined && !isValidPaymentStatus(paymentStatus)) {
      res.status(400).json({ error: 'Invalid paymentStatus value.' });
      return;
    }

    const updated = await updateOrderStatusInFirestore({
      orderId,
      nextOrderStatus: orderStatus,
      nextPaymentStatus: paymentStatus,
      actorEmail: req.user?.email || 'owner',
      localOrders: serverOrders,
      localCatalog: catalogIndex,
      onLocalUpdate: (nextOrder, nextCatalog) => {
        catalogIndex = nextCatalog;
        saveCatalogIndex(catalogIndex);
        serverOrders = serverOrders.map((o) => (o.id === nextOrder.id ? nextOrder : o));
        saveOrders(serverOrders);
      },
    });

    if (!updated.order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({
      order: updated.order,
      persistedToFirestore: updated.persistedToFirestore,
    });
  });

  // --- Server-Side AI Image Generator for 84 Ringers & Future Parts ---
  app.post('/api/admin/ai/generate-image', requireAdmin, async (req, res) => {
    const { productId, title, brandName, categoryName, compatibleModels } = req.body || {};
    if (!productId || !title) {
      res.status(400).json({ error: 'productId and title are required.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured in server secrets. Configure a billing-enabled Gemini API key to generate product visuals.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const modelList = Array.isArray(compatibleModels) ? compatibleModels.join(', ') : '';
      const prompt = `Studio macro product photography of an internal smartphone replacement ${categoryName || 'Ringer'} module compatible with ${brandName || 'mobile'} ${modelList || title}. Clean studio background, soft diffused side lighting, commercial spare-parts catalog shot, no text or watermarks.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: { parts: [{ text: prompt }] },
        config: {
          imageConfig: { aspectRatio: '4:3' },
        },
      });

      let savedUrl = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const safeId = String(productId).replace(/[^a-zA-Z0-9_-]/g, '');
          const ext = (part.inlineData.mimeType || 'image/png').includes('jpeg') ? 'jpg' : 'png';
          const fileName = `${safeId}-${Date.now()}.${ext}`;
          const filePath = path.join(GENERATED_DIR, fileName);
          fs.writeFileSync(filePath, Buffer.from(part.inlineData.data, 'base64'));
          savedUrl = `/generated/products/${fileName}`;
          break;
        }
      }

      if (!savedUrl) {
        res.status(502).json({ error: 'Image model returned no image bytes.' });
        return;
      }

      const idx = catalogIndex.findIndex((p) => p.id === productId);
      if (idx >= 0) {
        catalogIndex[idx] = {
          ...catalogIndex[idx],
          imageUrl: savedUrl,
          imageStatus: 'generated',
          updatedAt: new Date().toISOString(),
        };
        saveCatalogIndex(catalogIndex);
      }

      res.json({ productId, imageUrl: savedUrl, imageStatus: 'generated' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isQuotaOrKey =
        message.includes('RESOURCE_EXHAUSTED') ||
        message.includes('429') ||
        message.includes('403') ||
        message.includes('API_KEY');
      res.status(isQuotaOrKey ? 402 : 500).json({
        error: isQuotaOrKey
          ? 'Gemini image generation requires a billing-enabled API key in Settings > Secrets. You can still upload product photos directly from your device.'
          : `Image generation failed: ${message}`,
      });
    }
  });

  // --- Vite Dev / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mobile Zone server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
