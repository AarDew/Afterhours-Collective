import { createServerClient } from "./server";
import { Database } from "./types";
import { Product, FandomCategory, ProductType } from "@/types";

/**
 * Maps a Supabase database row to the strongly-typed application Product domain model.
 */
export function mapDatabaseProductToProduct(
  row: Database["public"]["Tables"]["products"]["Row"]
): Product {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    fandom: row.fandom,
    fandomSlug: row.fandom_slug as FandomCategory,
    productType: row.product_type as ProductType,
    productTypeLabel: row.product_type_label,
    price: Number(row.price),
    originalPrice: row.original_price != null ? Number(row.original_price) : undefined,
    editionNote: row.edition_note ?? undefined,
    badge: row.badge ?? undefined,
    isNewDrop: Boolean(row.is_new_drop),
    isLimited: Boolean(row.is_limited),
    inStock: Boolean(row.in_stock),
    images: row.images as unknown as Product["images"],
    gallery: (row.gallery as unknown as Product["gallery"]) ?? undefined,
    sizes: (row.sizes as unknown as Product["sizes"]) ?? undefined,
    variants: (row.variants as unknown as Product["variants"]) ?? undefined,
    dimensions: row.dimensions ?? undefined,
    material: row.material ?? undefined,
    finish: row.finish ?? undefined,
    specs: (row.specs as unknown as Product["specs"]) ?? undefined,
    whatsIncluded: row.whats_included ?? undefined,
    shortDescription: row.short_description,
    longDescription: row.long_description ?? undefined,
    popularity: row.popularity,
    createdAt: row.created_at,
  };
}

export interface ProductsResult {
  data: Product[] | null;
  error: string | null;
}

export interface ProductResult {
  data: Product | null;
  error: string | null;
}

/**
 * Fetches all products from the Supabase database.
 * Does not silently fallback to fake products if the database is unreachable or returns an error.
 */
export async function getProducts(): Promise<ProductsResult> {
  const supabase = createServerClient();
  if (!supabase) {
    return {
      data: null,
      error: "Supabase database client is not configured.",
    };
  }

  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("popularity", { ascending: false });

    if (error) {
      return {
        data: null,
        error: `Database query failed: ${error.message}`,
      };
    }

    if (!data) {
      return {
        data: [],
        error: null,
      };
    }

    return {
      data: data.map(mapDatabaseProductToProduct),
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected database error";
    return {
      data: null,
      error: `Database connection error: ${message}`,
    };
  }
}

/**
 * Fetches a single product by its slug from the Supabase database.
 */
export async function getProductBySlug(slug: string): Promise<ProductResult> {
  const supabase = createServerClient();
  if (!supabase) {
    return {
      data: null,
      error: "Supabase database client is not configured.",
    };
  }

  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: `Database query failed: ${error.message}`,
      };
    }

    if (!data) {
      return {
        data: null,
        error: null,
      };
    }

    return {
      data: mapDatabaseProductToProduct(data),
      error: null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected database error";
    return {
      data: null,
      error: `Database connection error: ${message}`,
    };
  }
}
