import { createAdminClient } from "@/lib/supabase/server";
import { amountInPaise, gatewayId, readBody, record, validSignature, validToken } from "@/lib/payments/security";
import { paymentConfig, paymentEntity, razorpay } from "@/lib/payments/razorpay";

const ORDER_FIELDS = "id,total_amount,status,payment_status,razorpay_order_id,razorpay_status";

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...(status === 429 ? { "Retry-After": "60" } : {}) } });
}

export async function POST(request: Request) {
  try {
    const config = paymentConfig();
    const db = config && createAdminClient();
    if (!config || !db) return reply({ error: "Test payments are unavailable." }, 503);

    let body;
    try {
      body = record(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await readBody(request, 4096))));
    } catch (error) {
      return reply({ error: "Invalid payment request." }, error instanceof RangeError ? 413 : 400);
    }
    const { action, orderId, token, paymentId, signature } = body;
    if (action !== "start" && action !== "verify" && action !== "status") {
      return reply({ error: "Invalid payment action." }, 400);
    }
    if (typeof orderId !== "string" || !/^AH-[A-Z0-9]+-[A-F0-9]{12}$/.test(orderId)
      || orderId.length > 40 || !validToken(config.secret, orderId, token)) {
      return reply({ error: "Invalid or expired checkout session." }, 401);
    }
    const limit = await db.rpc("take_payment_slot", { p_scope: "payment:" + orderId, p_limit: 20 });
    if (limit.error) throw new Error("Rate check failed");
    if (!limit.data) return reply({ error: "Too many payment requests. Try again in a minute." }, 429);

    const lookup = await db.from("orders").select(ORDER_FIELDS).eq("id", orderId).maybeSingle();
    if (lookup.error) throw new Error("Order lookup failed");
    const order = lookup.data;
    if (!order) return reply({ error: "Order unavailable." }, 404);
    const gatewayOrder = order.razorpay_order_id;
    if (action === "verify") {
      if (!gatewayOrder || !gatewayId(paymentId, "pay")
        || !validSignature(config.secret, `${gatewayOrder}|${paymentId}`, signature)) {
        return reply({ error: "Invalid payment signature." }, 400);
      }
      const payment = paymentEntity(await razorpay(config, `payments/${paymentId}`));
      if (!payment || payment.id !== paymentId || payment.orderId !== gatewayOrder
        || payment.amount !== amountInPaise(order.total_amount) || payment.currency !== "INR") {
        return reply({ error: "Payment details could not be confirmed." }, 409);
      }
      const result = await db.rpc("apply_razorpay_payment", {
        p_gateway_order: gatewayOrder, p_payment: payment.id, p_state: payment.status,
        p_amount: payment.amount, p_currency: payment.currency, p_event: null,
      });
      if (result.error) throw new Error("Payment reconciliation failed");
      if (result.data === "paid" || result.data === "pending" || result.data === "failed") {
        return reply({ status: result.data });
      }
      return reply({ error: "Payment requires reconciliation." }, 409);
    }

    if (order.payment_status === "paid") return reply({ status: "paid" });
    if (order.status !== "pending") return reply({ status: "closed" });
    if (order.razorpay_status === "authorized") return reply({ status: "pending" });
    if (action === "status") {
      return reply({ status: order.payment_status === "failed" ? "failed" : "unpaid" });
    }

    const amount = amountInPaise(order.total_amount);
    if (gatewayOrder) return reply({ status: "ready", gatewayOrder, key: config.key, amount });

    // Claim before calling Razorpay. An ambiguous remote response requires reconciliation,
    // since releasing the claim automatically could create another payable gateway order.
    const claim = await db.from("orders").update({ razorpay_creation_started_at: new Date().toISOString() })
      .eq("id", order.id).eq("status", "pending").neq("payment_status", "paid")
      .is("razorpay_order_id", null).is("razorpay_creation_started_at", null).select("id").maybeSingle();
    if (claim.error) throw new Error("Razorpay order claim failed");
    if (!claim.data) return reply({ error: "Payment setup is already in progress or needs review. Use this order reference." }, 409);

    const created = await razorpay(config, "orders", { amount, currency: "INR", receipt: order.id, partial_payment: false });
    if (!gatewayId(created.id, "order") || created.amount !== amount || created.currency !== "INR"
      || created.receipt !== order.id) throw new Error("Unexpected Razorpay order");
    const saved = await db.from("orders").update({ razorpay_order_id: created.id })
      .eq("id", order.id).eq("status", "pending").is("razorpay_order_id", null).select("id").single();
    if (saved.error) throw new Error("Razorpay order binding failed");
    return reply({ status: "ready", gatewayOrder: created.id, key: config.key, amount });
  } catch {
    return reply({ error: "Payment could not be confirmed. Keep your order reference and try checking the status again." }, 503);
  }
}
