# Technical Architecture — Afterhours Collective

This document describes the **actual implemented architecture** (`Phase 2B`) and clearly distinguishes **planned architecture** (`Phase 2C / Phase 3+`).

---

## 1. Technology Stack (Actual Versions)

| Component | Technology | Version | Notes |
|---|---|---|---|
| Fullstack Framework | Next.js (App Router) | `16.4.2` | `cacheComponents: true`, `partialPrefetching: true` in `next.config.ts`; production build uses `next build --webpack` |
| UI Library | React / React DOM | `19.3.0` | Server Components by default; explicit `"use client"` boundaries |
| Language | TypeScript | `5.9.3` | `strict: true`, path alias `@/*` -> `./src/*` |
| Styling | Tailwind CSS + `@tailwindcss/turbopack` | `4.3.3` | `@theme` tokens in `src/app/globals.css` |
| Icons | `lucide-react` | `1.58.0` | UI, navigation, and status icons |
| Database / BaaS | `@supabase/supabase-js` | `2.118.0` | Managed PostgreSQL + Row-Level Security |
| Linting | ESLint + `eslint-config-next` | `9.39.5` / `16.4.2` | Core Web Vitals + TypeScript rules |
| Runtime | Node.js / npm | `v24.1.0` / `11.3.0` | Verified locally |

---

## 2. Frontend & Next.js App Router Structure

### Route Inventory

| Route | Component Type | Data Source | Status |
|---|---|---|---|
| `/` (`src/app/page.tsx`) | Server Component wrapper composing 8 section components | Static `src/data/mock-data.ts` | **Implemented** (Static data; not yet DB-backed) |
| `/shop` (`src/app/shop/page.tsx`) | Server Component (`export const instant = false;`) + `ShopContent` Client Component | Live Supabase via `getProducts()` (`anon` key) | **Implemented** |
| `/products/[slug]` (`src/app/products/[slug]/page.tsx`) | Server Component (`export const instant = false;`) + `ProductGallery` / `ProductInfo` Client Components | Live Supabase via `getProductBySlug()` + `getProducts()`; `generateStaticParams()` falls back to `mockProducts` if DB unconfigured at build time | **Implemented** |
| `/checkout` (`src/app/checkout/page.tsx`) | Server metadata wrapper + `CheckoutContent` Client Component | Client `StoreContext` cart -> `POST /api/checkout` | **Implemented** (Order creation only; payment pending) |
| `/not-found` (`src/app/not-found.tsx`) | Server Component | Static copy | **Implemented** |
| `POST /api/checkout` (`src/app/api/checkout/route.ts`) | Next.js Route Handler | Supabase via `createAdminClient()` (`service_role` key) | **Implemented** |
| `/api/payments/*`, `/account`, `/wall-of-fame`, `/admin` | — | — | **Planned** |

### Server vs. Client Component Boundaries

- **Server Components**:
  - `src/app/layout.tsx`: Loads `Oswald` and `Inter` via `next/font/google`, wraps app in `StoreProvider` and global chrome (`AnnouncementBar`, `Navbar`, `Footer`, `CartDrawer`, `ToastNotification`).
  - `src/app/page.tsx`, `src/app/shop/page.tsx`, `src/app/products/[slug]/page.tsx`, `src/app/checkout/page.tsx`, `src/app/not-found.tsx`.
  - Pure display home sections (`HeroSection`, `FandomDiscovery`, `FigureFeature`, `BrandStory`) and `Footer`, `Badge`, `Button`, `PriceTag`, `SectionHeading` do not declare `"use client"`.
- **Client Components (`"use client"`)**:
  - `StoreContext.tsx`: Cart, wishlist, cart drawer state, toast notifications (`localStorage` backed).
  - `Navbar.tsx`, `AnnouncementBar.tsx`, `CartDrawer.tsx`, `Toast.tsx`.
  - Interactive home sections: `IlluminatedFrameFeature.tsx`, `NewDrops.tsx`, `WallOfFamePreview.tsx`, `DropAlertSignup.tsx`.
  - `ShopContent.tsx` (URL params + client filtering/sorting + mobile filter drawer).
  - `ProductCard.tsx`, `ProductGallery.tsx`, `ProductInfo.tsx`.
  - `CheckoutContent.tsx` (form validation, `/api/checkout` fetch, confirmation view).

