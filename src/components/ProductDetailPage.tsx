import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Heart,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { useStore } from '../context/StoreContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildWhatsAppInquiryUrl,
  calculateDiscountPercent,
  formatPKR,
  getEffectivePrice,
  getStockStatus,
  slugify,
} from '../lib/catalogRules';
import type { ProductReview } from '../lib/types';
import { ProductVisual } from './ProductVisual';
import { ProductCard } from './ProductCard';

interface ProductDetailPageProps {
  productId: string;
  onNavigate: (path: string) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({ productId, onNavigate }) => {
  const {
    user,
    language,
    publicProducts: products,
    recentIds,
    settings,
    wishlistIds,
    compareIds,
    addToCart,
    toggleWishlist,
    toggleCompare,
    recordProductView,
  } = useStore();

  const product = products.find((p) => p.id === productId);
  const [qty, setQty] = useState(1);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setSelectedImageUrl(null);
    setQty(1);
  }, [productId]);

  useEffect(() => {
    if (product) {
      recordProductView(product);
    }
  }, [product, recordProductView]);

  useEffect(() => {
    if (!product) return;
    const loadReviews = async () => {
      try {
        const snap = await getDocs(
          query(collection(db, `products/${product.id}/reviews`), orderBy('createdAt', 'desc'), limit(20)),
        );
        setReviews(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: String(data.id || d.id),
              productId: product.id,
              userId: String(data.userId || ''),
              authorName: String(data.authorName || 'Customer'),
              rating: Number(data.rating || 5),
              comment: String(data.comment || ''),
              createdAt:
                typeof data.createdAt === 'string'
                  ? data.createdAt
                  : data.createdAt && typeof (data.createdAt as { toDate?: () => Date }).toDate === 'function'
                  ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                  : new Date().toISOString(),
            };
          }),
        );
      } catch {
        setReviews([]);
      }
    };
    void loadReviews();
  }, [product]);

  // Quality variants sharing the same original description or model family
  const qualityVariants = useMemo(() => {
    if (!product) return [];
    return products.filter(
      (p) =>
        p.categoryId === product.categoryId &&
        p.brandId === product.brandId &&
        p.originalDescription === product.originalDescription,
    );
  }, [product, products]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return products
      .filter((p) => p.id !== product.id && (p.brandId === product.brandId || p.categoryId === product.categoryId))
      .slice(0, 4);
  }, [product, products]);

  const recentlyViewed = useMemo(() => {
    return recentIds
      .filter((id) => id !== productId)
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .slice(0, 4);
  }, [productId, products, recentIds]);

  if (!product) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#071629]">Spare Part Not Found</h1>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-sm font-medium"
        >
          Browse Catalog
        </button>
      </main>
    );
  }

  const inWishlist = wishlistIds.includes(product.id);
  const inCompare = compareIds.includes(product.id);
  const effectivePrice = getEffectivePrice(product);
  const discountPct = calculateDiscountPercent(product.price, product.discountPrice);
  const stockStatus = getStockStatus(product.stock, product.lowStockThreshold, product.trackStock !== false);
  const canPurchase = effectivePrice !== null && (product.trackStock === false || product.stock > 0);
  const allGalleryUrls = Array.from(
    new Set([product.imageUrl, ...(product.galleryImages || [])].filter((u): u is string => Boolean(u))),
  );

  const waUrl = buildWhatsAppInquiryUrl(
    settings.whatsappNumber,
    `Assalam-o-Alaikum Mobile Zone, I want to check availability and price for:\n• Part: ${product.title}\n• SKU: ${product.sku}\n• Brand: ${product.brandName}\n• Models: ${product.compatibleModels.join(', ')}`,
  );

  const handleAdd = () => {
    const res = addToCart(product.id, qty);
    setActionMessage(res.ok ? `Added ${qty} item(s) to cart.` : res.message || 'Unable to add item.');
  };

  const handleBuyNow = () => {
    const res = addToCart(product.id, qty);
    if (res.ok) {
      onNavigate('/checkout');
    } else {
      setActionMessage(res.message || 'Unable to proceed to checkout.');
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedComment = comment.trim().slice(0, 800);
    if (!user || trimmedComment.length < 2) return;
    const safeAuthorName = (user.displayName || 'Verified Customer').trim().slice(0, 80) || 'Verified Customer';
    const safeRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));

    setSubmittingReview(true);
    const reviewId = `rev-${Date.now()}`;
    const path = `products/${product.id}/reviews/${reviewId}`;
    try {
      await setDoc(doc(db, 'products', product.id, 'reviews', reviewId), {
        id: reviewId,
        productId: product.id,
        userId: user.uid,
        authorName: safeAuthorName,
        rating: safeRating,
        comment: trimmedComment,
        createdAt: serverTimestamp(),
      });
      setReviews((prev) => [
        {
          id: reviewId,
          productId: product.id,
          userId: user.uid,
          authorName: safeAuthorName,
          rating: safeRating,
          comment: trimmedComment,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setComment('');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-12">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <button type="button" onClick={() => onNavigate('/')} className="hover:text-[#071629]">
          Home
        </button>
        <span>/</span>
        <button type="button" onClick={() => onNavigate(`/brand/${product.brandId}`)} className="hover:text-[#071629]">
          {product.brandName}
        </button>
        <span>/</span>
        <button
          type="button"
          onClick={() => onNavigate(`/shop?category=${product.categoryId}`)}
          className="hover:text-[#071629]"
        >
          {product.categoryName}
        </button>
        <span>/</span>
        <span className="text-[#071629] font-medium">{product.title}</span>
      </nav>

      {/* Main Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Product Image + Optional Gallery */}
        <div className="lg:col-span-6 space-y-3">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {selectedImageUrl ? (
              <div className="aspect-[4/3] w-full bg-[#F4F6F9] overflow-hidden">
                <img
                  src={selectedImageUrl}
                  alt={product.title}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <ProductVisual product={product} className="aspect-[4/3] w-full" />
            )}
          </div>
          {allGalleryUrls.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {allGalleryUrls.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImageUrl(url)}
                  aria-label={`View photo ${idx + 1}`}
                  className={`w-16 h-14 rounded-lg overflow-hidden border-2 transition-colors ${
                    (selectedImageUrl || product.imageUrl) === url
                      ? 'border-[#00C9E8]'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <img src={url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">
            Note: Product image is an illustrative spare-part visual for reference. Verify exact flex/contact layout at our Phoolnagar counter during pickup.
          </p>
        </div>

        {/* Right: Specs, Price, Compatibility, Purchase Actions */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
              <span className="font-semibold text-[#008ea6]">{product.brandName}</span>
              <span>·</span>
              <span>{product.categoryName}</span>
              {product.subcategoryName && (
                <>
                  <span>·</span>
                  <span>{product.subcategoryName}</span>
                </>
              )}
              <span>·</span>
              <span className="font-mono-tabular">SKU: {product.sku}</span>
              {product.serialNo && (
                <>
                  <span>·</span>
                  <span className="font-mono-tabular">Catalog #{product.serialNo}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#071629] leading-tight">
              {product.title}
            </h1>
          </div>

          <div className="flex items-baseline justify-between gap-4 py-4 border-y border-slate-100">
            <div>
              <div className="text-xs text-slate-500 mb-0.5">Counter Pickup Price</div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span
                  className={`font-mono-tabular text-2xl font-bold ${
                    effectivePrice !== null ? 'text-[#071629]' : 'text-amber-700'
                  }`}
                >
                  {formatPKR(effectivePrice, language)}
                </span>
                {discountPct > 0 && product.price !== null && (
                  <>
                    <span className="font-mono-tabular text-sm text-slate-400 line-through">
                      {formatPKR(product.price, language)}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                      Save {discountPct}%
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500 mb-0.5">Availability</div>
              <div
                className={`text-sm font-semibold ${
                  stockStatus === 'in_stock'
                    ? 'text-emerald-700'
                    : stockStatus === 'low_stock'
                    ? 'text-amber-700'
                    : 'text-slate-600'
                }`}
              >
                {product.trackStock === false
                  ? 'In Stock (Shop Managed)'
                  : stockStatus === 'in_stock'
                  ? `In Stock (${product.stock} units)`
                  : stockStatus === 'low_stock'
                  ? `Low Stock (${product.stock} left)`
                  : 'Out of Stock / Inquiry'}
              </div>
            </div>
          </div>

          {/* Quality Variant Selector */}
          {qualityVariants.length > 1 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#071629]">Available Quality Grades</div>
              <div className="flex flex-wrap gap-2">
                {qualityVariants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onNavigate(`/product/${v.id}`)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      v.id === product.id
                        ? 'bg-[#071629] text-white border-[#071629]'
                        : 'bg-[#F4F6F9] text-[#071629] border-slate-200 hover:border-[#00C9E8]'
                    }`}
                  >
                    {v.quality} · {formatPKR(v.price)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Compatibility */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#071629]">Compatible Mobile Model(s)</div>
            <div className="flex flex-wrap gap-2">
              {product.compatibleModels.map((modelName) => (
                <button
                  key={modelName}
                  type="button"
                  onClick={() => onNavigate(`/model/${slugify(modelName)}`)}
                  className="px-2.5 py-1 rounded bg-[#F4F6F9] border border-slate-200 text-xs font-medium text-[#071629] hover:border-[#00C9E8] transition-colors"
                >
                  {modelName}
                </button>
              ))}
            </div>
          </div>

          {/* Quantity + Add to Cart / Buy Now */}
          {canPurchase ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center border border-slate-300 rounded-lg bg-[#F4F6F9]">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="p-2.5 text-[#071629] hover:bg-slate-200/70 rounded-l-lg"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-mono-tabular text-sm font-semibold">{qty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() =>
                      setQty((q) => (product.trackStock === false ? q + 1 : Math.min(product.stock, q + 1)))
                    }
                    className="p-2.5 text-[#071629] hover:bg-slate-200/70 rounded-r-lg"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAdd}
                  className="flex-1 py-3 px-4 rounded-lg bg-[#071629] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#0e294a] transition-colors"
                >
                  <ShoppingBag className="w-4 h-4 text-[#00C9E8]" />
                  <span>Add to Cart</span>
                </button>

                <button
                  type="button"
                  onClick={handleBuyNow}
                  className="py-3 px-5 rounded-lg bg-[#00C9E8] text-[#071629] text-sm font-bold hover:bg-[#3ad8f2] transition-colors whitespace-nowrap"
                >
                  Buy Now
                </button>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="font-semibold">
                {product.price === null
                  ? 'Selling price is awaiting owner setup.'
                  : 'This item is currently out of stock.'}
              </div>
              <p>You can save it to your wishlist or inquire directly with our counter team.</p>
            </div>
          )}

          {actionMessage && (
            <div className="p-3 rounded-lg bg-[#00C9E8]/10 border border-[#00C9E8]/40 text-xs font-medium text-[#071629]">
              {actionMessage}
            </div>
          )}

          {/* Secondary Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void toggleWishlist(product)}
              className={`px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                inWishlist
                  ? 'bg-[#071629] border-[#071629] text-[#D6AD55]'
                  : 'border-slate-300 text-[#071629] hover:bg-slate-50'
              }`}
            >
              <Heart className={`w-4 h-4 ${inWishlist ? 'fill-current' : ''}`} />
              <span>{inWishlist ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleCompare(product.id)}
              className={`px-4 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors ${
                inCompare
                  ? 'bg-[#00C9E8]/15 border-[#00C9E8] text-[#071629]'
                  : 'border-slate-300 text-[#071629] hover:bg-slate-50'
              }`}
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>{inCompare ? 'Added to Compare' : 'Compare'}</span>
            </button>

            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold flex items-center gap-2 hover:bg-emerald-100 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Inquiry</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/contact')}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-[#071629] flex items-center gap-2 hover:bg-slate-50"
              >
                <MapPin className="w-4 h-4 text-[#008ea6]" />
                <span>Counter Inquiry Info</span>
              </button>
            )}
          </div>

          {/* Specifications Table */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h2 className="text-sm font-semibold text-[#071629]">Specifications &amp; Pickup Details</h2>
            <dl className="grid grid-cols-2 gap-y-2 text-xs">
              <dt className="text-slate-500">Original Stock Title</dt>
              <dd className="font-mono-tabular text-[#071629]">{product.originalDescription}</dd>
              <dt className="text-slate-500">Quality Grade</dt>
              <dd className="text-[#071629] font-medium">{product.quality}</dd>
              <dt className="text-slate-500">Warranty</dt>
              <dd className="text-[#071629]">
                {product.warrantyAvailable && product.warrantyDuration
                  ? `${product.warrantyDuration}${product.warranty ? ` — ${product.warranty}` : ''}`
                  : product.warranty || 'Counter check at pickup (no separate warranty specified)'}
              </dd>
              <dt className="text-slate-500">Fulfillment</dt>
              <dd className="text-[#071629] font-medium">Shop Pickup Only (Phoolnagar)</dd>
            </dl>
            {product.specifications && (
              <div className="text-xs text-slate-700 bg-[#F4F6F9] rounded-lg p-3 border border-slate-200">
                <span className="font-semibold text-[#071629]">Specs: </span>
                {product.specifications}
              </div>
            )}
            {product.description && (
              <p className="text-xs text-slate-600 leading-relaxed pt-1">{product.description}</p>
            )}
          </div>
        </div>
      </div>

      {/* Customer Reviews */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#071629]">
            Customer &amp; Technician Reviews ({reviews.length})
          </h2>
        </div>

        {user ? (
          <form onSubmit={handleReviewSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start pb-6 border-b border-slate-100">
            <div className="md:col-span-3">
              <label htmlFor="review-rating" className="block text-xs font-medium text-slate-600 mb-1">
                Rating
              </label>
              <select
                id="review-rating"
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-[#F4F6F9]"
              >
                <option value={5}>5 Stars — Excellent Fit</option>
                <option value={4}>4 Stars — Good Quality</option>
                <option value={3}>3 Stars — Acceptable</option>
                <option value={2}>2 Stars — Needs Adjustment</option>
                <option value={1}>1 Star — Issue Reported</option>
              </select>
            </div>
            <div className="md:col-span-7">
              <label htmlFor="review-comment" className="block text-xs font-medium text-slate-600 mb-1">
                Your Experience
              </label>
              <input
                id="review-comment"
                type="text"
                required
                minLength={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share acoustic clarity, fitment, or counter pickup feedback..."
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-[#F4F6F9]"
              />
            </div>
            <div className="md:col-span-2 md:pt-5">
              <button
                type="submit"
                disabled={submittingReview}
                className="w-full h-10 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] disabled:opacity-50"
              >
                {submittingReview ? 'Posting...' : 'Post Review'}
              </button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-slate-600 pb-4 border-b border-slate-100">
            <button type="button" onClick={() => onNavigate('/login')} className="text-[#008ea6] font-semibold hover:underline">
              Sign in with Google
            </button>{' '}
            to leave a verified technician or customer review.
          </p>
        )}

        {reviews.length === 0 ? (
          <p className="text-sm text-slate-500">No customer reviews posted for this part yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {reviews.map((r) => (
              <div key={r.id} className="py-3 flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#071629]">{r.authorName}</span>
                  <span className="flex items-center gap-0.5 text-[#D6AD55]">
                    {Array.from({ length: r.rating }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 fill-current" />
                    ))}
                  </span>
                </div>
                <p className="text-sm text-slate-700">{r.comment}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Related Spare Parts */}
      {relatedProducts.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-[#071629]">Related Spare Parts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} onNavigate={onNavigate} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-[#071629]">Recently Viewed</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {recentlyViewed.map((p) => (
              <ProductCard key={p.id} product={p} onNavigate={onNavigate} />
            ))}
          </div>
        </section>
      )}

      <div>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#071629] hover:text-[#008ea6]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to All Spare Parts</span>
        </button>
      </div>
    </main>
  );
};
