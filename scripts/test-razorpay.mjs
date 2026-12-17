import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(path, dependencies = {}) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name => dependencies[name] ?? require(name));
  return exports;
}
const security = load("src/lib/payments/security.ts");
const gateway = load("src/lib/payments/razorpay.ts", { "./security": security });
const { sign, validSignature, issueToken, validToken, amountInPaise } = security;

test("callback and raw webhook signatures require their own key and intact data", () => {
  const raw = Buffer.from('{"event":"payment.captured", "currency":"INR"}');
  const signature = sign("hook-secret", raw);
  assert.ok(validSignature("hook-secret", raw, signature));
  assert.ok(!validSignature("api-secret", raw, signature));
  assert.ok(!validSignature("hook-secret", Buffer.from(raw.toString().replace(", ", ",")), signature));
  assert.ok(!validSignature("hook-secret", raw, "bad"));
  const callback = sign("api-secret", "order_expected|pay_one");
  assert.ok(validSignature("api-secret", "order_expected|pay_one", callback));
  assert.ok(!validSignature("api-secret", "order_other|pay_one", callback));
});

test("checkout capabilities are bound to one order and expire", () => {
  const now = 1_800_000_000_000;
  const token = issueToken("secret", "AH-FIRST", now);
  assert.ok(validToken("secret", "AH-FIRST", token, now));
  assert.ok(!validToken("secret", "AH-OTHER", token, now));
  assert.ok(!validToken("secret", "AH-FIRST", token, now + 3_600_000));
});

test("persisted rupees map exactly to payable paise", () => {
  assert.equal(amountInPaise(2499.99), 249999);
  for (const value of [0, -1, 1.001, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => amountInPaise(value));
  }
});

test("gateway capture requires a valid order, payment and capture flag", () => {
  const payment = { id: "pay_123", order_id: "order_123", amount: 249999, currency: "INR", status: "captured" };
  assert.equal(gateway.paymentEntity(payment), null);
  assert.equal(gateway.paymentEntity({ ...payment, captured: true, amount: "249999" }), null);
  assert.equal(gateway.paymentEntity({ ...payment, captured: true }).status, "captured");
});

test("webhook authenticates before database work and forwards the provider event ID", async () => {
  const calls = [];
  const hook = load("src/app/api/webhooks/razorpay/route.ts", {
    "@/lib/payments/security": security,
    "@/lib/payments/razorpay": { ...gateway, paymentConfig: () => ({ webhookSecret: "webhook-test" }) },
    "@/lib/supabase/server": { createAdminClient: () => ({
      rpc: async (name, args) => {
        calls.push([name, args]);
        return { data: calls.length === 1 ? "paid" : "duplicate" };
      }
    }) }
  });
  const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: {
    id: "pay_a", order_id: "order_b", amount: 10000, currency: "INR", status: "captured", captured: true
  } } } });
  const request = signature => new Request("http://localhost/api/webhooks/razorpay", {
    method: "POST", body: raw, headers: { "x-razorpay-event-id": "event_a", "x-razorpay-signature": signature }
  });
  assert.equal((await hook.POST(request("invalid"))).status, 401);
  assert.equal(calls.length, 0);
  const signature = sign("webhook-test", raw);
  assert.equal((await hook.POST(request(signature))).status, 204);
  assert.equal((await hook.POST(request(signature))).status, 204);
  assert.equal(calls[0][0], "apply_razorpay_payment");
  assert.equal(calls[0][1].p_event, "event_a");
  assert.deepEqual(calls[0], calls[1]);
});

test("payment start takes its amount from the stored order and reuses its gateway order", async () => {
  const secret = "payment-test";
  const order = { id: "AH-ABC-0123456789AB", total_amount: 2499.99, status: "pending", payment_status: "unpaid", razorpay_order_id: null };
  const gatewayCalls = [];
  let claimed = false;
  const db = {
    rpc: async () => ({ data: true }),
    from: () => {
      let patch;
      const query = {
        select: () => query, eq: () => query, neq: () => query, is: () => query,
        update: values => { patch = values; return query; },
        maybeSingle: async () => {
          if (!patch) return { data: { ...order } };
          if (claimed) return { data: null };
          claimed = true;
          return { data: { id: order.id } };
        },
        single: async () => {
          Object.assign(order, patch);
          return { data: { id: order.id } };
        }
      };
      return query;
    }
  };
  const route = load("src/app/api/payments/razorpay/route.ts", {
    "@/lib/payments/security": security,
    "@/lib/payments/razorpay": {
      ...gateway,
      paymentConfig: () => ({ secret, key: "rzp_test_example" }),
      razorpay: async (_config, path, args) => {
        gatewayCalls.push([path, args]);
        return { ...args, id: "order_one" };
      }
    },
    "@/lib/supabase/server": { createAdminClient: () => db }
  });
  const start = token => new Request("http://localhost/api/payments/razorpay", {
    method: "POST", body: JSON.stringify({ action: "start", orderId: order.id, token, amount: 1 })
  });
  assert.equal((await route.POST(start(issueToken(secret, "AH-OTHER-0123456789AB")))).status, 401);
  const token = issueToken(secret, order.id);
  const responses = await Promise.all([route.POST(start(token)), route.POST(start(token))]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal((await (await route.POST(start(token))).json()).gatewayOrder, "order_one");
  assert.deepEqual(gatewayCalls, [["orders", { amount: 249999, currency: "INR", receipt: order.id, partial_payment: false }]]);
});
