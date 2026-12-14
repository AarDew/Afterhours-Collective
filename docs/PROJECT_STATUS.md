# Project Status — Afterhours Collective

- **Current Git Branch**: `main` (tracking `origin/main` at `https://github.com/AarDew/Afterhours-Collective.git`)
- **Latest Commit Hash**: `7cd6e08fdb28279ed58642ebf49dfcd3c16ff320` (`7cd6e08`) — *Phase 2B: Persistent order creation with authoritative server pricing*
- **Current Milestone**: **Phase 2B Complete** (Storefront + Supabase Catalog + Authoritative Order Creation)
- **Next Milestone**: **Phase 2C / Phase 3** (Razorpay Payment Gateway Integration, Signature Verification & Webhooks)

---

## Status Classification Key

- **Implemented & Verified**: Code present and verified via direct tool output (`npx tsc --noEmit` or runtime check).
- **Implemented (Not Verified)**: Code present in repo, but runtime/build/live-DB verification was not executed in this handover session.
- **Partially Implemented**: UI or DB table exists, but end-to-end persistence/flow is incomplete.
- **Planned**: Not yet implemented.
- **Known Issue / Blocker**: Bug, discrepancy, or operational gap requiring attention.

---

## Phase-by-Phase Progress Tracker

### Phase 1: Storefront UI, Product Pages & Cart (`f9b6f4c`)
- **Objectives**: Build the Obsidian/Warm Ivory/Ember Red design system, homepage narrative, `/shop` catalog, `/products/[slug]` PDP, and persistent client cart/wishlist.
- **Completed Functionality**:
  - Global layout (`Oswald` + `Inter` fonts), `AnnouncementBar`, `Navbar` (with expandable search & mobile drawer), `Footer`, `CartDrawer`, `ToastNotification`.
  - Homepage sections (`HeroSection`, `FandomDiscovery`, `IlluminatedFrameFeature`, `FigureFeature`, `NewDrops`, `WallOfFamePreview`, `BrandStory`, `DropAlertSignup`).
  - `/shop` (`ShopContent.tsx`) with format, fandom, price preset, stock, search, sorting, active filter chips, and mobile filter drawer.
  - `/products/[slug]` (`ProductGallery.tsx`, `ProductInfo.tsx`) with dual-state `LIGHT OFF`/`LIGHT ON` toggle, fullscreen zoom modal, size & finish variant selectors, quantity `1..10`, and accordions.
  - `StoreContext.tsx` with `localStorage` cart (`afterhours_cart_v1`) and wishlist (`afterhours_wishlist_v1`).
- **Pending Functionality**:
  - Dedicated `/wishlist` page, `/collections/[slug]` pages, `/new-drops` page, legal/FAQ pages, live backend for `DropAlertSignup` and `WallOfFamePreview`.
  - Dedicated photography for all 12 products (several currently reuse the 4 images in `public/images/`).
- **Verification Status**: **Implemented (TypeScript verified via `npx tsc --noEmit`; `eslint` timed out in sandbox; `next build` and live browser UI check not run in this session)**.
- **Relevant Files**: `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/shop/ShopContent.tsx`, `src/components/**/*`, `src/context/StoreContext.tsx`, `src/data/mock-data.ts`.
- **Known Issues**:
  - Homepage sections still import static `mock-data.ts` rather than Supabase.
  - Mobile drawer in `Navbar.tsx` has a hardcoded `WISHLIST (1)` link to `#wishlist` and `ACCOUNT` link to `#account`.
  - Desktop Heart icon navigates to `/shop` instead of a wishlist view.
  - Several placeholder `#` anchor links (`#wall-of-fame-full`, `#submit-setup`, `#about`, `#support`, `#privacy`, `#terms`, `#returns`).
  - `StoreContext` initializes `useState` from `localStorage` synchronously when `window` is defined, which can cause React hydration mismatches if cart/wishlist is non-empty on reload.

