import { Suspense } from "react";
import type { Metadata } from "next";
import { AlertCircle, RefreshCw } from "lucide-react";
import { ShopContent } from "./ShopContent";
import { getProducts } from "@/lib/supabase/products";
import { Button } from "@/components/ui/Button";

export const instant = false;

export const metadata: Metadata = {
  title: "Shop All Collectibles | Afterhours Collective",
  description:
    "Explore our full catalog of design-led pop-culture collectibles. Dual-state illuminated reveal frames, archival framed art posters, and precision 3D display figures.",
};

export default async function ShopPage() {
  const { data: products, error } = await getProducts();

  if (error) {
    return (
      <div className="min-h-[70vh] bg-[#111111] flex items-center justify-center px-4 py-20">
        <div className="max-w-md w-full bg-[#181818] border border-[#2E2E2E] p-8 text-center rounded-[2px] space-y-4">
          <div className="w-12 h-12 rounded-full bg-[#201010] border border-[#D94A36] flex items-center justify-center mx-auto text-[#D94A36]">
            <AlertCircle className="w-6 h-6" />
          </div>
          <span className="text-[10px] font-semibold tracking-[0.25em] uppercase text-[#D94A36]">
            Database Connection Error
          </span>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold uppercase text-white tracking-wide">
            Catalog Unavailable
          </h1>
          <p className="text-xs text-[#8D8D8D] leading-relaxed">
            Could not fetch the live collectibles catalog from the store database:
            <br />
            <span className="text-[#D8D2C8] mt-2 block font-mono text-[11px] p-2 bg-[#121212] rounded border border-[#222222]">
              {error}
            </span>
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button variant="primary" size="sm" href="/shop">
              <RefreshCw className="w-3.5 h-3.5 mr-1 inline" />
              Retry Connection
            </Button>
            <Button variant="obsidian" size="sm" href="/">
              Return Home
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#111111] flex items-center justify-center py-24">
          <div className="flex flex-col items-center gap-3">
            <div className="w-6 h-6 border-2 border-[#D94A36] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold tracking-widest uppercase text-[#8D8D8D]">
              LOADING COLLECTIBLES CATALOG...
            </p>
          </div>
        </div>
      }
    >
      <ShopContent initialProducts={products ?? []} />
    </Suspense>
  );
}
