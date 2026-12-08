import type { CartItem, OrderItem, Product, ProductQuality, SearchQueryOptions, StockStatus } from './types';

export const RINGER_MIN_PRICE_PKR = 250;
export const DEFAULT_LOW_STOCK_THRESHOLD = 2;

export const QUALITY_PRESETS: string[] = [
  'Original',
  'A+ Quality',
  'Premium',
  'OLED',
  'TFT',
  'Copy',
  'Compatible',
  'Standard',
];

export const SHOP_LOCATION =
  'Ahmad Mobile Repairing Center, Opp. Govt Degree College, Multan Road, Phoolnagar, Pakistan';

export const LOGO_ASSET_URL = '/assets/aistudio/5ec9039f-709d-433c-93f7-4e7ae4adf201_4e37fe17.jpeg';

export const GENERATED_ASSETS = {
  heroSpareParts: '/src/assets/images/hero_spare_parts_studio_1796733409046.jpg',
  ringerModule: '/src/assets/images/cat_ringer_module_1796733409468.jpg',
  lcdDisplay: '/src/assets/images/cat_lcd_display_1796733409994.jpg',
  batteryModule: '/src/assets/images/cat_battery_module_1796733409176.jpg',
  chargingFlex: '/src/assets/images/cat_charging_flex_1796733409540.jpg',
  workshopBanner: '/src/assets/images/banner_workshop_bench_1796733410378.jpg',
} as const;

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

export function isRingerCategory(categoryNameOrId: string): boolean {
  const norm = categoryNameOrId.trim().toLowerCase();
  return norm === 'ringer' || norm === 'ringers' || norm.includes('ringer');
}

export function validateProductPrice(
  categoryNameOrId: string,
  price: number | null | undefined,
): { valid: boolean; error?: string; normalizedPrice: number | null } {
  if (price === null || price === undefined || Number.isNaN(price)) {
    return { valid: true, normalizedPrice: null };
  }
  if (typeof price !== 'number' || !Number.isFinite(price)) {
    return { valid: false, error: 'Price must be a valid finite number in PKR.', normalizedPrice: null };
  }
  if (price <= 0) {
    return { valid: false, error: 'Selling price must be greater than PKR 0.', normalizedPrice: null };
  }
  if (isRingerCategory(categoryNameOrId) && price < RINGER_MIN_PRICE_PKR) {
    return {
      valid: false,
      error: `Minimum selling price for any Ringer is PKR ${RINGER_MIN_PRICE_PKR}. Cannot save PKR ${price}.`,
      normalizedPrice: null,
    };
  }
  return { valid: true, normalizedPrice: Math.round(price) };
}

export function validateDiscountPrice(
  categoryNameOrId: string,
  sellingPrice: number | null | undefined,
  discountPrice: number | null | undefined,
): { valid: boolean; error?: string; normalizedDiscountPrice: number | null } {
  if (discountPrice === null || discountPrice === undefined || Number.isNaN(discountPrice)) {
    return { valid: true, normalizedDiscountPrice: null };
  }
  if (typeof discountPrice !== 'number' || !Number.isFinite(discountPrice) || discountPrice <= 0) {
    return { valid: false, error: 'Discount price must be greater than PKR 0.', normalizedDiscountPrice: null };
  }
  if (sellingPrice === null || sellingPrice === undefined || !Number.isFinite(sellingPrice) || sellingPrice <= 0) {
    return {
      valid: false,
      error: 'Set a valid regular selling price before adding a discount price.',
      normalizedDiscountPrice: null,
    };
  }
  const roundedDiscount = Math.round(discountPrice);
  if (roundedDiscount >= Math.round(sellingPrice)) {
    return {
      valid: false,
      error: `Discount price (PKR ${roundedDiscount}) must be strictly lower than regular selling price (PKR ${Math.round(sellingPrice)}).`,
      normalizedDiscountPrice: null,
    };
  }
  if (isRingerCategory(categoryNameOrId) && roundedDiscount < RINGER_MIN_PRICE_PKR) {
    return {
      valid: false,
      error: `Discounted price for any Ringer cannot be below PKR ${RINGER_MIN_PRICE_PKR}.`,
      normalizedDiscountPrice: null,
    };
  }
  return { valid: true, normalizedDiscountPrice: roundedDiscount };
}

