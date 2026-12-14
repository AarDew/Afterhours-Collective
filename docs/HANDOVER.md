# Project Handover Brief — OpenAI Codex Entry Point

Welcome to **Afterhours Collective**. This document is your self-contained starting point to resume development seamlessly without re-auditing the whole repository.

---

## 1. Executive Project Summary

**Afterhours Collective** is an India-focused (`INR / ₹`), design-led pop-culture physical collectibles storefront built on **Next.js 16.4.2 (App Router)**, **React 19.3.0**, **Tailwind CSS v4**, and **Supabase (PostgreSQL + RLS)**.
- **Product Lines**: Dual-state Illuminated Reveal Frames, Framed Art Posters, Archival Art Posters, and 3D-Printed Resin Figures.
- **Current Milestone**: **Phase 2B Complete** — Storefront UI, Supabase-backed catalog (`/shop`, `/products/[slug]`), and authoritative server-side order creation (`POST /api/checkout`) are implemented. **Razorpay payment processing (Phase 2C / Phase 3) is NOT implemented yet.**

---

## 2. Current Git State

- **Branch**: `main` (`origin/main`: `https://github.com/AarDew/Afterhours-Collective.git`)
- **Latest Commit**: `7cd6e08fdb28279ed58642ebf49dfcd3c16ff320` (`7cd6e08`) — *Phase 2B: Persistent order creation with authoritative server pricing*
- **Recent History**:
  - `6f028c4` / `46fcad1`: Initial Create Next App setup
  - `f9b6f4c`: Build storefront and product detail pages (Phase 1)
  - `986a74d`: Add checkout and Supabase backend foundation (Phase 2A)
  - `d4cd7e0`: Configure Supabase database and seed store data
  - `7cd6e08`: Phase 2B — Persistent order creation with authoritative server pricing

---

## 3. What Is Working vs. Unfinished

### Implemented
- **Storefront Chrome & Homepage (`/`)**: `AnnouncementBar`, `Navbar` (expandable search, cart/wishlist badges), `Footer`, and 8 homepage sections (`HeroSection`, `FandomDiscovery`, `IlluminatedFrameFeature` with `LIGHT OFF`/`LIGHT ON` toggle, `FigureFeature`, `NewDrops` filter grid, `WallOfFamePreview`, `BrandStory`, `DropAlertSignup`).
- **Live Catalog (`/shop`)**: Server-fetched from Supabase `public.products` via `getProducts()`, with client-side filtering (format, fandom, price presets, stock, search), sorting, active filter chips, and mobile filter drawer. Fails loudly with `Catalog Unavailable` on DB error.
- **Live Product Detail (`/products/[slug]`)**: Server-fetched via `getProductBySlug()`, featuring `ProductGallery` (`LIGHT OFF`/`LIGHT ON` state switcher + fullscreen modal), `ProductInfo` (size & finish variant selectors with dynamic INR pricing, quantity `1..10`, accordions), and complementary pieces.
- **Cart & Wishlist (`StoreContext`)**: `localStorage`-persisted cart (`afterhours_cart_v1`) & wishlist (`afterhours_wishlist_v1`), `CartDrawer` with `₹2,500` free-shipping progress bar, and toast notifications.
- **Guest Checkout (`POST /api/checkout` + `/checkout`)**: Validates Indian contact/address inputs, queries authoritative product/size/variant prices and `in_stock` from Supabase via `createAdminClient()`, calculates shipping (`>= ₹2,500` free, else `₹199`), persists `orders` (`status: 'pending'`, `payment_status: 'unpaid'`) and `order_items` with parent-delete rollback guard, and displays `OrderConfirmationView` with an honest Phase 2 notice.
- **Scripts**: `scripts/seed.mjs` (upserts 12 products + 3 Wall of Fame rows) and `scripts/test-order.mjs` (tests direct Supabase order + cascade delete).

### Unfinished / Planned
- **Phase 2C / Phase 3 (Razorpay)**: Razorpay order creation, client Checkout modal, `POST /api/payments/razorpay/verify`, and `POST /api/webhooks/razorpay`.
- **Homepage & Community DB Wiring**: Homepage sections (`NewDrops`, `WallOfFamePreview`) still read static `src/data/mock-data.ts`; `DropAlertSignup` has no backend persistence.
- **Missing Routes**: `/wishlist`, `/wall-of-fame`, `/account`, `/admin`, `/about`, and policy/support pages (`/privacy`, `/terms`, `/returns`).
- **Inventory & Notifications**: Numeric `stock_quantity` decrement and transactional order emails do not exist yet.

---

## 4. Critical Implementation & Security Constraints

1. **Never Trust Client Prices or Payment Status**: `POST /api/checkout` ignores client prices and computes everything from `public.products`. Maintain this invariant for all Razorpay order creation and verification routes.
2. **Service Role Boundary**: `SUPABASE_SERVICE_ROLE_KEY` must never have `NEXT_PUBLIC_` or be imported in `"use client"` code. Use `createAdminClient()` (`src/lib/supabase/server.ts`) only in server routes/scripts.
3. **Next.js 16 Rules**: `next.config.ts` uses `cacheComponents: true` and `partialPrefetching: true`; dynamic routes declare `export const instant = false;`; `npm run build` uses `next build --webpack`. Check `node_modules/next/dist/docs/` before changing Next.js primitives. Keep the `<!-- BEGIN:nextjs-agent-rules -->` block in `AGENTS.md`.
4. **Do Not Rebuild What Works**: Preserve `StoreContext`, `ProductGallery`, `ProductInfo`, `ShopContent`, `src/lib/supabase/products.ts`, `src/app/api/checkout/route.ts` pricing logic, and the `DESIGN.md` Obsidian/Warm Ivory/Ember Red visual system.

