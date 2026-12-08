import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Database,
  DollarSign,
  Eye,
  EyeOff,
  FolderTree,
  Image,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  MailCheck,
  Palette,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Tag,
  UploadCloud,
  Users,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { mapFirebaseAdminAuthError, type AdminAuthUiError } from '../../lib/adminAuth';
import { formatPKR, getStockStatus, LOGO_ASSET_URL } from '../../lib/catalogRules';
import type { Order, OrderStatus, PaymentStatus } from '../../lib/types';
import {
  AdminAiImageManagerModule,
  AdminBrandsModule,
  AdminCategoriesManagementModule,
  AdminCategorySettingsModule,
  AdminInventoryModule,
  AdminModelsModule,
  AdminPricingModule,
  AdminProductsModule,
} from './AdminCatalogModules';

type AdminTab =
  | 'overview'
  | 'products'
  | 'brands'
  | 'models'
  | 'categories'
  | 'category-settings'
  | 'inventory'
  | 'pricing'
  | 'orders'
  | 'payments'
  | 'customers'
  | 'ai-images'
  | 'reports'
  | 'appearance'
  | 'general-settings'
  | 'security'
  | 'backup';

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'products', label: 'Products', icon: Box },
  { id: 'brands', label: 'Brands', icon: Tag },
  { id: 'models', label: 'Models', icon: Smartphone },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'category-settings', label: 'Category Settings', icon: Sliders },
  { id: 'inventory', label: 'Inventory', icon: UploadCloud },
  { id: 'pricing', label: 'Pricing', icon: DollarSign },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'ai-images', label: 'AI Image Manager', icon: Image },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'appearance', label: 'Website Appearance', icon: Palette },
  { id: 'general-settings', label: 'General Settings', icon: Settings },
  { id: 'security', label: 'Security', icon: Lock },
  { id: 'backup', label: 'Backup & Restore', icon: Database },
];

