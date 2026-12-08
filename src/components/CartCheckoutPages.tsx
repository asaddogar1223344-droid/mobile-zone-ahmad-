import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Heart,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useStore } from '../context/StoreContext';
import { db } from '../lib/firebase';
import { formatPKR, getEffectivePrice, SHOP_LOCATION } from '../lib/catalogRules';
import type { Order, PaymentMethod } from '../lib/types';
import { ProductCard } from './ProductCard';

interface NavProps {
  onNavigate: (path: string) => void;
}

export const WishlistPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { wishlistIds, publicProducts: products } = useStore();
  const savedProducts = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#071629]">Saved Wishlist</h1>
          <p className="text-sm text-slate-600 mt-1 font-mono-tabular">{savedProducts.length} saved part(s)</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-[#071629]"
        >
          Continue Browsing
        </button>
      </div>

      {savedProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <Heart className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-semibold text-lg text-[#071629]">Your wishlist is empty</h2>
          <p className="text-sm text-slate-600">Save spare parts while browsing brands or models to compare or order later.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {savedProducts.map((p) => (
            <ProductCard key={p.id} product={p} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </main>
  );
};

export const ComparePage: React.FC<NavProps> = ({ onNavigate }) => {
  const { compareIds, publicProducts: products, toggleCompare } = useStore();
  const items = compareIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#071629]">Compare Spare Parts</h1>
          <p className="text-sm text-slate-600 mt-1">Side-by-side comparison of specifications, pricing, and compatibility.</p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <ArrowLeftRight className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="font-semibold text-lg text-[#071629]">No items selected for comparison</h2>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold"
          >
            Browse Parts
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F4F6F9] border-b border-slate-200">
              <tr>
                <th className="p-4 font-semibold text-slate-600 w-44">Specification</th>
                {items.map((p) => (
                  <th key={p.id} className="p-4 font-bold text-[#071629] min-w-[200px]">
                    <div className="flex items-start justify-between gap-2">
                      <span>{p.title}</span>
                      <button
                        type="button"
                        onClick={() => toggleCompare(p.id)}
                        className="text-xs text-slate-400 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-4 text-slate-500">SKU</td>
                {items.map((p) => <td key={p.id} className="p-4 font-mono-tabular">{p.sku}</td>)}
              </tr>
              <tr>
                <td className="p-4 text-slate-500">Brand</td>
                {items.map((p) => <td key={p.id} className="p-4">{p.brandName}</td>)}
              </tr>
              <tr>
                <td className="p-4 text-slate-500">Category</td>
                {items.map((p) => <td key={p.id} className="p-4">{p.categoryName}</td>)}
              </tr>
              <tr>
                <td className="p-4 text-slate-500">Quality</td>
                {items.map((p) => <td key={p.id} className="p-4">{p.quality}</td>)}
              </tr>
              <tr>
                <td className="p-4 text-slate-500">Price (PKR)</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 font-mono-tabular font-semibold">
                    {formatPKR(getEffectivePrice(p))}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 text-slate-500">Stock</td>
                {items.map((p) => (
                  <td key={p.id} className="p-4 font-mono-tabular">
                    {p.trackStock === false ? 'Managed by shop' : `${p.stock} units`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-4 text-slate-500">Compatible Models</td>
                {items.map((p) => <td key={p.id} className="p-4 text-xs">{p.compatibleModels.join(', ')}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
};

export const CartPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { cart, publicProducts: products, updateCartQuantity, removeFromCart, clearCart } = useStore();

  const detailed = cart
    .map((ci) => ({
      cartItem: ci,
      product: products.find((p) => p.id === ci.productId),
    }))
    .filter((entry): entry is { cartItem: typeof entry.cartItem; product: NonNullable<typeof entry.product> } =>
      Boolean(entry.product),
    );

  const subtotal = detailed.reduce(
    (sum, { cartItem, product }) => sum + (getEffectivePrice(product) || 0) * cartItem.quantity,
    0,
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold text-[#071629]">Shopping Cart</h1>
        {detailed.length > 0 && (
          <button type="button" onClick={clearCart} className="text-xs font-medium text-red-600 hover:underline">
            Clear Cart
          </button>
        )}
      </div>

      {detailed.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-slate-400 mx-auto" />
          <h2 className="font-semibold text-lg text-[#071629]">Your shopping cart is empty</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Browse Mobile Zone brands, models, or spare parts to add priced, in-stock components for Phoolnagar shop pickup.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-sm font-semibold"
          >
            Browse Spare Parts
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {detailed.map(({ cartItem, product }) => (
              <div key={product.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/product/${product.id}`)}
                    className="font-semibold text-base text-[#071629] hover:text-[#008ea6] text-left"
                  >
                    {product.title}
                  </button>
                  <div className="text-xs text-slate-500 font-mono-tabular">
                    {product.brandName} · SKU: {product.sku} · Unit: {formatPKR(getEffectivePrice(product))}
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="flex items-center border border-slate-300 rounded-lg bg-[#F4F6F9]">
                    <button
                      type="button"
                      aria-label={`Decrease quantity for ${product.title}`}
                      onClick={() => updateCartQuantity(product.id, cartItem.quantity - 1)}
                      className="p-2 hover:bg-slate-200/70 rounded-l-lg"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-9 text-center font-mono-tabular text-sm font-semibold">
                      {cartItem.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Increase quantity for ${product.title}`}
                      onClick={() => updateCartQuantity(product.id, cartItem.quantity + 1)}
                      className="p-2 hover:bg-slate-200/70 rounded-r-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="w-28 text-right font-mono-tabular font-semibold text-sm text-[#071629]">
                    {formatPKR((getEffectivePrice(product) || 0) * cartItem.quantity)}
                  </div>

                  <button
                    type="button"
                    aria-label={`Remove ${product.title}`}
                    onClick={() => removeFromCart(product.id)}
                    className="p-2 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-lg font-bold text-[#071629]">Pickup Order Summary</h2>
            <div className="space-y-2 text-sm border-b border-slate-100 pb-4">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono-tabular font-semibold">{formatPKR(subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Fulfillment</span>
                <span className="font-medium text-[#008ea6]">Shop Pickup (Free)</span>
              </div>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="font-semibold text-[#071629]">Total Payable</span>
              <span className="font-mono-tabular text-xl font-bold text-[#071629]">{formatPKR(subtotal)}</span>
            </div>
            <p className="text-xs text-slate-500">
              No home delivery. Collect from {SHOP_LOCATION}.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/checkout')}
              className="w-full py-3 rounded-lg bg-[#00C9E8] text-[#071629] text-sm font-bold hover:bg-[#3ad8f2] transition-colors"
            >
              Proceed to Shop Pickup Checkout
            </button>
          </div>
        </div>
      )}
    </main>
  );
};

export const CheckoutPage: React.FC<NavProps> = ({ onNavigate }) => {
  const { user, cart, publicProducts: products, settings, clearCart, registerLocalOrder, refreshCatalog } = useStore();
  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash_at_shop');
  const [gatewayStatus, setGatewayStatus] = useState<{
    anyOnlineConfigured: boolean;
    provider: string | null;
  }>({ anyOnlineConfigured: false, provider: null });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  useEffect(() => {
    fetch('/api/payments/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setGatewayStatus(d);
      })
      .catch(() => undefined);
  }, []);

  const detailed = cart
    .map((ci) => ({
      cartItem: ci,
      product: products.find((p) => p.id === ci.productId),
    }))
    .filter((entry): entry is { cartItem: typeof entry.cartItem; product: NonNullable<typeof entry.product> } =>
      Boolean(entry.product),
    );

  const subtotal = detailed.reduce(
    (sum, { cartItem, product }) => sum + (getEffectivePrice(product) || 0) * cartItem.quantity,
    0,
  );

  if (confirmedOrder) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="flex items-center gap-3 text-emerald-700">
            <CheckCircle2 className="w-8 h-8 shrink-0" />
            <div>
              <h1 className="font-display text-2xl font-bold text-[#071629]">
                Pickup Order Confirmed — {confirmedOrder.orderNumber}
              </h1>
              <p className="text-sm text-slate-600">
                Status: {confirmedOrder.orderStatus} · Payment: {confirmedOrder.paymentStatus}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#F4F6F9] border border-slate-200 text-sm space-y-1.5">
            <div className="font-semibold text-[#071629]">Pickup Location (No Home Delivery)</div>
            <div className="text-slate-700">{confirmedOrder.pickupLocation}</div>
            {confirmedOrder.trackingRef && (
              <div className="pt-1 text-xs text-slate-600">
                Secure Tracking Reference:{' '}
                <span className="font-mono-tabular font-bold text-[#071629] select-all">
                  {confirmedOrder.trackingRef}
                </span>{' '}
                (Save this code to track pickup status cleanly on the Track Order page.)
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate(`/orders/${confirmedOrder.id}`)}
              className="px-5 py-2.5 rounded-lg bg-[#071629] text-white text-sm font-semibold"
            >
              View &amp; Print Pickup Invoice
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/shop')}
              className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-[#071629]"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </main>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (user) {
        const token = await user.getIdToken();
        headers.Authorization = `Bearer ${token}`;
      }

      const resp = await fetch('/api/orders/place', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          notes,
          paymentMethod,
          items: cart,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Could not place pickup order.');
        return;
      }

      const createdOrder = data.order as Order;
      if (user && !data.persistedToFirestore) {
        try {
          await setDoc(doc(db, 'orders', createdOrder.id), {
            id: createdOrder.id,
            orderNumber: createdOrder.orderNumber,
            userId: user.uid,
            customerName: createdOrder.customerName,
            customerPhone: createdOrder.customerPhone,
            customerEmail: createdOrder.customerEmail || '',
            notes: createdOrder.notes || '',
            subtotalPkr: createdOrder.subtotalPkr,
            totalPkr: createdOrder.totalPkr,
            paymentMethod: createdOrder.paymentMethod,
            paymentStatus: createdOrder.paymentStatus,
            orderStatus: createdOrder.orderStatus,
            pickupLocation: createdOrder.pickupLocation,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          for (const line of createdOrder.items) {
            await setDoc(doc(db, 'orders', createdOrder.id, 'items', line.productId), {
              productId: line.productId,
              sku: line.sku,
              title: line.title,
              quantity: line.quantity,
              unitPricePkr: line.unitPricePkr,
              lineTotalPkr: line.lineTotalPkr,
            });
          }
        } catch (fsErr) {
          console.warn('Firestore order sync note:', fsErr);
        }
      }

      registerLocalOrder(createdOrder);
      clearCart();
      setConfirmedOrder(createdOrder);
      void refreshCatalog();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error placing order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#071629]">Shop Pickup Checkout</h1>
        <p className="text-sm text-slate-600 mt-1">
          All Mobile Zone orders are reserved for collection at our physical counter in Phoolnagar.
        </p>
      </div>

      <div className="p-4 rounded-xl bg-[#071629] text-white flex items-start gap-3">
        <MapPin className="w-5 h-5 text-[#00C9E8] shrink-0 mt-0.5" />
        <div className="text-sm">
          <div className="font-semibold text-[#D6AD55]">No Home Delivery — In-Shop Collection Only</div>
          <p className="text-slate-300 mt-0.5">{settings.address}</p>
        </div>
      </div>

      {detailed.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-600">Your cart is empty. Add priced spare parts before checking out.</p>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold"
          >
            Go to Catalog
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-lg font-bold text-[#071629]">Customer Details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="chk-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  id="chk-name"
                  type="text"
                  required
                  minLength={2}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-phone" className="block text-xs font-medium text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  id="chk-phone"
                  type="tel"
                  required
                  minLength={7}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="03XX-XXXXXXX"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label htmlFor="chk-email" className="block text-xs font-medium text-slate-700 mb-1">
                Email Address (Optional for order receipt)
              </label>
              <input
                id="chk-email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="chk-notes" className="block text-xs font-medium text-slate-700 mb-1">
                Pickup Notes / Model Verification Request
              </label>
              <textarea
                id="chk-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Example: Will collect around 4 PM; technician inspection requested."
                className="w-full p-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <h3 className="text-sm font-semibold text-[#071629]">Payment Method</h3>
              <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-[#F4F6F9]">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === 'cash_at_shop'}
                  onChange={() => setPaymentMethod('cash_at_shop')}
                  className="mt-1"
                />
                <div>
                  <div className="text-sm font-semibold text-[#071629]">Cash at Shop / Cash on Collection</div>
                  <div className="text-xs text-slate-500">Pay in PKR directly at Ahmad Mobile Repairing Center when collecting your parts.</div>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-[#F4F6F9]">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === 'online_gateway'}
                  onChange={() => setPaymentMethod('online_gateway')}
                  className="mt-1"
                />
                <div>
                  <div className="text-sm font-semibold text-[#071629]">
                    Online Payment (Safepay / JazzCash / EasyPaisa)
                  </div>
                  <div className="text-xs text-slate-500">
                    {gatewayStatus.anyOnlineConfigured
                      ? `Connected gateway: ${gatewayStatus.provider}`
                      : 'Requires merchant gateway credentials in server environment before online payment capture can proceed.'}
                  </div>
                </div>
              </label>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="font-display text-lg font-bold text-[#071629]">Order Review</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {detailed.map(({ cartItem, product }) => {
                const eff = getEffectivePrice(product) || 0;
                return (
                  <li key={product.id} className="py-3 flex justify-between gap-3">
                    <div>
                      <div className="font-medium text-[#071629]">{product.title}</div>
                      <div className="text-xs text-slate-500 font-mono-tabular">
                        Qty {cartItem.quantity} &times; {formatPKR(eff)}
                      </div>
                    </div>
                    <span className="font-mono-tabular font-semibold text-[#071629]">
                      {formatPKR(eff * cartItem.quantity)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
              <span className="font-semibold text-[#071629]">Verified Total</span>
              <span className="font-mono-tabular text-xl font-bold text-[#071629]">{formatPKR(subtotal)}</span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-lg bg-[#071629] text-white text-sm font-bold hover:bg-[#0e294a] disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Verifying & Placing Order...' : 'Confirm Shop Pickup Order'}
            </button>
          </div>
        </form>
      )}
    </main>
  );
};
