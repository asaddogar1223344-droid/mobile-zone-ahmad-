import crypto from 'crypto';

export function normalizeDigits(phone: string | null | undefined): string {
  return String(phone || '').replace(/[^0-9]/g, '');
}

/**
 * Generates a cryptographically unpredictable 12-hex guest tracking reference (e.g. MZT-8F3A9C12B4E0).
 */
export function generateUnpredictableTrackingRef(): string {
  return `MZT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

export function hashTrackingRef(trackingRef: string): string {
  return crypto.createHash('sha256').update(String(trackingRef || '').trim().toUpperCase()).digest('hex');
}

export function timingSafeHexMatch(expectedHex: string, candidateHex: string): boolean {
  if (!expectedHex || !candidateHex || expectedHex.length !== candidateHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(candidateHex, 'hex'));
  } catch {
    return false;
  }
}

export function maskCustomerName(name: string): string {
  const clean = String(name || '').trim();
  if (clean.length <= 2) return `${clean.slice(0, 1)}*`;
  return `${clean.slice(0, 2)}${'*'.repeat(Math.min(5, clean.length - 2))}${clean.slice(-1)}`;
}

/**
 * Verifies guest order tracking securely:
 * - Lookup via unpredictable `trackingRef` (MZT-...) verifies constant-time SHA-256 hash + last 4+ phone digits.
 * - Legacy lookup via predictable `orderNumber` (MZ-YYYY-XXXXXX) requires FULL normalized phone match (>= 7 digits).
 */
export function verifyOrderTrackingMatch(params: {
  orderNumber: string;
  customerPhone: string;
  trackingCodeHash?: string;
  queryRef: string;
  queryPhone: string;
}): boolean {
  const refInput = String(params.queryRef || '').trim().toUpperCase();
  const phoneInput = normalizeDigits(params.queryPhone);
  const orderPhone = normalizeDigits(params.customerPhone);

  if (!refInput || phoneInput.length < 4 || orderPhone.length < 7) return false;

  // Path A: Unpredictable tracking reference + last 4+ digits of phone
  if (params.trackingCodeHash && refInput.startsWith('MZT-')) {
    const candidateHash = hashTrackingRef(refInput);
    if (!timingSafeHexMatch(params.trackingCodeHash, candidateHash)) return false;
    return orderPhone.endsWith(phoneInput.slice(-4));
  }

  // Path B: Predictable orderNumber requires exact full phone match (last 7+ digits / normalized match)
  if (params.orderNumber.toUpperCase() === refInput) {
    if (phoneInput.length < 7) return false;
    return orderPhone === phoneInput || (phoneInput.length >= 10 && orderPhone.endsWith(phoneInput.slice(-10)));
  }

  return false;
}