export function calculateDiscountPercent(
  sellingPrice: number | null | undefined,
  discountPrice: number | null | undefined,
): number {
  if (
    sellingPrice === null ||
    sellingPrice === undefined ||
    discountPrice === null ||
    discountPrice === undefined ||
    sellingPrice <= 0 ||
    discountPrice <= 0 ||
    discountPrice >= sellingPrice
  ) {
    return 0;
  }
  return Math.round(((sellingPrice - discountPrice) / sellingPrice) * 100);
}

export function getEffectivePrice(product: Pick<Product, 'price' | 'discountPrice' | 'priceStatus'>): number | null {
  if (product.price === null || product.price === undefined || product.priceStatus !== 'active') {
    return null;
  }
  if (
    typeof product.discountPrice === 'number' &&
    Number.isFinite(product.discountPrice) &&
    product.discountPrice > 0 &&
    product.discountPrice < product.price
  ) {
    return product.discountPrice;
  }
  return product.price;
}

export function getStockStatus(
  stock: number,
  lowStockThreshold = DEFAULT_LOW_STOCK_THRESHOLD,
  trackStock = true,
): StockStatus {
  if (!trackStock) return 'in_stock';
  if (stock <= 0) return 'out_of_stock';
  if (stock <= Math.max(0, lowStockThreshold)) return 'low_stock';
  return 'in_stock';
}

export function stripAdminOnlyProductFields(product: Product): Product {
  const { purchasePrice: _cost, ...publicSafe } = product;
  return publicSafe;
}

export function formatPKR(price: number | null | undefined, lang: 'en' | 'ur' = 'en'): string {
  if (price === null || price === undefined) {
    return lang === 'ur' ? 'قیمت مقرر ہونا باقی ہے' : 'Price Pending Setup';
  }
  return `PKR ${Number(price).toLocaleString('en-PK')}`;
}

export function calculateCheckoutTotals(
  cartItems: CartItem[],
  productsById: Map<string, Product>,
): {
  valid: boolean;
  errors: string[];
  verifiedItems: OrderItem[];
  subtotalPkr: number;
  totalPkr: number;
} {
  const errors: string[] = [];
  const verifiedItems: OrderItem[] = [];
  let subtotalPkr = 0;

  if (!Array.isArray(cartItems) || cartItems.length === 0) {
    return { valid: false, errors: ['Your shopping cart is empty.'], verifiedItems: [], subtotalPkr: 0, totalPkr: 0 };
  }

  for (const item of cartItems) {
    const product = productsById.get(item.productId);
    if (!product) {
      errors.push(`Product "${item.productId}" was not found in the catalog.`);
      continue;
    }
    if (product.isActive === false) {
      errors.push(`"${product.title}" is inactive and cannot be ordered.`);
      continue;
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      errors.push(`Invalid quantity for "${product.title}".`);
      continue;
    }
    const effectivePrice = getEffectivePrice(product);
    if (effectivePrice === null) {
      errors.push(`"${product.title}" does not have a finalized selling price yet.`);
      continue;
    }
    const priceCheck = validateProductPrice(product.categoryName, effectivePrice);
    if (!priceCheck.valid) {
      errors.push(priceCheck.error || `Invalid price on "${product.title}".`);
      continue;
    }
    if (product.trackStock !== false) {
      if (product.stock < 1) {
        errors.push(`"${product.title}" is currently out of stock.`);
        continue;
      }
      if (item.quantity > product.stock) {
        errors.push(`Only ${product.stock} unit(s) available for "${product.title}".`);
        continue;
      }
    }

    const unitPricePkr = effectivePrice;
    const lineTotalPkr = unitPricePkr * item.quantity;
    subtotalPkr += lineTotalPkr;
    verifiedItems.push({
      productId: product.id,
      sku: product.sku,
      title: product.title,
      quantity: item.quantity,
      unitPricePkr,
      lineTotalPkr,
    });
  }

  return {
    valid: errors.length === 0 && verifiedItems.length > 0,
    errors,
    verifiedItems,
    subtotalPkr,
    totalPkr: subtotalPkr,
  };
}

