import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Filter, Search, SlidersHorizontal, Wrench } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { QUALITY_PRESETS, searchAndFilterProducts, slugify } from '../lib/catalogRules';
import type { Product } from '../lib/types';
import { ProductCard } from './ProductCard';

interface NavProps {
  onNavigate: (path: string) => void;
}

export const BrandsDirectoryPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { brands, models, publicProducts: products } = useStore();
  const visibleBrands = brands.filter((b) => b.isVisible);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071629]">Shop by Brand</h1>
        <p className="text-sm text-slate-600 mt-1">
          Brand &rarr; Model &rarr; Spare Part Category &rarr; Product. Select a manufacturer below.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {visibleBrands.map((brand) => {
          const modelCount = models.filter((m) => m.brandId === brand.id && m.isVisible).length;
          const partCount = products.filter((p) => p.brandId === brand.id).length;
          return (
            <button
              key={brand.id}
              type="button"
              onClick={() => onNavigate(`/brand/${brand.id}`)}
              className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#00C9E8] hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-[#071629]">{brand.name}</h2>
                  <ArrowRight className="w-4 h-4 text-[#00C9E8]" />
                </div>
                <p className="text-xs text-slate-600 mt-2 line-clamp-2">{brand.description}</p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-mono-tabular text-slate-500">
                <span>{modelCount} models</span>
                <span>{partCount} spare parts</span>
              </div>
            </button>
          );
        })}
      </div>
    </main>
  );
};