### Phase 2A: Checkout UI & Supabase Foundation (`986a74d`, `d4cd7e0`)
- **Objectives**: Build accessible Indian guest checkout UI, Supabase server/admin clients, schema documentation, and database seeding.
- **Completed Functionality**:
  - `/checkout` (`CheckoutContent.tsx`) with Indian contact validation (10-digit mobile `6–9`), 36 Indian states/UTs dropdown, 6-digit PIN code validation, and sticky order summary.
  - `src/lib/supabase/server.ts` (`createServerClient`, `createAdminClient`, `isSupabaseConfigured`, `isSupabaseAdminConfigured`).
  - `src/lib/supabase/types.ts` and `SUPABASE_SETUP.md` SQL + RLS definitions.
  - `scripts/seed.mjs` to seed 12 products and 3 Wall of Fame items.
- **Pending Functionality**:
  - Numbered `.sql` files in `supabase/migrations/` (SQL currently lives only in `SUPABASE_SETUP.md`).
- **Verification Status**: **Implemented (TypeScript verified; live Supabase DB state not directly inspected during handover)**.
- **Relevant Files**: `src/app/checkout/page.tsx`, `src/app/checkout/CheckoutContent.tsx`, `src/lib/supabase/server.ts`, `src/lib/supabase/types.ts`, `SUPABASE_SETUP.md`, `scripts/seed.mjs`, `.env.example`.

### Phase 2B: Persistent Order Creation & Live Catalog (`7cd6e08`)
- **Objectives**: Wire `/shop` and `/products/[slug]` to live Supabase `public.products` and implement server-authoritative order creation at `POST /api/checkout`.
- **Completed Functionality**:
  - `src/lib/supabase/products.ts` (`getProducts`, `getProductBySlug`, `mapDatabaseProductToProduct`).
  - `/shop` and `/products/[slug]` fetch from Supabase and display explicit error states if DB fails (no silent mock fallback).
  - `POST /api/checkout` (`src/app/api/checkout/route.ts`) validates inputs, reads authoritative prices/variants/stock from `public.products` via `createAdminClient()`, computes `shippingCost` (`>= ₹2,500` free else `₹199`), inserts `orders` (`pending` / `unpaid`) + `order_items`, and deletes parent order if item insert fails.
  - `CheckoutContent.tsx` calls `POST /api/checkout`, clears cart on success, and renders `OrderConfirmationView` with Phase 2 payment-pending notice.
  - `scripts/test-order.mjs` added for direct DB persistence & cascade cleanup verification.
- **Pending Functionality**:
  - Moving `orders` + `order_items` insertion into an atomic PostgreSQL RPC function.
  - Rejecting invalid `sizeId` / `variantId` explicitly (currently falls back to base price).
  - Rate limiting on `POST /api/checkout`.
  - Checkout UI copy cleanup (`Continue to Review` button / `Shipping -> Review -> Payment` breadcrumb currently skips straight to order creation).
- **Verification Status**: **Implemented (TypeScript verified via `npx tsc --noEmit`; `scripts/test-order.mjs` and live `POST /api/checkout` HTTP tests were not executed in this offline handover session)**.
- **Relevant Files**: `src/app/api/checkout/route.ts`, `src/lib/supabase/products.ts`, `src/app/shop/page.tsx`, `src/app/products/[slug]/page.tsx`, `src/app/checkout/CheckoutContent.tsx`, `scripts/test-order.mjs`.

### Next.js Security & Build Configuration Status
- **Installed Version**: `next@16.4.2` and `eslint-config-next@16.4.2` (present since initial commit `6f028c4`).
- **Commit `7cd6e08` Change**: Updated `package.json` `"build"` script from `"next build"` to `"next build --webpack"`.
- **Verification Status**: `npm audit` / advisory checks require network access and were **not verified** in this handover. Recommend running `npm audit` and checking latest Next.js 16.x security advisories before production launch.

### Phase 2C / Phase 3: Razorpay Payment Integration
- **Status**: **Planned (Not Implemented)**.
- **Current State**: Zero Razorpay packages, env vars, payment routes, or webhook handlers exist in the codebase. `orders.payment_status` stays `'unpaid'` and `orders.payment_id` stays `null`.
