# Product Requirements Document (PRD) — Afterhours Collective

**Status Legend**:
- **Implemented**: Present in the current codebase (`src/`).
- **Partially Implemented**: UI or schema exists, but backend wiring or full flow is incomplete.
- **Planned**: Proposed for future phases; not yet implemented.

---

## 1. Brand Identity & Positioning

- **Brand Name**: Afterhours Collective *(working brand name; must remain easy to change per `DESIGN.md`)*
- **Tagline**: *YOUR WORLD. YOUR WALL. YOUR COLLECTION.*
- **Supporting Line**: *For the things you never outgrew.*
- **Positioning**: Affordable-premium, design-led pop-culture physical collectibles tailored initially to the Indian market (`INR / ₹`, 10-digit Indian mobile numbers, 6-digit Indian PIN codes, 36 Indian states/UTs).
- **Core Differentiators**:
  - Gallery-grade aesthetic (Obsidian `#111111` + Warm Ivory `#F5F2EC` + Ember Red `#D94A36`) rather than generic marketplace clutter.
  - Physical product storytelling: dual-state daylight/night reveal frames and 1:8 scale resin display figures.
  - Future community showcase ("Wall of Fame") linking real collector setups directly to catalog pieces.
- **Trust & Honesty Principle**: Do not imply official IP licensing, unverified manufacturing claims, fake scarcity countdowns, or fabricated community reviews.

---

## 2. Business Objectives

1. **Direct-to-Consumer Storefront**: Enable collectors to discover, configure (size/finish), and purchase physical collectibles online in INR.
2. **Authoritative Order Integrity**: Prevent price/total tampering by computing all line-item prices, shipping fees, and order totals server-side from the database (**Implemented** in Phase 2B).
3. **Trusted Payment Collection**: Integrate Razorpay (UPI, Cards, Netbanking) with cryptographic signature verification and webhook reconciliation (**Planned** for Phase 2C / Phase 3).
4. **Community-Led Retention**: Build a moderated "Wall of Fame" gallery and monthly collector challenge (**Partially Implemented** — UI preview and DB table exist; upload/moderation/voting workflows are **Planned**).
5. **No-Code Catalog & Operations**: Empower store operators to manage products, drops, orders, and community submissions via an Admin Dashboard (**Planned**).

---

## 3. Target Customers

- **Primary Persona — Design-Conscious Collector (Ages 20–35, Urban India)**: Fans of anime, superheroes, Indian cinema, motorsport, and gaming who want refined desk/wall pieces that complement modern room setups rather than cheap plastic merch.
- **Secondary Persona — Gifters & Setup Builders**: Buyers shopping for statement gifts (e.g., dual-state reveal frames) or curating battlestations/bookshelves.

---

## 4. Product Categories & Taxonomy

Defined in `src/types/index.ts` and `DESIGN.md`:

| Category (`ProductType`) | Label | Status | Current Catalog Notes |
|---|---|---|---|
| `poster` | Archival Art Poster | **Implemented** | 280–310gsm cotton rag / velvet matte prints (`Chandra`, `Spider-Verse`, `Silverstone`) |
| `framed-poster` | Framed Art Poster | **Implemented** | Framed prints in solid ash wood or matte metal (`Peter Parker`, `Monaco 1988`, `Chandra`) |
| `illuminated-frame` | Illuminated Reveal Frame | **Implemented** | Dual-state `LIGHT OFF` (daylight) / `LIGHT ON` (backlit amber) showcase (`Itachi`, `Akatsuki`, `Neon Overdrive`) |
| `figure` | 3D-Printed Collectible | **Implemented** | 12K photopolymer resin sculptures with weighted plinths (`Vigilante Ascent`, `Crow Shogun`, `Apex Ground Effect`) |
| `bundle` | Bundles / Collector Sets | **Planned** | `ProductType` includes `"bundle"`, but zero bundle products or bundle UI exist yet |

**Fandoms (`FandomCategory`)**:
- Active in UI/Catalog: `anime`, `superheroes`, `indian-cinema`, `motorsport`, `gaming-cartoons`.
- Defined in TypeScript / `DESIGN.md` but without products yet: `movies-series`, `other-sports`, `mixed`.

---

