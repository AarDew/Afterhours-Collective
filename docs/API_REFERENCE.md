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
| Body | JSON object, up to 64 KiB | `400` / `413` |
| `items` | 1–50 distinct product/size/variant lines | `400` |
| `items[].productId` | Non-empty string; must exist in `public.products` | `400` |
| `items[].quantity` | Integer in `[1, 10]` | `400` |
| `items[].sizeId`, `items[].variantId` | Exact IDs from the product, required for non-empty option lists. Disabled options and incompatible combinations are rejected. | `400` |
| Product `in_stock` | Must be `true` in database | `400` |
| `customer.fullName` | Trimmed length >= 2 | `400` |
| `customer.email` | Trimmed, lowercased, matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/` | `400` |
| `customer.phone` | Whitespace stripped, matches Indian mobile `/^[6-9]\d{9}$/` | `400` |
| `shipping.addressLine` | Trimmed length >= 3 | `400` |
| `shipping.apartment` | Optional string (trimmed or `null`) | — |
| `shipping.city` | Trimmed length >= 2 | `400` |
| `shipping.state` | One of the Indian states or union territories shown at checkout | `400` |
| `shipping.pincode` | Trimmed, matches `/^[1-9]\d{5}$/` | `400` |

#### Database Interactions & Pricing Logic

1. Reads product prices, stock, and option data from Supabase. An option with `inStock: false` is unavailable. A variant with `compatibleSizeIds` requires a size listed there. Existing options without these fields remain available with any size.
2. Computes unit price in paise from the selected size price or product base price plus the variant delta. Shipping is free from ₹2,500 and costs ₹199 below that threshold. The request supplies no authoritative monetary values.
3. Calls `create_order_atomic` once. PostgreSQL checks the catalog snapshot under read locks and persists the pending, unpaid order with all line items. Catalog changes during checkout return `409` and write no order.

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
- `409 Conflict` if the catalog changes during checkout.
- `413 Content Too Large` if the request exceeds 64 KiB.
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
