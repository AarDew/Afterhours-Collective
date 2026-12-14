# Development Setup — Afterhours Collective

Exact instructions for setting up and running Afterhours Collective locally.

---

## 1. Prerequisites

- **Node.js**: `v20+` (observed working runtime in current workspace: `v24.1.0`).
- **npm**: `10+` (observed: `11.3.0`; `package-lock.json` is committed, so use `npm`).
- **Git**: Any modern version.
- **Supabase Account**: Required for live `/shop`, `/products/[slug]`, and `/api/checkout` order persistence.

---

## 2. Clone & Install Dependencies

```bash
git clone https://github.com/AarDew/Afterhours-Collective.git
cd afterhours-collective
npm install
```

> Note: Do not install extra packages unless required by an approved task.

---

## 3. Environment Variables

Copy the placeholder template to `.env.local`:

```bash
cp .env.example .env.local
```

Populate `.env.local` (never commit this file):

| Variable | Required For | Purpose & Where to Find (Supabase Dashboard -> Project Settings -> API) |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Live catalog & checkout | Project URL (`https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `/shop` & `/products/[slug]` reads | Public `anon` key (safe for client/SSR under RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | `POST /api/checkout`, `seed.mjs`, `test-order.mjs` | Server-only `service_role` key (**bypasses RLS**; never prefix with `NEXT_PUBLIC_`) |

Verify `.env.example` contains **only** safe placeholders (`your-project-id`, `your-anon-key-here`, `your-service-role-key-here`). Note that `isSupabaseConfigured()` in `src/lib/supabase/server.ts` explicitly treats placeholder strings (`your-project-id`, `your-anon-key`, `your-service-role-key`) as unconfigured.

---

## 4. Supabase Database Setup & Seeding

1. Create a Supabase project (recommended region: `South Asia (Mumbai)` for Indian customers).
2. Open the **SQL Editor** in Supabase and run the full SQL script from [`SUPABASE_SETUP.md`](../SUPABASE_SETUP.md) (lines 43–139) to create `products`, `orders`, `order_items`, and `wall_of_fame`, enable RLS, and attach policies. See [`docs/DATABASE.md`](DATABASE.md) for the exact execution order.
3. Seed the catalog and sample Wall of Fame entries:
   ```bash
   node scripts/seed.mjs
   ```
   Expected output: `Successfully seeded 12 products into 'public.products'` and `3 wall of fame items into 'public.wall_of_fame'`.
4. Verify direct database order persistence & cascade cleanup:
   ```bash
   node scripts/test-order.mjs
   ```
   Expected output: inserts and retrieves a `TEST-*` order with 1 item, then deletes it cleanly.

---

## 5. Running & Building Locally

```bash
# Development server (http://localhost:3000)
npm run dev

# TypeScript strict check
npx tsc --noEmit

# ESLint check
npm run lint

# Production build (uses --webpack flag as configured in package.json)
npm run build

# Start production build locally
npm run start
```

---

## 6. Common Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `/shop` shows `Catalog Unavailable: Supabase database client is not configured.` | Missing `.env.local` or placeholder strings still present in `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Populate `.env.local` with real Supabase credentials and restart `npm run dev` |
| `/shop` loads 0 collectibles with no error | `public.products` table is empty | Run `node scripts/seed.mjs` |
| `POST /api/checkout` returns `503 Store checkout service is temporarily unconfigured` | Missing or placeholder `SUPABASE_SERVICE_ROLE_KEY` | Add `SUPABASE_SERVICE_ROLE_KEY` to `.env.local` and restart server |
| `AGENTS.md` shows unexpected diff after `npm run dev` | Next.js 16 `next dev` auto-maintains the `<!-- BEGIN:nextjs-agent-rules -->` block | Never delete that block from `AGENTS.md` |
| Build issues without `--webpack` | `package.json` explicitly configures `next build --webpack` alongside `turbopack` CSS rules in `next.config.ts` | Always run `npm run build` rather than raw `npx next build` |
