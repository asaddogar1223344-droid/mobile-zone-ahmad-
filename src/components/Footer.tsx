import React from 'react';
import { Clock, MapPin, MessageCircle, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { buildWhatsAppInquiryUrl, LOGO_ASSET_URL } from '../lib/catalogRules';
import { t } from '../lib/i18n';

interface FooterProps {
  onNavigate: (path: string) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { settings, language } = useStore();
  const waUrl = buildWhatsAppInquiryUrl(
    settings.whatsappNumber,
    'Assalam-o-Alaikum Mobile Zone, I have an inquiry regarding mobile spare parts.',
  );

  return (
    <footer className="no-print bg-[#071629] text-slate-300 border-t border-white/10 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {/* Brand Identity */}
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <img
              src={LOGO_ASSET_URL}
              alt="MOBILE ZONE approved logo"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full object-contain bg-[#071629] border border-white/15 shrink-0"
            />
            <div>
              <div className="font-display font-bold text-lg text-white tracking-tight">MOBILE ZONE</div>
              <div className="text-xs text-[#00C9E8]">Mobile Spare Parts &amp; Accessories</div>
            </div>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            Dedicated supplier of tested mobile Ringers, displays, batteries, and board-level repair parts at Ahmad Mobile Repairing Center, Phoolnagar.
          </p>
        </div>

        {/* Shop Location & Hours */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Physical Pickup Counter</h3>
          <p className="text-sm text-slate-400 flex items-start gap-2">
            <MapPin className="w-4 h-4 text-[#00C9E8] shrink-0 mt-0.5" />
            <span>{settings.address}</span>
          </p>
          <p className="text-sm text-slate-400 flex items-start gap-2">
            <Clock className="w-4 h-4 text-[#D6AD55] shrink-0 mt-0.5" />
            <span>{settings.openingHours}</span>
          </p>
          {settings.contactPhone && (
            <p className="text-sm text-slate-400 flex items-center gap-2">
              <Phone className="w-4 h-4 text-[#00C9E8] shrink-0" />
              <span className="font-mono-tabular">{settings.contactPhone}</span>
            </p>
          )}
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#00C9E8] text-[#071629] text-xs font-bold hover:bg-[#3ad8f2] transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp Counter Support</span>
            </a>
          )}
        </div>

        {/* Catalog Navigation */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Catalog</h3>
          <ul className="space-y-2 text-sm">
            <li>
              <button type="button" onClick={() => onNavigate('/brands')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'browseByBrand')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/categories')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'browseByPart')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/latest-models')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'latestModels')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/popular-models')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'popularModels')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/shop')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'shopAll')}
              </button>
            </li>
          </ul>
        </div>

        {/* Customer & Policies */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-white">Customer &amp; Policies</h3>
          <ul className="space-y-2 text-sm">
            <li>
              <button type="button" onClick={() => onNavigate('/track-order')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'trackOrder')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/orders')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'myOrders')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/about')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'aboutUs')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/contact')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'contactUs')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/privacy')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'privacyPolicy')}
              </button>
            </li>
            <li>
              <button type="button" onClick={() => onNavigate('/terms')} className="hover:text-[#00C9E8] transition-colors">
                {t(language, 'terms')}
              </button>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
          <span>&copy; {new Date().getFullYear()} MOBILE ZONE · Ahmad Mobile Repairing Center, Phoolnagar.</span>
          <span>Shop Pickup Only · Currency: PKR</span>
        </div>
      </div>
    </footer>
  );
};
