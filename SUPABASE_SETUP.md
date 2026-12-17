# Supabase Backend Setup Guide — Afterhours Collective

This guide outlines the setup required to connect Afterhours Collective to a live Supabase PostgreSQL backend.

---

## 1. Supabase Project Creation

1. Go to [supabase.com](https://supabase.com) and sign in or create an account.
2. Click **New Project**.
3. Set your project details:
   - **Name**: `afterhours-collective`
   - **Database Password**: Generate and securely store a strong password.
   - **Region**: Choose the closest region to your primary audience (e.g., `South Asia (Mumbai)` for India).
4. Wait for the database provisioning to complete (1–2 minutes).

---

## 2. Environment Variables Configuration

In the Supabase Dashboard, navigate to **Project Settings &rarr; API**.

Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

Fill in the corresponding values:
- `NEXT_PUBLIC_SUPABASE_URL` comes from the project's **Connect** dialog.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` takes the publishable key from **Settings → API Keys**.
- `SUPABASE_SERVICE_ROLE_KEY` takes the secret key from **Settings → API Keys**. Keep it server-side.

The variable names also support the corresponding legacy keys in existing environments. See the [Supabase API key documentation](https://supabase.com/docs/guides/getting-started/api-keys).

> [!CAUTION]
> **Security Rule**: The `SUPABASE_SERVICE_ROLE_KEY` bypasses all Row-Level Security policies.
> Never prefix it with `NEXT_PUBLIC_` and never import it into client-side components (`"use client"`).

---

## 3. Database Schema Migration

Navigate to **SQL Editor** in your Supabase dashboard and run the following migration script to initialize the tables with Row-Level Security (RLS):

```sql
-- 1. Products Table
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  fandom TEXT NOT NULL,
  fandom_slug TEXT NOT NULL,
  product_type TEXT NOT NULL,
  product_type_label TEXT NOT NULL,
  price NUMERIC NOT NULL,
  original_price NUMERIC,
  edition_note TEXT,
  badge TEXT,
  is_new_drop BOOLEAN DEFAULT false,
  is_limited BOOLEAN DEFAULT false,
  in_stock BOOLEAN DEFAULT true,
  images JSONB NOT NULL,
  gallery JSONB,
  sizes JSONB,
  variants JSONB,
  dimensions TEXT,
  material TEXT,
  finish TEXT,
  specs JSONB,
  whats_included TEXT[],
  short_description TEXT NOT NULL,
  long_description TEXT,
  popularity INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Orders Table
CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  shipping_address JSONB NOT NULL,
  subtotal NUMERIC NOT NULL,
  shipping_cost NUMERIC NOT NULL DEFAULT 0,
  total_amount NUMERIC NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  payment_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Order Items Table
CREATE TABLE IF NOT EXISTS public.order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  title TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  unit_price NUMERIC NOT NULL,
  selected_size JSONB,
  selected_variant JSONB,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Wall of Fame Table
CREATE TABLE IF NOT EXISTS public.wall_of_fame (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  collector_name TEXT NOT NULL,
  collector_handle TEXT NOT NULL,
  location TEXT NOT NULL,
  image_url TEXT NOT NULL,
  tagged_product_titles TEXT[] DEFAULT '{}',
  likes_count INT DEFAULT 0,
  featured_quote TEXT NOT NULL,
  is_verified_setup BOOLEAN DEFAULT false,
  is_approved BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Grant explicit Data API access for projects without automatic table grants.
REVOKE ALL ON public.orders, public.order_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.products, public.wall_of_fame TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.products, public.wall_of_fame, public.orders, public.order_items TO service_role;

-- Enable Row-Level Security (RLS) on all tables
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wall_of_fame ENABLE ROW LEVEL SECURITY;

-- Public Read Policies
CREATE POLICY "Public products are viewable by everyone"
  ON public.products FOR SELECT USING (true);

CREATE POLICY "Approved Wall of Fame posts are viewable by everyone"
  ON public.wall_of_fame FOR SELECT USING (is_approved = true);

-- Orders: Service role has full access; anon users cannot read arbitrary orders
CREATE POLICY "Service role manages orders"
  ON public.orders FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "Service role manages order items"
  ON public.order_items FOR ALL USING (auth.role() = 'service_role');
```

---

## 4. Current Architecture & Fallback Behavior

* **Storefront Safety**:
  The application uses `isSupabaseConfigured()` in `src/lib/supabase/server.ts`.
  When environment variables are unconfigured or placeholder values are present, the client safely returns `null` without fabricating fake DB data.
  The storefront continues to use the existing static dataset in `src/data/mock-data.ts`.

---

## 5. Phase 2B: Persistent Order Creation & Atomicity

The checkout handler validates cart selections and calculates authoritative totals from the catalog. A single service-role-only RPC locks and checks the catalog snapshot, then writes the order and all line items in one PostgreSQL transaction.

### Apply the checkout RPC migration

1. Confirm the target project ref in the Supabase dashboard. Use an explicitly approved, isolated test project first. Apply to production only after owner approval.
2. On a fresh project, run the base schema SQL in section 3 first. On an existing project with the base tables, skip that step.
3. In the target project, open **SQL Editor → New query**, paste the entire [checkout migration](supabase/migrations/001_create_order_atomic.sql), and select **Run**. The migration is repeatable and reloads the PostgREST schema cache after commit.
4. Verify RPC execution permissions with the following query. The expected values are `false`, `false`, and `true`.

```sql
SELECT has_function_privilege('anon', 'public.create_order_atomic(jsonb,jsonb,jsonb)', 'EXECUTE') AS anon,
       has_function_privilege('authenticated', 'public.create_order_atomic(jsonb,jsonb,jsonb)', 'EXECUTE') AS authenticated,
       has_function_privilege('service_role', 'public.create_order_atomic(jsonb,jsonb,jsonb)', 'EXECUTE') AS service_role;
```

5. Run the authenticated service-role checkout smoke test in [Testing](docs/TESTING.md) against that project. Apply the migration before deploying the updated handler to each approved environment.

---

## 6. Seeding, Persistence Verification & Further Documentation

1. **Seed Catalog & Wall of Fame**:
   ```bash
   node scripts/seed.mjs
   ```
   Transpiles `src/data/mock-data.ts` in memory and upserts the 12 products into `public.products` and 3 approved entries into `public.wall_of_fame` using `SUPABASE_SERVICE_ROLE_KEY`.
2. **Verify Order Persistence & Cascade Cleanup on an explicitly approved test project**:
   ```bash
   node scripts/test-order.mjs
   ```
   Inserts a synthetic `TEST-*` order and `order_items` row directly via `SUPABASE_SERVICE_ROLE_KEY`, verifies the relational read, and deletes the parent order to confirm `ON DELETE CASCADE`.
3. **Detailed Documentation**:
   - Schema, indexes, constraints, ER diagram, and migration order: [`docs/DATABASE.md`](docs/DATABASE.md)
   - Security boundaries, RLS guarantees, and Phase 2C/3 Razorpay requirements: [`docs/SECURITY.md`](docs/SECURITY.md)

## 7. Configure a separate checkout test project

1. In the [Supabase dashboard](https://supabase.com/dashboard), choose **New project**. Name it `afterhours-collective-test`, generate a unique database password, and select a region. Wait for provisioning and confirm the Data API is enabled for this test project. Record its project ref from the project URL.
2. Open **SQL Editor → New query** in that project. Paste and run the entire base schema SQL block from section 3 once. Run the SQL from [`001_create_order_atomic.sql`](supabase/migrations/001_create_order_atomic.sql) in a second query. Run the privilege check in section 5 and confirm the expected values.
3. Use a dedicated local copy of the current source with the stabilization changes and without production environment files. In that copy, run `Copy-Item .env.example .env.local` in PowerShell. Open `.env.local` in a local editor and fill in these values using the test project's **Connect** dialog and **Settings → API Keys**.

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://<test-project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<test-publishable-key>
   SUPABASE_SERVICE_ROLE_KEY=<test-secret-key>
   ```

4. Confirm the URL includes the test ref, any preexisting Supabase environment variables in the launch shell are cleared, and `git check-ignore .env.local` lists the file. Restart the dev server after changing credentials. Keep the file out of chat and commits.
5. Run `npm ci` and `npm run dev` from the test copy. Follow the [checkout smoke test](docs/TESTING.md#phase-2b-checkout-smoke-test) using synthetic catalog and contact data. Verify rollback and RPC permissions before clearing the synthetic records. Use only the test ref for these steps.

## Phase 2C Razorpay Test Mode

The [Phase 2C migration and setup guide](docs/RAZORPAY_TEST.md) covers the test-only payment schema, service-role grants, and gateway settings. Apply migration 002 after migration 001 on the approved test project.
