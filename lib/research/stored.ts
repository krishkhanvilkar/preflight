import raw from "@/data/guides.json";
import type { GuideStatus } from "../library.ts";
import type { ResearchResult } from "./pipeline.ts";

/** Vendor consoles and review rules change; a guide older than this is shown as stale. */
export const STALE_AFTER_DAYS = 90;
const DAY_MS = 86_400_000;

/** A guide researched ahead of time by scripts/seed-guides.ts, so its page opens complete. */
export interface StoredGuide {
  /** YYYY-MM-DD, the day the vendor's docs were read. */
  researchedOn: string;
  result: ResearchResult;
}

export interface StoredGuides {
  guides: Record<string, StoredGuide>;
}

const store = raw as unknown as StoredGuides;

export const storedGuides = (): StoredGuides["guides"] => store.guides;

export const storedGuide = (slug: string): StoredGuide | null => store.guides[slug.toLowerCase()] ?? null;

/**
 * Where a stored guide sits in the lifecycle. One model writing it from the vendor's docs makes a
 * Draft; a second model writing it again makes it Agent-checked. Verified needs a person to follow
 * it on the vendor's console, so nothing here can set it.
 */
export function storedStatus(guide: StoredGuide, today = new Date()): GuideStatus {
  const age = (today.getTime() - Date.parse(guide.researchedOn)) / DAY_MS;
  // A date that doesn't parse can't show the guide is fresh.
  if (!(age <= STALE_AFTER_DAYS)) return "Stale";
  return guide.result.secondPass ? "Agent-checked" : "Draft";
}

export const storedStatuses = (today = new Date()): Record<string, GuideStatus> =>
  Object.fromEntries(Object.entries(store.guides).map(([slug, g]) => [slug, storedStatus(g, today)]));
