# Verification & Testing Guide — Afterhours Collective

---

## 1. Existing Testing Infrastructure & Commands

There is currently **no automated unit/integration test runner** (no Jest, Vitest, or Playwright configured in `package.json`). Verification relies on static checks, production build, and a controlled Supabase script:

| Check | Command | Purpose |
|---|---|---|
| TypeScript Check | `npx tsc --noEmit` | Strict typecheck across `src/` and `scripts/` |
| Linter | `npm run lint` | Runs `eslint` (`eslint-config-next` 16.4.2 + TypeScript rules) |
| Production Build | `npm run build` | Runs `next build --webpack` |
| Order DB Persistence Test | `node scripts/test-order.mjs` | Inserts a synthetic `TEST-*` order + item via service role, reads it back, and deletes it to verify cascade cleanup |

---

## 2. Recorded Verification Results (Honest Status)

### Verified During This Handover Session
- `npx tsc --noEmit`: **PASSED** (exited with code `0`, zero diagnostics).

### Not Verified During This Handover Session
- `npm run lint` (`eslint` / `npx eslint src scripts`): **TIMED OUT / DID NOT COMPLETE** within ~60s in the sandboxed environment; lint status is therefore **unverified** and should be run locally by Codex before starting work.
- `npm run build` (`next build --webpack`): **NOT RUN** during this documentation-only handover.
- `node scripts/test-order.mjs`: **NOT RUN** (requires network access to live Supabase; note also that `test-order.mjs` tests direct Supabase client inserts/cascade delete, **not** the `/api/checkout` HTTP handler).
- Live browser manual QA of `/`, `/shop`, `/products/[slug]`, and `/checkout`: **NOT RUN** in this handover session.

---

## 3. Manual Storefront, Variant, Cart & Checkout Test Plan

Run these checks locally with `npm run dev` (`http://localhost:3000`) and valid `.env.local` credentials:

### 3.1 Storefront & Discovery
1. Load `/` — verify Obsidian/Warm Ivory sections render, `AnnouncementBar` dismisses, `IlluminatedFrameFeature` toggles `LIGHT OFF` / `LIGHT ON`.
2. Open Navbar search -> submit `"Itachi"` -> verify redirect to `/shop?search=Itachi` and filtered results.
3. On `/shop`, test format chips, fandom bar, price presets, `In Stock Only` toggle, sort dropdown, `RESET ALL`, and mobile filter drawer (< `1024px`).

### 3.2 Product Detail & Variants (`/products/[slug]`)
1. Open `/products/itachi-crow-mirage-reveal-frame`:
   - Toggle `LIGHT OFF` / `LIGHT ON` in `ProductGallery`; open fullscreen modal; cycle thumbnails.
   - Switch size (`Standard Studio` ₹4,999 vs `Gallery Grand` ₹5,499) and finish (`Matte Charcoal` +₹0 vs `Solid Obsidian Ash Wood` +₹500); verify Add to Bag button price updates (`₹5,999`).
2. Open `/products/crow-shogun-studio-maquette` (`in_stock: false`):
   - Verify `Sold Out • Waitlist Open` indicator and disabled `CURRENTLY SOLD OUT` button.

### 3.3 Cart & Wishlist (`StoreContext`)
1. Add the same product in two different sizes/finishes -> verify `CartDrawer` treats them as distinct line items (`${id}-${sizeId}-${variantId}`).
2. Verify free shipping progress bar (`₹2,500` threshold) updates accurately.
3. Reload page -> verify cart and wishlist persist from `localStorage` without console hydration errors (watch for hydration warnings—known potential issue in `StoreContext.tsx`).

### 3.4 Checkout & API (`POST /api/checkout`)
1. Submit `/checkout` with invalid inputs (bad email, 9-digit phone, phone starting with `1`, 5-digit PIN, empty state) -> verify inline errors and focus jump to first invalid field.
2. Submit valid order -> verify `200 OK`, `AH-...` order reference displayed, cart cleared, and row present in Supabase `orders` (`status: 'pending'`, `payment_status: 'unpaid'`) and `order_items`.
3. **Error path**: Temporarily unset `SUPABASE_SERVICE_ROLE_KEY` -> verify `503` error and recoverable `Order Placement Failed` banner without clearing cart or form fields.

---

## 4. Security & Edge-Case Test Matrix

