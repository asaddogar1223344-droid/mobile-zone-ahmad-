import React, { useEffect } from 'react';
import { StoreProvider } from './context/StoreContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useRouter } from './lib/router';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import {
  BrandDetailsPage,
  BrandsDirectoryPage,
  CategoriesDirectoryPage,
  ModelDetailsPage,
  ModelsShowcasePage,
  ShopAllAndSearchPage,
} from './components/CatalogPages';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CartPage, CheckoutPage, ComparePage, WishlistPage } from './components/CartCheckoutPages';
import {
  AccountPage,
  AuthPage,
  InfoPage,
  OrderDetailPage,
  OrdersPage,
  TrackOrderPage,
} from './components/AccountOrderPages';
import { AdminDashboard } from './components/admin/AdminDashboard';

function RouterShell() {
  const { pathname, searchParams, navigate } = useRouter();

  useEffect(() => {
    const titleMap: Array<[RegExp, string]> = [
      [/^\/$/, 'MOBILE ZONE — Mobile Spare Parts & Accessories | Phoolnagar'],
      [/^\/brands$/, 'Shop by Brand — MOBILE ZONE'],
      [/^\/categories$/, 'Shop by Spare Part Category — MOBILE ZONE'],
      [/^\/latest-models$/, 'Latest Mobile Models — MOBILE ZONE'],
      [/^\/popular-models$/, 'Popular Mobile Models — MOBILE ZONE'],
      [/^\/shop$/, 'All Spare Parts — MOBILE ZONE'],
      [/^\/search$/, 'Search Spare Parts — MOBILE ZONE'],
      [/^\/cart$/, 'Shopping Cart — MOBILE ZONE'],
      [/^\/checkout$/, 'Shop Pickup Checkout — MOBILE ZONE'],
      [/^\/wishlist$/, 'Wishlist — MOBILE ZONE'],
      [/^\/track-order$/, 'Track Pickup Order — MOBILE ZONE'],
      [/^\/admin/, 'Owner Admin Console — MOBILE ZONE'],
    ];
    const matched = titleMap.find(([re]) => re.test(pathname));
    document.title = matched ? matched[1] : 'MOBILE ZONE — Spare Parts & Accessories';
  }, [pathname]);

  // Private Admin Route (independent shell without storefront header/footer)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <AdminDashboard onNavigate={navigate} />;
  }

  const renderPage = () => {
    if (pathname === '/') return <HomePage onNavigate={navigate} />;
    if (pathname === '/shop') {
      return (
        <ShopAllAndSearchPage
          initialQuery={searchParams.get('q') || ''}
          initialBrand={searchParams.get('brand') || ''}
          initialCategory={searchParams.get('category') || ''}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/search') {
      return (
        <ShopAllAndSearchPage
          initialQuery={searchParams.get('q') || ''}
          initialBrand={searchParams.get('brand') || ''}
          initialCategory={searchParams.get('category') || ''}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/brands') return <BrandsDirectoryPage onNavigate={navigate} />;
    if (pathname === '/categories') return <CategoriesDirectoryPage onNavigate={navigate} />;
    if (pathname === '/latest-models') return <ModelsShowcasePage mode="latest" onNavigate={navigate} />;
    if (pathname === '/popular-models') return <ModelsShowcasePage mode="popular" onNavigate={navigate} />;

    if (pathname.startsWith('/brand/')) {
      const brandId = decodeURIComponent(pathname.slice('/brand/'.length));
      return <BrandDetailsPage brandId={brandId} onNavigate={navigate} />;
    }
    if (pathname.startsWith('/model/')) {
      const modelSlug = decodeURIComponent(pathname.slice('/model/'.length));
      return <ModelDetailsPage modelSlug={modelSlug} onNavigate={navigate} />;
    }
    if (pathname.startsWith('/product/')) {
      const productId = decodeURIComponent(pathname.slice('/product/'.length));
      return <ProductDetailPage productId={productId} onNavigate={navigate} />;
    }

    if (pathname === '/wishlist') return <WishlistPage onNavigate={navigate} />;
    if (pathname === '/compare') return <ComparePage onNavigate={navigate} />;
    if (pathname === '/cart') return <CartPage onNavigate={navigate} />;
    if (pathname === '/checkout') return <CheckoutPage onNavigate={navigate} />;

    if (pathname === '/register') return <AuthPage mode="register" onNavigate={navigate} />;
    if (pathname === '/login') return <AuthPage mode="login" onNavigate={navigate} />;
    if (pathname === '/account') return <AccountPage onNavigate={navigate} />;
    if (pathname === '/orders') return <OrdersPage onNavigate={navigate} />;
    if (pathname.startsWith('/orders/')) {
      const orderId = decodeURIComponent(pathname.slice('/orders/'.length));
      return <OrderDetailPage orderId={orderId} onNavigate={navigate} />;
    }
    if (pathname === '/track-order') return <TrackOrderPage />;

    if (pathname === '/about') return <InfoPage page="about" />;
    if (pathname === '/contact') return <InfoPage page="contact" />;
    if (pathname === '/privacy') return <InfoPage page="privacy" />;
    if (pathname === '/terms') return <InfoPage page="terms" />;

    // Professional 404 Page
    return (
      <main className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-[#071629]">Page Not Found</h1>
        <p className="text-sm text-slate-600">
          The page you requested could not be found in Mobile Zone.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-sm font-semibold"
        >
          Back to Mobile Zone Home
        </button>
      </main>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] text-[#071629]">
      <Header currentPath={pathname} onNavigate={navigate} />
      <div className="flex-1">{renderPage()}</div>
      <Footer onNavigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <RouterShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