export const BrandDetailsPage: React.FC<{ brandId: string; onNavigate: (path: string) => void }> = ({
  brandId,
  onNavigate,
}) => {
  const { brands, models, publicProducts: products } = useStore();
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'order' | 'name' | 'views'>('order');
  const [page, setPage] = useState(1);
  const pageSize = 18;

  const brand = brands.find((b) => b.id === brandId || b.slug === brandId);
  const brandModels = useMemo(() => {
    const list = models.filter((m) => m.isVisible && (m.brandId === (brand?.id || brandId)));
    const filtered = query.trim()
      ? list.filter((m) => m.name.toLowerCase().includes(query.toLowerCase()))
      : list;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'views') return b.viewCount - a.viewCount;
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999) || a.name.localeCompare(b.name);
    });
  }, [brand?.id, brandId, models, query, sortBy]);

  if (!brand) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#071629]">Brand Not Found</h1>
        <button
          type="button"
          onClick={() => onNavigate('/brands')}
          className="px-4 py-2 rounded-lg bg-[#071629] text-white text-sm font-medium"
        >
          Back to All Brands
        </button>
      </main>
    );
  }

  // Separate non-duplicating sections as required
  const latestModels = brandModels.filter((m) => m.isLatest);
  const popularModels = brandModels.filter((m) => m.isPopular && !m.isLatest);
  const remainingModels = brandModels.filter((m) => !m.isLatest && !m.isPopular);
  const totalPages = Math.max(1, Math.ceil(remainingModels.length / pageSize));
  const pagedRemaining = remainingModels.slice((page - 1) * pageSize, page * pageSize);

  const countPartsForModel = (modelName: string) => {
    const ms = slugify(modelName);
    return products.filter(
      (p) => p.brandId === brand.id && p.compatibleModels.some((cm) => slugify(cm) === ms),
    ).length;
  };

  const renderModelCard = (m: (typeof brandModels)[number], tag?: string) => {
    const partCount = countPartsForModel(m.name);
    return (
      <button
        key={m.id}
        type="button"
        onClick={() => onNavigate(`/model/${m.slug}`)}
        className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#00C9E8] transition-colors flex items-center justify-between gap-3"
      >
        <div>
          <div className="font-semibold text-sm text-[#071629]">{m.name}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {tag ? `${tag} · ` : ''}
            <span className="font-mono-tabular">
              {partCount} {partCount === 1 ? 'part' : 'parts'} available
            </span>
          </div>
        </div>
        <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
      </button>
    );
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <button
            type="button"
            onClick={() => onNavigate('/brands')}
            className="text-xs font-medium text-slate-500 hover:text-[#071629] flex items-center gap-1 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Brands</span>
          </button>
          <h1 className="font-display text-3xl font-bold text-[#071629]">{brand.name} Spare Parts</h1>
          <p className="text-sm text-slate-600 mt-1">{brand.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={`Search ${brand.name} models...`}
              className="h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'order' | 'name' | 'views')}
            aria-label="Sort models"
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
          >
            <option value="order">Sort: Featured Order</option>
            <option value="name">Sort: A–Z</option>
            <option value="views">Sort: Most Viewed</option>
          </select>
        </div>
      </div>

      {brandModels.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h2 className="font-semibold text-[#071629]">No matching models in stock yet</h2>
          <p className="text-sm text-slate-600">
            Only real models present in the Mobile Zone database are listed. Check back or contact our Phoolnagar counter.
          </p>
        </div>
      ) : (
        <>
          {latestModels.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-xl font-bold text-[#071629]">Section 1 — Latest Models</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {latestModels.map((m) => renderModelCard(m, 'Latest'))}
              </div>
            </section>
          )}

          {popularModels.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-xl font-bold text-[#071629]">Section 2 — Popular Models</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {popularModels.map((m) => renderModelCard(m, 'Popular'))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <h2 className="font-display text-xl font-bold text-[#071629]">
              Section 3 — All Available Models ({remainingModels.length})
            </h2>
            {pagedRemaining.length === 0 ? (
              <p className="text-sm text-slate-500">All matching models for this brand are displayed in the featured sections above.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pagedRemaining.map((m) => renderModelCard(m))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="font-mono-tabular text-xs text-slate-600">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
};

export const ModelDetailsPage: React.FC<{ modelSlug: string; onNavigate: (path: string) => void }> = ({
  modelSlug,
  onNavigate,
}) => {
  const { models, publicProducts: products, categories } = useStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [searchInModel, setSearchInModel] = useState('');

  const model = models.find((m) => m.slug === modelSlug);

  const matchingProducts = useMemo(() => {
    return products.filter((p) => {
      const fitsModel = p.compatibleModels.some((cm) => slugify(cm) === modelSlug) ||
        slugify(p.originalDescription).includes(modelSlug);
      if (!fitsModel) return false;
      if (selectedCategory && p.categoryId !== selectedCategory) return false;
      if (searchInModel.trim()) {
        const hay = `${p.title} ${p.sku} ${p.categoryName}`.toLowerCase();
        if (!hay.includes(searchInModel.toLowerCase())) return false;
      }
      return true;
    });
  }, [modelSlug, products, searchInModel, selectedCategory]);

  const availableCategoryIds = Array.from(new Set(matchingProducts.map((p) => p.categoryId)));
  const availableCategories = categories.filter((c) => availableCategoryIds.includes(c.id));

  const relatedBrandParts = useMemo(() => {
    if (!model) return [];
    return products
      .filter((p) => p.brandId === model.brandId && !matchingProducts.some((mp) => mp.id === p.id))
      .slice(0, 4);
  }, [matchingProducts, model, products]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
            <button type="button" onClick={() => onNavigate('/brands')} className="hover:text-[#071629]">
              Brands
            </button>
            <span>/</span>
            {model && (
              <button
                type="button"
                onClick={() => onNavigate(`/brand/${model.brandId}`)}
                className="hover:text-[#071629]"
              >
                {model.brandName}
              </button>
            )}
            <span>/</span>
            <span className="text-[#071629] font-medium">{model?.name || modelSlug}</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#071629]">
            {model ? `${model.name} Spare Parts` : modelSlug}
          </h1>
          <p className="text-sm text-slate-600 mt-1 font-mono-tabular">
            {matchingProducts.length} compatible spare part(s) in catalog
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={searchInModel}
            onChange={(e) => setSearchInModel(e.target.value)}
            placeholder="Filter parts in this model..."
            className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-[#F4F6F9]"
          />
          {availableCategories.length > 0 && (
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by part category"
              className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">All Categories</option>
              {availableCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {matchingProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <p className="text-sm text-slate-600">No spare parts matched your filter for this model.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {matchingProducts.map((p) => (
            <ProductCard key={p.id} product={p} onNavigate={onNavigate} />
          ))}
        </div>
      )}

      {relatedBrandParts.length > 0 && (
        <section className="pt-6 border-t border-slate-200 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#071629]">
            Other {model?.brandName} Spare Parts
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {relatedBrandParts.map((p) => (
              <ProductCard key={p.id} product={p} onNavigate={onNavigate} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
};

export const CategoriesDirectoryPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { categories, publicProducts: products, brands } = useStore();
  const visibleCats = [...categories]
    .filter((c) => c.isVisible && !c.parentId)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071629]">Shop by Spare Part Category</h1>
        <p className="text-sm text-slate-600 mt-1">
          Part Category &rarr; Brand &rarr; Compatible Model &rarr; Product. Select a part category below.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {visibleCats.map((cat) => {
          const catProducts = products.filter((p) => p.categoryId === cat.id || p.subcategoryId === cat.id);
          const subcats = categories
            .filter((sub) => sub.parentId === cat.id && sub.isVisible)
            .sort((a, b) => a.displayOrder - b.displayOrder);
          const brandIds = Array.from(new Set(catProducts.map((p) => p.brandId)));
          const catBrands = brands.filter((b) => brandIds.includes(b.id));

          return (
            <div
              key={cat.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
            >
              <div>
                {cat.imageUrl ? (
                  <div className="aspect-[4/3] w-full bg-slate-100">
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="h-28 bg-[#F4F6F9] flex items-center px-5 border-b border-slate-100">
                    <Wrench className="w-6 h-6 text-[#071629]/40" />
                  </div>
                )}
                <div className="p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-[#071629]">{cat.name}</h2>
                    <span className="font-mono-tabular text-xs text-slate-500">{catProducts.length} items</span>
                  </div>
                  <p className="text-xs text-slate-600">{cat.description}</p>

                  {subcats.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {subcats.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => onNavigate(`/shop?category=${sub.id}`)}
                          className="text-xs px-2 py-0.5 rounded border border-slate-200 bg-white hover:border-[#00C9E8] text-[#071629] font-medium"
                        >
                          {sub.name}
                        </button>
                      ))}
                    </div>
                  )}

                  {catBrands.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {catBrands.slice(0, 6).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => onNavigate(`/shop?category=${cat.id}&brand=${b.id}`)}
                          className="text-xs px-2 py-1 rounded bg-[#F4F6F9] hover:bg-[#00C9E8]/20 text-[#071629] font-medium transition-colors"
                        >
                          {b.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 pb-5">
                <button
                  type="button"
                  onClick={() => onNavigate(`/shop?category=${cat.id}`)}
                  className="w-full py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] transition-colors"
                >
                  Browse {cat.name}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
};

export const ModelsShowcasePage: React.FC<{ mode: 'latest' | 'popular'; onNavigate: (path: string) => void }> = ({
  mode,
  onNavigate,
}) => {
  const { models, publicProducts: products } = useStore();
  const filtered = models.filter((m) => m.isVisible && (mode === 'latest' ? m.isLatest : m.isPopular));

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071629]">
          {mode === 'latest' ? 'Latest Mobile Models' : 'Popular Repair Models'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {mode === 'latest'
            ? 'Newest smartphone models curated in our database.'
            : 'Most requested models at our Phoolnagar counter.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((m) => {
          const count = products.filter((p) =>
            p.compatibleModels.some((cm) => slugify(cm) === m.slug),
          ).length;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onNavigate(`/model/${m.slug}`)}
              className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#00C9E8] transition-colors flex items-center justify-between"
            >
              <div>
                <div className="text-xs text-slate-500">{m.brandName}</div>
                <div className="font-display font-bold text-lg text-[#071629]">{m.name}</div>
                <div className="font-mono-tabular text-xs text-[#008ea6] mt-1">{count} compatible parts</div>
              </div>
              <ArrowRight className="w-5 h-5 text-slate-400" />
            </button>
          );
        })}
      </div>
    </main>
  );
};

export const ShopAllAndSearchPage: React.FC<{
  initialQuery?: string;
  initialBrand?: string;
  initialCategory?: string;
  onNavigate: (path: string) => void;
}> = ({ initialQuery = '', initialBrand = '', initialCategory = '', onNavigate }) => {
  const { brands, categories, publicProducts: products } = useStore();
  const [q, setQ] = useState(initialQuery);
  const [brandId, setBrandId] = useState(initialBrand);
  const [categoryId, setCategoryId] = useState(initialCategory);
  const [quality, setQuality] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);

  const selectedCategoryObj = useMemo(
    () => categories.find((c) => c.id === categoryId),
    [categories, categoryId],
  );
  const configuredPageSize = selectedCategoryObj?.productsPerPage ?? 24;

  const [sort, setSort] = useState<'serial_asc' | 'featured' | 'price_asc' | 'price_desc' | 'newest' | 'name_asc'>('serial_asc');
  const [page, setPage] = useState(1);

  const [serverResult, setServerResult] = useState<{
    items: Product[];
    totalItems: number;
    totalPages: number;
  } | null>(null);

  useEffect(() => {
    setQ(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setBrandId(initialBrand);
  }, [initialBrand]);

  useEffect(() => {
    setCategoryId(initialCategory);
    const cat = categories.find((c) => c.id === initialCategory);
    if (cat?.defaultSort) {
      setSort(cat.defaultSort);
    }
    setPage(1);
  }, [categories, initialCategory]);

  // Query server-side search endpoint (scalable to 60,000 products via pagination)
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (brandId) params.set('brandId', brandId);
    if (categoryId) params.set('categoryId', categoryId);
    if (quality) params.set('quality', quality);
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (inStockOnly) params.set('inStockOnly', 'true');
    params.set('sort', sort);
    params.set('page', String(page));
    params.set('pageSize', String(configuredPageSize));

    fetch(`/api/catalog/search?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setServerResult(data);
      })
      .catch(() => {
        if (!cancelled) setServerResult(null);
      });

    return () => {
      cancelled = true;
    };
  }, [brandId, categoryId, configuredPageSize, inStockOnly, maxPrice, minPrice, page, q, quality, sort]);

  const fallbackResult = useMemo(
    () =>
      searchAndFilterProducts(products, {
        q,
        brandId: brandId || undefined,
        categoryId: categoryId || undefined,
        quality: quality || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        inStockOnly,
        includeInactive: false,
        sort,
        page,
        pageSize: configuredPageSize,
      }),
    [brandId, categoryId, configuredPageSize, inStockOnly, maxPrice, minPrice, page, products, q, quality, sort],
  );

  const displayResult = serverResult || fallbackResult;
  const qualityOptions = useMemo(() => {
    const customQualities = products.map((p) => p.quality).filter(Boolean);
    return Array.from(new Set([...QUALITY_PRESETS, ...customQualities]));
  }, [products]);

  const gridClass =
    selectedCategoryObj?.layoutMode === 'compact'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4'
      : selectedCategoryObj?.layoutMode === 'technical'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5';

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#071629]">
            {q
              ? `Search Results for "${q}"`
              : selectedCategoryObj
              ? selectedCategoryObj.name
              : 'All Mobile Spare Parts'}
          </h1>
          <p className="text-sm text-slate-600 mt-1 font-mono-tabular">
            Showing {displayResult.items.length} of {displayResult.totalItems} item(s)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-slate-500" />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            aria-label="Sort products"
            className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
          >
            <option value="serial_asc">Catalog Serial Order</option>
            <option value="featured">Featured First</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="newest">Newest Updated</option>
            <option value="name_asc">Name: A–Z</option>
          </select>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Model, SKU, part name..."
          className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-[#F4F6F9]"
        />

        <select
          value={brandId}
          onChange={(e) => {
            setBrandId(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by brand"
          className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by category"
          className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={quality}
          onChange={(e) => {
            setQuality(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by quality"
          className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Qualities</option>
          {qualityOptions.map((qual) => (
            <option key={qual} value={qual}>
              {qual}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={0}
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            placeholder="Min PKR"
            className="w-1/2 h-9 px-2.5 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="number"
            min={0}
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            placeholder="Max PKR"
            className="w-1/2 h-9 px-2.5 rounded-lg border border-slate-300 text-sm"
          />
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-[#071629] cursor-pointer">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded border-slate-300"
          />
          <span>In Stock Only</span>
        </label>
      </div>

      {displayResult.items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <Filter className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-semibold text-lg text-[#071629]">No matching spare parts found</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try clearing some filters or searching by model code (for example Y-200, X-695, or A-51).
          </p>
          <button
            type="button"
            onClick={() => {
              setQ('');
              setBrandId('');
              setCategoryId('');
              setQuality('');
              setMinPrice('');
              setMaxPrice('');
              setInStockOnly(false);
            }}
            className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <>
          <div className={gridClass}>
            {displayResult.items.map((prod) => (
              <ProductCard key={prod.id} product={prod} onNavigate={onNavigate} />
            ))}
          </div>

          {displayResult.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <span className="font-mono-tabular text-xs text-slate-600">
                Page {page} of {displayResult.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= displayResult.totalPages}
                onClick={() => setPage((p) => Math.min(displayResult.totalPages, p + 1))}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
};
