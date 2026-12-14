# Database Documentation — Afterhours Collective

## 1. Schema Source of Truth & Deployment Verification Boundary

> **Important Distinction (Repository-Defined vs. Confirmed Deployed Schema)**:
> - **Repository-Defined Schema**: Defined in [`SUPABASE_SETUP.md`](../SUPABASE_SETUP.md) (lines 43–139) and typed in [`src/lib/supabase/types.ts`](../src/lib/supabase/types.ts).
> - **Confirmed Deployed Schema**: **Not independently inspected** during this handover (the documentation environment does not inspect the remote Supabase instance). Git history shows commit `d4cd7e0` (*Configure Supabase database and seed store data*) and commit `7cd6e08` (*Phase 2B: Persistent order creation*), and `.env.local` exists locally (contents not read). Before altering tables or adding Phase 2C columns, inspect the live Supabase Dashboard or run `node scripts/test-order.mjs` locally.

- **Migration Files**: There is currently **no `supabase/migrations/` directory** or `.sql` file in the repository. All DDL and RLS statements live inline in [`SUPABASE_SETUP.md`](../SUPABASE_SETUP.md). Future schema changes (such as Razorpay payment columns) should be tracked as numbered `.sql` migrations in `supabase/migrations/` while keeping `SUPABASE_SETUP.md` and `src/lib/supabase/types.ts` synchronized.

---