export const AdminDashboard: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const {
    user,
    authReady,
    isAdmin,
    adminCheckLoading,
    adminEnvConfigured,
    adminSessionError,
    signInAdminWithEmailPassword,
    sendOwnerVerificationEmail,
    refreshAdminSession,
    logout,
    products,
    brands,
    models,
    categories,
    settings,
    banners,
    firestoreSeeded,
    seedInitialCatalogToFirestore,
    saveSettings,
    saveBanner,
    activityLogs,
    loadAdminAuditData,
  } = useStore();

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<AdminAuthUiError | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [seeding, setSeeding] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [gatewayInfo, setGatewayInfo] = useState<{ anyOnlineConfigured: boolean; provider: string | null }>({
    anyOnlineConfigured: false,
    provider: null,
  });
  const [draftSettings, setDraftSettings] = useState(settings);
  const [restoreJson, setRestoreJson] = useState('');
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    void loadAdminAuditData();
    user.getIdToken().then((token) => {
      fetch('/api/admin/orders', { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.orders) setAdminOrders(d.orders);
        })
        .catch(() => undefined);
    });
    fetch('/api/payments/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setGatewayInfo(d);
      })
      .catch(() => undefined);
  }, [isAdmin, loadAdminAuditData, user]);

  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const trimmedEmail = emailInput.trim();
    if (!trimmedEmail || !passwordInput) {
      setAuthError({
        message: 'Enter both your authorized owner email and password.',
        showSetupGuide: false,
      });
      return;
    }

    if (!adminEnvConfigured) {
      setShowSetupGuide(true);
      setAuthError({
        message:
          'ADMIN_OWNER_EMAIL is not configured in server environment variables. Configure it in Secrets before signing in.',
        showSetupGuide: true,
      });
      return;
    }

    setAuthSubmitting(true);
    try {
      const granted = await signInAdminWithEmailPassword(trimmedEmail, passwordInput);
      setPasswordInput('');
      if (!granted) {
        setAuthError({
          message:
            'Credentials authenticated with Firebase, but this account is not authorized as the Mobile Zone owner.',
          showSetupGuide: true,
        });
      }
    } catch (err) {
      const mapped = mapFirebaseAdminAuthError(err, adminEnvConfigured);
      setAuthError(mapped);
      if (mapped.showSetupGuide) {
        setShowSetupGuide(true);
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSendVerification = async () => {
    setVerificationBusy(true);
    setVerificationMsg(null);
    try {
      await sendOwnerVerificationEmail();
      setVerificationMsg(
        'Verification email sent. Open your inbox, click the Firebase verification link, then click "I\'ve Verified — Check Session".',
      );
    } catch (err) {
      setVerificationMsg(
        err instanceof Error ? err.message : 'Unable to send verification email right now. Wait a moment and retry.',
      );
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerificationBusy(true);
    setVerificationMsg(null);
    try {
      const ok = await refreshAdminSession();
      if (!ok) {
        setVerificationMsg('Email is still marked as unverified. Click the link in your inbox, then try again.');
      }
    } catch (err) {
      setVerificationMsg(err instanceof Error ? err.message : 'Could not refresh session.');
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleSecureLogout = async () => {
    setAuthError(null);
    setVerificationMsg(null);
    setPasswordInput('');
    await logout();
  };

  // --- STRICT OWNER AUTHORIZATION GATE ---
  if (!authReady || adminCheckLoading) {
    return (
      <main className="min-h-screen bg-[#071629] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3 max-w-sm w-full">
          <RefreshCw className="w-6 h-6 text-[#008ea6] animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#071629]">Verifying owner authorization with server...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    const setupExpanded = !adminEnvConfigured || showSetupGuide || Boolean(authError?.showSetupGuide);
    return (
      <main className="min-h-screen bg-[#071629] flex items-center justify-center px-4 py-10">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-2xl p-7 sm:p-8 space-y-6">
          <div className="text-center space-y-3">
            <img
              src={LOGO_ASSET_URL}
              alt="MOBILE ZONE approved logo"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-full mx-auto bg-[#071629] border border-slate-200"
            />
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#008ea6]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Owner Console · Email/Password Auth</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#071629]">Owner Admin Sign In</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Restricted strictly to the store owner configured in <code className="font-mono-tabular">ADMIN_OWNER_EMAIL</code> and verified on the backend.
            </p>
          </div>

          {!adminEnvConfigured && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Owner Environment Variable Required</div>
                <p className="mt-0.5 text-amber-900">
                  <code className="font-mono-tabular font-semibold">ADMIN_OWNER_EMAIL</code> is not set in server environment variables yet. Admin login will fail closed until configured.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2.5"
            >
              <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError.message}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleOwnerLogin(e)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold text-[#071629] mb-1.5">
                Authorized Owner Email
              </label>
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="owner@gmail.com"
                className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-sm text-[#071629] bg-white focus:outline-none focus:ring-2 focus:ring-[#00C9E8] focus:border-[#008ea6]"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-[#071629] mb-1.5">
                Owner Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter your Firebase Auth password"
                  className="w-full h-11 pl-3.5 pr-10 rounded-lg border border-slate-300 text-sm text-[#071629] bg-white focus:outline-none focus:ring-2 focus:ring-[#00C9E8] focus:border-[#008ea6]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-[#071629]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full h-11 rounded-lg bg-[#071629] text-white text-sm font-semibold hover:bg-[#0e294a] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4 text-[#00C9E8]" />
              <span>{authSubmitting ? 'Verifying with Server...' : 'Sign In to Owner Console'}</span>
            </button>
          </form>

          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowSetupGuide((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-semibold text-[#071629] hover:text-[#008ea6]"
            >
              <span>Owner Account Setup Instructions</span>
              {setupExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {setupExpanded && (
              <ol className="text-xs text-slate-600 space-y-2 bg-[#F4F6F9] border border-slate-200 rounded-lg p-3.5 list-decimal list-inside leading-relaxed">
                <li>
                  Open <strong>Firebase Console &rarr; Authentication &rarr; Sign-in method</strong> and enable <strong>Email/Password</strong>.
                </li>
                <li>
                  Open <strong>Firebase Console &rarr; Authentication &rarr; Users &rarr; Add User</strong> and add your authorized Gmail with your chosen password.
                </li>
                <li>
                  Set <code className="font-mono-tabular font-semibold">ADMIN_OWNER_EMAIL</code> in your secure server environment / Secrets (never store any password in <code className="font-mono-tabular">.env</code> or frontend code).
                </li>
              </ol>
            )}
          </div>

          <div className="text-center pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-xs font-medium text-slate-500 hover:text-[#071629]"
            >
              &larr; Return to Customer Storefront
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!isAdmin && adminSessionError?.reason === 'email_unverified') {
    return (
      <main className="min-h-screen bg-[#071629] flex items-center justify-center px-4 py-10">
        <div className="max-w-md w-full bg-white border border-amber-300 rounded-2xl p-8 text-center space-y-4">
          <MailCheck className="w-11 h-11 text-amber-600 mx-auto" />
          <h1 className="font-display text-xl font-bold text-[#071629]">Verify Owner Email Address</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Authenticated as <strong>{user.email}</strong>, which matches <code className="font-mono-tabular">ADMIN_OWNER_EMAIL</code>,
            but Firebase reports <code className="font-mono-tabular">email_verified = false</code> (common right after creating a user manually in Firebase Console &rarr; Users &rarr; Add User).
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Backend security rules require a verified email before granting admin dashboard and database access.
          </p>
          {verificationMsg && (
            <div className="p-3 rounded-lg bg-[#F4F6F9] border border-slate-200 text-xs text-[#071629]">
              {verificationMsg}
            </div>
          )}
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              disabled={verificationBusy}
              onClick={() => void handleSendVerification()}
              className="w-full py-2.5 px-4 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] disabled:opacity-50"
            >
              {verificationBusy ? 'Processing...' : 'Send Verification Email'}
            </button>
            <button
              type="button"
              disabled={verificationBusy}
              onClick={() => void handleRefreshVerification()}
              className="w-full py-2.5 px-4 rounded-lg bg-[#00C9E8] text-[#071629] text-xs font-bold hover:bg-[#00b4d1] disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>I&apos;ve Verified &mdash; Check Session</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSecureLogout()}
              className="w-full py-2 px-4 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    const isEnvMissing = adminSessionError?.reason === 'env_missing' || !adminEnvConfigured;
    return (
      <main className="min-h-screen bg-[#071629] flex items-center justify-center px-4 py-10">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl p-8 text-center space-y-4">
          <Lock className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="font-display text-xl font-bold text-[#071629]">
            {isEnvMissing ? 'Owner Configuration Required' : 'Access Restricted'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isEnvMissing ? (
              <>
                Signed in as <strong>{user.email}</strong>, but <code className="font-mono-tabular">ADMIN_OWNER_EMAIL</code> is not configured in server environment variables.
              </>
            ) : (
              <>
                Signed in as <strong>{user.email}</strong>. This account has normal customer access only and cannot open the Mobile Zone owner dashboard or admin APIs.
              </>
            )}
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => void handleSecureLogout()}
              className="w-full py-2.5 px-5 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out &amp; Use Owner Credentials</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="w-full py-2.5 px-5 rounded-lg border border-slate-300 text-xs font-semibold text-[#071629] hover:bg-slate-50"
            >
              Return to Customer Storefront
            </button>
          </div>
        </div>
      </main>
    );
  }

  const handleSeedFirestore = async () => {
    setSeeding(true);
    setSeedMsg(null);
    try {
      await seedInitialCatalogToFirestore();
      setSeedMsg('Successfully synced all 84 Ringers and taxonomy to Cloud Firestore.');
    } catch (err) {
      setSeedMsg(err instanceof Error ? err.message : 'Seed failed.');
    } finally {
      setSeeding(false);
    }
  };

  const handleOrderStatusUpdate = async (orderId: string, orderStatus: OrderStatus, paymentStatus: PaymentStatus) => {
    const token = await user.getIdToken();
    const resp = await fetch(`/api/admin/orders/${orderId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orderStatus, paymentStatus }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setAdminOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
    }
  };

  const flaggedCount = products.filter((p) => p.needsReview).length;
  const unpricedCount = products.filter((p) => p.price === null || p.priceStatus === 'needs_setup').length;
  const activeCount = products.filter((p) => p.isActive !== false).length;
  const lowStockCount = products.filter(
    (p) => getStockStatus(p.stock, p.lowStockThreshold, p.trackStock !== false) === 'low_stock',
  ).length;

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col lg:flex-row">
      {/* Deep Navy Sidebar */}
      <aside className="w-full lg:w-64 bg-[#071629] text-slate-300 shrink-0 flex flex-col border-r border-white/10">
        <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={LOGO_ASSET_URL}
              alt="MOBILE ZONE approved logo"
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full bg-[#071629] border border-white/20"
            />
            <div>
              <div className="font-display font-bold text-sm text-white">MOBILE ZONE</div>
              <div className="text-[11px] text-[#D6AD55]">Owner Console</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-[11px] text-[#00C9E8] hover:underline"
          >
            Storefront
          </button>
        </div>

        <nav aria-label="Admin sections" className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#00C9E8] text-[#071629] font-bold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-white/10 flex lg:flex-col items-center lg:items-stretch justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">Verified Owner</div>
            <div className="text-xs font-medium text-white truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => void handleSecureLogout()}
            className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-red-500/20 text-xs font-semibold text-white border border-white/10 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-[#00C9E8]" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Silver White Workspace */}
      <main className="flex-1 p-6 lg:p-8 overflow-y-auto space-y-8">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-[#071629]">Business Overview</h1>
                <p className="text-xs text-slate-600">Signed in as backend-verified owner: {user.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedFirestore()}
                  className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] disabled:opacity-50"
                >
                  {seeding
                    ? 'Syncing to Cloud Firestore...'
                    : firestoreSeeded
                    ? 'Re-Sync 84 Ringers to Firestore'
                    : 'Sync Initial 84 Ringers to Cloud Firestore'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSecureLogout()}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-[#071629] text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            {seedMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {seedMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">Total Products</div>
                <div className="font-mono-tabular text-2xl font-bold text-[#071629] mt-1">{products.length}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
                  {activeCount} active · {products.length - activeCount} hidden
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">Pending Price Setup</div>
                <div className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">{unpricedCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">PDF Entries Flagged</div>
                <div className="font-mono-tabular text-2xl font-bold text-[#071629] mt-1">{flaggedCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">Pickup Orders</div>
                <div className="font-mono-tabular text-2xl font-bold text-[#008ea6] mt-1">{adminOrders.length}</div>
              </div>
            </div>

            {/* Brand Stock Distribution Bar Chart */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#071629]">Catalog Breakdown by Brand</h2>
              <div className="space-y-2.5">
                {brands.map((b) => {
                  const count = products.filter((p) => p.brandId === b.id).length;
                  if (count === 0) return null;
                  const pct = Math.round((count / Math.max(1, products.length)) * 100);
                  return (
                    <div key={b.id} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#071629]">{b.name}</span>
                        <span className="font-mono-tabular text-slate-600">{count} items ({pct}%)</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F4F6F9] overflow-hidden">
                        <div className="h-full bg-[#071629]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'products' && <AdminProductsModule />}
        {activeTab === 'brands' && <AdminBrandsModule />}
        {activeTab === 'models' && <AdminModelsModule />}
        {activeTab === 'categories' && <AdminCategoriesManagementModule />}
        {activeTab === 'category-settings' && <AdminCategorySettingsModule />}
        {activeTab === 'inventory' && <AdminInventoryModule />}
        {activeTab === 'pricing' && <AdminPricingModule />}
        {activeTab === 'ai-images' && <AdminAiImageManagerModule />}

        {activeTab === 'orders' && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#071629]">Pickup Orders Management</h2>
            {adminOrders.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No pickup orders recorded yet.
              </div>
            ) : (
              <div className="space-y-3">
                {adminOrders.map((o) => (
                  <div key={o.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-mono-tabular font-bold text-sm text-[#071629]">{o.orderNumber}</div>
                      <div className="text-slate-600">{o.customerName} · {o.customerPhone} · {formatPKR(o.totalPkr)}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={o.orderStatus}
                        onChange={(e) => void handleOrderStatusUpdate(o.id, e.target.value as OrderStatus, o.paymentStatus)}
                        className="h-8 px-2 rounded border border-slate-300 bg-white"
                      >
                        {['Pending', 'Confirmed', 'Processing', 'Ready for Pickup', 'Collected', 'Cancelled'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <select
                        value={o.paymentStatus}
                        onChange={(e) => void handleOrderStatusUpdate(o.id, o.orderStatus, e.target.value as PaymentStatus)}
                        className="h-8 px-2 rounded border border-slate-300 bg-white"
                      >
                        {['pending', 'awaiting_verification', 'paid', 'failed', 'refunded'].map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#071629]">Payments &amp; Pakistani Gateways</h2>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#071629]">Cash at Shop / Cash on Collection</span>
                <span className="text-emerald-700 font-semibold text-xs">Active</span>
              </div>
              <div className="border-t border-slate-100 pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#071629]">Online Payment Gateways (Safepay / JazzCash / EasyPaisa)</span>
                  <span className={`text-xs font-semibold ${gatewayInfo.anyOnlineConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {gatewayInfo.anyOnlineConfigured ? `Connected (${gatewayInfo.provider})` : 'Credentials Required'}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Configure merchant credentials in server secrets (.env: SAFEPAY_API_KEY, JAZZCASH_MERCHANT_ID, or EASYPAISA_STORE_ID) to enable live online payment verification.
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'customers' && (
          <div className="space-y-4">
            <h2 className="font-display text-2xl font-bold text-[#071629]">Customers</h2>
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
              Customer profiles and PII are isolated under <code className="font-mono-tabular">/users/{'{uid}'}/private/info</code>. Order customer records appear as pickup orders are placed.
            </div>
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#071629]">Inventory &amp; Quality Reports</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">Low Stock (&le; 2 units)</div>
                <div className="font-mono-tabular text-2xl font-bold text-red-700 mt-1">{lowStockCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">Unpriced Items</div>
                <div className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">{unpricedCount}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs text-slate-500">Total Models Indexed</div>
                <div className="font-mono-tabular text-2xl font-bold text-[#071629] mt-1">{models.length}</div>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="font-semibold text-sm text-[#071629] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>PDF Source Entries Flagged for Owner Review ({flaggedCount})</span>
              </h3>
              <ul className="divide-y divide-slate-100 text-xs">
                {products.filter((p) => p.needsReview).map((p) => (
                  <li key={p.id} className="py-2">
                    <span className="font-mono-tabular font-semibold">{p.sku}</span> · {p.originalDescription} —{' '}
                    <span className="text-slate-600">{p.reviewReason}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'appearance' && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#071629]">Website Appearance</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettings(draftSettings);
              }}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm"
            >
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Hero Headline</label>
                <input
                  value={draftSettings.heroHeadline}
                  onChange={(e) => setDraftSettings({ ...draftSettings, heroHeadline: e.target.value })}
                  className="w-full h-10 px-3 rounded border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Hero Subheadline</label>
                <textarea
                  rows={2}
                  value={draftSettings.heroSubheadline}
                  onChange={(e) => setDraftSettings({ ...draftSettings, heroSubheadline: e.target.value })}
                  className="w-full p-3 rounded border border-slate-300"
                />
              </div>
              <div className="flex flex-wrap gap-6 text-xs">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draftSettings.showRecommended}
                    onChange={(e) => setDraftSettings({ ...draftSettings, showRecommended: e.target.checked })}
                  />
                  <span>Show Recommended Section</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={draftSettings.showRecentlyAdded}
                    onChange={(e) => setDraftSettings({ ...draftSettings, showRecentlyAdded: e.target.checked })}
                  />
                  <span>Show Recently Added</span>
                </label>
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-xs font-semibold">
                Save Appearance Settings
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="font-semibold text-sm text-[#071629]">Homepage Banners</h3>
              {banners.map((bn) => (
                <div key={bn.id} className="flex items-center justify-between gap-4 text-xs border-t pt-3">
                  <span>{bn.title}</span>
                  <button
                    type="button"
                    onClick={() => void saveBanner({ ...bn, isActive: !bn.isActive })}
                    className="px-3 py-1 rounded border"
                  >
                    {bn.isActive ? 'Active' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'general-settings' && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#071629]">General Shop &amp; WhatsApp Settings</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveSettings(draftSettings);
              }}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">WhatsApp Number (with country code, e.g. 923001234567)</label>
                  <input
                    value={draftSettings.whatsappNumber}
                    onChange={(e) => setDraftSettings({ ...draftSettings, whatsappNumber: e.target.value })}
                    placeholder="Not configured yet"
                    className="w-full h-10 px-3 rounded border border-slate-300 font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Contact Phone Number</label>
                  <input
                    value={draftSettings.contactPhone}
                    onChange={(e) => setDraftSettings({ ...draftSettings, contactPhone: e.target.value })}
                    className="w-full h-10 px-3 rounded border border-slate-300 font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Shop Address</label>
                <input
                  value={draftSettings.address}
                  onChange={(e) => setDraftSettings({ ...draftSettings, address: e.target.value })}
                  className="w-full h-10 px-3 rounded border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Opening Hours</label>
                <input
                  value={draftSettings.openingHours}
                  onChange={(e) => setDraftSettings({ ...draftSettings, openingHours: e.target.value })}
                  className="w-full h-10 px-3 rounded border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Support / Pickup Message</label>
                <textarea
                  rows={2}
                  value={draftSettings.supportMessage}
                  onChange={(e) => setDraftSettings({ ...draftSettings, supportMessage: e.target.value })}
                  className="w-full p-3 rounded border border-slate-300"
                />
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-xs font-semibold">
                Save General Settings
              </button>
            </form>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-bold text-[#071629]">Security &amp; Activity Logs</h2>
              <button
                type="button"
                onClick={() => void handleSecureLogout()}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#071629] hover:bg-slate-50 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out Owner Session</span>
              </button>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2 text-xs">
              <div><strong>Authorized Owner Email:</strong> {user.email} (verified server-side against <code className="font-mono-tabular">ADMIN_OWNER_EMAIL</code>)</div>
              <div><strong>Authentication Method:</strong> Firebase Authentication Email/Password + Verified ID Token</div>
              <div><strong>Ringer Minimum Floor:</strong> PKR 250 enforced in Firestore rules &amp; Express API</div>
              <div><strong>Customer Data Isolation:</strong> PII stored in <code className="font-mono-tabular">/users/{'{uid}'}/private/info</code></div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="font-semibold text-sm text-[#071629] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#008ea6]" />
                <span>Recent Owner Activity Logs</span>
              </h3>
              {activityLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No activity entries logged yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {activityLogs.map((l) => (
                    <li key={l.id} className="py-2 flex justify-between gap-4">
                      <span><strong>{l.action}</strong> · {l.target} — {l.details}</span>
                      <span className="text-slate-500">{l.actorEmail}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {activeTab === 'backup' && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-bold text-[#071629]">Backup &amp; Restore</h2>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <button
                type="button"
                onClick={() => {
                  const payload = JSON.stringify({ products, brands, models, categories, settings }, null, 2);
                  const blob = new Blob([payload], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `mobile-zone-backup-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-xs font-semibold"
              >
                Download Full JSON Backup
              </button>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-semibold text-[#071629]">Validate Backup JSON Payload</label>
                <textarea
                  rows={5}
                  value={restoreJson}
                  onChange={(e) => setRestoreJson(e.target.value)}
                  placeholder="Paste JSON backup here to validate before restore..."
                  className="w-full p-3 rounded border border-slate-300 font-mono-tabular text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const parsed = JSON.parse(restoreJson);
                      setRestoreMsg(
                        `Valid backup payload: ${parsed.products?.length || 0} products, ${parsed.brands?.length || 0} brands.`,
                      );
                    } catch {
                      setRestoreMsg('Invalid JSON backup file.');
                    }
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Validate Backup
                </button>
                {restoreMsg && <p className="text-xs text-[#071629]">{restoreMsg}</p>}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
