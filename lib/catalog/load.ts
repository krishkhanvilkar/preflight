import raw from "@/data/catalog.json";
import type { Catalog, CatalogToolkit } from "./types.ts";

const catalog = raw as Catalog;
const bySlug = new Map(catalog.toolkits.map((t) => [t.slug, t]));

export const toolkits: CatalogToolkit[] = catalog.toolkits;
export const syncedAt = catalog.syncedAt;
export const syncedDate = new Date(catalog.syncedAt).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const getToolkit = (slug: string): CatalogToolkit | undefined => bySlug.get(slug.toLowerCase());
