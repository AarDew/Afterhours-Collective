import { createAdminClient } from "@/lib/supabase/server";
import { paymentConfig, paymentEntity } from "@/lib/payments/razorpay";
import { readBody, record, validSignature } from "@/lib/payments/security";

export async function POST(request: Request) {
  try {
    const config = paymentConfig();
    if (!config) return new Response(null, { status: 503 });
    const rawBody = await readBody(request, 64 * 1024);
    if (!validSignature(config.webhookSecret, rawBody, request.headers.get("x-razorpay-signature"))) {
      return new Response(null, { status: 401 });
    }
    let body;
    try {
      body = record(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawBody)));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (body.event !== "payment.captured" && body.event !== "payment.failed" && body.event !== "payment.authorized") {
      return new Response(null, { status: 204 });
    }
    const eventId = request.headers.get("x-razorpay-event-id");
    const payment = paymentEntity(record(record(body.payload).payment).entity);
    if (!eventId || !/^[A-Za-z0-9_-]{1,128}$/.test(eventId) || !payment || body.event !== `payment.${payment.status}`) {
      return new Response(null, { status: 400 });
    }
    const db = createAdminClient();
    if (!db) return new Response(null, { status: 503 });
    const result = await db.rpc("apply_razorpay_payment", {
      p_gateway_order: payment.orderId, p_payment: payment.id, p_state: payment.status,
      p_amount: payment.amount, p_currency: payment.currency, p_event: eventId,
    });
    if (result.error) return new Response(null, { status: 503 });
    if (result.data === "mismatch" || result.data === "conflict") {
      // Gateway dashboard records the non-successful delivery for manual reconciliation.
      return new Response(null, { status: 409 });
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    return new Response(null, { status: error instanceof RangeError ? 413 : 503 });
  }
}
