import { createHmac, timingSafeEqual } from "node:crypto";

export function sign(secret: string, message: string | Uint8Array) {
  return createHmac("sha256", secret).update(message).digest("hex");
}

export function validSignature(secret: string, message: string | Uint8Array, signature: unknown) {
  return typeof signature === "string" && /^[a-f0-9]{64}$/i.test(signature)
    && timingSafeEqual(Buffer.from(sign(secret, message), "hex"), Buffer.from(signature, "hex"));
}

export function issueToken(secret: string, orderId: string, now = Date.now()) {
  const expiry = now + 60 * 60 * 1000;
  return `${expiry}.${sign(secret, `checkout:${orderId}:${expiry}`)}`;
}

export function validToken(secret: string, orderId: string, token: unknown, now = Date.now()) {
  if (typeof token !== "string" || !/^\d{13}\.[a-f0-9]{64}$/.test(token)) return false;
  const [expiry, signature] = token.split(".");
  return Number(expiry) > now && validSignature(secret, `checkout:${orderId}:${expiry}`, signature);
}

export function amountInPaise(rupees: number) {
  if (!/^\d+(\.\d{1,2})?$/.test(String(rupees))) throw new Error("Invalid persisted amount");
  const paise = Math.round(rupees * 100);
  if (!Number.isSafeInteger(paise) || paise < 100) throw new Error("Invalid persisted amount");
  return paise;
}

export async function readBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > limit) {
        void reader.cancel().catch(() => {});
        throw new RangeError("Request body too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function gatewayId(value: unknown, kind: "order" | "pay"): value is string {
  return typeof value === "string" && value.length <= 80 && value.startsWith(`${kind}_`)
    && /^[a-zA-Z]+_[a-zA-Z0-9]+$/.test(value);
}