| Test Case | Expected Behavior | Current Status |
|---|---|---|
| Client submits manipulated price/total to `POST /api/checkout` | Server ignores client prices; calculates from `public.products` | Implemented (`route.ts`) |
| Client requests out-of-stock `prod-shogun-statue` via API | `400 Bad Request` (`"currently out of stock"`) | Implemented (`route.ts`) |
| Client sends `quantity: 0`, `quantity: 11`, or `quantity: 1.5` | `400 Bad Request` (`integers between 1 and 10`) | Implemented (`route.ts`) |
| Client requests non-existent `productId` | `400` | Implemented (`route.ts`) |
| Anonymous `SELECT` on `orders` / `order_items` using `anon` key | 0 rows / denied by RLS | Defined in `SUPABASE_SETUP.md` (verify on live DB) |
| Client sends invalid `sizeId` or `variantId` | Should return `400` | Implemented in the route |
| Repeated `addToCart` exceeding quantity 10 | Should cap at 10 | **Gap**: `addToCart` does not clamp at 10 (`updateQuantity` does) |

---

## 5. Future Payment Test Cases (Phase 2C / Phase 3)

1. Valid Razorpay payment signature -> `200 OK`, `orders.payment_status = 'paid'`, `orders.status = 'processing'`.
2. Tampered `razorpay_signature` -> `400`/`401`, order remains `'unpaid'`.
3. Replay of `POST /api/payments/razorpay/verify` -> idempotent `200 OK`, no duplicate state transitions.
4. Webhook `payment.captured` arrives before client verify call -> order marked `'paid'`; subsequent client verify call succeeds idempotently.
5. Webhook `payment.captured` with invalid `X-Razorpay-Signature` -> `401 Unauthorized`.

---

## 6. Regression Checklist (Run Before Any Merge)

- [ ] `npx tsc --noEmit` exits `0`.
- [ ] `npm run lint` passes with zero errors.
- [ ] `npm run build` (`next build --webpack`) completes cleanly.
- [ ] `/shop` and `/products/[slug]` render live Supabase products (and show clean error state when DB is unreachable).
- [ ] `POST /api/checkout` computes totals strictly from DB and persists `orders` + `order_items`.
- [ ] No secrets in `git diff` or `.env.example`.

## Phase 2B checkout smoke test

On Next.js 16.4.6, `npx --no-install tsc --noEmit --incremental false`, `npm run lint`, and `npm run build` completed successfully. The production build ran without a live Supabase connection.

Local handler checks with synthetic requests and a mocked Supabase client passed for invalid input, unavailable and incompatible options, out-of-stock products, duplicate lines, authoritative totals, the free-shipping boundary, and catalog conflicts.

The base schema and checkout migration ran successfully on the Free-plan `afterhours-collective-test` project (`rzcrlihevubhswalhpwh`). In the hosted SQL Editor, a session switched to `service_role` saved a pending, unpaid order and its item. A duplicate item failed on `order_items_pkey` and left zero rows for that attempted order. A stale catalog snapshot raised `P0002` and left no order. The deployed RPC granted execution to `service_role` and denied it to `anon` and `authenticated`. The enclosing test transaction was rolled back, and a subsequent query confirmed zero fixture products, orders, or items.

The storefront browser test used the same hosted test project. The catalog displayed the synthetic poster, the product page supplied the A4 and Standard selections, and the bag and checkout carried one item through to the pending-payment confirmation. The database stored one `pending` / `unpaid` order, a null payment ID, and one matching item with its size and variant. The subtotal was ₹2,499, shipping was ₹199, and the total was ₹2,698.

Five live checkout requests returned HTTP `400` for an unknown size, unknown variant, zero quantity, duplicate cart lines, and an invalid PIN. The order count stayed at one. Cleanup removed the synthetic product and order, and the order-item cascade left zero linked rows.

Use an explicitly confirmed non-production Supabase project with the [schema and RPC migration](../SUPABASE_SETUP.md#apply-the-checkout-rpc-migration). Point a local app instance at that project using local environment variables and verify the URL matches the approved project ref before sending a request.

1. Prepare synthetic catalog rows with no options, available size and finish options, a disabled option, and an out-of-stock product. Use an available variant with a size allowlist for the incompatibility case.
2. Send synthetic contact and shipping details to `POST /api/checkout` with those products. Check the valid selections just below and at ₹2,500, including a request that supplies false client prices. Confirm the server totals, pending/unpaid status, stored line items, and returned creation timestamp.
3. Submit unknown, missing, disabled and incompatible options, an out-of-stock product, duplicate lines, and malformed fields. Verify `400` responses and no writes.
4. In the isolated test database, call the RPC as `service_role` with a current catalog snapshot, a unique synthetic parent ID, and duplicate line item IDs. Verify the statement errors and the parent ID is absent afterward. Check that `anon` and `authenticated` lack execute permission.
5. Delete the successful synthetic orders by their exact returned IDs and remove any synthetic catalog fixtures you created. The order foreign key cascades line-item deletion.
