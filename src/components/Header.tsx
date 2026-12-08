import React, { useEffect, useRef, useState } from 'react';
import {
  Heart,
  MapPin,
  Menu,
  Search,
  ShoppingCart,
  User as UserIcon,
  X,
  ArrowLeftRight,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatPKR, LOGO_ASSET_URL } from '../lib/catalogRules';
import { t } from '../lib/i18n';

interface SuggestionItem {
  id: string;
  sku: string;
  title: string;
  brandName: string;
  categoryName: string;
  price: number | null;
  discountPrice?: number | null;
  stock: number;
}

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ currentPath, onNavigate }) => {
  const {
    user,
    isAdmin,
    language,
    setLanguage,
    settings,
    cart,
    wishlistIds,
    compareIds,
  } = useStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch(`/api/catalog/suggest?q=${encodeURIComponent(trimmed)}`);
        if (resp.ok) {
          const data = await resp.json();
          setSuggestions(data.suggestions || []);
        }
      } catch {
        // ignore network glitch during typing
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    const trimmed = searchQuery.trim();
    onNavigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/shop');
  };

  const navLinks = [
    { label: t(language, 'home'), path: '/' },
    { label: t(language, 'brands'), path: '/brands' },
    { label: t(language, 'categories'), path: '/categories' },
    { label: t(language, 'latestModels'), path: '/latest-models' },
    { label: t(language, 'popularModels'), path: '/popular-models' },
    { label: t(language, 'shopAll'), path: '/shop' },
  ];

  return (
    <div className="no-print sticky top-0 z-40 shadow-sm">
      {/* A. Top Information Strip */}
      <div className="bg-[#071629] text-slate-200 text-xs border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <span className="flex items-center gap-1.5 truncate">
              <MapPin className="w-3.5 h-3.5 text-[#00C9E8] shrink-0" />
              <span className="truncate">{settings.address}</span>
            </span>
            <span className="hidden lg:inline text-[#D6AD55] whitespace-nowrap shrink-0">
              In-Shop Counter Pickup Only
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/track-order')}
              className="hidden sm:inline text-slate-300 hover:text-[#00C9E8] transition-colors whitespace-nowrap"
            >
              {t(language, 'trackOrder')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="hidden md:inline text-slate-300 hover:text-[#00C9E8] transition-colors whitespace-nowrap"
            >
              {settings.whatsappNumber ? `WhatsApp: ${settings.whatsappNumber}` : t(language, 'contactUs')}
            </button>
            <div className="flex items-center bg-white/10 rounded p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  language === 'en' ? 'bg-[#00C9E8] text-[#071629]' : 'text-slate-200 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ur')}
                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                  language === 'ur' ? 'bg-[#00C9E8] text-[#071629]' : 'text-slate-200 hover:text-white'
                }`}
              >
                اردو
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* B. Main Navigation Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-6">
          {/* Brand Logo (Strict Original Logo Rule) */}
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-2 focus-visible:outline-[#00C9E8] rounded-lg"
          >
            <img
              src={LOGO_ASSET_URL}
              alt="MOBILE ZONE approved logo"
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded-full object-contain bg-[#071629] border border-slate-200 shrink-0"
            />
            <span className="font-display font-bold text-lg tracking-tight text-[#071629] whitespace-nowrap">
              MOBILE ZONE
            </span>
          </button>

          {/* Desktop Navigation Links */}
          <nav aria-label="Primary" className="hidden xl:flex items-center gap-5">
            {navLinks.map((link) => {
              const active = currentPath === link.path;
              return (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => onNavigate(link.path)}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                    active
                      ? 'text-[#071629] border-[#00C9E8]'
                      : 'text-slate-600 border-transparent hover:text-[#071629]'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          {/* Search Input with Live Suggestions */}
          <div ref={searchBoxRef} className="relative flex-1 max-w-md hidden md:block">
            <form onSubmit={handleSearchSubmit} className="relative">
              <label htmlFor="header-search-input" className="sr-only">
                Search spare parts
              </label>
              <input
                id="header-search-input"
                type="search"
                value={searchQuery}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                placeholder={t(language, 'searchPlaceholderCompact')}
                className="w-full h-10 pl-3.5 pr-10 rounded-lg border border-slate-300 bg-[#F4F6F9] text-sm text-[#071629] placeholder:text-slate-400 focus:outline-none focus:border-[#00C9E8] focus:bg-white transition-colors"
              />
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-1.5 top-1.5 w-7 h-7 rounded-md bg-[#071629] text-white flex items-center justify-center hover:bg-[#0e294a] transition-colors"
              >
                <Search className="w-3.5 h-3.5 text-[#00C9E8]" />
              </button>
            </form>

            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-11 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                <div className="px-3 py-2 text-[11px] font-medium text-slate-500 border-b border-slate-100">
                  Matching Spare Parts
                </div>
                <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {suggestions.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setShowSuggestions(false);
                          onNavigate(`/product/${item.id}`);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[#F4F6F9] flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#071629] truncate">{item.title}</div>
                          <div className="text-xs text-slate-500">
                            {item.brandName} · {item.categoryName} · <span className="font-mono-tabular">{item.sku}</span>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-xs font-semibold text-[#071629] shrink-0">
                          {formatPKR(item.discountPrice ?? item.price, language)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {compareIds.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('/compare')}
                aria-label={`Compare ${compareIds.length} parts`}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#071629] hover:bg-slate-50 whitespace-nowrap"
              >
                <ArrowLeftRight className="w-4 h-4 text-[#00C9E8]" />
                <span className="font-mono-tabular">{compareIds.length}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('/wishlist')}
              aria-label={`Wishlist (${wishlistIds.length})`}
              className="relative p-2 rounded-lg border border-slate-200 text-[#071629] hover:bg-slate-50 transition-colors"
            >
              <Heart className="w-4 h-4" />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D6AD55] text-[#071629] text-[10px] font-mono-tabular font-bold flex items-center justify-center">
                  {wishlistIds.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/cart')}
              aria-label={`Shopping Cart (${cartCount})`}
              className="relative flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4 text-[#00C9E8]" />
              <span className="hidden sm:inline">{t(language, 'cart')}</span>
              <span className="font-mono-tabular bg-[#00C9E8] text-[#071629] px-1.5 py-0.5 rounded text-[11px] font-bold">
                {cartCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate(user ? '/account' : '/login')}
              aria-label={user ? 'Customer Account' : 'Sign In'}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#071629] hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <UserIcon className="w-4 h-4" />
              <span>{user ? (user.displayName?.split(' ')[0] || t(language, 'account')) : t(language, 'account')}</span>
            </button>

            {/* Admin button shown ONLY to verified Owner Gmail */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D6AD55] text-[#071629] text-xs font-bold hover:bg-[#c59d47] transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle mobile navigation"
              className="xl:hidden p-2 rounded-lg border border-slate-200 text-[#071629]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer & Search */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <form onSubmit={handleSearchSubmit} className="relative md:hidden">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(language, 'searchPlaceholder')}
                className="w-full h-10 pl-3.5 pr-10 rounded-lg border border-slate-300 bg-[#F4F6F9] text-sm"
              />
              <button
                type="submit"
                aria-label="Search"
                className="absolute right-1.5 top-1.5 w-7 h-7 rounded-md bg-[#071629] text-white flex items-center justify-center"
              >
                <Search className="w-3.5 h-3.5 text-[#00C9E8]" />
              </button>
            </form>

            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((link) => (
                <button
                  key={link.path}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate(link.path);
                  }}
                  className="px-3 py-2.5 rounded-lg text-left text-sm font-medium text-[#071629] bg-[#F4F6F9] hover:bg-slate-200/70"
                >
                  {link.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate(user ? '/account' : '/login');
                }}
                className="px-3 py-2.5 rounded-lg text-left text-sm font-medium text-[#071629] bg-[#F4F6F9]"
              >
                {user ? t(language, 'account') : 'Customer Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('/track-order');
                }}
                className="px-3 py-2.5 rounded-lg text-left text-sm font-medium text-[#071629] bg-[#F4F6F9]"
              >
                {t(language, 'trackOrder')}
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onNavigate('/admin');
                  }}
                  className="col-span-2 px-3 py-2.5 rounded-lg text-left text-sm font-bold text-[#071629] bg-[#D6AD55]"
                >
                  Owner Admin Console
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    </div>
  );
};
