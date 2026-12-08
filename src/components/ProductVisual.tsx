import React, { useState } from 'react';
import { Volume2, Smartphone, BatteryCharging, Zap, Cpu } from 'lucide-react';
import type { Product } from '../lib/types';

interface ProductVisualProps {
  product: Product;
  className?: string;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({ product, className = '' }) => {
  const [imgError, setImgError] = useState(false);

  const renderFallbackIcon = () => {
    const cat = product.categoryId || '';
    if (cat.includes('lcd')) return <Smartphone className="w-8 h-8 text-[#071629]/50" />;
    if (cat.includes('battery')) return <BatteryCharging className="w-8 h-8 text-[#071629]/50" />;
    if (cat.includes('charging')) return <Zap className="w-8 h-8 text-[#071629]/50" />;
    if (cat.includes('ic') || cat.includes('motherboard')) return <Cpu className="w-8 h-8 text-[#071629]/50" />;
    return <Volume2 className="w-8 h-8 text-[#071629]/50" />;
  };

  if (!product.imageUrl || imgError) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center bg-gradient-to-br from-[#F4F6F9] to-slate-200/80 border-b border-slate-200 overflow-hidden select-none ${className}`}
      >
        <div className="flex flex-col items-center gap-2 px-4 text-center">
          {renderFallbackIcon()}
          <span className="font-mono-tabular text-[11px] font-semibold tracking-wider text-[#071629]/70">
            {product.sku}
          </span>
          <span className="text-xs font-medium text-slate-600 line-clamp-1">
            {product.brandName} · {product.categoryName}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative bg-white overflow-hidden ${className}`}>
      <img
        src={product.imageUrl}
        alt={`${product.title} — ${product.brandName} ${product.categoryName} spare part`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setImgError(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
      {product.imageStatus !== 'manual' && (
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between bg-[#071629]/82 backdrop-blur-sm text-white px-2.5 py-1 rounded text-[10px] font-mono-tabular">
          <span className="truncate">{product.sku}</span>
          <span className="text-[#00C9E8] shrink-0 ml-2">
            {product.imageStatus === 'generated' ? 'AI Visual' : 'Illustrative'}
          </span>
        </div>
      )}
    </div>
  );
};