export function extractCompatibleModels(originalDescription: string): string[] {
  // Preserve multi-model strings like Ringer-Oppo-A-16/C-25/A-54 or Ringer-Huawei-Y-6-2018/A-8
  const withoutPrefix = originalDescription.replace(/^Ringer-/i, '').replace(/--+/g, '-').trim();
  const slashParts = withoutPrefix.split('/').map((s) => s.trim()).filter(Boolean);
  if (slashParts.length <= 1) {
    return [withoutPrefix.replace(/-/g, ' ').replace(/\s+/g, ' ').trim()];
  }
  // First segment gives brand context e.g. "Oppo A 16" -> brand "Oppo"
  const firstTokens = slashParts[0].replace(/-/g, ' ').trim().split(/\s+/);
  const inferredBrand = firstTokens[0] || '';
  return slashParts.map((part, idx) => {
    const clean = part.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    if (idx === 0) return clean;
    if (inferredBrand && !clean.toLowerCase().startsWith(inferredBrand.toLowerCase())) {
      return `${inferredBrand} ${clean}`.trim();
    }
    return clean;
  });
}

export function fuzzyTokenMatch(haystack: string, query: string): boolean {
  const normHay = haystack.toLowerCase().replace(/[-_/]+/g, ' ');
  const tokens = query
    .toLowerCase()
    .replace(/[-_/]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((tok) => {
    if (normHay.includes(tok)) return true;
    // Light 1-char edit tolerance for tokens >= 4 chars (typo-tolerant model search)
    if (tok.length >= 4) {
      const words = normHay.split(/\s+/);
      return words.some((w) => Math.abs(w.length - tok.length) <= 1 && levenshtein(w, tok) <= 1);
    }
    return false;
  });
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function searchAndFilterProducts(
  products: Product[],
  options: SearchQueryOptions,
): {
  items: Product[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
} {
  const {
    q = '',
    brandId,
    modelSlug,
    categoryId,
    subcategoryId,
    quality,
    minPrice,
    maxPrice,
    inStockOnly,
    pricedOnly,
    includeInactive = false,
    stockStatus,
    sort = 'serial_asc',
    page = 1,
    pageSize = 24,
  } = options;

  let filtered = products.filter((p) => {
    if (!includeInactive && p.isActive === false) return false;
    if (brandId && p.brandId !== brandId) return false;
    if (categoryId && p.categoryId !== categoryId && p.subcategoryId !== categoryId) return false;
    if (subcategoryId && p.subcategoryId !== subcategoryId) return false;
    if (quality && p.quality !== quality) return false;
    if (inStockOnly && p.trackStock !== false && p.stock <= 0) return false;
    if (stockStatus && getStockStatus(p.stock, p.lowStockThreshold, p.trackStock !== false) !== stockStatus) {
      return false;
    }
    const effective = getEffectivePrice(p);
    if (pricedOnly && effective === null) return false;
    if (minPrice !== undefined && (effective === null || effective < minPrice)) return false;
    if (maxPrice !== undefined && (effective === null || effective > maxPrice)) return false;

    if (modelSlug) {
      const modelMatch =
        p.compatibleModels.some((m) => slugify(m) === modelSlug) ||
        slugify(p.originalDescription).includes(modelSlug);
      if (!modelMatch) return false;
    }

    if (q.trim()) {
      const searchable = [
        p.title,
        p.originalDescription,
        p.sku,
        p.brandName,
        p.sourceBrand || '',
        p.categoryName,
        p.subcategoryName || '',
        p.description || '',
        p.specifications || '',
        ...p.compatibleModels,
      ].join(' ');
      if (!fuzzyTokenMatch(searchable, q)) return false;
    }
    return true;
  });

  filtered = [...filtered].sort((a, b) => {
    const effA = getEffectivePrice(a);
    const effB = getEffectivePrice(b);
    switch (sort) {
      case 'price_asc':
        return (effA ?? Number.MAX_SAFE_INTEGER) - (effB ?? Number.MAX_SAFE_INTEGER);
      case 'price_desc':
        return (effB ?? -1) - (effA ?? -1);
      case 'newest':
        return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
      case 'name_asc':
        return a.title.localeCompare(b.title);
      case 'featured':
        return Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured)) || b.salesCount - a.salesCount;
      case 'serial_asc':
      default:
        return (a.serialNo ?? 999999) - (b.serialNo ?? 999999);
    }
  });

  const safeSize = Math.max(1, Math.min(100, pageSize));
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.max(1, Math.min(totalPages, page));
  const start = (safePage - 1) * safeSize;

  return {
    items: filtered.slice(start, start + safeSize),
    totalItems,
    page: safePage,
    pageSize: safeSize,
    totalPages,
  };
}

export interface BulkImportRowInput {
  sku?: string;
  title?: string;
  originalDescription?: string;
  brandName?: string;
  categoryName?: string;
  subcategoryName?: string;
  compatibleModels?: string;
  quality?: string;
  purchasePrice?: string | number | null;
  price?: string | number | null;
  discountPrice?: string | number | null;
  stock?: string | number;
  lowStockThreshold?: string | number;
  warrantyAvailable?: string | boolean;
  warrantyDuration?: string;
  warranty?: string;
  description?: string;
  specifications?: string;
  isActive?: string | boolean;
  isFeatured?: string | boolean;
}

export interface BulkImportKnownCatalogContext {
  knownBrands?: Set<string>;
  knownCategories?: Set<string>;
  knownModels?: Set<string>;
  existingTitles?: Set<string>;
}

export interface BulkImportValidationResult {
  validRows: Array<{
    rowNumber: number;
    sku: string;
    title: string;
    originalDescription: string;
    brandName: string;
    categoryName: string;
    subcategoryName?: string;
    compatibleModels: string[];
    quality: ProductQuality;
    purchasePrice: number | null;
    price: number | null;
    discountPrice: number | null;
    stock: number;
    lowStockThreshold: number;
    warrantyAvailable: boolean;
    warrantyDuration: string;
    warranty: string;
    description: string;
    specifications: string;
    isActive: boolean;
    isFeatured: boolean;
    warnings: string[];
  }>;
  errors: Array<{
    rowNumber: number;
    sku: string;
    reason: string;
    raw: BulkImportRowInput;
  }>;
  warnings: Array<{
    rowNumber: number;
    sku: string;
    warning: string;
  }>;
  duplicateSkus: string[];
}

function parseBoolFlag(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const s = String(value).trim().toLowerCase();
  if (['false', '0', 'no', 'n', 'inactive'].includes(s)) return false;
  if (['true', '1', 'yes', 'y', 'active'].includes(s)) return true;
  return fallback;
}

export function parseAndValidateBulkRows(
  rows: BulkImportRowInput[],
  existingSkus: Set<string>,
  context?: BulkImportKnownCatalogContext,
): BulkImportValidationResult {
  const validRows: BulkImportValidationResult['validRows'] = [];
  const errors: BulkImportValidationResult['errors'] = [];
  const warnings: BulkImportValidationResult['warnings'] = [];
  const duplicateSkus: string[] = [];
  const seenInBatch = new Set<string>();
  const seenTitlesInBatch = new Set<string>();

  rows.forEach((raw, idx) => {
    const rowNumber = idx + 1;
    const sku = String(raw.sku || '').trim();
    const title = String(raw.title || raw.originalDescription || '').trim();
    const originalDescription = String(raw.originalDescription || title).trim();
    const brandName = String(raw.brandName || '').trim();
    const categoryName = String(raw.categoryName || 'Ringer').trim();
    const subcategoryName = String(raw.subcategoryName || '').trim();

    if (!sku || sku.length < 2) {
      errors.push({ rowNumber, sku: sku || '(missing)', reason: 'SKU is required (min 2 chars).', raw });
      return;
    }
    if (!title || !brandName) {
      errors.push({ rowNumber, sku, reason: 'Title/Item Description and Brand are required.', raw });
      return;
    }
    if (existingSkus.has(sku) || seenInBatch.has(sku)) {
      duplicateSkus.push(sku);
      errors.push({ rowNumber, sku, reason: `Duplicate SKU detected (${sku}).`, raw });
      return;
    }

    let parsedPurchasePrice: number | null = null;
    if (raw.purchasePrice !== undefined && raw.purchasePrice !== null && String(raw.purchasePrice).trim() !== '') {
      const pp = Number(raw.purchasePrice);
      if (Number.isNaN(pp) || pp < 0) {
        errors.push({ rowNumber, sku, reason: `Invalid purchasePrice "${raw.purchasePrice}".`, raw });
        return;
      }
      parsedPurchasePrice = Math.round(pp);
    }

    let parsedPrice: number | null = null;
    if (raw.price !== undefined && raw.price !== null && String(raw.price).trim() !== '') {
      const n = Number(raw.price);
      if (Number.isNaN(n)) {
        errors.push({ rowNumber, sku, reason: `Invalid numeric price "${raw.price}".`, raw });
        return;
      }
      const priceValidation = validateProductPrice(categoryName, n);
      if (!priceValidation.valid) {
        errors.push({ rowNumber, sku, reason: priceValidation.error || 'Invalid price.', raw });
        return;
      }
      parsedPrice = priceValidation.normalizedPrice;
    }

    let parsedDiscountPrice: number | null = null;
    if (raw.discountPrice !== undefined && raw.discountPrice !== null && String(raw.discountPrice).trim() !== '') {
      const dn = Number(raw.discountPrice);
      if (Number.isNaN(dn)) {
        errors.push({ rowNumber, sku, reason: `Invalid discountPrice "${raw.discountPrice}".`, raw });
        return;
      }
      const discountValidation = validateDiscountPrice(categoryName, parsedPrice, dn);
      if (!discountValidation.valid) {
        errors.push({ rowNumber, sku, reason: discountValidation.error || 'Invalid discount price.', raw });
        return;
      }
      parsedDiscountPrice = discountValidation.normalizedDiscountPrice;
    }

    const parsedStock = raw.stock !== undefined && String(raw.stock).trim() !== '' ? Number(raw.stock) : 0;
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      errors.push({ rowNumber, sku, reason: `Stock must be a non-negative integer ("${raw.stock}").`, raw });
      return;
    }

    const parsedLowThreshold =
      raw.lowStockThreshold !== undefined && String(raw.lowStockThreshold).trim() !== ''
        ? Number(raw.lowStockThreshold)
        : DEFAULT_LOW_STOCK_THRESHOLD;
    if (!Number.isInteger(parsedLowThreshold) || parsedLowThreshold < 0) {
      errors.push({ rowNumber, sku, reason: `Low stock threshold must be >= 0 ("${raw.lowStockThreshold}").`, raw });
      return;
    }

    const qualityInput = String(raw.quality || 'Standard').trim();
    const quality: ProductQuality = qualityInput ? qualityInput.slice(0, 60) : 'Standard';

    const compatibleModels = raw.compatibleModels
      ? String(raw.compatibleModels)
          .split(/[;|,]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20)
      : extractCompatibleModels(originalDescription);

    const rowWarnings: string[] = [];
    const normTitle = title.toLowerCase();
    if (context?.existingTitles?.has(normTitle) || seenTitlesInBatch.has(normTitle)) {
      rowWarnings.push(`Similar product title already exists ("${title}")`);
    }
    if (context?.knownBrands && !context.knownBrands.has(slugify(brandName))) {
      rowWarnings.push(`Brand "${brandName}" does not exist yet (will be flagged/created on confirm)`);
    }
    if (context?.knownCategories && !context.knownCategories.has(slugify(categoryName))) {
      rowWarnings.push(`Category "${categoryName}" does not exist yet`);
    }
    if (context?.knownModels && compatibleModels.length > 0) {
      const unknownModels = compatibleModels.filter((m) => !context.knownModels?.has(slugify(m)));
      if (unknownModels.length > 0) {
        rowWarnings.push(`Model(s) not in model registry: ${unknownModels.slice(0, 3).join(', ')}`);
      }
    }
    for (const w of rowWarnings) {
      warnings.push({ rowNumber, sku, warning: w });
    }

    const warrantyDuration = String(raw.warrantyDuration || '').trim();
    const warranty = String(raw.warranty || '').trim();
    const warrantyAvailable = parseBoolFlag(raw.warrantyAvailable, Boolean(warrantyDuration || warranty));

    seenInBatch.add(sku);
    seenTitlesInBatch.add(normTitle);
    validRows.push({
      rowNumber,
      sku,
      title,
      originalDescription,
      brandName,
      categoryName,
      subcategoryName: subcategoryName || undefined,
      compatibleModels,
      quality,
      purchasePrice: parsedPurchasePrice,
      price: parsedPrice,
      discountPrice: parsedDiscountPrice,
      stock: parsedStock,
      lowStockThreshold: parsedLowThreshold,
      warrantyAvailable,
      warrantyDuration,
      warranty,
      description: String(raw.description || '').trim(),
      specifications: String(raw.specifications || '').trim(),
      isActive: parseBoolFlag(raw.isActive, true),
      isFeatured: parseBoolFlag(raw.isFeatured, false),
      warnings: rowWarnings,
    });
  });

  return { validRows, errors, warnings, duplicateSkus };
}

export function buildWhatsAppInquiryUrl(
  whatsappNumber: string | undefined,
  message: string,
): string | null {
  const digits = (whatsappNumber || '').replace(/[^0-9]/g, '');
  if (digits.length < 10) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
