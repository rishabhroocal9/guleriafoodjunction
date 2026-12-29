# Security Specification — Guleria Food Junction

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every path not explicitly matched is denied for all reads and writes.
2. **Verified Identity**: All writes (orders, bulk requests, profile updates) and private reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **Owner Isolation & PII Protection**: Customers can only read/list `orders` and `bulkRequests` where `resource.data.ownerId == request.auth.uid`. `users/{userId}` is only readable by the owner or an admin (no blanket `list`).
4. **Bootstrapped Admin**: Admin access is granted strictly to verified email `rishabhroocal9@gmail.com` (`email_verified == true`) or a trusted UID document present in `/admins/{uid}`.
5. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never change on update. `createdAt` and `updatedAt` must equal `request.time`.
6. **Terminal State Locking**: Once an order reaches `completed` or `cancelled`, or a bulk request reaches `completed` or `cancelled`, non-admin users cannot modify it. Non-admins can only cancel their own order when `status == 'pending'`, or bulk request when `status == 'new'`.
7. **Admin-Only Menu Controls**: `/menuItems/{itemId}` is publicly readable (no PII) for live price/availability sync, and writable only by admins.
8. **Strict Key Allowlists & Array Bounds**: Every `create` checks `hasAll` + `hasOnly`, every `update` checks `affectedKeys().hasOnly(...)`, every string checks `.size()`, and `orders.items` is bounded to `1..25` items with first-element structural type guards.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated order creation (`request.auth == null`).
2. Unverified email spoofing admin (`email: "rishabhroocal9@gmail.com"`, `email_verified: false`).
3. Identity spoofing on order create (`ownerId` set to another user's UID).
4. Ghost shadow field injection on order create (`isPaid: true` or `role: "admin"`).
5. Client-forged status on order create (`status: "completed"` instead of `"pending"`).
6. Client-forged timestamp on order create (`createdAt: new Date(0)` instead of `request.time`).
7. Non-admin updating someone else's order status (`status: "cancelled"`).
8. Non-admin advancing their own order to `"ready"` or `"completed"` (state shortcutting).
9. Non-admin modifying `totalAmount` or `items` during an order update.
10. Resource poisoning via oversized document ID (`> 128` chars or invalid symbols) or `note.size() > 400`.
11. Unbounded/empty `items` array on order create (`items: []` or `items.size() == 30`) or wrong element type (`items: ["bad"]`).
12. Non-admin trying to modify `/menuItems/himachali-ghee-siddu` price or `/admins/{uid}`.
