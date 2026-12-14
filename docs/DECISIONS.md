# Architectural Decision Records (DECISIONS.md)

Decisions documented below are grounded in repository code, commit history, `DESIGN.md`, and `SUPABASE_SETUP.md`. Where original discussion rationale was not preserved in the repository, it is explicitly marked **(Inferred)**.

---

## ADR-001: Next.js 16 App Router (`cacheComponents` + `partialPrefetching`)
- **Context**: Needed a full-stack React framework supporting SEO-friendly product pages, fast storefront navigation, and secure server-side Route Handlers for checkout/payments.
- **Chosen Approach**: Next.js `16.4.2` App Router with `cacheComponents: true` and `partialPrefetching: true` in `next.config.ts`, `export const instant = false;` on dynamic DB-backed routes (`/shop`, `/products/[slug]`), and `next build --webpack` in `package.json`.
- **Rationale**: Combines SSR/static generation for catalog discovery with co-located Node.js API Route Handlers (`/api/checkout`) under one TypeScript codebase. **(Inferred)** `--webpack` was added in commit `7cd6e08` to ensure deterministic production builds alongside Next 16 / Tailwind v4 config.
- **Trade-offs**: Next.js 16 introduces breaking caching/routing semantics (`AGENTS.md` Next.js rules) and requires checking `node_modules/next/dist/docs/` before modifying route configs.

## ADR-002: Supabase (PostgreSQL + RLS) as Backend & Catalog Store
- **Context**: Needed a relational database for products, orders, order line items, and future community/auth features without maintaining custom auth/DB servers.
- **Chosen Approach**: `@supabase/supabase-js` (`2.118.0`) with explicit `anon` (`createServerClient`) and `service_role` (`createAdminClient`) separation in `src/lib/supabase/server.ts`.
- **Rationale**: Documented in `SUPABASE_SETUP.md` — PostgreSQL provides relational integrity (`orders` -> `order_items` cascade delete) and Row-Level Security keeps `orders`/`order_items` completely inaccessible to public `anon` clients.
- **Trade-offs**: Schema currently lives in `SUPABASE_SETUP.md` rather than tracked migration files, and `orders` inserts currently rely on application-level rollback rather than a PostgreSQL RPC.

## ADR-003: Fail-Loud Catalog Queries Over Silent Mock Fallbacks
- **Context**: Early Phase 1 used `src/data/mock-data.ts` everywhere. In Phase 2B (`7cd6e08`), `/shop` and `/products/[slug]` were connected to Supabase.
- **Chosen Approach**: `getProducts()` and `getProductBySlug()` return `{ data, error }` and never fall back to `mockProducts` on DB failure (explicit comment in `src/lib/supabase/products.ts`). Pages render `Catalog Unavailable` / `Collectible Unavailable` error cards instead.
- **Rationale**: Prevents customers from browsing or attempting to purchase stale/fake mock catalog items if the production database is misconfigured or unreachable. Note that homepage sections (`NewDrops.tsx`, etc.) have not yet been migrated off `mock-data.ts`.
- **Trade-offs**: Local development requires valid Supabase credentials in `.env.local` to view `/shop` and `/products/[slug]`.

## ADR-004: Client-Side Cart & Wishlist via React Context + `localStorage`
- **Context**: Storefront needed persistent bag and wishlist functionality before customer authentication existed.
- **Chosen Approach**: `StoreProvider` (`src/context/StoreContext.tsx`) syncing `cart` (`afterhours_cart_v1`) and `wishlist` (`afterhours_wishlist_v1`) to `localStorage`.
- **Rationale**: **(Inferred)** Zero backend latency or auth friction for anonymous shoppers during Phase 1–2.
- **Trade-offs**: Cart/wishlist do not sync across devices, client `unitPrice` cannot be trusted at checkout, and synchronous `localStorage` initialization in `useState` risks SSR hydration mismatches.

## ADR-005: Guest Checkout First (India-Specific Validation)
- **Context**: Needed a low-friction purchase flow before building full Supabase Auth account management.
- **Chosen Approach**: Guest checkout at `/checkout` validating Indian mobile numbers (`/^[6-9]\d{9}$/`), 6-digit PIN codes, and 36 Indian states/UTs.
- **Rationale**: **(Inferred)** Reduces checkout abandonment for an initial India D2C launch while deferring account/order-history complexity to a later phase.
- **Trade-offs**: Buyers cannot view past orders online yet (`orders` has no `user_id` column or public lookup endpoint).

## ADR-006: Authoritative Server-Side Pricing & Order Persistence (Phase 2B)
- **Context**: Browser-submitted cart totals and prices can be trivially tampered with via DevTools or curl.
- **Chosen Approach**: `POST /api/checkout` accepts only `productId`, `quantity`, `sizeId`, and `variantId`, queries `public.products` via `createAdminClient()`, recomputes prices, variant deltas, and shipping (`>= ₹2,500` free, else `₹199`), and persists `orders` (`pending`/`unpaid`) + `order_items` with a compensating delete rollback guard.
- **Rationale**: Documented in `SUPABASE_SETUP.md` Section 5 — guarantees financial integrity before integrating a payment gateway.
- **Trade-offs**: Application-level rollback is weaker than an ACID PostgreSQL RPC, and unknown `sizeId`/`variantId` values currently fall back to base price instead of returning `400`.

## ADR-007: Phased Razorpay Payment Strategy (Order Persistence Before Gateway)
- **Context**: Needed to validate DB schema, server pricing, and order persistence before handling real money.
- **Chosen Approach**: Decoupled Phase 2B (persisting `pending`/`unpaid` orders with honest UI notice) from Phase 2C/3 (Razorpay Checkout, HMAC signature verification, and webhooks).
- **Rationale**: Aligns with `DESIGN.md` ("Do not imply payment integration or payment success in a static prototype") and simplifies testing order creation independently of payment gateway credentials.
- **Trade-offs**: Until Phase 2C is completed, live payments cannot be collected and submitted checkout orders remain unpaid.

## ADR-008: Dark Obsidian & Warm Ivory Collector Aesthetic (`DESIGN.md`)
- **Context**: Pop-culture merchandise sites often look like cluttered toy marketplaces or generic dark-mode SaaS templates.
- **Chosen Approach**: Two-family typography (`Oswald` display + `Inter` UI), Obsidian `#111111` / Charcoal `#1A1A1A` gallery canvas contrasted with Warm Ivory `#F5F2EC` editorial storytelling, restrained Ember Red `#D94A36`, `2px` sharp radii, and `prefers-reduced-motion` support.
- **Rationale**: Documented in `DESIGN.md` — positions physical posters, reveal frames, and resin figures as design-led interior objects ("affordable premium").
- **Trade-offs**: Requires disciplined editorial photography; currently 4 product images are reused across 12 catalog items until full photography is produced.
