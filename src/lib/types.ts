export type LanguageCode = 'en' | 'ur';

export type ProductQuality =
  | 'Original'
  | 'A+ Quality'
  | 'Premium'
  | 'OLED'
  | 'TFT'
  | 'Copy'
  | 'Compatible'
  | 'Standard'
  | (string & {});
export type PriceStatus = 'needs_setup' | 'active';
export type ImageStatus = 'pending' | 'generated' | 'manual' | 'fallback';
export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type SearchSortMode = 'featured' | 'price_asc' | 'price_desc' | 'newest' | 'name_asc' | 'serial_asc';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Ready for Pickup'
  | 'Collected'
  | 'Cancelled';

export type PaymentMethod = 'cash_at_shop' | 'online_gateway';
export type PaymentStatus = 'pending' | 'awaiting_verification' | 'paid' | 'failed' | 'refunded';

export interface Brand {
  id: string;
  name: string;
  slug: string;
  description?: string;
  isVisible: boolean;
  displayOrder: number;
  updatedAt?: string;
}

export interface DeviceModel {
  id: string;
  brandId: string;
  brandName: string;
  name: string;
  slug: string;
  series?: string;
  displayOrder?: number;
  isLatest: boolean;
  isPopular: boolean;
  isVisible: boolean;
  viewCount: number;
  updatedAt?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId?: string | null;
  description?: string;
  iconName?: string;
  imageUrl?: string;
  // Separate Category Settings properties
  isVisible: boolean;
  showOnHomepage: boolean;
  showInNavigation?: boolean;
  isFeatured: boolean;
  displayOrder: number;
  productsPerPage?: number;
  defaultSort?: 'featured' | 'price_asc' | 'price_desc' | 'newest' | 'name_asc';
  layoutMode?: 'grid' | 'compact' | 'technical';
  brandDisplayMode?: 'cards' | 'list' | 'grouped';
  updatedAt?: string;
}

export interface Product {
  id: string;
  serialNo?: number;
  sku: string;
  title: string;
  originalDescription: string;
  sourceBrand?: string;
  brandId: string;
  brandName: string;
  categoryId: string;
  categoryName: string;
  subcategoryId?: string;
  subcategoryName?: string;
  compatibleModels: string[];
  quality: ProductQuality;
  purchasePrice?: number | null; // Admin-only cost price; stripped from public responses
  price: number | null;
  discountPrice?: number | null;
  priceStatus: PriceStatus;
  stock: number;
  lowStockThreshold?: number;
  trackStock?: boolean;
  isActive?: boolean;
  warrantyAvailable?: boolean;
  warrantyDuration?: string;
  warranty?: string;
  description?: string;
  specifications?: string;
  imageUrl?: string;
  galleryImages?: string[];
  imageStatus: ImageStatus;
  imageAttribution?: string;
  isFeatured?: boolean;
  needsReview?: boolean;
  reviewReason?: string;
  salesCount: number;
  viewCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface OrderItem {
  productId: string;
  sku: string;
  title: string;
  quantity: number;
  unitPricePkr: number;
  lineTotalPkr: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  notes?: string;
  items: OrderItem[];
  subtotalPkr: number;
  totalPkr: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  pickupLocation: string;
  gatewayRef?: string;
  trackingRef?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StorefrontSettings {
  businessName: string;
  shopName: string;
  address: string;
  whatsappNumber: string;
  contactPhone: string;
  supportEmail: string;
  openingHours: string;
  supportMessage: string;
  pickupNotice: string;
  heroHeadline: string;
  heroSubheadline: string;
  showBestSellers: boolean;
  showRecentlyAdded: boolean;
  showRecommended: boolean;
  accentColor: string;
  goldHighlight: string;
  updatedAt: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaTarget: string;
  imageUrl: string;
  isActive: boolean;
  displayOrder: number;
}

export interface StockMovement {
  id: string;
  productId: string;
  sku: string;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string;
  actorEmail: string;
  createdAt: string;
}

export interface PriceHistoryEntry {
  id: string;
  productId: string;
  sku: string;
  previousPrice: number | null;
  newPrice: number;
  reason: string;
  actorEmail: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  action: string;
  target: string;
  actorEmail: string;
  details: string;
  createdAt: string;
}

export interface SearchQueryOptions {
  q?: string;
  brandId?: string;
  modelSlug?: string;
  categoryId?: string;
  subcategoryId?: string;
  quality?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  pricedOnly?: boolean;
  includeInactive?: boolean;
  stockStatus?: StockStatus;
  sort?: SearchSortMode;
  page?: number;
  pageSize?: number;
}