## 5. Customer Journey & Functional Requirements

### 5.1 Product Discovery
- **Homepage Narrative** (**Implemented**, static data): Hero -> Fandom Discovery (`#fandoms`) -> Illuminated Frame Interactive Simulation (`#illuminated-feature`) -> 3D Figure Craft Showcase (`#figure-feature`) -> New Drops Filterable Grid (`#new-drops`) -> Wall of Fame Preview (`#wall-of-fame`) -> Warm Ivory Brand Story (`#brand-story`) -> Drop Alert Signup.
- **Shop / All Products (`/shop`)** (**Implemented**, live Supabase query): Filter by format (`productType`), fandom (`fandomSlug`), price presets, stock availability (`inStockOnly`), inline keyword search, and sorting (`featured`, `newest`, `price-asc`, `price-desc`, `popularity`), plus mobile slide-over filter drawer and active filter chips.
- **Navbar Expandable Search** (**Implemented**): Redirects to `/shop?search=...`.
- **Dedicated Collection Pages (`/collections/[slug]`) & `/new-drops`** (**Planned**): Currently handled via `/shop?fandom=...` and `/#new-drops`.

### 5.2 Product Detail, Variants & Customization
- **Product Detail Page (`/products/[slug]`)** (**Implemented**, live Supabase query):
  - Multi-image `ProductGallery` with thumbnails, mobile swipe arrows, fullscreen zoom modal, and `LIGHT OFF` / `LIGHT ON` state toggle for `illuminated-frame` products.
  - `ProductInfo` with dynamic pricing across `sizes` (e.g., Standard vs. Gallery Grand vs. Unframed Sheet) and `variants` (e.g., Charcoal Aluminum vs. Obsidian Ash Wood `+₹500`).
  - Quantity selector (`1`–`10`), stock status badge (`In Stock` vs. `Sold Out • Waitlist Open`), physical specs / What's in the Box / Packaging accordions, and "Pair It With" complementary products.
- **Waitlist / Out-of-Stock Notify Me** (**Planned**): Sold-out items disable `Add to Bag`, and `ProductCard` shows `"JOIN WAITLIST →"`, but no waitlist capture form exists yet.
- **Customer Reviews & Ratings** (**Planned**): Mentioned in `DESIGN.md`; not yet implemented in DB or UI.

### 5.3 Shopping Cart & Wishlist
- **Cart (`StoreContext` + `CartDrawer`)** (**Implemented**, `localStorage`):
  - Unique line-item keys composed of `${product.id}-${sizeId}-${variantId}`.
  - Live free-shipping progress bar (`₹2,500` threshold; `₹199` standard shipping below threshold).
  - Quantity increment/decrement/removal and handoff to `/checkout`.
- **Wishlist (`StoreContext`)** (**Partially Implemented**, `localStorage`):
  - Heart toggle on `ProductCard` and `ProductInfo` saves product IDs in `afterhours_wishlist_v1` and shows a navbar indicator dot.
  - **Gap**: No dedicated `/wishlist` page exists; desktop Heart icon links to `/shop`, and mobile drawer has a hardcoded `WISHLIST (1)` link to `#wishlist`.
- **Coupon / Promo Codes** (**Planned**): Mentioned in `DESIGN.md`; not implemented in cart or `/api/checkout`.

### 5.4 Checkout & Payment Experience
- **Guest Checkout (`/checkout` + `POST /api/checkout`)** (**Implemented — Order Persistence Only**):
  - Collects Indian contact details (name, email, 10-digit Indian mobile) and delivery address (street, optional apartment, city, state/UT, 6-digit PIN code) with inline validation.
  - Submits item IDs, quantities, `sizeId`, and `variantId` to `/api/checkout`.
  - Server recomputes prices from `public.products`, calculates shipping, persists `orders` (`status: 'pending'`, `payment_status: 'unpaid'`) and `order_items`, and displays `OrderConfirmationView` with an honest Phase 2 notice that Razorpay is pending.
- **Razorpay Payment & Verification** (**Planned — Phase 2C / Phase 3**):
  - Create Razorpay order on server, launch Razorpay Checkout modal in browser, verify HMAC-SHA256 payment signature on server, and reconcile async payment events via webhook.

