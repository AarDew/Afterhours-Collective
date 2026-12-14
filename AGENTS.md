<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md — OpenAI Codex Instructions (Afterhours Collective)

> **Start here**: Read [`docs/HANDOVER.md`](docs/HANDOVER.md) first for the current milestone, known issues, and immediate next task.

## 1. Project Overview & Business Objectives

**Afterhours Collective** is an India-focused, design-led pop-culture physical collectibles e-commerce storefront (`INR / ₹`).
- **Tagline**: *YOUR WORLD. YOUR WALL. YOUR COLLECTION. — For the things you never outgrew.*
- **Core Product Lines**: Archival Art Posters (`poster`), Framed Art Posters (`framed-poster`), Dual-State Illuminated Reveal Frames (`illuminated-frame`), and 3D-Printed Display Figures (`figure`), with future support for `bundle`.
- **Business Goal**: Deliver an affordable-premium direct-to-consumer collectibles storefront with authoritative server-side order pricing, resilient Supabase persistence, Razorpay payment processing (Phase 2C / Phase 3), and an eventual collector community ("Wall of Fame") and admin CMS.

## 2. Technology Stack & Actual Versions

| Layer | Package / Tool | Version (`package.json` / Installed) |
|---|---|---|
| Framework | `next` (App Router, `cacheComponents: true`, `partialPrefetching: true`) | `16.4.2` |
| UI Runtime | `react`, `react-dom` | `19.3.0` |
| Language | `typescript` (`strict: true`) | `5.9.3` (spec `^5`) |
| Styling | `tailwindcss`, `@tailwindcss/turbopack` | `4.3.3` (spec `^4`) |
| Icons | `lucide-react` | `1.58.0` |
| Backend / DB | `@supabase/supabase-js` (PostgreSQL + RLS) | `2.118.0` |
| Linting | `eslint`, `eslint-config-next` | `9.39.5` / `16.4.2` |
| Node / npm | Observed local runtime | `v24.1.0` / `11.3.0` |

## 3. Repository Structure & Important Files

```text
afterhours-collective/
├── AGENTS.md                 # Agent rules & quick reference (this file)
├── DESIGN.md                 # Visual & UX design system source of truth
├── SUPABASE_SETUP.md         # Canonical SQL schema, RLS policies & setup steps
├── next.config.ts            # cacheComponents, partialPrefetching, turbopack CSS rules
├── .env.example              # Safe environment variable placeholders
├── scripts/
│   ├── seed.mjs              # Seeds public.products & public.wall_of_fame from mock-data.ts
│   └── test-order.mjs        # Direct Supabase persistence & cascade delete check
├── src/
│   ├── app/
│   │   ├── layout.tsx        # Root layout (Oswald + Inter fonts, StoreProvider, Chrome)
│   │   ├── globals.css       # Tailwind v4 @theme tokens & reduced-motion rules
│   │   ├── page.tsx          # Storefront homepage (currently uses static mock-data)
│   │   ├── shop/             # Catalog page (Server fetches Supabase) + ShopContent.tsx
│   │   ├── products/[slug]/  # Product detail page (Supabase + mock generateStaticParams fallback)
│   │   ├── checkout/         # Guest checkout page + CheckoutContent.tsx
│   │   └── api/checkout/route.ts # Authoritative pricing & order persistence API
│   ├── components/           # home/, layout/, product/, cart/, ui/
│   ├── context/StoreContext.tsx # Client cart & wishlist state (localStorage)
│   ├── data/mock-data.ts     # 12 sample products, fandom tiles, 3 Wall of Fame items
│   ├── lib/supabase/
│   │   ├── server.ts         # createServerClient (anon) & createAdminClient (service_role)
│   │   ├── products.ts       # getProducts(), getProductBySlug(), DB-to-domain mapper
│   │   └── types.ts          # Database TypeScript definitions
│   └── types/index.ts        # Domain TypeScript interfaces
└── docs/                     # Full engineering & product documentation
```

## 4. Development & Verification Commands

- `npm run dev` — Start local Next.js development server (`http://localhost:3000`).
- `npm run build` — Production build (`next build --webpack`). Note `--webpack` is explicit in `package.json`.
- `npm run start` — Start production server after build.
- `npm run lint` — Run ESLint (`eslint`).
- `npx tsc --noEmit` — Run TypeScript typecheck without emitting files.
- `node scripts/seed.mjs` — Upsert products & Wall of Fame rows into Supabase (requires `.env.local`).
- `node scripts/test-order.mjs` — Verify Supabase order & cascade item persistence (requires `.env.local`).

## 5. Coding Conventions & Architectural Constraints