---

## 3. State Management & Data Fetching

- **Client State (`src/context/StoreContext.tsx`)**:
  - Persists `cart` under `localStorage` key `afterhours_cart_v1` and `wishlist` under `afterhours_wishlist_v1`.
  - Line item identity: `${product.id}-${selectedSize?.id || "default"}-${selectedVariant?.id || "default"}`.
  - Note: Client `unitPrice` in `StoreContext` is for **display estimation only**; `/api/checkout` completely ignores client prices.
- **Server Data Fetching (`src/lib/supabase/products.ts`)**:
  - `getProducts()` and `getProductBySlug(slug)` call `createServerClient()` (`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `persistSession: false`).
  - Returns `{ data, error }` cleanly.
  - **Fail-Loud Policy**: On `/shop` and `/products/[slug]`, if Supabase is unconfigured or errors, the page displays a structured error card (`Catalog Unavailable` / `Collectible Unavailable`) rather than silently serving mock data.
  - Note: `ShopContent.tsx` still accepts `initialProducts?: Product[]` with `mockProducts` fallback only if `initialProducts` is `undefined` (when `ShopPage` passes `products ?? []`, an empty array is passed instead).

---

## 4. Overall System Architecture

```mermaid
flowchart TD
    Browser["Customer Browser (React 19 + StoreContext localStorage)"]
    NextApp["Next.js 16 App Router Server (Node.js)"]
    HomeStatic["Static Mock Data (src/data/mock-data.ts)"]
    CheckoutAPI["POST /api/checkout (Route Handler)"]
    SupabaseAnon["Supabase Client (anon key, RLS enforced)"]
    SupabaseAdmin["Supabase Admin Client (service_role key, RLS bypass)"]
    Postgres[("Supabase PostgreSQL: products, orders, order_items, wall_of_fame")]
    Razorpay["Razorpay Payment Gateway (PLANNED - Phase 2C/3)"]
    WebhookAPI["POST /api/webhooks/razorpay (PLANNED - Phase 2C/3)"]

    Browser -->|"GET /, /shop, /products/slug"| NextApp
    NextApp -->|"Home sections (Current)"| HomeStatic
    NextApp -->|"Catalog & PDP queries"| SupabaseAnon
    SupabaseAnon -->|"Public SELECT"| Postgres

    Browser -->|"POST items, customer, shipping"| CheckoutAPI
    CheckoutAPI --> SupabaseAdmin
    SupabaseAdmin -->|"1. Read authoritative prices & stock"| Postgres
    SupabaseAdmin -->|"2. Insert pending/unpaid order + items"| Postgres

    Browser -.->|"PLANNED: Checkout Modal"| Razorpay
    Razorpay -.->|"PLANNED: Webhook events"| WebhookAPI
    WebhookAPI -.->|"PLANNED: Verify signature & mark paid"| Postgres
```

---

## 5. Customer Shopping Journey

```mermaid
flowchart LR
    A["Homepage /"] --> B["Shop Catalog /shop (Live Supabase)"]
    B --> C["Product Detail /products/slug (Live Supabase)"]
    C --> D["Select Size & Variant + Add to Bag"]
    D --> E["CartDrawer (localStorage)"]
    E --> F["Guest Checkout /checkout"]
    F --> G["POST /api/checkout -> Order Persisted (pending / unpaid)"]
    G --> H["Order Confirmation View (Payment Pending Notice)"]
    H -.-> I["PLANNED: Razorpay Payment & Signature Verification"]
```

---

## 6. Implemented Checkout & Order Creation Sequence (Phase 2B)

```mermaid
sequenceDiagram
    actor User
    participant UI as CheckoutContent (Client)
    participant API as POST /api/checkout (Server)
    participant DB as Supabase PostgreSQL

    User->>UI: Fill Contact & Indian Shipping Form, Submit
    UI->>UI: Client-side field validation (phone, email, 6-digit PIN)
    UI->>API: POST { items: [{productId, quantity, sizeId, variantId}], customer, shipping }
    API->>API: Validate JSON, customer fields, shipping fields, item quantities (1..10)
    API->>DB: SELECT * FROM products WHERE id IN (...) [service_role]
    DB-->>API: Authoritative product rows (price, sizes, variants, in_stock)
    API->>API: Verify all products exist & in_stock = true
    API->>API: Compute authoritative unitPrice, subtotal, shipping (>=2500 free else 199), total
    API->>DB: INSERT INTO orders (status='pending', payment_status='unpaid')
    alt orders insert fails
        DB-->>API: Error
        API-->>UI: 500 JSON error
    else orders insert succeeds
        API->>DB: INSERT INTO order_items
        alt order_items insert fails
            API->>DB: DELETE FROM orders WHERE id = orderId (Rollback guard)
            API-->>UI: 500 JSON error
        else order_items insert succeeds
            API-->>UI: 200 { success: true, order: { orderId, totals, status, ... } }
            UI->>UI: Clear localStorage cart & render OrderConfirmationView
        end
    end
```

---

## 7. Planned Payment Verification Workflow (Phase 2C / Phase 3)

> **Not yet implemented.** Target architecture for Razorpay integration:

```mermaid
sequenceDiagram
    actor User
    participant UI as Checkout UI (Planned)
    participant OrderAPI as POST /api/checkout (Updated)
    participant VerifyAPI as POST /api/payments/razorpay/verify (Planned)
    participant Webhook as POST /api/webhooks/razorpay (Planned)
    participant RZP as Razorpay API
    participant DB as Supabase PostgreSQL

    User->>UI: Submit shipping details
    UI->>OrderAPI: Create order (server computes total)
    OrderAPI->>DB: Persist order (pending / unpaid)
    OrderAPI->>RZP: Create Razorpay Order (amount in paise = total * 100)
    RZP-->>OrderAPI: razorpay_order_id
    OrderAPI->>DB: Store razorpay_order_id on orders row
    OrderAPI-->>UI: Return orderId, razorpayOrderId, keyId, amount
    UI->>RZP: Open Razorpay Checkout Modal
    RZP-->>UI: { razorpay_payment_id, razorpay_order_id, razorpay_signature }
    UI->>VerifyAPI: Submit Razorpay payment response
    VerifyAPI->>VerifyAPI: Compute HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
    VerifyAPI->>DB: Update order payment_status='paid', status='processing', payment_id (idempotent)
    VerifyAPI-->>UI: Payment verified -> Paid Confirmation View
    RZP-->>Webhook: Async payment.captured / payment.failed
    Webhook->>Webhook: Verify X-Razorpay-Signature against raw body
    Webhook->>DB: Reconcile order & payment_events idempotently
```

---

## 8. Error Handling, Deployment & Scalability

### Error Handling
- **Catalog / Product Pages**: Explicit error UI with retry link (`Catalog Unavailable` / `Collectible Unavailable`) when Supabase returns an error or missing config.
- **Checkout API**: Validates payloads early (`400`), missing config (`503`), missing catalog (`404`), DB errors (`500`), logs server errors via `console.error`, and returns sanitized error messages to the client without stack traces.
- **Client Checkout**: Recoverable error banner (`Order Placement Failed`) with dismiss button; keeps form inputs and cart intact on failure.

### Deployment Architecture
- **Target Hosting**: Vercel (Next.js App Router) + Supabase Cloud (recommended region `South Asia (Mumbai)` per `SUPABASE_SETUP.md`). No `vercel.json` or `Dockerfile` is currently committed.
- **Next.js 16 Config**: `next.config.ts` sets `cacheComponents: true` and `partialPrefetching: true`. Dynamic pages use `export const instant = false;`. Note that `npm run build` explicitly passes `--webpack`.

### Scalability Considerations & Current Limits
- **Application-level Rollback vs. SQL RPC**: Currently `POST /api/checkout` uses a compensating `DELETE` if `order_items` insertion fails. Under high concurrency or stock decrementing, this should migrate to a PostgreSQL RPC function (`BEGIN ... COMMIT`) with row-level locking (`SELECT ... FOR UPDATE`).
- **Inventory Counts**: Currently `products.in_stock` is a boolean, not an integer stock quantity (`stock_count`). Limited editions (`Batch 01 • 150 Units`) cannot automatically decrement inventory yet.
- **Home & Search Scaling**: `ShopContent` currently fetches all products and filters in client memory (`useMemo`). Acceptable for 12–100 items; pagination and server-side query filtering will be needed as the catalog grows.