### 5.5 Order Management & Customer Accounts
- **Customer Authentication & Profile (`/account`)** (**Planned**): Guest checkout only right now; Supabase Auth, saved addresses, and order history are future work.
- **Order Tracking & Fulfillment** (**Planned**): Tracking numbers, email notifications, and status transitions (`pending` -> `processing` -> `shipped` -> `delivered` / `cancelled`).

### 5.6 Wall of Fame Community Feature
- **Current State** (**Partially Implemented**):
  - `public.wall_of_fame` table and RLS policy (`is_approved = true`) exist in `SUPABASE_SETUP.md`, and 3 sample items are seeded by `scripts/seed.mjs`.
  - `WallOfFamePreview.tsx` renders the 3 mock items from `src/data/mock-data.ts` with client-only like toggling and placeholder `#wall-of-fame-full` / `#submit-setup` links.
- **Planned**: Live Supabase query, dedicated `/wall-of-fame` gallery, authenticated photo/video upload (Supabase Storage), moderation queue, server-backed voting with abuse prevention, and contest leaderboard.

### 5.7 Drop Alert Signup & Legal/Support Pages
- **Drop Alert Signup (`DropAlertSignup.tsx`)** (**Partially Implemented**): Form UI works locally (`submitted` state) without backend persistence.
- **Policies, FAQ, About, Contact** (**Planned**): Footer links (`#privacy`, `#terms`, `#returns`, `#support`) and `#about` are placeholders.

### 5.8 Admin Dashboard (**Planned**)
- Manage products, variants, stock, collections, homepage hero/announcement content, orders/fulfillment, and Wall of Fame moderation without code changes, protected by server-enforced RBAC.

---

## 6. Non-Functional Requirements

- **Security**: Zero client trust for pricing/totals/payment status; `SUPABASE_SERVICE_ROLE_KEY` isolated to server runtime; strict RLS on `orders` and `order_items`.
- **Performance & Resilience**: Server-rendered catalog/product pages via Supabase (`src/lib/supabase/products.ts`) with explicit user-recoverable error states when DB is unreachable; Next.js `next/image` optimization.
- **Accessibility**: Semantic landmarks, keyboard focus rings (`focus-visible:ring-[#D94A36]`), `aria-pressed` toggles, `aria-invalid`/`aria-describedby` form errors, and `prefers-reduced-motion` support.
- **Responsiveness**: Mobile-first drawers for navigation (`Navbar`) and filters (`ShopContent`), desktop 4-column grids, sticky order summary on `/checkout`.

---

## 7. MVP Scope vs. Future Expansion

| Scope Tier | Capabilities |
|---|---|
| **Current MVP (Implemented — Phase 2B)** | Homepage narrative, `/shop` live catalog + filters, `/products/[slug]` with dual-state reveal & variant selector, local cart/wishlist, guest `/checkout` with authoritative server pricing & PostgreSQL order persistence |
| **Launch-Blocking MVP Additions (Phase 2C / 3)** | Razorpay payment creation/verification/webhooks, live DB-backed homepage/Wall of Fame, drop alert & waitlist persistence, legal/shipping policy pages, basic order confirmation email, rate limiting |
| **Post-Launch Expansion** | Supabase Auth & `/account` order history, Admin CMS/Orders dashboard, automated inventory decrement, full Wall of Fame uploads/moderation/contests, customer reviews, bundles & coupons |

---

## 8. Acceptance Criteria & Success Metrics

### Key Acceptance Criteria (Next Milestone: Phase 2C)
- Orders cannot be marked `paid` without server-side Razorpay signature verification (`crypto.timingSafeEqual`) matching the database `total_amount`.
- Webhook endpoint verifies `X-Razorpay-Signature` against raw request body and handles duplicate/out-of-order events idempotently.
- Cart only clears after payment confirmation (or order state clearly distinguishes unpaid vs. paid orders).

### Target Success Metrics (Post-Launch)
- Checkout form-to-order completion rate and payment verification success rate (> 98% reconciliation between Razorpay captures and `orders.payment_status = 'paid'`).
- Zero price-mismatch or orphaned-order incidents.
- Storefront Core Web Vitals (LCP < 2.5s on mobile) and Wall of Fame repeat submission/engagement rate.