## 2. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    PRODUCTS {
        text id PK
        text title
        text slug UK
        text fandom
        text fandom_slug
        text product_type
        text product_type_label
        numeric price
        numeric original_price
        text edition_note
        text badge
        boolean is_new_drop
        boolean is_limited
        boolean in_stock
        jsonb images
        jsonb gallery
        jsonb sizes
        jsonb variants
        text dimensions
        text material
        text finish
        jsonb specs
        text[] whats_included
        text short_description
        text long_description
        int popularity
        timestamptz created_at
    }

    ORDERS {
        text id PK
        text customer_name
        text customer_email
        text customer_phone
        jsonb shipping_address
        numeric subtotal
        numeric shipping_cost
        numeric total_amount
        text status
        text payment_status
        text payment_id
        timestamptz created_at
    }

    ORDER_ITEMS {
        text id PK
        text order_id FK
        text product_id
        text title
        int quantity
        numeric unit_price
        jsonb selected_size
        jsonb selected_variant
        timestamptz created_at
    }

    WALL_OF_FAME {
        text id PK
        text title
        text collector_name
        text collector_handle
        text location
        text image_url
        text[] tagged_product_titles
        int likes_count
        text featured_quote
        boolean is_verified_setup
        boolean is_approved
        timestamptz created_at
    }

    ORDERS ||--|{ ORDER_ITEMS : "contains (ON DELETE CASCADE)"
    PRODUCTS ||--o{ ORDER_ITEMS : "referenced by id (app-validated)"
```

> Note: `order_items.product_id` is currently `TEXT NOT NULL` without a formal PostgreSQL `FOREIGN KEY` constraint to `products(id)`. Referential integrity is enforced in application code by `POST /api/checkout`.

---

## 3. Tables, Columns, Data Types & Constraints

### 3.1 `public.products`
Stores the product catalog. Seeded with 12 products via `scripts/seed.mjs`.

| Column | PostgreSQL Type | Constraints / Default | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | e.g., `prod-itachi-reveal` |
| `title` | `TEXT` | `NOT NULL` | Display title |
| `slug` | `TEXT` | `UNIQUE NOT NULL` | URL identifier for `/products/[slug]` |
| `fandom` | `TEXT` | `NOT NULL` | Human-readable fandom label |
| `fandom_slug` | `TEXT` | `NOT NULL` | Matches `FandomCategory` |
| `product_type` | `TEXT` | `NOT NULL` | Matches `ProductType` |
| `product_type_label` | `TEXT` | `NOT NULL` | Display format label |
| `price` | `NUMERIC` | `NOT NULL` | Authoritative base price in INR |
| `original_price` | `NUMERIC` | Nullable | Optional strikethrough MSRP |
| `edition_note` | `TEXT` | Nullable | e.g., `Batch 01 • 150 Units Serialized` |
| `badge` | `TEXT` | Nullable | Badge text |
| `is_new_drop` | `BOOLEAN` | `DEFAULT false` | Featured drop flag |
| `is_limited` | `BOOLEAN` | `DEFAULT false` | Limited run flag |
| `in_stock` | `BOOLEAN` | `DEFAULT true` | Availability flag checked at checkout |
| `images` | `JSONB` | `NOT NULL` | `{ primary, secondary?, lit?, unlit?, alt }` |
| `gallery` | `JSONB` | Nullable | Array of `{ url, label, alt, lightingState? }` |
| `sizes` | `JSONB` | Nullable | Array of `{ id, label, dimensions, price }` (authoritative per-size price) |
| `variants` | `JSONB` | Nullable | Array of `{ id, name, priceDelta? }` (authoritative price delta) |
| `dimensions` | `TEXT` | Nullable | Default dimensions text |
| `material` | `TEXT` | Nullable | Material summary |
| `finish` | `TEXT` | Nullable | Finish summary |
| `specs` | `JSONB` | Nullable | Array of `{ label, value }` |
| `whats_included` | `TEXT[]` | Nullable | Box contents list |
| `short_description` | `TEXT` | `NOT NULL` | Card & summary copy |
| `long_description` | `TEXT` | Nullable | PDP narrative |
| `popularity` | `INT` | `DEFAULT 0` | Used for `ORDER BY popularity DESC` |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT now()` | Creation timestamp |

### 3.2 `public.orders`
Stores customer orders created by `POST /api/checkout`.

| Column | PostgreSQL Type | Constraints / Default | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | App-generated (`AH-<base36_ts>-<rand4>`) |
| `customer_name` | `TEXT` | `NOT NULL` | Trimmed full name |
| `customer_email` | `TEXT` | `NOT NULL` | Lowercased email |
| `customer_phone` | `TEXT` | `NOT NULL` | 10-digit Indian mobile |
| `shipping_address` | `JSONB` | `NOT NULL` | `{ addressLine, apartment, city, state, pincode }` |
| `subtotal` | `NUMERIC` | `NOT NULL` | Server-computed INR subtotal |
| `shipping_cost` | `NUMERIC` | `NOT NULL DEFAULT 0` | `0` if `subtotal >= 2500`, else `199` |
| `total_amount` | `NUMERIC` | `NOT NULL` | `subtotal + shipping_cost` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'pending'` | Typed in TS as `"pending" \| "processing" \| "shipped" \| "delivered" \| "cancelled"` |
| `payment_status` | `TEXT` | `NOT NULL DEFAULT 'unpaid'` | Typed in TS as `"unpaid" \| "paid" \| "failed"` |
| `payment_id` | `TEXT` | Nullable | Reserved for payment gateway payment ID |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT now()` | Creation timestamp |

> **Planned Phase 2C Additions** (not yet in schema): `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`, `paid_at`, and a `payment_events` / webhook idempotency table, plus DB-level `CHECK` constraints on `status` and `payment_status`.

### 3.3 `public.order_items`
Line items belonging to an order.

| Column | PostgreSQL Type | Constraints / Default | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | App-generated (`${orderId}-item-${index + 1}`) |
| `order_id` | `TEXT` | `NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE` | Cascade delete enabled |
| `product_id` | `TEXT` | `NOT NULL` | References `products.id` logically |
| `title` | `TEXT` | `NOT NULL` | Snapshot of product title at purchase |
| `quantity` | `INT` | `NOT NULL DEFAULT 1` | Validated `1..10` in API |
| `unit_price` | `NUMERIC` | `NOT NULL` | Authoritative unit price snapshot |
| `selected_size` | `JSONB` | Nullable | `{ id, label, dimensions?, price }` |
| `selected_variant` | `JSONB` | Nullable | `{ id, name, priceDelta? }` |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT now()` | Creation timestamp |

### 3.4 `public.wall_of_fame`
Community setup submissions.

| Column | PostgreSQL Type | Constraints / Default | Notes |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | e.g., `wof-1` |
| `title` | `TEXT` | `NOT NULL` | Setup title |
| `collector_name` | `TEXT` | `NOT NULL` | Display name |
| `collector_handle` | `TEXT` | `NOT NULL` | Social/community handle |
| `location` | `TEXT` | `NOT NULL` | City/Country |
| `image_url` | `TEXT` | `NOT NULL` | Setup photo path/URL |
| `tagged_product_titles` | `TEXT[]` | `DEFAULT '{}'` | Featured product titles |
| `likes_count` | `INT` | `DEFAULT 0` | Upvote counter |
| `featured_quote` | `TEXT` | `NOT NULL` | Collector quote |
| `is_verified_setup` | `BOOLEAN` | `DEFAULT false` | Verified buyer badge |
| `is_approved` | `BOOLEAN` | `DEFAULT false` | Controls public visibility via RLS |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT now()` | Creation timestamp |

---

## 4. Indexes

- **Primary Key / Unique Indexes (Implicit)**:
  - `products(id)`, `products(slug)` (`UNIQUE`)
  - `orders(id)`
  - `order_items(id)`
  - `wall_of_fame(id)`
- **Explicit Secondary Indexes**: None currently defined in `SUPABASE_SETUP.md`.
  - **Recommended Future Indexes**: `order_items(order_id)`, `orders(customer_email)`, `orders(created_at DESC)`, `orders(payment_status)`, `products(fandom_slug)`, `products(product_type)`, and `orders(razorpay_order_id)` (once added).

---

## 5. Row-Level Security (RLS) & Access Permissions

RLS is enabled on all 4 tables (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`):

| Table | `anon` / Public Role | `service_role` | Policy Defined in `SUPABASE_SETUP.md` |
|---|---|---|---|
| `public.products` | `SELECT` allowed (`USING (true)`) | Full access (RLS bypass + policies) | `"Public products are viewable by everyone"` |
| `public.wall_of_fame` | `SELECT` allowed only where `is_approved = true` | Full access | `"Approved Wall of Fame posts are viewable by everyone"` |
| `public.orders` | **No access** (0 rows readable/writable) | Full access | `"Service role manages orders"` (`auth.role() = 'service_role'`) |
| `public.order_items` | **No access** (0 rows readable/writable) | Full access | `"Service role manages order items"` (`auth.role() = 'service_role'`) |

---

## 6. Database Functions, RPCs & Transactional Order Creation

- **Database Functions / RPCs**: **None currently implemented** (`Functions: { [_ in never]: never }` in `src/lib/supabase/types.ts`).
- **Current Order Atomicity (`src/app/api/checkout/route.ts`)**:
  - Uses application-level compensating rollback: inserts into `orders` first; then inserts all `order_items`; if `order_items` insert fails, executes `DELETE FROM orders WHERE id = orderId`.
  - **Gap**: Not a single ACID PostgreSQL transaction. Under partial network failures between `orders` insert and `delete` cleanup, an orphaned order could theoretically survive. Moving this into a PostgreSQL `CREATE FUNCTION create_order_atomic(...)` RPC is recommended for production hardening.

---

## 7. Order Status Lifecycle

| Field | Values (`src/lib/supabase/types.ts`) | Current Implemented Transitions | Planned Transitions (Phase 2C+) |
|---|---|---|---|
| `status` | `pending`, `processing`, `shipped`, `delivered`, `cancelled` | Set to `'pending'` on creation | `'pending'` -> `'processing'` (on payment) -> `'shipped'` -> `'delivered'`, or `'cancelled'` |
| `payment_status` | `unpaid`, `paid`, `failed` | Set to `'unpaid'` on creation | `'unpaid'` -> `'paid'` (on signature/webhook verification) or `'failed'` |

---

## 8. Migration Execution Order & Seed Data

Because no `supabase/migrations/` files exist yet, execute the SQL in [`SUPABASE_SETUP.md`](../SUPABASE_SETUP.md) in this exact order:

1. **Create Tables** (order matters because `order_items` references `orders`):
   1. `public.products`
   2. `public.orders`
   3. `public.order_items` (`REFERENCES public.orders(id) ON DELETE CASCADE`)
   4. `public.wall_of_fame`
2. **Enable Row-Level Security** on all 4 tables.
3. **Create RLS Policies** (`products` SELECT, `wall_of_fame` SELECT, `orders` service_role, `order_items` service_role).
4. **Seed Store Data** via `node scripts/seed.mjs` (idempotent `upsert` on `id` for 12 products and 3 `wall_of_fame` entries with `is_approved: true`).
5. **Verify Order Persistence** via `node scripts/test-order.mjs`.
