import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAdminClaims, mapFirebaseAdminAuthError } from './adminAuth.ts';

test('evaluateAdminClaims fails closed when ADMIN_OWNER_EMAIL is missing', () => {
  const res = evaluateAdminClaims({ email: 'asaddogar1223344@gmail.com', email_verified: true }, '');
  assert.equal(res.authorized, false);
  assert.equal(res.status, 503);
  assert.equal(res.reason, 'env_missing');
});

test('evaluateAdminClaims rejects unauthenticated callers with 401', () => {
  const res = evaluateAdminClaims(null, 'asaddogar1223344@gmail.com');
  assert.equal(res.authorized, false);
  assert.equal(res.status, 401);
  assert.equal(res.reason, 'unauthenticated');
});

test('evaluateAdminClaims rejects non-owner authenticated customers with 403', () => {
  const res = evaluateAdminClaims(
    { email: 'customer@gmail.com', email_verified: true, uid: 'cust-1' },
    'asaddogar1223344@gmail.com',
  );
  assert.equal(res.authorized, false);
  assert.equal(res.status, 403);
  assert.equal(res.reason, 'unauthorized_email');
});

test('evaluateAdminClaims rejects owner email when email_verified is false', () => {
  const res = evaluateAdminClaims(
    { email: 'asaddogar1223344@gmail.com', email_verified: false, uid: 'owner-1' },
    'asaddogar1223344@gmail.com',
  );
  assert.equal(res.authorized, false);
  assert.equal(res.status, 403);
  assert.equal(res.reason, 'email_unverified');
});

test('evaluateAdminClaims authorizes exact verified owner email regardless of case/whitespace', () => {
  const res = evaluateAdminClaims(
    { email: '  AsadDogar1223344@Gmail.COM ', email_verified: true, uid: 'owner-1' },
    'asaddogar1223344@gmail.com ',
  );
  assert.equal(res.authorized, true);
  assert.equal(res.status, 200);
  assert.equal(res.normalizedOwnerEmail, 'asaddogar1223344@gmail.com');
});

test('mapFirebaseAdminAuthError surfaces setup guidance when owner account is missing or provider disabled', () => {
  const notFound = mapFirebaseAdminAuthError({ code: 'auth/user-not-found' }, true);
  assert.equal(notFound.showSetupGuide, true);
  assert.match(notFound.message, /Firebase Console/i);

  const disabled = mapFirebaseAdminAuthError({ code: 'auth/operation-not-allowed' }, true);
  assert.equal(disabled.showSetupGuide, true);
  assert.match(disabled.message, /Email\/Password/i);

  const badEmail = mapFirebaseAdminAuthError({ code: 'auth/invalid-email' }, true);
  assert.equal(badEmail.showSetupGuide, false);
});
