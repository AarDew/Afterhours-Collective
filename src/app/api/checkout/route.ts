import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[6-9]\d{9}$/;
const PINCODE_RE = /^\d{6}$/;
const FREE_SHIPPING_THRESHOLD = 2500;
const STANDARD_SHIPPING_FEE = 199;

interface RequestItem {
  productId: string;
  quantity: number;
  sizeId?: string;
  variantId?: string;
}

interface RequestCustomer {
  fullName: string;
  email: string;
  phone: string;
}

interface RequestShipping {
  addressLine: string;
  apartment?: string;
  city: string;
  state: string;
  pincode: string;
}

interface CheckoutPayload {
  items: RequestItem[];
  customer: RequestCustomer;
  shipping: RequestShipping;
}

function generateOrderReference(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `AH-${timestamp}-${randomPart}`;
}

export async function POST(request: Request) {
  try {
    let payload: CheckoutPayload;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request payload." },
        { status: 400 }
      );
    }

    const { items, customer, shipping } = payload;

    // ── 1. Validate Structure ───────────────────────────────────────────────
    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Your bag is empty. Please add items before checking out." },
        { status: 400 }
      );
    }

    if (!customer || typeof customer !== "object") {
      return NextResponse.json(
        { success: false, error: "Missing customer contact details." },
        { status: 400 }
      );
    }

    if (!shipping || typeof shipping !== "object") {
      return NextResponse.json(
        { success: false, error: "Missing delivery address details." },
        { status: 400 }
      );
    }

    // ── 2. Validate Customer Details ────────────────────────────────────────
    const fullName = customer.fullName?.trim();
    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { success: false, error: "Please enter your full name (minimum 2 characters)." },
        { status: 400 }
      );
    }

    const email = customer.email?.trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email)) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid email address." },
        { status: 400 }
      );
    }

    const phone = customer.phone?.replace(/\s+/g, "");
    if (!phone || !PHONE_RE.test(phone)) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }

    // ── 3. Validate Shipping Address ────────────────────────────────────────
    const addressLine = shipping.addressLine?.trim();
    if (!addressLine || addressLine.length < 3) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid street address." },
        { status: 400 }
      );
    }

    const city = shipping.city?.trim();
    if (!city || city.length < 2) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid city name." },
        { status: 400 }
      );
    }

    const state = shipping.state?.trim();
    if (!state) {
      return NextResponse.json(
        { success: false, error: "Please select your state or union territory." },
        { status: 400 }
      );
    }

    const pincode = shipping.pincode?.trim();
    if (!pincode || !PINCODE_RE.test(pincode)) {
      return NextResponse.json(
        { success: false, error: "Please provide a valid 6-digit Indian PIN code." },
        { status: 400 }
      );
    }

    // ── 4. Validate Items Array ─────────────────────────────────────────────
    for (const item of items) {
      if (!item.productId || typeof item.productId !== "string") {
        return NextResponse.json(
          { success: false, error: "Invalid product identifier in cart." },
          { status: 400 }
        );
      }
      if (
        typeof item.quantity !== "number" ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 10
      ) {
        return NextResponse.json(
          { success: false, error: "Item quantities must be integers between 1 and 10." },
          { status: 400 }
        );
      }
    }

    // ── 5. Initialize Supabase Admin Client ─────────────────────────────────
    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        {
          success: false,
          error: "Store checkout service is temporarily unconfigured or unreachable.",
        },
        { status: 503 }
      );
    }

    // ── 6. Query Authoritative Product Data from Database ───────────────────
    const uniqueProductIds = Array.from(new Set(items.map((i) => i.productId)));
    const { data: dbProducts, error: dbError } = await adminClient
      .from("products")
      .select("*")
      .in("id", uniqueProductIds);

    if (dbError) {
      return NextResponse.json(
        { success: false, error: "Unable to verify product details from the catalog." },
        { status: 500 }
      );
    }

    if (!dbProducts || dbProducts.length === 0) {
      return NextResponse.json(
        { success: false, error: "Selected items could not be found in the store catalog." },
        { status: 404 }
      );
    }

    // ── 7. Calculate Authoritative Prices and Validate Stock ─────────────────
    interface PreparedItem {
      productId: string;
      title: string;
      quantity: number;
      unitPrice: number;
      selectedSize: { id: string; label: string; dimensions?: string; price: number } | null;
      selectedVariant: { id: string; name: string; priceDelta?: number } | null;
    }

    const preparedItems: PreparedItem[] = [];
    let calculatedSubtotal = 0;

    for (const item of items) {
      const product = dbProducts.find((p) => p.id === item.productId);

      if (!product) {
        return NextResponse.json(
          { success: false, error: `Product ID "${item.productId}" is not available.` },
          { status: 400 }
        );
      }

      if (!product.in_stock) {
        return NextResponse.json(
          {
            success: false,
            error: `"${product.title}" is currently out of stock. Please remove it from your bag to proceed.`,
          },
          { status: 400 }
        );
      }

      // Base price from authoritative product record
      let unitPrice = Number(product.price);
      let selectedSizeData: PreparedItem["selectedSize"] = null;
      let selectedVariantData: PreparedItem["selectedVariant"] = null;

      // Handle Size specification
      if (item.sizeId && Array.isArray(product.sizes)) {
        interface SizeRow {
          id: string;
          label: string;
          dimensions?: string;
          price: number;
        }
        const sizeOption = (product.sizes as unknown as SizeRow[]).find((s) => s.id === item.sizeId);
        if (sizeOption) {
          unitPrice = Number(sizeOption.price);
          selectedSizeData = {
            id: sizeOption.id,
            label: sizeOption.label,
            dimensions: sizeOption.dimensions,
            price: Number(sizeOption.price),
          };
        }
      }

      // Handle Variant / Finish specification
      if (item.variantId && Array.isArray(product.variants)) {
        interface VariantRow {
          id: string;
          name: string;
          priceDelta?: number;
        }
        const variantOption = (product.variants as unknown as VariantRow[]).find(
          (v) => v.id === item.variantId
        );
        if (variantOption) {
          const delta = Number(variantOption.priceDelta || 0);
          unitPrice += delta;
          selectedVariantData = {
            id: variantOption.id,
            name: variantOption.name,
            priceDelta: delta,
          };
        }
      }

      calculatedSubtotal += unitPrice * item.quantity;

      preparedItems.push({
        productId: product.id,
        title: product.title,
        quantity: item.quantity,
        unitPrice,
        selectedSize: selectedSizeData,
        selectedVariant: selectedVariantData,
      });
    }

    // ── 8. Calculate Authoritative Shipping and Total ────────────────────────
    const shippingCost =
      calculatedSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
    const totalAmount = calculatedSubtotal + shippingCost;
    const orderId = generateOrderReference();

    // ── 9. Atomic Persistence ───────────────────────────────────────────────
    // Step A: Insert order record
    const { error: insertOrderError } = await adminClient.from("orders").insert({
      id: orderId,
      customer_name: fullName,
      customer_email: email,
      customer_phone: phone,
      shipping_address: {
        addressLine,
        apartment: shipping.apartment?.trim() || null,
        city,
        state,
        pincode,
      },
      subtotal: calculatedSubtotal,
      shipping_cost: shippingCost,
      total_amount: totalAmount,
      status: "pending",
      payment_status: "unpaid",
      payment_id: null,
    });

    if (insertOrderError) {
      return NextResponse.json(
        { success: false, error: "Could not create order in the database. Please try again." },
        { status: 500 }
      );
    }

    // Step B: Insert order items
    const orderItemsToInsert = preparedItems.map((item, index) => ({
      id: `${orderId}-item-${index + 1}`,
      order_id: orderId,
      product_id: item.productId,
      title: item.title,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      selected_size: item.selectedSize,
      selected_variant: item.selectedVariant,
    }));

    const { error: insertItemsError } = await adminClient
      .from("order_items")
      .insert(orderItemsToInsert);

    // Rollback guard: if order_items insert fails, delete the parent order immediately
    // so no orphaned orders with zero items exist.
    if (insertItemsError) {
      await adminClient.from("orders").delete().eq("id", orderId);
      return NextResponse.json(
        { success: false, error: "Failed to persist order items. Order was cancelled." },
        { status: 500 }
      );
    }

    // ── 10. Return Sanitized Safe Response ──────────────────────────────────
    return NextResponse.json({
      success: true,
      order: {
        orderId,
        customerName: fullName,
        customerEmail: email,
        subtotal: calculatedSubtotal,
        shippingCost,
        totalAmount,
        itemCount: items.reduce((acc, i) => acc + i.quantity, 0),
        status: "pending",
        paymentStatus: "unpaid",
        shippingAddress: {
          addressLine,
          apartment: shipping.apartment?.trim() || null,
          city,
          state,
          pincode,
        },
        createdAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    const errMessage =
      error instanceof Error ? error.message : "Internal unexpected error";
    // Log server-side only; never leak internal trace to client
    console.error("[Checkout Route Error]:", errMessage);
    return NextResponse.json(
      {
        success: false,
        error: "An unexpected error occurred while placing your order. Please try again.",
      },
      { status: 500 }
    );
  }
}
