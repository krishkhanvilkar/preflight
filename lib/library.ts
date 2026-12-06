import type { CatalogToolkit } from "./catalog/types.ts";
import { gapBacklog } from "./supply.ts";

/** Guide lifecycle. A guide only moves right when there is evidence for the move. */
export const STATUSES = ["Queued", "Draft", "Agent-checked", "Verified", "Stale"] as const;
export type GuideStatus = (typeof STATUSES)[number];

export const LIBRARY_SIZE = 100;

export interface LibraryRow {
  rank: number;
  toolkit: CatalogToolkit;
  status: GuideStatus;
}

/**
 * The goal library: the 100 toolkits where a developer must register their own OAuth app
 * and finds no setup steps on Composio, ranked by tool count (a demand proxy, not usage).
 */
export function goalLibrary(
  catalog: CatalogToolkit[],
  statuses: Record<string, GuideStatus> = {},
  size = LIBRARY_SIZE,
): LibraryRow[] {
  return gapBacklog(catalog)
    .slice(0, size)
    .map((toolkit, i) => ({ rank: i + 1, toolkit, status: statuses[toolkit.slug] ?? "Queued" }));
}

export function statusCounts(rows: LibraryRow[]): Record<GuideStatus, number> {
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<GuideStatus, number>;
  for (const row of rows) counts[row.status] += 1;
  return counts;
}
