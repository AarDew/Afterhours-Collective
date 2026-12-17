import { randomBytes } from "node:crypto";
import { paymentConfig } from "@/lib/payments/razorpay";
import { amountInPaise, issueToken } from "@/lib/payments/security";
import { NextResponse } from "next/server";
import { FREE_SHIPPING_THRESHOLD, INDIAN_STATES, PINCODE_RE, STANDARD_SHIPPING_FEE } from "@/lib/checkout";
import { createAdminClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/supabase/types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[6-9]\d{9}$/;
const MAX_CART_LINES = 50;
const MAX_BODY_BYTES = 64 * 1024;

function failure(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, maxLength: number) {
  if (typeof value !== "string" || value.length > maxLength || value.includes("\0")) return "";
  return value.trim();
}

function isOptionId(value: unknown): value is string | undefined {
  return value === undefined || isIdentifier(value);
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && value !== "" && text(value, 128) === value;
}

function resolveOption(options: Json, id: string | undefined) {
  if (options !== null && !Array.isArray(options)) throw new Error("Invalid catalog options");
  if (!options?.length) return id === undefined ? null : undefined;
  if (id === undefined) return undefined;
  const matches = options.filter((option) => isRecord(option) && option.id === id);
  const option = matches[0];
  if (matches.length !== 1 || !isRecord(option)) return undefined;
  return option.inStock === undefined || option.inStock === true ? option : undefined;
}

function toPaise(value: unknown) {
  if (typeof value !== "number" || !/^-?\d+(\.\d{1,2})?$/.test(String(value))) {
    throw new Error("Invalid catalog price");
  }
  const paise = Math.round(value * 100);
  if (!Number.isSafeInteger(paise)) throw new Error("Invalid catalog price");
  return paise;
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    const reader = request.body?.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let body = "";
    if (reader) {
      try {
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
          bytes += chunk.value.byteLength;
          if (bytes > MAX_BODY_BYTES) {
            await reader.cancel();
            return failure("Checkout request is too large.", 413);
          }
          body += decoder.decode(chunk.value, { stream: true });
        }
      } finally {
        reader.releaseLock();
      }
    }
    payload = JSON.parse(body + decoder.decode());
  } catch {
    return failure("Invalid JSON request payload.");
  }

  if (!isRecord(payload)) return failure("Invalid checkout details.");
  const { items, customer, shipping } = payload;
  if (!Array.isArray(items) || !items.length) return failure("Your bag is empty.");
  if (items.length > MAX_CART_LINES) return failure("Your bag cannot contain more than 50 distinct lines.");
  if (!isRecord(customer)) return failure("Missing customer contact details.");
  if (!isRecord(shipping)) return failure("Missing delivery address details.");

  const fullName = text(customer.fullName, 120);
  const email = text(customer.email, 254).toLowerCase();
  const phone = text(customer.phone, 32).replace(/\s+/g, "");
  const addressLine = text(shipping.addressLine, 250);
  const apartment = text(shipping.apartment, 120);
  const city = text(shipping.city, 120);
  const state = text(shipping.state, 80);
  const pincode = text(shipping.pincode, 16);

  if (fullName.length < 2) return failure("Please enter your full name (minimum 2 characters).");
  if (!EMAIL_RE.test(email)) return failure("Please provide a valid email address.");
  if (!PHONE_RE.test(phone)) return failure("Please enter a valid 10-digit Indian mobile number.");
  if (addressLine.length < 3) return failure("Please provide a valid street address.");
  if (shipping.apartment !== undefined && (
    typeof shipping.apartment !== "string" || shipping.apartment.length > 120 || shipping.apartment.includes("\0")
  )) return failure("Please provide valid apartment details.");
  if (city.length < 2) return failure("Please enter a valid city name.");
  if (!INDIAN_STATES.includes(state)) return failure("Please select your state or union territory.");
  if (!PINCODE_RE.test(pincode)) return failure("Please provide a valid 6-digit Indian PIN code.");

  const cart = [];
  const selections = new Set<string>();
  let itemCount = 0;
  for (const item of items as unknown[]) {
    if (!isRecord(item) || !isIdentifier(item.productId)) {
      return failure("Invalid product identifier in cart.");
    }
    const { productId, quantity, sizeId, variantId } = item;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      return failure("Item quantities must be integers between 1 and 10.");
    }
    if (!isOptionId(sizeId) || !isOptionId(variantId)) return failure("Invalid product option identifier.");
    const selection = JSON.stringify([productId, sizeId, variantId]);
    if (selections.has(selection)) return failure("Please combine duplicate cart selections before checkout.");
    selections.add(selection);
    cart.push({ productId, quantity, sizeId, variantId });
    itemCount += quantity;
  }

  try {
    const adminClient = createAdminClient();
    if (!adminClient) return failure("Store checkout service is temporarily unavailable.", 503);

    const payments = paymentConfig();
    if (payments) {
      const slot = await adminClient.rpc("take_payment_slot", { p_scope: "test-checkout", p_limit: 60 });
      if (slot.error) return failure("Test checkout is unavailable.", 503);
      if (!slot.data) return NextResponse.json({ success: false, error: "Too many checkouts. Try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
    }

    const { data: products, error: catalogError } = await adminClient
      .from("products")
      .select("id,title,price,in_stock,sizes,variants")
      .in("id", [...new Set(cart.map(({ productId }) => productId))]);
    if (catalogError) return failure("Unable to verify product details from the catalog.", 500);

    const productsById = new Map(products.map((product) => [product.id, product]));
    const orderId = `AH-${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`.toUpperCase();
    const orderItems: Database["public"]["Tables"]["order_items"]["Insert"][] = [];
    let subtotalPaise = 0;

    for (const item of cart) {
      const product = productsById.get(item.productId);
      if (!product) return failure("A product in your bag is no longer available.");
      if (!product.in_stock) return failure(`"${product.title}" is currently out of stock.`);

      const size = resolveOption(product.sizes, item.sizeId);
      const variant = resolveOption(product.variants, item.variantId);
      if (size === undefined || variant === undefined) {
        return failure(`Please select an available size and finish for "${product.title}".`);
      }
      if (variant?.compatibleSizeIds !== undefined && (
        !Array.isArray(variant.compatibleSizeIds) || item.sizeId === undefined ||
        !variant.compatibleSizeIds.includes(item.sizeId)
      )) return failure(`The selected finish is unavailable in that size for "${product.title}".`);

      const basePaise = toPaise(size ? size.price : product.price);
      const unitPaise = basePaise + toPaise(variant?.priceDelta === undefined ? 0 : variant.priceDelta);
      subtotalPaise += unitPaise * item.quantity;
      if (basePaise < 0 || unitPaise < 0 || !Number.isSafeInteger(subtotalPaise)) {
        throw new Error("Invalid catalog price");
      }
      const sizeLabel = size?.label;
      const dimensions = size?.dimensions;
      const variantName = variant?.name;
      if ((size && (typeof sizeLabel !== "string" || (dimensions !== undefined && typeof dimensions !== "string"))) ||
          (variant && typeof variantName !== "string")) {
        throw new Error("Invalid catalog option metadata");
      }

      orderItems.push({
        id: `${orderId}-item-${orderItems.length + 1}`,
        order_id: orderId,
        product_id: product.id,
        title: product.title,
        quantity: item.quantity,
        unit_price: unitPaise / 100,
        selected_size: typeof sizeLabel === "string"
          ? { id: item.sizeId, label: sizeLabel, dimensions: typeof dimensions === "string" ? dimensions : undefined, price: basePaise / 100 }
          : null,
        selected_variant: typeof variantName === "string"
          ? { id: item.variantId, name: variantName, priceDelta: (unitPaise - basePaise) / 100 }
          : null,
      });
    }

    const shippingPaise = subtotalPaise >= FREE_SHIPPING_THRESHOLD * 100 ? 0 : STANDARD_SHIPPING_FEE * 100;
    const subtotal = subtotalPaise / 100;
    const shippingCost = shippingPaise / 100;
    const totalAmount = (subtotalPaise + shippingPaise) / 100;
    if (payments) {
      try {
        amountInPaise(totalAmount);
      } catch {
        return failure("This order total is outside the supported payment range.");
      }
    }
    const shippingAddress = { addressLine, apartment: apartment || null, city, state, pincode };

    const { data: createdAt, error } = await adminClient.rpc("create_order_atomic", {
      p_order: {
        id: orderId,
        customer_name: fullName,
        customer_email: email,
        customer_phone: phone,
        shipping_address: shippingAddress,
        subtotal,
        shipping_cost: shippingCost,
        total_amount: totalAmount,
      },
      p_items: orderItems,
      p_catalog: products,
    });
    if (error?.code === "P0002") return failure("The catalog changed. Please refresh your bag and try again.", 409);
    if (error) {
      console.error("[Checkout] Order persistence failed", error.code);
      return failure("Could not create order in the database. Please try again.", 500);
    }

    return NextResponse.json({
      success: true,
      order: {
        orderId, customerName: fullName, customerEmail: email, subtotal, shippingCost, totalAmount,
        itemCount, status: "pending", paymentStatus: "unpaid", shippingAddress, createdAt,
        ...(payments ? { paymentToken: issueToken(payments.secret, orderId) } : {}),
      },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("[Checkout] Unexpected failure preparing order");
    return failure("An unexpected error occurred while placing your order. Please try again.", 500);
  }
}
