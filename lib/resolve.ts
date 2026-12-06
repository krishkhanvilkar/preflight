import type { ToolkitEntry } from "./catalog/types.ts";

export type Resolution =
  | { status: "match"; toolkit: ToolkitEntry; related: ToolkitEntry[]; matchType: MatchType }
  | { status: "candidates"; candidates: ToolkitEntry[]; query: string }
  | { status: "none"; query: string };

type MatchType = "exact" | "partial" | "spelling";

const MAX_RELATED = 8;
const MAX_CANDIDATES = 8;
const HOST_NOISE = new Set(["www", "app", "api", "docs", "developer", "developers", "auth", "dashboard"]);

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const keysOf = (t: ToolkitEntry) => [normalize(t.name), normalize(t.slug)];

/** "https://mcp.attio.com/x" → ["attiomcp", "attio"]; plain names → [name]. */
function queryKeys(raw: string): string[] {
  const looksLikeHost = /^https?:\/\//i.test(raw) || /^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(raw);
  if (!looksLikeHost) return [normalize(raw)];
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
    const labels = host.split(".").slice(0, -1); // drop the TLD
    const hasMcp = labels.includes("mcp");
    const core = labels.filter((l) => l !== "mcp" && !HOST_NOISE.has(l));
    const base = normalize(core[core.length - 1] ?? "");
    return hasMcp ? [`${base}mcp`, base] : [base];
  } catch {
    return [normalize(raw)];
  }
}

function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = temp;
    }
  }
  return prev[b.length];
}

const bySlug = (a: ToolkitEntry, b: ToolkitEntry) => a.slug.localeCompare(b.slug);

function exactMatch(key: string, entries: ToolkitEntry[]): Resolution | null {
  const hit = entries.find((t) => keysOf(t).includes(key));
  if (!hit) return null;
  const related = entries
    .filter((t) => t !== hit && keysOf(t).some((k) => k.startsWith(key)))
    .sort(bySlug)
    .slice(0, MAX_RELATED);
  return { status: "match", toolkit: hit, related, matchType: "exact" };
}

function spellingMatch(key: string, entries: ToolkitEntry[]): ToolkitEntry | null {
  const tolerance = key.length >= 5 ? 2 : 1;
  let best: { t: ToolkitEntry; d: number } | null = null;
  for (const t of entries) {
    const d = Math.min(...keysOf(t).map((k) => levenshtein(key, k)));
    if (d <= tolerance && (!best || d < best.d)) best = { t, d };
  }
  return best?.t ?? null;
}

/**
 * Safe to show a verdict without asking. A spelling match is only a suggestion: one edit can
 * turn an app that isn't on Composio into one that is ("Strava" → "Strale").
 */
export function isConfident(r: Resolution): boolean {
  return r.status === "match" && r.matchType !== "spelling";
}

/** Turns what a developer typed (name, slug, URL, typo) into a Composio toolkit. */
export function resolveApp(raw: string, entries: ToolkitEntry[]): Resolution {
  const query = raw.trim().toLowerCase();
  const keys = queryKeys(raw.trim()).filter((k) => k.length > 0);
  if (keys.length === 0) return { status: "none", query };

  for (const key of keys) {
    const exact = exactMatch(key, entries);
    if (exact) return exact;
  }

  const key = keys[keys.length - 1];
  const partial = entries.filter((t) => keysOf(t).some((k) => k.includes(key))).sort(bySlug);
  if (partial.length === 1) {
    return { status: "match", toolkit: partial[0], related: [], matchType: "partial" };
  }
  if (partial.length > 1) {
    return { status: "candidates", candidates: partial.slice(0, MAX_CANDIDATES), query };
  }

  const spelled = spellingMatch(key, entries);
  if (spelled) return { status: "match", toolkit: spelled, related: [], matchType: "spelling" };

  return { status: "none", query };
}
