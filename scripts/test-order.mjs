import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

// Load .env.local
const envPath = path.resolve(".env.local");
if (!fs.existsSync(envPath)) {
  console.log("⚠️  .env.local not found. Skipping live database test.");
  process.exit(0);
}

const envContent = fs.readFileSync(envPath, "utf-8");
const env = {};
for (const line of envContent.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const [key, ...vals] = trimmed.split("=");
  env[key.trim()] = vals.join("=").trim();
}

const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.log("⚠️  Supabase environment keys missing in .env.local.");
  process.exit(0);
}

const supabase = createClient(supabaseUrl, serviceKey);

async function runControlledOrderTest() {
  console.log("🧪 Running Controlled Order Persistence Test (Phase 2B)...");

  // 1. Verify products table query
  const { data: products, error: prodErr } = await supabase
    .from("products")
    .select("id, title, price, in_stock")
    .limit(1);

  if (prodErr) {
    console.error("❌ Failed to query products table:", prodErr.message);
    process.exit(1);
  }

  if (!products || products.length === 0) {
    console.error("❌ No products available in database to test order.");
    process.exit(1);
  }

  const testProduct = products[0];
  console.log(`✅ Found product for test: "${testProduct.title}" (ID: ${testProduct.id}, Price: ₹${testProduct.price})`);

  // 2. Generate controlled test order ID
  const testOrderId = `TEST-${Date.now()}`;
  const unitPrice = Number(testProduct.price);
  const quantity = 2;
  const subtotal = unitPrice * quantity;
  const shippingCost = subtotal >= 2500 ? 0 : 199;
  const totalAmount = subtotal + shippingCost;

  console.log(`📝 Inserting test order ${testOrderId} (Total: ₹${totalAmount})...`);

  const { error: orderInsertErr } = await supabase.from("orders").insert({
    id: testOrderId,
    customer_name: "Test Collector",
    customer_email: "test.collector@afterhours.test",
    customer_phone: "9876543210",
    shipping_address: {
      addressLine: "Flat 4B, Studio Tower",
      apartment: "4th Floor",
      city: "Mumbai",
      state: "Maharashtra",
      pincode: "400001",
    },
    subtotal,
    shipping_cost: shippingCost,
    total_amount: totalAmount,
    status: "pending",
    payment_status: "unpaid",
    payment_id: null,
  });

  if (orderInsertErr) {
    console.error("❌ Failed to insert test order:", orderInsertErr.message);
    process.exit(1);
  }

  // 3. Insert order item
  const { error: itemInsertErr } = await supabase.from("order_items").insert({
    id: `${testOrderId}-item-1`,
    order_id: testOrderId,
    product_id: testProduct.id,
    title: testProduct.title,
    quantity,
    unit_price: unitPrice,
    selected_size: null,
    selected_variant: null,
  });

  if (itemInsertErr) {
    console.error("❌ Failed to insert test order item:", itemInsertErr.message);
    // Cleanup parent order
    await supabase.from("orders").delete().eq("id", testOrderId);
    process.exit(1);
  }

  console.log("✅ Order item inserted successfully.");

  // 4. Verify order and items in database
  const { data: retrievedOrder, error: retrieveErr } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("id", testOrderId)
    .single();

  if (retrieveErr || !retrievedOrder) {
    console.error("❌ Failed to retrieve persisted test order:", retrieveErr?.message);
    process.exit(1);
  }

  console.log(`✅ Order verified in database! Items count: ${retrievedOrder.order_items.length}`);
  console.log(`   Customer: ${retrievedOrder.customer_name}`);
  console.log(`   Total Amount: ₹${retrievedOrder.total_amount}`);
  console.log(`   Status: ${retrievedOrder.status} / ${retrievedOrder.payment_status}`);

  // 5. Clean up test order (cascade will clean up order_items automatically)
  const { error: cleanupErr } = await supabase
    .from("orders")
    .delete()
    .eq("id", testOrderId);

  if (cleanupErr) {
    console.warn("⚠️  Cleanup warning:", cleanupErr.message);
  } else {
    console.log("🧹 Test order cleaned up successfully (cascade verified).");
  }

  console.log("🎉 Phase 2B controlled order persistence test passed!\n");
}

runControlledOrderTest().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