- **Next.js 16 Rules**: Check `node_modules/next/dist/docs/` before modifying routing, caching, or Route Handlers. Respect `cacheComponents: true` and `export const instant = false;` on dynamic server-rendered pages (`/shop`, `/products/[slug]`).
- **Server vs. Client Boundaries**: Keep data fetching and secrets in Server Components or Route Handlers (`src/app/api/*`). Only use `"use client"` for interactive UI (`StoreContext`, `CartDrawer`, `ShopContent`, `CheckoutContent`, `ProductGallery`, `ProductInfo`, etc.).
- **TypeScript Strictness**: No `any` leaks; update both `src/types/index.ts` and `src/lib/supabase/types.ts` when changing schemas. Use `@/*` path alias for `./src/*`.
- **Honest Fallbacks**: `/shop` and `/products/[slug]` intentionally render explicit database error states rather than silently masking backend failures with mock data. Preserve that behavior.
- **No Unrelated Refactors**: Only touch files required by the active task; do not install new packages or redesign existing UI unless explicitly requested.

## 6. Design System Requirements (Summary)

Refer to [`DESIGN.md`](DESIGN.md) as the visual source of truth:
- **Palette**: Obsidian `#111111`, Charcoal `#1A1A1A`, Warm Ivory `#F5F2EC` (for editorial contrast sections like `BrandStory`), Muted Stone `#D8D2C8`, Ember Red `#D94A36` (sparingly for primary CTAs & active indicators), Soft Grey `#8D8D8D`, White `#FFFFFF`.
- **Typography**: `Oswald` (`--font-display`, uppercase display headings) + `Inter` (`--font-sans`, clean body/metadata).
- **Geometry & Motion**: Sharp/subtle `rounded-[2px]` corners, `1px` dark borders (`#242424`/`#2E2E2E`), restrained hover zoom, strict `prefers-reduced-motion` compliance. Avoid neon outlines, glassmorphic cards, fake scarcity, or fabricated social proof.

## 7. Database, Security & Environment Rules

- **Never Expose Secrets**: `SUPABASE_SERVICE_ROLE_KEY` (and future `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) must **never** have a `NEXT_PUBLIC_` prefix, be imported in `"use client"` files, or be logged/committed.
- **Admin Client Guard**: Only use `createAdminClient()` in server routes/actions (`src/lib/supabase/server.ts` throws if `typeof window !== "undefined"`).
- **Authoritative Server Pricing**: **Never** trust client-submitted prices, shipping costs, totals, or payment statuses. Always recompute from `public.products` on the server.
- **RLS Least Privilege**: Public `anon` has read-only access to `public.products` and approved `public.wall_of_fame` rows, and zero access to `orders` / `order_items`.
- **Environment Files**: Never commit `.env.local`. Keep `.env.example` strictly limited to safe placeholders.

## 8. Agent Behavior & Workflow

1. **Inspect before editing**: Read only the relevant target files and docs; avoid unnecessary full-repo scans to minimize token consumption.
2. **Incremental delivery**: Implement one scoped phase/task at a time; preserve existing working storefront, cart, and Phase 2B checkout behavior.
3. **New feature checklist**:
   - Check [`docs/ROADMAP.md`](docs/ROADMAP.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
   - Update schema/types (`SUPABASE_SETUP.md`, `src/lib/supabase/types.ts`, `src/types/index.ts`) if data changes.
   - Implement server validation & Route Handler logic before wiring client UI.
   - Verify with `npx tsc --noEmit`, `npm run lint`, and `npm run build` (plus targeted manual/script checks).
4. **Git workflow**: Do **not** commit or push without explicit user authorization. Keep `AGENTS.md`'s Next.js block intact.
5. **Definition of Done**:
   - Code compiles cleanly (`npx tsc --noEmit`), lints (`npm run lint`), and builds (`npm run build`).
   - Security invariants hold (no client-trusted prices/statuses, no leaked secrets).
   - Final report states exact changed files, verification commands actually executed and their outcomes, and any blockers or unverified paths.

## 9. Documentation Map

- [`docs/HANDOVER.md`](docs/HANDOVER.md) — Primary onboarding & next-task brief for Codex
- [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) — Implemented vs. pending status & Git state
- [`docs/PRD.md`](docs/PRD.md) — Product vision, requirements & scope
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System architecture & sequence diagrams
- [`docs/DATABASE.md`](docs/DATABASE.md) — Supabase schema, RLS, ER diagram & migrations
- [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) — Implemented (`/api/checkout`) & planned endpoints
- [`docs/SECURITY.md`](docs/SECURITY.md) — Threat model, validation, Razorpay & webhook rules
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — Prioritized phases from Phase 2C (Razorpay) onward
- [`docs/TESTING.md`](docs/TESTING.md) — Test strategy, verification logs & edge cases
- [`docs/DEVELOPMENT_SETUP.md`](docs/DEVELOPMENT_SETUP.md) — Local environment & Supabase setup
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — Architectural Decision Records (ADRs)
