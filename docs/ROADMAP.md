# Future Development Roadmap — Afterhours Collective

This roadmap is prioritized and dependency-aware. **Do not implement items out of order** without satisfying their upstream dependencies.

---

## Priority 1 — Phase 2C: Razorpay Payment Integration & Verification

- **Objective**: Enable real INR payments via Razorpay (UPI, Cards, Netbanking) while preserving server-authoritative pricing and preventing spoofed payment confirmations.
- **Dependencies**: Phase 2B (`POST /api/checkout`, `public.orders`, `public.order_items`).
- **Deliverables**:
  1. Schema migration (`supabase/migrations/`) adding `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`, `paid_at` to `public.orders`, plus a `public.payment_events` table for webhook idempotency.
  2. Server-side Razorpay SDK integration (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`).
  3. Updated `POST /api/checkout` (or `POST /api/payments/razorpay/order`) to create a Razorpay Order for `total_amount * 100` (paise).
  4. Client Razorpay Checkout modal integration in `CheckoutContent.tsx` (aligning breadcrumb `Shipping -> Review -> Payment` and clearing cart only on verified payment or explicit retry-safe flow).
  5. `POST /api/payments/razorpay/verify` for HMAC-SHA256 signature verification (`crypto.timingSafeEqual`).
  6. `POST /api/webhooks/razorpay` for raw-body signature verification (`X-Razorpay-Signature`) and idempotent reconciliation of `payment.captured` / `payment.failed`.
- **Acceptance Criteria**:
  - `payment_status` only transitions to `'paid'` after valid HMAC signature verification on the server.
  - Duplicate verify/webhook calls do not corrupt order status or double-process events.
  - Tampered `razorpay_signature` or mismatched amounts return `400`/`401` and leave order unpaid.

---

## Priority 2 — Checkout & Security Hardening

- **Objective**: Close pre-launch reliability, data integrity, and abuse gaps discovered in Phase 2B.
- **Dependencies**: Phase 2B (can run alongside or right after Phase 2C).
- **Deliverables**:
  1. PostgreSQL RPC (`create_order_atomic`) replacing the compensating `DELETE` in `POST /api/checkout`.
  2. Strict validation in `POST /api/checkout` rejecting unrecognized `sizeId` or `variantId` with `400` instead of falling back to base price.
  3. Rate limiting on `POST /api/checkout` and payment verification endpoints.
  4. Clamp `StoreContext.addToCart` total quantity per item at `10` (matching `updateQuantity` and server validation) and fix `StoreContext` SSR hydration mismatch.
  5. Run `npm audit` and upgrade `next` / dependencies if any CVE advisories affect `16.4.2`.
- **Acceptance Criteria**:
  - Zero React hydration warnings on reload with items in `localStorage`.
  - Invalid variant/size IDs rejected with `400`.
  - Atomic order + items creation verified via SQL RPC.

---

## Priority 3 — Storefront Completion & Live Data Wiring

- **Objective**: Replace remaining static mock-data dependencies and dead placeholder links before public traffic.
- **Dependencies**: Supabase `products` and `wall_of_fame` tables.
- **Deliverables**:
  1. Wire `NewDrops.tsx` (and homepage featured products) to live Supabase `getProducts()`.
  2. Wire `WallOfFamePreview.tsx` to live approved rows from `public.wall_of_fame`.
  3. Build `POST /api/drop-alerts` + `drop_alerts` table so `DropAlertSignup.tsx` persists emails.
  4. Fix `Navbar.tsx` mobile drawer hardcoded `WISHLIST (1)` / `#wishlist` / `#account` links and create a dedicated `/wishlist` view (or drawer/tab).
  5. Add real legal/policy & informational routes (`/about`, `/policies/privacy`, `/policies/terms`, `/policies/returns`, `/support`) to replace `#` footer links.
  6. Replace duplicated product images with unique assets for all 12 catalog products.
- **Acceptance Criteria**:
  - Zero broken `#` links in header, footer, or homepage CTAs.
  - All products displayed on `/` and `/shop` originate from Supabase.

---

## Priority 4 — Order Lifecycle, Notifications & Inventory Management

- **Objective**: Prevent overselling limited batches and communicate order status to buyers.
- **Dependencies**: Priority 1 (Razorpay) & Priority 2 (SQL RPC).
- **Deliverables**:
  1. Add `stock_quantity` integer column (nullable for open editions, numeric for serialized/limited drops) and atomic decrement on payment confirmation (or short reservation window).
  2. Transactional email notifications (e.g., Resend) on order confirmation, payment capture, and shipment dispatch.
  3. Order status tracking fields (`tracking_number`, `courier_name`, `shipped_at`, `delivered_at`) and public signed order-status lookup or authenticated order view.
- **Acceptance Criteria**:
  - Limited batch units (`Batch 01 • 150 Units`) cannot oversell under concurrent checkout requests.

---

## Priority 5 — Customer Authentication & Order History

- **Objective**: Allow returning collectors to view orders, save addresses, and sync wishlists.
- **Dependencies**: Priority 1 (Orders), Supabase Auth.
- **Deliverables**:
  1. Supabase Auth sign-in / sign-up (`/login`, `/account`) using `@supabase/ssr` cookie sessions.
  2. Link `orders.user_id` (`REFERENCES auth.users(id)`) for authenticated checkouts while preserving guest checkout.
  3. RLS policy allowing authenticated users to `SELECT` only their own `orders` (`user_id = auth.uid()`).
  4. Customer Account dashboard: order history, order detail, saved addresses, and synced wishlist.
- **Acceptance Criteria**:
  - Authenticated user A cannot read user B's orders (verified via RLS tests).

---

## Priority 6 — Wall of Fame Community & Moderation

- **Objective**: Turn Wall of Fame into a real, moderated community showcase and monthly contest.
- **Dependencies**: Priority 5 (Customer Auth) + Supabase Storage.
- **Deliverables**:
  1. Dedicated `/wall-of-fame` gallery page with fandom filters, sorting (`trending`, `newest`, `most liked`), and product tags linking to `/products/[slug]`.
  2. Authenticated setup upload flow to Supabase Storage with MIME/size validation and `is_approved = false` default.
  3. Server-backed likes/voting table (`wall_of_fame_likes` keyed by `(submission_id, user_id)`) to prevent ballot stuffing.
  4. Transparent contest rules, reporting mechanism, and user self-deletion.
- **Acceptance Criteria**:
  - Unapproved submissions never appear publicly under `anon` RLS.
  - One vote per user per submission enforced by DB unique constraint.

---

## Priority 7 — Admin Dashboard & Product Management

- **Objective**: Manage catalog, inventory, orders, homepage campaigns, and community moderation without code deployments.
- **Dependencies**: Priority 4, Priority 5, Priority 6.
- **Deliverables**:
  1. Role-based admin authorization (`admin_users` table or Supabase Auth `app_metadata.role === 'admin'`), enforced on every server action and `/api/admin/*` route.
  2. Product CRUD (create, edit, variants, stock, image upload to Supabase Storage).
  3. Order management (filter by status/payment, mark shipped with tracking ID, handle cancellations/refunds).
  4. Wall of Fame moderation queue (approve, reject with reason, verify setup, feature).
- **Acceptance Criteria**:
  - Non-admin users receive `403 Forbidden` on all `/api/admin/*` endpoints even if navigating directly.

---

## Priority 8 — SEO, Analytics, Production Deployment & Launch Readiness

- **Objective**: Production hardening, observability, and launch checklist completion.
- **Dependencies**: Priorities 1–4 minimum for MVP launch.
- **Deliverables**:
  1. `sitemap.xml`, `robots.txt`, dynamic OpenGraph metadata, and JSON-LD `Product` schema on `/products/[slug]`.
  2. Privacy-respecting analytics & error monitoring (e.g., Sentry / Vercel Analytics).
  3. Complete `SECURITY.md` production checklist, live Razorpay key rotation, Vercel env configuration, and end-to-end smoke tests in staging.