---

## 5. Known Bugs, Verification Gaps & Technical Debt

| Area | Issue / Debt | Severity |
|---|---|---|
| Verification | In the handover session, `npx tsc --noEmit` passed (`0` errors), but `eslint` timed out in sandbox and `npm run build` / `scripts/test-order.mjs` were not run. Run `npm run lint`, `npm run build`, and `node scripts/test-order.mjs` first! | High |
| Checkout API | Invalid `sizeId` or `variantId` silently falls back to base product price instead of returning `400`. | Medium |
| Checkout Atomicity | Uses compensating `DELETE` on `orders` instead of a PostgreSQL ACID RPC; no rate limiting on `POST /api/checkout`. | Medium |
| Checkout UX Copy | Button says `Continue to Review` and breadcrumb shows `Shipping -> Review -> Payment`, yet submitting immediately creates an order and clears the cart. | Low–Medium |
| Cart Context | `StoreContext.addToCart` does not clamp combined quantity at `10` (server rejects `> 10`), and synchronous `localStorage` read inside `useState` risks SSR hydration warnings. | Medium |
| Navbar / Links | Mobile drawer in `Navbar.tsx` has hardcoded `WISHLIST (1)` (`#wishlist`) and `#account`; desktop Heart links to `/shop`; Footer & `WallOfFamePreview` contain `#` placeholder anchors. | Low–Medium |
| Media & Static Data | Only 4 product images in `public/images/` are reused across 12 products; homepage sections still import `mock-data.ts`. | Low |
| Live DB & Audit | Remote Supabase schema and `npm audit` vulnerabilities were not directly inspected/run in the offline handover environment. | Medium |

---

## 6. Important Files to Inspect Before Coding

1. [`src/app/api/checkout/route.ts`](../src/app/api/checkout/route.ts) — Current checkout & pricing logic
2. [`src/app/checkout/CheckoutContent.tsx`](../src/app/checkout/CheckoutContent.tsx) — Checkout UI & submission flow
3. [`src/lib/supabase/server.ts`](../src/lib/supabase/server.ts) & [`src/lib/supabase/types.ts`](../src/lib/supabase/types.ts) — DB clients & types
4. [`SUPABASE_SETUP.md`](../SUPABASE_SETUP.md) — Current DDL & RLS definitions
5. [`src/context/StoreContext.tsx`](../src/context/StoreContext.tsx) — Cart & wishlist state

---

## 7. Documentation Reading Order for Codex

1. [`AGENTS.md`](../AGENTS.md) — Operational rules & verification commands
2. [`docs/HANDOVER.md`](HANDOVER.md) — This brief
3. [`docs/PROJECT_STATUS.md`](PROJECT_STATUS.md) — Exact state of each phase
4. [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) & [`docs/DATABASE.md`](DATABASE.md) — System & schema design
5. [`docs/SECURITY.md`](SECURITY.md) & [`docs/API_REFERENCE.md`](API_REFERENCE.md) — Security invariants & API contracts
6. [`docs/ROADMAP.md`](ROADMAP.md) — Dependency-ordered plan

---

## 8. Recommended Immediate Next Task

**Implement Phase 2C: Razorpay Payment Integration & Verification** (preceded by running `npm run lint`, `npm run build`, and `node scripts/test-order.mjs` to establish a clean baseline):
1. Create a SQL migration (`supabase/migrations/002_razorpay_payments.sql` + sync `SUPABASE_SETUP.md` and `src/lib/supabase/types.ts`) adding `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`, `paid_at` to `public.orders` and a `public.payment_events` table for webhook idempotency.
2. Add Razorpay server order creation (in paise from server `total_amount`), `POST /api/payments/razorpay/verify` (HMAC-SHA256 with `crypto.timingSafeEqual`), and `POST /api/webhooks/razorpay` (raw-body signature check).
3. Wire Razorpay Checkout modal into `CheckoutContent.tsx` so cart clears upon verified payment (keeping retry-safe order state if payment is cancelled/failed).

---

## 9. Outstanding Decisions Requiring Owner Approval

1. **Payment Methods & Gateway Account**: Confirm Razorpay live/test merchant account readiness and whether Cash on Delivery (COD) will ever be offered alongside prepaid UPI/Cards.
2. **Database Migration Workflow**: Approve adopting Supabase CLI / `supabase/migrations/*.sql` files going forward vs. continuing manual SQL Editor execution via `SUPABASE_SETUP.md`.
3. **Unpaid Order Retention**: Decide whether `CheckoutContent` should create the DB order before opening Razorpay (requiring cleanup/expiry of abandoned `unpaid` orders) or reserve/create on payment initiation.
4. **Product Media & Legal Copy**: Supply unique photography for the 8 remaining catalog items and legal/shipping/return policy copy for `/privacy`, `/terms`, `/returns`.
5. **Next.js Security Check**: Approve running `npm audit` and upgrading `next` if advisories exist for `16.4.2`.
