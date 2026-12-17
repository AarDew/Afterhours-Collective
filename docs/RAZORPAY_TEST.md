# Phase 2C Razorpay test setup

Phase 2C uses the existing guest order and cart flow. It activates only with explicit test configuration and the approved Supabase URL for `afterhours-collective-test` (`rzcrlihevubhswalhpwh`). The default checkout still records unpaid orders with payment disabled.

## Apply after approval

1. Verify the project ref in the Supabase dashboard. Confirm the base schema and `001_create_order_atomic.sql` are present.
2. In that test project's SQL Editor, run the entire [002 migration](../supabase/migrations/002_razorpay_test_payments.sql). It adds gateway order and attempt references, a capture timestamp, a webhook event table, and service-role-only payment and rate-limit RPCs.
3. In the Razorpay Dashboard, select **Test Mode**, create test API keys, and configure automatic capture. Configure the webhooks below with a distinct signing secret.
4. In the ignored test-only environment, set the existing test Supabase values and add `RAZORPAY_TEST_ENABLED=true`, `RAZORPAY_KEY_ID` with an `rzp_test_` ID, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. Set these in the test process environment or a dedicated checkout's ignored `.env.local`. Keep the existing project's environment separate. Only the key ID is returned to the browser.
5. Use an HTTPS test endpoint for `POST /api/webhooks/razorpay` and subscribe in Test Mode to `payment.authorized`, `payment.captured`, and `payment.failed`. Add request size and rate limits at the test ingress. [Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) · [Webhook validation](https://razorpay.com/docs/webhooks/validate-test/)

## Payment behavior

- `POST /api/checkout` issues a one-hour capability scoped to the persisted order. The customer's confirmation page can start payment, retry with the same gateway order, or check state. Cancelling the modal does not mutate the order. The same tab can resume after refresh using session storage, which stores only the order reference and token. The order reference supports manual reconciliation if the session expires or closes.
- `POST /api/payments/razorpay` accepts `action` (`start`, `status`, or `verify`), `orderId`, and `token`. Verification also requires `paymentId` and `signature`. The amount comes from the persisted order. The callback is signed against the stored gateway order ID and the server fetches the payment before reconciling. Only matching INR capture can set `paid` and `processing`.
- A durable database claim serializes gateway order creation. If Razorpay times out or the gateway ID cannot be saved, search Razorpay Test Mode by the store order ID used as the receipt. Confirm amount, currency, and status. Bind the existing gateway order through an approved operator procedure, or release the claim only after confirming that no gateway order exists. The app never automatically releases an ambiguous claim.
- Signed raw-body webhooks are reconciled atomically with event deduplication and order locking. Delayed authorization or failure cannot downgrade a captured payment. A second capture reference is treated as a reconciliation conflict. Refunds are outside this increment.
- Test checkout allows 60 order submissions per minute globally and the payment route allows 20 requests per order per minute. Add an ingress limit per trusted client IP to complement those gates. The rate table has one row per scope. Schedule deletion of old rate rows outside the active minute before any long-running deployment.

## Verification after approval

Run `node --test scripts/test-razorpay.mjs` for offline checks. After migration approval, run [the SQL regression script](../scripts/test-razorpay-db.sql) in the approved test project's SQL Editor. The script tests grants, rate limiting, state transitions, and event replay inside a transaction that rolls back its fixtures. With gateway test approval, exercise successful and failed Razorpay test payments, modal dismissal and retry, webhook retries and out-of-order delivery, and an authorized payment before capture. Verify incorrect signatures, wrong amounts, and cross-order tokens never mark an order paid. Compare captured IDs and totals to the test dashboard.
