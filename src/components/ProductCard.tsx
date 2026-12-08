import React, { useState } from 'react';
import { ArrowLeftRight, Heart, MessageCircle, ShoppingBag } from 'lucide-react';
import type { Product } from '../lib/types';
import {
  buildWhatsAppInquiryUrl,
  calculateDiscountPercent,
  formatPKR,
  getEffectivePrice,
  getStockStatus,
} from '../lib/catalogRules';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
  onNavigate: (path: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onNavigate }) => {
  const { language, settings, wishlistIds, compareIds, toggleWishlist, toggleCompare, addToCart } = useStore();
  const [feedback, setFeedback] = useState<string | null>(null);

  const inWishlist = wishlistIds.includes(product.id);
  const inCompare = compareIds.includes(product.id);
  const effectivePrice = getEffectivePrice(product);
  const discountPct = calculateDiscountPercent(product.price, product.discountPrice);
  const stockStatus = getStockStatus(product.stock, product.lowStockThreshold, product.trackStock !== false);
  const canPurchase = effectivePrice !== null && (product.trackStock === false || product.stock > 0);

  const waUrl = buildWhatsAppInquiryUrl(
    settings.whatsappNumber,
    `Assalam-o-Alaikum Mobile Zone, I would like to inquire about ${product.title} (SKU: ${product.sku}, Brand: ${product.brandName}).`,
  );

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    const res = addToCart(product.id, 1);
    setFeedback(res.ok ? 'Added to cart' : res.message || 'Unavailable');
    window.setTimeout(() => setFeedback(null), 2200);
  };

  return (
    <article className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative">
        <button
          type="button"
          onClick={() => onNavigate(`/product/${product.id}`)}
          aria-label={`View ${product.title}`}
          className="block w-full text-left focus-visible:outline-2 focus-visible:outline-[#00C9E8]"
        >
          <ProductVisual product={product} className="aspect-[4/3] w-full" />
        </button>

        {discountPct > 0 && (
          <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold font-mono-tabular shadow-sm">
            {discountPct}% OFF
          </div>
        )}

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void toggleWishlist(product)}
            aria-label={inWishlist ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
              inWishlist
                ? 'bg-[#071629] border-[#071629] text-[#D6AD55]'
                : 'bg-white/95 border-slate-200 text-slate-600 hover:text-[#071629]'
            }`}
          >
            <Heart className={`w-4 h-4 ${inWishlist ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => toggleCompare(product.id)}
            aria-label={`Compare ${product.title}`}
            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
              inCompare
                ? 'bg-[#00C9E8] border-[#00C9E8] text-[#071629]'
                : 'bg-white/95 border-slate-200 text-slate-600 hover:text-[#071629]'
            }`}
          >
            <ArrowLeftRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <span className="font-medium text-[#071629]/75">{product.brandName}</span>
            <span aria-hidden="true">·</span>
            <span>{product.categoryName}</span>
            {product.serialNo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">#{product.serialNo}</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate(`/product/${product.id}`)}
            className="text-left w-full focus-visible:outline-2 focus-visible:outline-[#00C9E8]"
          >
            <h3 className="text-[15px] font-semibold text-[#071629] leading-snug line-clamp-2 group-hover:text-[#008ea6] transition-colors">
              {product.title}
            </h3>
          </button>

          <p className="mt-1 text-xs text-slate-500 line-clamp-1">
            Fits: {product.compatibleModels.join(', ') || product.brandName}
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col gap-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5 min-w-0">
              <span
                className={`font-mono-tabular text-sm font-semibold ${
                  effectivePrice !== null ? 'text-[#071629]' : 'text-amber-700'
                }`}
              >
                {formatPKR(effectivePrice, language)}
              </span>
              {discountPct > 0 && product.price !== null && (
                <span className="font-mono-tabular text-[11px] text-slate-400 line-through">
                  {formatPKR(product.price, language)}
                </span>
              )}
            </div>
            <span
              className={`text-xs font-medium shrink-0 ${
                stockStatus === 'in_stock'
                  ? 'text-emerald-700'
                  : stockStatus === 'low_stock'
                  ? 'text-amber-700'
                  : 'text-slate-500'
              }`}
            >
              {product.trackStock === false
                ? 'In Stock'
                : stockStatus === 'in_stock'
                ? `${product.stock} in stock`
                : stockStatus === 'low_stock'
                ? `Low (${product.stock})`
                : 'Awaiting stock'}
            </span>
          </div>

          {canPurchase ? (
            <button
              type="button"
              onClick={handleAddToCart}
              className="w-full py-2 px-3 rounded-lg bg-[#071629] text-white text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#0e294a] transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#00C9E8]" />
              <span>{feedback || (language === 'ur' ? 'کارٹ میں شامل کریں' : 'Add to Cart')}</span>
            </button>
          ) : waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-lg border border-slate-300 text-[#071629] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
              <span>{language === 'ur' ? 'واٹس ایپ انکوائری' : 'WhatsApp Price Inquiry'}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(`/product/${product.id}`)}
              className="w-full py-2 px-3 rounded-lg border border-slate-200 text-[#071629] text-xs font-medium hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              {language === 'ur' ? 'تفصیل دیکھیں' : 'View Part Details'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
