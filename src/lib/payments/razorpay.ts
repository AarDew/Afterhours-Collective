import { gatewayId, record } from "./security";

const TEST_PROJECT = "https://rzcrlihevubhswalhpwh.supabase.co";

export function paymentConfig() {
  const { RAZORPAY_TEST_ENABLED, RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret,
    RAZORPAY_WEBHOOK_SECRET: webhookSecret } = process.env;
  if (RAZORPAY_TEST_ENABLED !== "true") return null;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== TEST_PROJECT || !key || !/^rzp_test_[A-Za-z0-9]+$/.test(key)
    || !secret || !webhookSecret || secret === webhookSecret) throw new Error("Invalid Razorpay test configuration");
  return { key, secret, webhookSecret };
}

export async function razorpay(config: NonNullable<ReturnType<typeof paymentConfig>>, path: string, body?: object) {
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.key}:${config.secret}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Razorpay request failed");
  return record(await response.json());
}

export function paymentEntity(value: unknown) {
  const row = record(value);
  const { id, order_id, amount, currency, status, captured } = row;
  if (!gatewayId(id, "pay") || !gatewayId(order_id, "order") || typeof amount !== "number"
    || !Number.isSafeInteger(amount) || amount < 100 || typeof currency !== "string"
    || (status !== "authorized" && status !== "failed" && status !== "captured")) return null;
  if (status === "captured" && captured !== true) return null;
  return { id, orderId: order_id, amount, currency, status };
}
