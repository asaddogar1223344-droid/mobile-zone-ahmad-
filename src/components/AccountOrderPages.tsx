import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { LogOut, MapPin, MessageCircle, Package, Printer, Search, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { db } from '../lib/firebase';
import { buildWhatsAppInquiryUrl, formatPKR, LOGO_ASSET_URL, SHOP_LOCATION } from '../lib/catalogRules';
import type { Order } from '../lib/types';

interface NavProps {
  onNavigate: (path: string) => void;
}

export const AuthPage: React.FC<{ mode: 'login' | 'register'; onNavigate: (path: string) => void }> = ({
  mode,
  onNavigate,
}) => {
  const { user, isAdmin, signInWithGoogle } = useStore();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      onNavigate('/account');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <main className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#071629]">Signed In as {user.displayName}</h1>
          <p className="text-xs text-slate-600">{user.email}</p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/account')}
              className="w-full py-2.5 rounded-lg bg-[#071629] text-white text-sm font-semibold"
            >
              Go to My Account
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="w-full py-2.5 rounded-lg bg-[#D6AD55] text-[#071629] text-sm font-bold"
              >
                Open Owner Admin Dashboard
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6 text-center">
        <img
          src={LOGO_ASSET_URL}
          alt="MOBILE ZONE approved logo"
          referrerPolicy="no-referrer"
          className="h-16 w-16 rounded-full mx-auto bg-[#071629] border border-slate-200"
        />
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071629]">
            {mode === 'register' ? 'Create Customer Account' : 'Customer Sign In'}
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Sign in securely with Google to manage your saved wishlist, contact details, and pickup order history.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="w-full py-3 px-4 rounded-lg bg-[#071629] text-white text-sm font-semibold hover:bg-[#0e294a] transition-colors disabled:opacity-50"
        >
          {busy ? 'Connecting Google Account...' : 'Continue with Google'}
        </button>

        <p className="text-xs text-slate-500">
          {mode === 'register' ? (
            <>
              Already registered?{' '}
              <button type="button" onClick={() => onNavigate('/login')} className="text-[#008ea6] font-semibold">
                Sign In
              </button>
            </>
          ) : (
            <>
              New to Mobile Zone?{' '}
              <button type="button" onClick={() => onNavigate('/register')} className="text-[#008ea6] font-semibold">
                Create Account
              </button>
            </>
          )}
        </p>
      </div>
    </main>
  );
};

