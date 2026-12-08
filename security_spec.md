# Mobile Zone — Security Specification & Dirty Dozen Audit

## 1. Core Data Invariants
1. **Owner-Only Admin Access**: Only the verified owner Gmail (`asaddogar1223344@gmail.com`, `email_verified == true`) or explicit `/admins/{uid}` document grants admin writes to `brands`, `models`, `categories`, `products`, `stockMovements`, `priceHistory`, `banners`, `settings`, `activityLogs`, and order/payment status management.
2. **Ringer Minimum Selling Price (PKR 250)**: Any product in the `Ringer` category (`categoryId == 'ringer'` or `categoryName == 'Ringer'`) MUST either have `price == null` (`priceStatus == 'needs_setup'`) or `price >= 250`. Sub-250 PKR Ringer prices are rejected at both Firestore rules and Express API layers.
3. **Order Integrity & Pickup Isolation**: Customers may only create orders with `userId == request.auth.uid`, `orderStatus == 'Pending'`, `paymentStatus == 'pending'`, and server timestamps (`request.time`). Customers can never mark their own order as `paid`, `Confirmed`, or `Collected`, nor read another customer's order.
4. **PII Isolation**: User email, phone, and city reside in `/users/{uid}/private/info`, accessible exclusively to `request.auth.uid == uid` or `isAdmin()`.
5. **Path & Size Hardening**: Every document ID matches `^[a-zA-Z0-9_-]{1,128}$` and every string field has bounded `.size()` checks.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Write `/products/p1` with `email == 'asaddogar1223344@gmail.com'` and `email_verified == false`.
2. **Ringer Below PKR 250**: Admin or user attempts to save Ringer with `price: 249` or `price: 0`.
3. **Shadow Field Injection on User Profile**: Customer creates `/users/{uid}` with extra field `role: 'admin'` or `isAdmin: true`.
4. **Cross-Customer Order Read**: Customer A attempts `get` or `list` on `/orders/{orderB}` belonging to Customer B.
5. **Self-Paid Order Forgery**: Customer creates `/orders/{id}` with `paymentStatus: 'paid'` or `orderStatus: 'Confirmed'`.
6. **Client-Side Price Tampering**: Customer updates `/orders/{id}` fields `totalPkr` or `subtotalPkr`.
7. **Unauthenticated Product Mutation**: Anonymous request attempts `create`/`update`/`delete` on `/products/{id}`.
8. **ID Poisoning**: Write to `/products/invalid$$$id` or 500-char document ID.
9. **PII Scraping**: Customer A attempts `list` on `/users` private info or reads `/users/{uidB}/private/info`.
10. **Orphan Review Creation**: User attempts to write review under `/products/nonexistent/reviews/r1`.
11. **Timestamp Forgery**: Client submits `createdAt` in the past/future instead of `request.time`.
12. **Unbounded Array Injection**: Write product with > 20 `compatibleModels` entries or invalid non-string array element.
