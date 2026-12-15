# Security Architecture & Requirements — Afterhours Collective

---

## 1. Environment Variable Management & Key Boundaries

| Variable | Visibility | Current Usage | Security Rule |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Public (`NEXT_PUBLIC_`) | `server.ts`, `seed.mjs`, `test-order.mjs` | Safe for browser bundle; identifies Supabase project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (`NEXT_PUBLIC_`) | `createServerClient()` in `src/lib/supabase/server.ts` | Safe only because RLS restricts `anon` permissions |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only Secret** | `createAdminClient()` in `POST /api/checkout`, `seed.mjs`, `test-order.mjs` | **Bypasses all RLS**. Must NEVER have `NEXT_PUBLIC_` prefix, never enter `"use client"` modules, and never be committed or logged |
| `RAZORPAY_KEY_ID` / `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public key ID (*Planned*) | Razorpay Checkout modal | Public identifier only |
| `RAZORPAY_KEY_SECRET` | **Server-Only Secret** (*Planned*) | Razorpay order creation & HMAC signature verification | Server-only; never expose to client |
| `RAZORPAY_WEBHOOK_SECRET` | **Server-Only Secret** (*Planned*) | `POST /api/webhooks/razorpay` | Server-only; used to verify `X-Razorpay-Signature` |

- **Runtime Guard (`src/lib/supabase/server.ts`)**: `createAdminClient()` throws immediately if `typeof window !== "undefined"`.
- **Git Hygiene**: `.gitignore` ignores `.env*` while allowing `!.env.example`. Never store real values in `.env.example` or docs.

---

## 2. Row-Level Security (RLS) Matrix

Enforced in PostgreSQL (`SUPABASE_SETUP.md`):

- `public.products`: `anon` can `SELECT` only (`USING (true)`). Writes require `service_role` (or future verified admin).
- `public.wall_of_fame`: `anon` can `SELECT` only rows with `is_approved = true`.
- `public.orders` & `public.order_items`: `anon` has **zero** `SELECT`, `INSERT`, `UPDATE`, or `DELETE` permissions. Only `auth.role() = 'service_role'` has access.

---

## 3. Server-Side Price & Checkout Validation (Implemented — Phase 2B)

In `src/app/api/checkout/route.ts`:
1. **No Client-Submitted Prices**: Request payload accepts only `{ productId, quantity, sizeId?, variantId? }`, `customer`, and `shipping`. Any extra price fields sent by an attacker are ignored.
2. **Authoritative Lookup**: Prices (`price`, `sizes[].price`, `variants[].priceDelta`) and `in_stock` status are queried directly from `public.products` via `createAdminClient()`.
3. **Input Validation**:
   - `items`: Non-empty array; `productId` string; `quantity` integer `1..10`.
   - `customer.fullName`: >= 2 chars; `customer.email`: regex validated & lowercased; `customer.phone`: `/^[6-9]\d{9}$/`.
   - `shipping`: `addressLine` (>= 3 chars), `city` (>= 2 chars), `state` (non-empty), `pincode` (`/^\d{6}$/`).
4. **Sanitized Responses & Logging**: `POST /api/checkout` returns `orderId`, `customerName`, `customerEmail`, computed totals, and shipping address—omitting `customer_phone` and internal DB error strings.

---

## 4. Transactional Order Persistence & Known Gaps

- **Current Behavior**: `POST /api/checkout` inserts into `orders` and then `order_items`, deleting the `orders` row if `order_items` insertion fails.
- **Known Gaps & Technical Debt**:
  1. **Not ACID at DB Level**: Compensating `DELETE` in Node.js is not a true PostgreSQL transaction. Migrate to a PostgreSQL RPC function (`BEGIN ... COMMIT`).
  2. **Silent Fallback on Unknown `sizeId` / `variantId`**: If a client sends an invalid `sizeId` or `variantId`, `route.ts` currently skips it and uses base price instead of rejecting with `400 Bad Request`. Should be tightened to reject invalid IDs.
  3. **Checkout rate limiting remains open.** Apply a route-specific POST limit at the existing ingress or reverse proxy using its trusted client IP and enforce a global checkout burst ceiling before requests reach the app. Start with 10 attempts per minute per IP in staging, tune with traffic and shared-network metrics, and return `429` with `Retry-After`. Prevent direct origin bypass. For a deployment without shared ingress counters, use an atomic counter in the existing PostgreSQL instance with short-lived buckets and scheduled expiry, alongside a coarse proxy limit where available. Process-local counters reset and diverge across instances.
  4. **No Inventory Reservation**: `in_stock` is boolean; serialized limited drops (`150 Units`) can be oversold concurrently until numeric `stock_quantity` + atomic decrement are implemented.
  5. **Guest Checkout Privacy**: Guest checkout does not expose a public `GET /api/orders/[id]` endpoint (good—prevents enumeration). If order lookup is added later for guests, require signed short-lived tokens or authenticated sessions (`auth.uid()`).

---

## 5. Planned Payment & Webhook Security Requirements (Phase 2C / Phase 3)

When implementing Razorpay, **all** of the following are mandatory:

1. **Razorpay Order Creation**:
   - Compute `amountPaise = Math.round(Number(order.total_amount) * 100)` exclusively from the server-persisted `orders.total_amount`.
   - Store `razorpay_order_id` on `public.orders` with `currency: "INR"`.
2. **Client-Callback Signature Verification (`POST /api/payments/razorpay/verify`)**:
   - Compute `expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex")`.
   - Compare with `razorpay_signature` using `crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(razorpay_signature))` (after length check).
   - Verify the `razorpay_order_id` matches the stored `orders.razorpay_order_id` and `orders.payment_status !== 'paid'` (or return idempotent success if already paid with the same `payment_id`).
3. **Webhook Signature Verification (`POST /api/webhooks/razorpay`)**:
   - Read the **raw** request body (`await request.text()`) before JSON parsing.
   - Verify `X-Razorpay-Signature` via HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET` and `crypto.timingSafeEqual`.
   - **Idempotency**: Record processed `event_id` / `x-razorpay-event-id` in a `payment_events` table with a `UNIQUE` constraint so retried webhooks are no-ops.
   - Handle `payment.captured` (mark `paid` / `processing`), `payment.failed` (mark `failed` only if still `unpaid`), and `refund.processed`.

---

## 6. Dependency Vulnerabilities & Security Checklist

- **Current Dependencies**: `next@16.4.2`, `react@19.3.0`, `@supabase/supabase-js@2.118.0`.
- **Vulnerability Audit Status**: `npm audit` could not run in the offline handover environment (**Not Verified**). Run `npm audit` and review Next.js `16.4.2` release advisories before deploying.

### Production Launch Security Checklist
- [ ] `npm audit` clean (no critical/high unresolved vulnerabilities).
- [ ] `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` set only in server hosting secrets (never `NEXT_PUBLIC_`).
- [ ] Live Supabase RLS verified: `anon` key cannot read/write `orders`, `order_items`, or unapproved `wall_of_fame` rows.
- [x] `POST /api/checkout` migrated to atomic SQL RPC and rejects unknown `sizeId`/`variantId`.
- [ ] Rate limiting enabled on `/api/checkout`, `/api/payments/*`, and future `/api/drop-alerts`.
- [ ] Razorpay Checkout HMAC signature + raw-body webhook signature + idempotency verified in Razorpay Test Mode before switching to Live Mode.
- [ ] Security headers (`CSP`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options`) configured in `next.config.ts` or middleware/proxy.