export const AccountPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { user, isAdmin, logout, customerOrders, wishlistIds } = useStore();
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Phoolnagar');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'users', user.uid, 'private', 'info'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPhone(String(d.phone || ''));
          setCity(String(d.city || 'Phoolnagar'));
        }
      })
      .catch(() => undefined);
  }, [user]);

  if (!user) {
    return <AuthPage mode="login" onNavigate={onNavigate} />;
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await setDoc(
      doc(db, 'users', user.uid, 'private', 'info'),
      {
        uid: user.uid,
        email: user.email || '',
        phone: phone.trim().slice(0, 30),
        city: city.trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    setSavedMsg('Profile saved securely.');
    window.setTimeout(() => setSavedMsg(null), 2500);
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#071629]">{user.displayName}</h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="px-4 py-2 rounded-lg bg-[#D6AD55] text-[#071629] text-xs font-bold flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Owner Dashboard</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-[#071629] flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <form onSubmit={handleSaveProfile} className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#071629]">Pickup Contact Preferences</h2>
          <div>
            <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1">
              Phone Number
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="03XX-XXXXXXX"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono-tabular"
            />
          </div>
          <div>
            <label htmlFor="prof-city" className="block text-xs font-medium text-slate-700 mb-1">
              City / Town
            </label>
            <input
              id="prof-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          {savedMsg && <p className="text-xs text-emerald-700 font-medium">{savedMsg}</p>}
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-xs font-semibold"
          >
            Save Profile
          </button>
        </form>

        <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#071629]">Account Summary</h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Orders</span>
              <span className="font-mono-tabular font-semibold">{customerOrders.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Wishlist Items</span>
              <span className="font-mono-tabular font-semibold">{wishlistIds.length}</span>
            </div>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/orders')}
              className="w-full py-2 rounded-lg bg-[#F4F6F9] text-[#071629] text-xs font-semibold hover:bg-slate-200/70"
            >
              View My Orders
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/wishlist')}
              className="w-full py-2 rounded-lg bg-[#F4F6F9] text-[#071629] text-xs font-semibold hover:bg-slate-200/70"
            >
              View Wishlist
            </button>
          </div>
        </div>
      </div>
    </main>
  );
};

export const OrdersPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { customerOrders } = useStore();

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#071629]">My Pickup Orders</h1>
          <p className="text-sm text-slate-600 mt-1">View order status and printable invoices.</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/track-order')}
          className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-[#071629]"
        >
          Track by Order Number
        </button>
      </div>

      {customerOrders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-semibold text-lg text-[#071629]">No pickup orders yet</h2>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold"
          >
            Browse Spare Parts
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {customerOrders.map((order) => (
            <button
              key={order.id}
              type="button"
              onClick={() => onNavigate(`/orders/${order.id}`)}
              className="w-full text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#00C9E8] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="font-mono-tabular font-bold text-[#071629]">{order.orderNumber}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {order.customerName} · {new Date(order.createdAt).toLocaleDateString()} · {order.items.length} item(s)
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-xs font-semibold px-2.5 py-1 rounded bg-[#F4F6F9] text-[#071629]">
                  {order.orderStatus}
                </span>
                <span className="font-mono-tabular font-bold text-sm text-[#071629]">
                  {formatPKR(order.totalPkr)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
};

export const OrderDetailPage: React.FC<{ orderId: string; onNavigate: (path: string) => void }> = ({
  orderId,
  onNavigate,
}) => {
  const { customerOrders } = useStore();
  const order = customerOrders.find((o) => o.id === orderId || o.orderNumber === orderId);

  if (!order) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#071629]">Order Not Found</h1>
        <button
          type="button"
          onClick={() => onNavigate('/track-order')}
          className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold"
        >
          Track Order
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="no-print flex items-center justify-between">
        <button type="button" onClick={() => onNavigate('/orders')} className="text-xs font-medium text-slate-600 hover:text-[#071629]">
          &larr; Back to Orders
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold flex items-center gap-2"
        >
          <Printer className="w-4 h-4 text-[#00C9E8]" />
          <span>Print Pickup Invoice</span>
        </button>
      </div>

      {/* Printable Invoice */}
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex items-start justify-between border-b border-slate-200 pb-6">
          <div className="flex items-center gap-3">
            <img
              src={LOGO_ASSET_URL}
              alt="MOBILE ZONE approved logo"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full bg-[#071629]"
            />
            <div>
              <div className="font-display font-bold text-lg text-[#071629]">MOBILE ZONE</div>
              <div className="text-xs text-slate-500">Ahmad Mobile Repairing Center, Phoolnagar</div>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono-tabular font-bold text-lg text-[#071629]">{order.orderNumber}</div>
            <div className="text-xs text-slate-500">{new Date(order.createdAt).toLocaleString()}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="text-slate-500">Customer</div>
            <div className="font-semibold text-[#071629] text-sm">{order.customerName}</div>
            <div className="font-mono-tabular text-slate-600">{order.customerPhone}</div>
          </div>
          <div>
            <div className="text-slate-500">Order &amp; Payment Status</div>
            <div className="font-semibold text-[#071629] text-sm">{order.orderStatus}</div>
            <div className="text-slate-600">
              {order.paymentMethod === 'cash_at_shop' ? 'Cash at Shop' : 'Online Payment'} · {order.paymentStatus}
            </div>
          </div>
        </div>

        <table className="w-full text-sm text-left border-t border-slate-200">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="py-3">Part / SKU</th>
              <th className="py-3 text-right">Qty</th>
              <th className="py-3 text-right">Unit (PKR)</th>
              <th className="py-3 text-right">Total (PKR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {order.items.map((item) => (
              <tr key={item.productId}>
                <td className="py-3">
                  <div className="font-medium text-[#071629]">{item.title}</div>
                  <div className="font-mono-tabular text-xs text-slate-500">{item.sku}</div>
                </td>
                <td className="py-3 text-right font-mono-tabular">{item.quantity}</td>
                <td className="py-3 text-right font-mono-tabular">{formatPKR(item.unitPricePkr)}</td>
                <td className="py-3 text-right font-mono-tabular font-semibold">{formatPKR(item.lineTotalPkr)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-between items-center pt-4 border-t border-slate-200">
          <div className="text-xs text-slate-500">Pickup: {order.pickupLocation}</div>
          <div className="font-mono-tabular text-lg font-bold text-[#071629]">
            Total: {formatPKR(order.totalPkr)}
          </div>
        </div>
      </div>
    </main>
  );
};

export const TrackOrderPage: React.FC = () => {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [tracked, setTracked] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTracked(null);
    const resp = await fetch(
      `/api/orders/track?ref=${encodeURIComponent(orderNumber)}&orderNumber=${encodeURIComponent(orderNumber)}&phone=${encodeURIComponent(phone)}`,
    );
    const data = await resp.json();
    if (!resp.ok) {
      setError(data.error || 'Order not found.');
      return;
    }
    setTracked(data.order);
  };

  return (
    <main className="max-w-xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071629]">Track Pickup Order</h1>
        <p className="text-sm text-slate-600 mt-1">
          Enter your Tracking Reference (MZT-...) with last 4 phone digits, or Order Number with full phone number.
        </p>
      </div>

      <form onSubmit={handleTrack} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <label htmlFor="trk-num" className="block text-xs font-medium text-slate-700 mb-1">
            Tracking Reference or Order Number
          </label>
          <input
            id="trk-num"
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="MZT-XXXXXXXXXXXX or MZ-2026-XXXXXX"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono-tabular"
          />
        </div>
        <div>
          <label htmlFor="trk-phone" className="block text-xs font-medium text-slate-700 mb-1">
            Contact Phone Number
          </label>
          <input
            id="trk-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="03XXXXXXXXX (or last 4 digits with MZT- ref)"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono-tabular"
          />
        </div>
        {error && <p className="text-xs text-red-700">{error}</p>}
        <button
          type="submit"
          className="w-full py-2.5 rounded-lg bg-[#071629] text-white text-sm font-semibold flex items-center justify-center gap-2"
        >
          <Search className="w-4 h-4 text-[#00C9E8]" />
          <span>Check Order Status</span>
        </button>
      </form>

      {tracked && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono-tabular font-bold text-[#071629]">{tracked.orderNumber}</span>
            <span className="px-2.5 py-1 rounded bg-[#00C9E8]/15 text-[#071629] text-xs font-bold">
              {tracked.orderStatus}
            </span>
          </div>
          <div className="text-xs text-slate-600">
            Payment: {tracked.paymentStatus} · Total: <span className="font-mono-tabular font-semibold">{formatPKR(tracked.totalPkr)}</span>
          </div>
          <div className="text-xs text-slate-500">Pickup: {tracked.pickupLocation}</div>
        </div>
      )}
    </main>
  );
};

export const InfoPage: React.FC<{ page: 'about' | 'contact' | 'privacy' | 'terms' }> = ({ page }) => {
  const { settings } = useStore();
  const waUrl = buildWhatsAppInquiryUrl(
    settings.whatsappNumber,
    'Assalam-o-Alaikum Mobile Zone, I have a question regarding spare parts.',
  );

  if (page === 'contact') {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#071629]">Contact Mobile Zone</h1>
          <p className="text-sm text-slate-600 mt-1">Visit our physical parts counter or reach us directly.</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <MapPin className="w-5 h-5 text-[#008ea6] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#071629]">Shop &amp; Pickup Address</div>
              <div className="text-sm text-slate-600">{settings.address || SHOP_LOCATION}</div>
            </div>
          </div>
          <div className="text-sm text-slate-700">
            <strong>Opening Hours:</strong> {settings.openingHours}
          </div>
          <div className="text-sm text-slate-700">
            <strong>Contact Phone:</strong> {settings.contactPhone || 'Configured by shop owner in Admin Settings'}
          </div>
          <div className="text-sm text-slate-700">
            <strong>Support Note:</strong> {settings.supportMessage}
          </div>
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#071629] text-white text-sm font-semibold"
            >
              <MessageCircle className="w-4 h-4 text-[#00C9E8]" />
              <span>Chat on WhatsApp</span>
            </a>
          )}
        </div>
      </main>
    );
  }

  if (page === 'about') {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-5">
        <h1 className="font-display text-3xl font-bold text-[#071629]">About MOBILE ZONE</h1>
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 text-sm text-slate-700 leading-relaxed">
          <p>
            <strong>MOBILE ZONE</strong> is the dedicated mobile spare parts and accessories division operating at{' '}
            <strong>Ahmad Mobile Repairing Center</strong>, Opposite Govt Degree College, Multan Road, Phoolnagar, Pakistan.
          </p>
          <p>
            We supply technicians, repair shops, and device owners with model-verified acoustic Ringers, LCD/OLED displays, batteries, charging strips, flex cables, and board-level components.
          </p>
          <p>
            Every online order is verified for compatibility and reserved exclusively for physical in-shop counter pickup so customers can inspect parts first-hand.
          </p>
        </div>
      </main>
    );
  }

  if (page === 'privacy') {
    return (
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-5">
        <h1 className="font-display text-3xl font-bold text-[#071629]">Privacy Policy</h1>
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3 text-sm text-slate-700 leading-relaxed">
          <p>Mobile Zone collects only the customer name, phone number, and optional email required to prepare and verify shop-pickup orders.</p>
          <p>Customer profiles and order records are isolated per user account and are never shared with third parties except when initiating a requested online payment gateway session.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-5">
      <h1 className="font-display text-3xl font-bold text-[#071629]">Terms &amp; Conditions</h1>
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3 text-sm text-slate-700 leading-relaxed">
        <p><strong>1. Shop Pickup Only:</strong> Mobile Zone does not offer home delivery. All orders must be collected from {SHOP_LOCATION}.</p>
        <p><strong>2. Pricing &amp; Currency:</strong> All prices are listed and settled in Pakistani Rupees (PKR). Items marked &ldquo;Price Pending Setup&rdquo; cannot be ordered online until priced by the shop owner.</p>
        <p><strong>3. Part Inspection:</strong> Technicians and customers are encouraged to verify flex layout and model compatibility at the counter before installation.</p>
      </div>
    </main>
  );
};
