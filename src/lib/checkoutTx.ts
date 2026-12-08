import { calculateCheckoutTotals, SHOP_LOCATION } from './catalogRules';
import { generateUnpredictableTrackingRef, hashTrackingRef } from './trackingCrypto';
import type { CartItem, Order, OrderStatus, PaymentMethod, PaymentStatus, Product } from './types';

export interface PlaceOrderTxInput {
  orderId: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  cartItems: CartItem[];
  nowIso: string;
}

export interface OrderStockDelta {
  productId: string;
  sku: string;
  previousStock: number;
  newStock: number;
  delta: number;
  nextSalesCount: number;
  trackStock: boolean;
}

export interface PlaceOrderComputationResult {
  ok: true;
  order: Order;
  trackingRef: string;
  trackingCodeHash: string;
  stockDeltas: OrderStockDelta[];
}

export interface PlaceOrderComputationError {
  ok: false;
  status: number;
  error: string;
  errors?: string[];
}

/**
 * Pure server-authoritative order computation and atomic stock deduction calculator.
 * Re-reads canonical product prices & stock so concurrent transactions cannot oversell
 * or trust client-tampered prices/totals.
 */
export function computeOrderCreationAndStockDeltas(
  input: PlaceOrderTxInput,
  productsById: Map<string, Product>,
): PlaceOrderComputationResult | PlaceOrderComputationError {
  const cleanName = String(input.customerName || '').trim();
  const cleanPhone = String(input.customerPhone || '').trim();

  if (cleanName.length < 2) {
    return { ok: false, status: 400, error: 'Customer name is required (minimum 2 characters).' };
  }
  if (cleanPhone.replace(/[^0-9]/g, '').length < 7) {
    return { ok: false, status: 400, error: 'Valid contact phone number is required for shop pickup.' };
  }

  const check = calculateCheckoutTotals(input.cartItems, productsById);
  if (!check.valid) {
    return {
      ok: false,
      status: 400,
      error: check.errors[0] || 'Cart validation failed.',
      errors: check.errors,
    };
  }

  // Merge duplicate cart lines per productId before computing stock deductions
  const qtyByProductId = new Map<string, number>();
  for (const item of check.verifiedItems) {
    qtyByProductId.set(item.productId, (qtyByProductId.get(item.productId) || 0) + item.quantity);
  }

  const stockDeltas: OrderStockDelta[] = [];
  for (const [productId, totalQty] of qtyByProductId.entries()) {
    const product = productsById.get(productId);
    if (!product) {
      return { ok: false, status: 400, error: `Product "${productId}" was not found.` };
    }
    const trackStock = product.trackStock !== false;
    if (trackStock && totalQty > product.stock) {
      return {
        ok: false,
        status: 409,
        error: `Insufficient stock for "${product.title}". Only ${product.stock} unit(s) remaining.`,
      };
    }
    const previousStock = product.stock;
    const newStock = trackStock ? Math.max(0, previousStock - totalQty) : previousStock;
    stockDeltas.push({
      productId,
      sku: product.sku,
      previousStock,
      newStock,
      delta: newStock - previousStock,
      nextSalesCount: (product.salesCount || 0) + totalQty,
      trackStock,
    });
  }

  const trackingRef = generateUnpredictableTrackingRef();
  const trackingCodeHash = hashTrackingRef(trackingRef);

  const order: Order = {
    id: input.orderId,
    orderNumber: input.orderNumber,
    userId: input.userId || 'guest-pickup',
    customerName: cleanName,
    customerPhone: cleanPhone,
    customerEmail: input.customerEmail ? String(input.customerEmail).trim() : '',
    notes: input.notes ? String(input.notes).trim().slice(0, 500) : '',
    items: check.verifiedItems,
    subtotalPkr: check.subtotalPkr,
    totalPkr: check.totalPkr,
    paymentMethod: input.paymentMethod,
    paymentStatus: input.paymentMethod === 'online_gateway' ? 'awaiting_verification' : 'pending',
    orderStatus: 'Pending',
    pickupLocation: SHOP_LOCATION,
    trackingRef,
    createdAt: input.nowIso,
    updatedAt: input.nowIso,
  };

  return {
    ok: true,
    order,
    trackingRef,
    trackingCodeHash,
    stockDeltas,
  };
}

/**
 * Computes stock restorations when an order transitions into Cancelled from an active status,
 * or deductions when restoring from Cancelled back to an active status.
 */
export function computeStatusTransitionStockAdjustments(params: {
  previousStatus: OrderStatus;
  nextStatus: OrderStatus;
  items: Order['items'];
  productsById: Map<string, Product>;
}): OrderStockDelta[] {
  const wasCancelled = params.previousStatus === 'Cancelled';
  const nowCancelled = params.nextStatus === 'Cancelled';
  if (wasCancelled === nowCancelled) return [];

  const direction = nowCancelled ? 1 : -1; // +1 restore stock on cancel; -1 deduct again if uncancelled
  const deltas: OrderStockDelta[] = [];

  for (const item of params.items) {
    const prod = params.productsById.get(item.productId);
    if (!prod || prod.trackStock === false) continue;
    const previousStock = prod.stock;
    const newStock = Math.max(0, previousStock + direction * item.quantity);
    deltas.push({
      productId: prod.id,
      sku: prod.sku,
      previousStock,
      newStock,
      delta: newStock - previousStock,
      nextSalesCount: Math.max(0, (prod.salesCount || 0) - direction * item.quantity),
      trackStock: true,
    });
  }

  return deltas;
}

export function isValidOrderStatus(value: unknown): value is OrderStatus {
  return (
    value === 'Pending' ||
    value === 'Confirmed' ||
    value === 'Processing' ||
    value === 'Ready for Pickup' ||
    value === 'Collected' ||
    value === 'Cancelled'
  );
}

export function isValidPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    value === 'pending' ||
    value === 'awaiting_verification' ||
    value === 'paid' ||
    value === 'failed' ||
    value === 'refunded'
  );
}
