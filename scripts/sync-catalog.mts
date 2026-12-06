/**
 * Builds data/catalog.json from Composio's public docs. No Composio account or key needed.
 *
 *   npm run sync
 *
 * Sources: the toolkit index, one page per OAuth toolkit, and the composio.dev/auth guide list.
 * Fails (exit 1) if more than 2% of toolkit pages can't be fetched, so a bad network day
 * can't quietly shrink the numbers.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { parseToolkitIndex, parseToolkitPage } from "../lib/catalog/parse.ts";
import { extractGuideSlugs, guideUrlFor } from "../lib/catalog/guides.ts";
import type { Catalog, CatalogToolkit, ToolkitEntry } from "../lib/catalog/types.ts";
import { computeSupplyStats } from "../lib/supply.ts";
import { hasOAuth } from "../lib/catalog/schemes.ts";

const INDEX_URL = "https://docs.composio.dev/toolkits.md";
const GUIDES_URL = "https://composio.dev/auth";
const pageUrl = (slug: string) => `https://docs.composio.dev/toolkits/${slug}.md`;

const CONCURRENCY = 16;
const RETRIES = 2;
const TIMEOUT_MS = 20_000;
const MAX_FAILURE_RATE = 0.02;

async function fetchText(url: string): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`${url}: ${String(lastError)}`);
}

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: limit }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function enrich(entry: ToolkitEntry, guides: string[], failures: string[]): Promise<CatalogToolkit> {
  const base: CatalogToolkit = {
    ...entry,
    hasOAuthSetupSteps: false,
    composioGuideUrl: guideUrlFor(entry.slug, guides),
  };
  if (!hasOAuth(entry.authSchemes)) return base;
  try {
    const page = parseToolkitPage(await fetchText(pageUrl(entry.slug)));
    return {
      ...base,
      description: page.description,
      category: page.category,
      redirectUris: page.redirectUris,
      faqTitles: page.faqTitles,
      hasOAuthSetupSteps: page.hasOAuthSetupSteps,
    };
  } catch (error) {
    failures.push(String(error));
    return base;
  }
}

async function main() {
  const entries = parseToolkitIndex(await fetchText(INDEX_URL));
  if (entries.length < 1000) throw new Error(`Index parse looks wrong: only ${entries.length} toolkits`);
  const guides = extractGuideSlugs(await fetchText(GUIDES_URL));

  const failures: string[] = [];
  const oauthCount = entries.filter((e) => hasOAuth(e.authSchemes)).length;
  console.log(`Index: ${entries.length} toolkits, ${oauthCount} OAuth. Guides: ${guides.length}. Fetching pages...`);
  const toolkits = await mapLimited(entries, CONCURRENCY, (e) => enrich(e, guides, failures));

  const failureRate = failures.length / oauthCount;
  if (failureRate > MAX_FAILURE_RATE) {
    console.error(failures.slice(0, 10).join("\n"));
    throw new Error(`${failures.length} of ${oauthCount} pages failed (${(failureRate * 100).toFixed(1)}%)`);
  }

  const catalog: Catalog = {
    syncedAt: new Date().toISOString(),
    sources: [INDEX_URL, GUIDES_URL, "https://docs.composio.dev/toolkits/{slug}.md"],
    toolkits: toolkits.sort((a, b) => a.slug.localeCompare(b.slug)),
  };
  const out = path.join(import.meta.dirname, "..", "data", "catalog.json");
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(catalog) + "\n");

  const unmatchedGuides = guides.filter((g) => !toolkits.some((t) => t.composioGuideUrl?.endsWith(`/${g}`)));
  console.log(JSON.stringify(computeSupplyStats(catalog.toolkits), null, 2));
  console.log(`Page fetch failures: ${failures.length}. Guides with no matching toolkit: ${unmatchedGuides.join(", ")}`);
  console.log(`Wrote ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
