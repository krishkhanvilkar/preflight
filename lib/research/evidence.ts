import type { EvidenceLabel } from "../steps.ts";
import type { ResearchedGuide } from "./schema.ts";

/** Sites that re-host or discuss vendor docs. Never official, never crawled. */
export const AGGREGATOR_DOMAINS = [
  "medium.com",
  "dev.to",
  "reddit.com",
  "stackoverflow.com",
  "stackexchange.com",
  "quora.com",
  "youtube.com",
  "github.com",
  "geeksforgeeks.org",
  "w3schools.com",
  "composio.dev",
];

type Labeled<T> = Omit<T, "sourceUrl"> & { evidence: EvidenceLabel; source?: string };

export interface LabeledGuide
  extends Omit<ResearchedGuide, "prerequisites" | "steps" | "scopes" | "review" | "redirectUriField"> {
  prerequisites: Labeled<ResearchedGuide["prerequisites"][number]>[];
  steps: Labeled<ResearchedGuide["steps"][number]>[];
  scopes: Labeled<ResearchedGuide["scopes"][number]>[];
  review: Labeled<ResearchedGuide["review"]>;
  redirectUriField: Labeled<ResearchedGuide["redirectUriField"]>;
  coverage: { documented: number; total: number };
}

/** Same page, same key: no fragment, no trailing slash, lowercase host. https only. */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    const path = u.pathname.replace(/\/+$/, "");
    return `https://${u.hostname.toLowerCase()}${path}${u.search}`;
  } catch {
    return null;
  }
}

const hostOf = (url: string) => new URL(url).hostname.toLowerCase();
const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/**
 * Labels every sourced line from what the agent actually retrieved, not from what it claims.
 * Documented: the page was retrieved and is on one of the vendor's own domains.
 * Inferred: anything else. A source the agent never retrieved is dropped.
 */
export function labelEvidence(guide: ResearchedGuide, retrievedUrls: string[], linkedFromDocs: string[] = []): LabeledGuide {
  const retrieved = new Set(retrievedUrls.map(normalizeUrl).filter((u): u is string => u !== null));
  const retrievedHosts = [...retrieved].map(hostOf);
  // The model names the vendor's domains, so a domain only counts if the agent actually read a
  // page on it. This can't tell a lookalike site from the real vendor: the page shows the
  // domains it trusted so a reader can, and the guide stays marked as not checked by a person.
  const officialDomains = guide.officialDomains
    .map((d) => d.toLowerCase().trim().replace(/^www\./, ""))
    .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !AGGREGATOR_DOMAINS.some((a) => onDomain(d, a)))
    .filter((d) => retrievedHosts.some((h) => onDomain(h, d)));
  const isOfficial = (url: string) => officialDomains.some((d) => onDomain(hostOf(url), d));

  const counts = { documented: 0, total: 0 };
  const label = <T extends { sourceUrl: string | null }>({ sourceUrl, ...rest }: T): Labeled<T> => {
    counts.total += 1;
    const key = sourceUrl ? normalizeUrl(sourceUrl) : null;
    if (!sourceUrl || !key || !retrieved.has(key)) return { ...rest, evidence: "Inferred" } as Labeled<T>;
    if (!isOfficial(sourceUrl)) return { ...rest, evidence: "Inferred", source: sourceUrl } as Labeled<T>;
    counts.documented += 1;
    return { ...rest, evidence: "Documented", source: sourceUrl } as Labeled<T>;
  };

  // A console often lives on another domain than the docs (Slack: slack.dev and api.slack.com).
  // It still counts when the docs that were read link to that exact address.
  const linked = new Set(linkedFromDocs.map(normalizeUrl).filter((u): u is string => u !== null));
  const consoleUrl = guide.developerConsoleUrl && normalizeUrl(guide.developerConsoleUrl);
  return {
    ...guide,
    officialDomains,
    developerConsoleUrl: consoleUrl && (isOfficial(consoleUrl) || linked.has(consoleUrl)) ? guide.developerConsoleUrl : null,
    prerequisites: guide.prerequisites.map(label),
    steps: guide.steps.map(label),
    scopes: guide.scopes.map(label),
    review: label(guide.review),
    redirectUriField: label(guide.redirectUriField),
    coverage: counts,
  };
}
