# API Reference — Afterhours Collective

This document separates **implemented** API routes from **planned** endpoints.

---

## 1. Implemented Endpoints

### `POST /api/checkout`

- **Source**: [`src/app/api/checkout/route.ts`](../src/app/api/checkout/route.ts)
- **Purpose**: Validates guest checkout form and cart line items, recomputes authoritative product/size/variant pricing and shipping from Supabase `public.products`, and persists an order (`status: 'pending'`, `payment_status: 'unpaid'`) with `order_items`.
- **Authentication / Authorization**: Public guest endpoint (no user session required). Internally authenticates to Supabase using `createAdminClient()` (`SUPABASE_SERVICE_ROLE_KEY`) on the server only.
- **Rate Limiting**: **Not yet implemented** (see [`docs/SECURITY.md`](SECURITY.md)).

#### Request Schema (`application/json`)

```json
{
  "items": [
    {
      "productId": "prod-itachi-reveal",
      "quantity": 1,
      "sizeId": "size-gallery",
      "variantId": "var-obsidian-ash"
    }
  ],
  "customer": {
    "fullName": "Rohan Mehra",
    "email": "rohan@example.com",
    "phone": "9876543210"
  },
  "shipping": {
    "addressLine": "Flat 4B, Studio Tower",
    "apartment": "4th Floor",
    "city": "Mumbai",
    "state": "Maharashtra",
    "pincode": "400001"
  }
}
```

#### Validation Rules (Enforced Server-Side)

| Field | Rule | Error Status |
|---|---|---|
| Body | Must be valid JSON object | `400` |
| `items` | Non-empty array | `400` |
| `items[].productId` | Non-empty string; must exist in `public.products` | `400` / `404` (if 0 matched IDs) |
| `items[].quantity` | Integer in `[1, 10]` | `400` |
| Product `in_stock` | Must be `true` in database | `400` |
| `customer.fullName` | Trimmed length >= 2 | `400` |
| `customer.email` | Trimmed, lowercased, matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` | `400` |
| `customer.phone` | Whitespace stripped, matches Indian mobile `/^[6-9]\d{9}$/` | `400` |
| `shipping.addressLine` | Trimmed length >= 3 | `400` |
| `shipping.apartment` | Optional string (trimmed or `null`) | — |
| `shipping.city` | Trimmed length >= 2 | `400` |
| `shipping.state` | Non-empty trimmed string | `400` |
| `shipping.pincode` | Trimmed, matches `/^\d{6}$/` | `400` |

#### Database Interactions & Pricing Logic

1. Queries `public.products` via `adminClient.from("products").select("*").in("id", uniqueProductIds)`.
2. For each requested item:
   - Base `unitPrice = Number(product.price)`.
   - If `item.sizeId` matches an entry in `product.sizes`, replaces `unitPrice` with `Number(sizeOption.price)`.
   - If `item.variantId` matches an entry in `product.variants`, adds `Number(variantOption.priceDelta || 0)` to `unitPrice`.
   - **Known Edge Case**: If a non-matching `sizeId` or `variantId` is passed, the route currently ignores it and keeps base price rather than returning `400`.
3. Computes `shippingCost = calculatedSubtotal >= 2500 ? 0 : 199` and `totalAmount = calculatedSubtotal + shippingCost`.
4. Generates `orderId` (`AH-${Date.now().toString(36).toUpperCase()}-${random4}`).
5. Inserts into `public.orders`, then inserts into `public.order_items`. If `order_items` insert fails, deletes the parent row from `public.orders` (rollback guard).

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "order": {
    "orderId": "AH-M3Q8K1Z-4F9A",
    "customerName": "Rohan Mehra",
    "customerEmail": "rohan@example.com",
    "subtotal": 5999,
    "shippingCost": 0,
    "totalAmount": 5999,
    "itemCount": 1,
    "status": "pending",
    "paymentStatus": "unpaid",
    "shippingAddress": {
      "addressLine": "Flat 4B, Studio Tower",
      "apartment": "4th Floor",
      "city": "Mumbai",
      "state": "Maharashtra",
      "pincode": "400001"
    },
    "createdAt": "2026-11-21T10:00:00.000Z"
  }
}
```

#### Error Responses

All errors return `{ "success": false, "error": "<sanitized message>" }`:
- `400 Bad Request`: Validation failure or out-of-stock item.
- `404 Not Found`: None of the requested `productId` values exist in `public.products`.
- `500 Internal Server Error`: Supabase query/insert failure or unhandled exception (details logged server-side only).
- `503 Service Unavailable`: `createAdminClient()` returns `null` (`SUPABASE_SERVICE_ROLE_KEY` or URL missing/placeholder).

#### Security Considerations
- Client-supplied prices, shipping fees, and totals are never accepted in the request schema.
- `customer_phone` is stored in DB and omitted from the `200` response payload.
- Internal DB errors are never forwarded to the caller.

---

## 2. Planned Endpoints (Not Yet Implemented)

> None of the routes below exist in `src/app/api/` yet.

| Method & Route | Planned Phase | Purpose | Security Requirements |
|---|---|---|---|
| `POST /api/payments/razorpay/verify` | Phase 2C / 3 | Verify Razorpay Checkout `razorpay_payment_id`, `razorpay_order_id`, and `razorpay_signature` via HMAC-SHA256; update `orders.payment_status = 'paid'` and `status = 'processing'` | Constant-time signature check (`crypto.timingSafeEqual`), verify order amount & ownership, idempotent update |
| `POST /api/webhooks/razorpay` | Phase 2C / 3 | Handle Razorpay async webhook events (`payment.captured`, `payment.failed`, `refund.processed`) | Verify `X-Razorpay-Signature` against raw request body (`request.text()`), idempotent event log |
| `POST /api/drop-alerts` | Launch Prep | Persist email subscriptions from `DropAlertSignup` | Email validation, rate limiting, duplicate handling |
| `POST /api/waitlist` | Post-MVP | Capture restock notifications for out-of-stock collectibles | Rate limiting, product existence check |
| `GET /api/orders/[orderId]` | Post-MVP | Authenticated customer order detail lookup | Requires Supabase Auth session (`user_id = auth.uid()`) or signed order lookup token |
| `POST /api/wall-of-fame` & `POST /api/wall-of-fame/[id]/like` | Community Phase | Submit setup photo/quote and toggle setup likes | Auth required, upload MIME/size validation, moderation (`is_approved = false` by default), anti-abuse vote deduping |
| `GET/POST/PATCH/DELETE /api/admin/*` | Admin Phase | Manage products, orders, and community moderation | Server-verified admin role (`auth.uid()` + admin claim/table) |
