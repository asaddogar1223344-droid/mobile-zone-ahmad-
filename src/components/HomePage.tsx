import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  MessageCircle,
  PackageCheck,
  Shield,
  Wrench,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildWhatsAppInquiryUrl, GENERATED_ASSETS, slugify } from '../lib/catalogRules';
import { t } from '../lib/i18n';
import { ProductCard } from './ProductCard';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const { language, brands, categories, models, publicProducts: products, banners, settings } = useStore();

  const visibleBrands = brands.filter((b) => b.isVisible).slice(0, 10);
  const visibleHomepageCats = categories
    .filter((c) => c.isVisible && c.showOnHomepage)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .slice(0, 8);

  const latestModels = models.filter((m) => m.isVisible && m.isLatest).slice(0, 6);
  const popularModels = models.filter((m) => m.isVisible && m.isPopular && !m.isLatest).slice(0, 6);

  const bestSellers = [...products]
    .sort((a, b) => b.salesCount - a.salesCount || (a.serialNo ?? 999) - (b.serialNo ?? 999))
    .slice(0, 4);

  const recentlyAdded = [...products]
    .sort((a, b) => (b.serialNo ?? 0) - (a.serialNo ?? 0))
    .slice(0, 4);

  const recommendedParts = products.filter((p) => p.isFeatured).slice(0, 4);

  const activeBanner = banners.find((b) => b.isActive);

  const waUrl = buildWhatsAppInquiryUrl(
    settings.whatsappNumber,
    'Assalam-o-Alaikum Mobile Zone, I would like to confirm spare part availability for shop pickup.',
  );

  const productCountForBrand = (brandId: string) =>
    products.filter((p) => p.brandId === brandId).length;

  const productCountForCategory = (catId: string) =>
    products.filter((p) => p.categoryId === catId).length;

  return (
    <main className="space-y-14 pb-8">
      {/* C. Hero Section (Deep Navy focal frame + studio spare-parts visual) */}
      <section className="bg-[#071629] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="text-xs font-medium tracking-wider uppercase text-[#00C9E8]">
              {settings.shopName} · Phoolnagar
            </div>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.15] tracking-tight text-white">
              {language === 'ur' ? t('ur', 'heroTitle') : (settings.heroHeadline || t('en', 'heroTitle'))}
            </h1>
            <p className="text-slate-300 text-base leading-relaxed max-w-xl">
              {language === 'ur' ? t('ur', 'heroSubtitle') : (settings.heroSubheadline || t('en', 'heroSubtitle'))}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/brands')}
                className="px-6 py-3 rounded-lg bg-[#00C9E8] text-[#071629] font-semibold text-sm hover:bg-[#3ad8f2] transition-colors flex items-center gap-2 whitespace-nowrap"
              >
                <span>{t(language, 'browseByBrand')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/categories')}
                className="px-6 py-3 rounded-lg border border-white/25 text-white font-semibold text-sm hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                {t(language, 'browseByPart')}
              </button>
            </div>

            <div className="pt-4 border-t border-white/10 grid grid-cols-3 gap-4 text-xs">
              <div>
                <div className="font-mono-tabular text-lg font-bold text-[#D6AD55]">{products.length}</div>
                <div className="text-slate-400">{t(language, 'stockedRingers')}</div>
              </div>
              <div>
                <div className="font-mono-tabular text-lg font-bold text-white">{visibleBrands.length}+</div>
                <div className="text-slate-400">{t(language, 'mobileBrands')}</div>
              </div>
              <div>
                <div className="font-mono-tabular text-lg font-bold text-[#00C9E8]">{t(language, 'counterLabel')}</div>
                <div className="text-slate-400">{t(language, 'phoolnagarPickup')}</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] lg:min-h-[380px] rounded-xl overflow-hidden border border-white/15 bg-[#0b213d]">
              <img
                src={GENERATED_ASSETS.heroSpareParts}
                alt="Precision internal smartphone spare parts including acoustic ringers, flex cables, and charging sub-boards"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#071629]/85 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-slate-200">
                <span>Internal Acoustic Modules · Displays · Charging Strips</span>
                <span className="font-mono-tabular text-[#D6AD55]">PKR</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* D. Shop by Brand */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#071629]">{t(language, 'browseByBrand')}</h2>
            <p className="text-sm text-slate-600 mt-1">
              Select a mobile brand to inspect compatible models and stocked spare parts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/brands')}
            className="text-sm font-semibold text-[#071629] hover:text-[#008ea6] flex items-center gap-1 whitespace-nowrap"
          >
            <span>{t(language, 'allBrands')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {visibleBrands.map((brand) => {
            const count = productCountForBrand(brand.id);
            const modelCount = models.filter((m) => m.brandId === brand.id).length;
            return (
              <button
                key={brand.id}
                type="button"
                onClick={() => onNavigate(`/brand/${brand.id}`)}
                className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:border-[#00C9E8] hover:-translate-y-0.5 transition-all group"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-display font-bold text-base text-[#071629] group-hover:text-[#008ea6]">
                    {brand.name}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#00C9E8]" />
                </div>
                <div className="text-xs text-slate-500 font-mono-tabular">
                  {modelCount} {modelCount === 1 ? 'model' : 'models'} · {count} {count === 1 ? 'part' : 'parts'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* E. Shop by Category */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#071629]">{t(language, 'browseByPart')}</h2>
            <p className="text-sm text-slate-600 mt-1">
              Start directly from the component category you need to repair or replace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/categories')}
            className="text-sm font-semibold text-[#071629] hover:text-[#008ea6] flex items-center gap-1 whitespace-nowrap"
          >
            <span>{t(language, 'allCategories')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {visibleHomepageCats.map((cat) => {
            const count = productCountForCategory(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigate(`/shop?category=${cat.id}`)}
                className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#00C9E8] hover:-translate-y-0.5 transition-all group flex flex-col"
              >
                {cat.imageUrl ? (
                  <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                ) : (
                  <div className="aspect-[4/3] w-full bg-[#F4F6F9] flex items-center justify-center border-b border-slate-100">
                    <Wrench className="w-8 h-8 text-[#071629]/40" />
                  </div>
                )}
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-base text-[#071629]">{cat.name}</h3>
                      <span className="font-mono-tabular text-xs text-slate-500">{count}</span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">{cat.description}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* F & G. Latest Models and Popular Models (Separate Sections) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Latest Models */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#071629]">{t(language, 'latestModels')}</h2>
              <p className="text-xs text-slate-500 mt-0.5">Recently added device models curated by Mobile Zone</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/latest-models')}
              className="text-xs font-semibold text-[#008ea6] hover:underline whitespace-nowrap"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {latestModels.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onNavigate(`/model/${m.slug}`)}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-[#F4F6F9] px-2 -mx-2 rounded-lg transition-colors"
              >
                <div>
                  <div className="text-sm font-semibold text-[#071629]">{m.name}</div>
                  <div className="text-xs text-slate-500">{m.brandName} · Latest Release</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            ))}
          </div>
        </div>

        {/* Popular Models */}
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#071629]">{t(language, 'popularModels')}</h2>
              <p className="text-xs text-slate-500 mt-0.5">High-demand repair models in Phoolnagar</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/popular-models')}
              className="text-xs font-semibold text-[#008ea6] hover:underline whitespace-nowrap"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {popularModels.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onNavigate(`/model/${m.slug}`)}
                className="w-full py-3 flex items-center justify-between text-left hover:bg-[#F4F6F9] px-2 -mx-2 rounded-lg transition-colors"
              >
                <div>
                  <div className="text-sm font-semibold text-[#071629]">{m.name}</div>
                  <div className="text-xs text-slate-500">{m.brandName} · Popular Repair</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* H, I, J. Best Sellers / Recently Added / Recommended Spare Parts */}
      {settings.showRecommended && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#071629]">{t(language, 'recommendedParts')}</h2>
              <p className="text-sm text-slate-600 mt-1">
                Verified Ringer modules from our Phoolnagar counter stock.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="text-sm font-semibold text-[#071629] hover:text-[#008ea6] flex items-center gap-1 whitespace-nowrap"
            >
              <span>{t(language, 'browseAllItems')} ({products.length})</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {recommendedParts.map((prod) => (
              <ProductCard key={prod.id} product={prod} onNavigate={onNavigate} />
            ))}
          </div>
        </section>
      )}

      {settings.showRecentlyAdded && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#071629]">{t(language, 'recentlyAddedTitle')}</h2>
              <p className="text-sm text-slate-600 mt-1">
                Latest catalog entries and fast-moving acoustic buzzer parts.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {(bestSellers.some((p) => p.salesCount > 0) ? bestSellers : recentlyAdded).map((prod) => (
              <ProductCard key={prod.id} product={prod} onNavigate={onNavigate} />
            ))}
          </div>
        </section>
      )}

      {/* K & L. Business Trust, Pickup Counter & WhatsApp Contact Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 min-h-[240px]">
            <img
              src={activeBanner?.imageUrl || GENERATED_ASSETS.workshopBanner}
              alt="Ahmad Mobile Repairing Center and Spare Parts Counter in Phoolnagar"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#008ea6]">
              Direct Counter Verification &amp; Pickup
            </div>
            <h2 className="font-display text-2xl font-bold text-[#071629]">
              {activeBanner?.title || 'Ahmad Mobile Repairing Center — Phoolnagar'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {settings.pickupNotice}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-700 pt-1">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#008ea6] shrink-0 mt-0.5" />
                <span>Exact model code verification at pickup</span>
              </div>
              <div className="flex items-start gap-2">
                <PackageCheck className="w-4 h-4 text-[#D6AD55] shrink-0 mt-0.5" />
                <span>Cash at Shop or verified online payment</span>
              </div>
              <div className="flex items-start gap-2">
                <Shield className="w-4 h-4 text-[#071629] shrink-0 mt-0.5" />
                <span>Authentic PDF-indexed stock records</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/contact')}
                className="px-4 py-2.5 rounded-lg bg-[#071629] text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#0e294a] transition-colors"
              >
                <MapPin className="w-4 h-4 text-[#00C9E8]" />
                <span>Visit Shop Location</span>
              </button>
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-[#071629] text-xs font-semibold flex items-center gap-2 hover:bg-slate-50 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <span>Message on WhatsApp</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onNavigate(`/model/${slugify('VIVO Y-200')}`)}
                className="px-4 py-2.5 rounded-lg text-xs font-semibold text-[#008ea6] hover:underline"
              >
                Sample: Vivo Y-200 Parts
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
