"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

type GatewayResult = { razorpay_payment_id: string; razorpay_signature: string };
type CheckoutOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  retry: { enabled: boolean };
  handler: (result: GatewayResult) => void;
  modal: { ondismiss: () => void };
};
type Checkout = { open(): void; on(event: "payment.failed", handler: () => void): void };
type GatewayWindow = Window & { Razorpay?: new (options: CheckoutOptions) => Checkout };

let scriptReady: Promise<NonNullable<GatewayWindow["Razorpay"]>> | undefined;

function loadCheckout() {
  const gatewayWindow = window as GatewayWindow;
  if (gatewayWindow.Razorpay) return Promise.resolve(gatewayWindow.Razorpay);
  scriptReady ??= new Promise<NonNullable<GatewayWindow["Razorpay"]>>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      scriptReady = undefined;
      reject(new Error("The Razorpay checkout could not load."));
    };
    const timeout = window.setTimeout(fail, 10000);
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (gatewayWindow.Razorpay) resolve(gatewayWindow.Razorpay);
      else fail();
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      fail();
    };
    document.head.append(script);
  });
  return scriptReady;
}

type PaymentState = "unpaid" | "paid" | "failed" | "cancelled" | "pending" | "closed";
type SessionResponse =
  | { status: Exclude<PaymentState, "cancelled"> }
  | { status: "ready"; key: string; gatewayOrder: string; amount: number };

export function RazorpayPayment({ orderId, token, onPaid }: { orderId: string; token: string; onPaid: () => void }) {
  const [state, setState] = useState<PaymentState>("unpaid");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);

  async function run(action: "start" | "status") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");

    async function request(operation: string, fields?: object): Promise<SessionResponse> {
      const response = await fetch("/api/payments/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: operation, orderId, token, ...fields }),
        signal: AbortSignal.timeout(15000),
      });
      const reply = await response.json();
      if (!response.ok) throw new Error(reply.error || "Payment is temporarily unavailable.");
      return reply;
    }

    function update(next: PaymentState) {
      setState(next);
      if (next === "paid") onPaid();
    }

    try {
      const session = await request(action);
      if (session.status !== "ready") {
        update(session.status);
        return;
      }
      const Checkout = await loadCheckout();
      const result = await new Promise<GatewayResult | "cancelled" | "failed">((resolve) => {
        const checkout = new Checkout({
          key: session.key, order_id: session.gatewayOrder, amount: session.amount, currency: "INR",
          name: "Afterhours Collective", retry: { enabled: false }, handler: resolve,
          modal: { ondismiss: () => resolve("cancelled") },
        });
        checkout.on("payment.failed", () => resolve("failed"));
        checkout.open();
      });
      if (typeof result === "string") {
        update(result);
        return;
      }
      update("pending");
      const verified = await request("verify", { paymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
      if (verified.status !== "ready") update(verified.status);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Payment could not be checked.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  const copy: Record<PaymentState, string> = {
    unpaid: "Complete this order in Razorpay Test Mode.",
    paid: "Test payment captured and verified.",
    failed: "The payment attempt failed. You can retry this order.",
    cancelled: "Checkout closed. You can resume payment for this order.",
    pending: "Payment confirmation is pending. Check status before retrying.",
    closed: "This order is closed for payment.",
  };

  return (
    <div className="p-4 bg-[#1A1814] border border-[#443820] rounded-[2px] space-y-3 text-xs">
      <p role="status">{copy[state]}</p>
      {message && <p role="alert">{message}</p>}
      {state !== "paid" && state !== "closed" && (
        <div className="flex flex-wrap gap-2">
          {state !== "pending" && (
            <Button type="button" variant="primary" size="md" disabled={busy} onClick={() => void run("start")}>
              {busy ? "Checking payment…" : "Pay in Test Mode"}
            </Button>
          )}
          <Button type="button" variant="obsidian" size="md" disabled={busy} onClick={() => void run("status")}>
            Check Payment Status
          </Button>
        </div>
      )}
    </div>
  );
}
