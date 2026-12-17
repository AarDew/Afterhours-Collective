# Project Status — Afterhours Collective

- **Current Git Branch**: `main` (tracking `origin/main` at `https://github.com/AarDew/Afterhours-Collective.git`)
- **Phase 2B Implementation Commit**: `7cd6e08fdb28279ed58642ebf49dfcd3c16ff320` (`7cd6e08`) — *Phase 2B: Persistent order creation with authoritative server pricing*
- **Current Milestone**. Phase 2B passed browser checkout, live HTTP validation, and PostgreSQL transaction and permission checks on the separate Free-plan `afterhours-collective-test` project. Phase 2C test payment code is implemented locally. Applying the test migration and running gateway checks await approval. See [Razorpay test setup](RAZORPAY_TEST.md).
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
  - A numbered migration for the base schema (the base schema lives in `SUPABASE_SETUP.md`; the checkout RPC has a numbered migration).
- **Verification Status**: **Implemented (TypeScript verified; live Supabase DB state not directly inspected during handover)**.
- **Relevant Files**: `src/app/checkout/page.tsx`, `src/app/checkout/CheckoutContent.tsx`, `src/lib/supabase/server.ts`, `src/lib/supabase/types.ts`, `SUPABASE_SETUP.md`, `scripts/seed.mjs`, `.env.example`.

### Phase 2B: Persistent Order Creation & Live Catalog (`7cd6e08`)
- **Objectives**: Wire `/shop` and `/products/[slug]` to live Supabase `public.products` and implement server-authoritative order creation at `POST /api/checkout`.
- **Completed Functionality**:
  - `src/lib/supabase/products.ts` (`getProducts`, `getProductBySlug`, `mapDatabaseProductToProduct`).
  - `/shop` and `/products/[slug]` fetch from Supabase and display explicit error states if DB fails (no silent mock fallback).
  - `POST /api/checkout` validates product options and stock, calculates totals in paise, and invokes `create_order_atomic` to write the pending, unpaid order and items in a single PostgreSQL transaction.
  - `CheckoutContent.tsx` calls `POST /api/checkout`, clears cart on success, and renders `OrderConfirmationView` with Phase 2 payment-pending notice.
  - `scripts/test-order.mjs` added for direct DB persistence & cascade cleanup verification.
- **Pending Functionality**:
  - Rate limiting on `POST /api/checkout`.
  - Checkout UI copy cleanup (`Continue to Review` button / `Shipping -> Review -> Payment` breadcrumb currently skips straight to order creation).
- **Verification Status**. Typecheck, lint, build, browser checkout, live HTTP rejection cases, and hosted rollback passed. See [Phase 2B checkout verification](TESTING.md#phase-2b-checkout-smoke-test).
- **Relevant Files**: `src/app/api/checkout/route.ts`, `src/lib/supabase/products.ts`, `src/app/shop/page.tsx`, `src/app/products/[slug]/page.tsx`, `src/app/checkout/CheckoutContent.tsx`, `scripts/test-order.mjs`.

### Next.js Security & Build Configuration Status
- **Pinned Version**. `next@16.4.6` and `eslint-config-next@16.4.6`. The 16.4.6 release adds backported bug fixes to the security fixes shipped in 16.4.5. [Next.js 16.4.6 release](https://github.com/vercel/next.js/releases/tag/v16.4.6) · [Next.js 16.4.5 security release](https://github.com/vercel/next.js/releases/tag/v16.4.5)
- **Commit `7cd6e08` Change**: Updated `package.json` `"build"` script from `"next build"` to `"next build --webpack"`.
- **Dependency audit**. The full `npm audit` reported zero vulnerabilities after updating `cross-spawn`, `minimatch`, the TypeScript ESLint dependency chain, and `semver`. [Semver advisory](https://github.com/advisories/GHSA-rfgr-cjwv-66j6)

### Phase 2C / Phase 3: Razorpay Payment Integration
- **Status**. Test-mode implementation is ready for database and gateway verification. It uses the Razorpay HTTP API and hosted Checkout script without a new dependency.
- **Next step**. Apply migration 002 to the approved test project and verify the payment state machine and live test-mode checkout. [Setup and verification](RAZORPAY_TEST.md)
