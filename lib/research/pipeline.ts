import { getDomain } from "tldts";
import { AGGREGATOR_DOMAINS, labelEvidence, type LabeledGuide } from "./evidence.ts";
import { fetchDoc, hostOf, onDomain, pickLinks, type DocPage, type FetchOptions } from "./fetch-docs.ts";
import { completeJson, type JsonRequest, type LlmConfig } from "./llm.ts";
import { PLAN_SYSTEM, WRITE_SYSTEM, planPrompt, writePrompt, type ResearchSubject } from "./prompts.ts";
import { RESEARCHED_GUIDE_SCHEMA, validateResearchedGuide } from "./schema.ts";

/** Pages the model may suggest. Common docs hosts are tried only if none of them can be read. */
const MAX_SUGGESTED = 6;
const MAX_DOMAINS = 3;
/** Pages handed to the writer. The second hop only fetches what still fits. */
const MAX_PAGES = 10;
const CHARS_PER_PAGE = 12_000;

export type ResearchEvent =
  | { type: "plan"; domains: string[] }
  | { type: "fetch"; url: string; ok: boolean }
  | { type: "writing"; pages: number };

export interface ResearchResult {
  guide: LabeledGuide;
  /** Every page our server read and handed to the model, in the order it read them. */
  retrievedUrls: string[];
  model: string;
  researchedAt: string;
}

export type ResearchFailure = "no_docs" | "invalid_output";

/** A run that finished without a guide. The message is safe to show a user. */
export class ResearchError extends Error {
  readonly reason: ResearchFailure;

  constructor(reason: ResearchFailure, message: string) {
    super(message);
    this.name = "ResearchError";
    this.reason = reason;
  }
}

export interface RunOptions {
  config: LlmConfig;
  subject: ResearchSubject;
  onEvent?: (e: ResearchEvent) => void;
  signal?: AbortSignal;
  /** Injected in tests. */
  complete?: (req: JsonRequest) => Promise<unknown>;
  fetchOptions?: FetchOptions;
}

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    officialDomains: { type: "array", items: { type: "string" } },
    docUrls: { type: "array", items: { type: "string" } },
  },
  required: ["officialDomains", "docUrls"],
  additionalProperties: false,
};

/**
 * Three steps, none of which needs a search API or a paid model:
 * 1. Plan: the model names the vendor's domains and its likely OAuth docs pages, from what it knows.
 * 2. Read: our server fetches those pages, then the best OAuth links on them, on those domains only.
 * 3. Write: the model turns only those pages into the guide. Every source it cites is checked in
 *    code against the pages that were read, and anything unchecked is labelled Inferred.
 */
export async function runResearch({ config, subject, onEvent, signal, complete = completeJson, fetchOptions }: RunOptions): Promise<ResearchResult> {
  const plan = cleanPlan(
    await complete({ config, name: "docs_plan", schema: PLAN_SCHEMA, system: PLAN_SYSTEM, user: planPrompt(subject), signal }),
  );
  if (plan.domains.length === 0) {
    throw new ResearchError("no_docs", "The model doesn't know where this app's developer docs are. Check the spelling, or try the vendor's own name.");
  }
  onEvent?.({ type: "plan", domains: plan.domains });

  const { pages, trusted } = await readDocs(plan, { ...fetchOptions, signal }, onEvent);
  if (pages.length === 0) {
    throw new ResearchError("no_docs", `Couldn't read any developer docs on ${plan.domains.join(", ")}. The site may need JavaScript or block automated readers.`);
  }

  onEvent?.({ type: "writing", pages: pages.length });
  const output = await complete({
    config,
    name: "oauth_app_guide",
    schema: RESEARCHED_GUIDE_SCHEMA,
    system: WRITE_SYSTEM,
    user: writePrompt(subject, pages, CHARS_PER_PAGE),
    signal,
  });
  const parsed = validateResearchedGuide(output);
  if (!parsed.ok) throw new ResearchError("invalid_output", `The guide didn't match its schema: ${parsed.error}.`);

  const retrievedUrls = pages.map((p) => p.url);
  // The hosts we chose to read are the trust boundary, not whatever the writer lists.
  return {
    guide: labelEvidence({ ...parsed.guide, officialDomains: trusted }, retrievedUrls),
    retrievedUrls,
    model: config.model,
    researchedAt: new Date().toISOString(),
  };
}

interface Plan {
  domains: string[];
  /** The model's suggestions, on the vendor's domains. */
  suggested: string[];
  /** Common docs hosts, tried only when no suggestion can be read. */
  fallbacks: string[];
}

const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * The registrable domain a vendor owns, or null. Rejects public suffixes ("co.uk"), shared hosting
 * ("someone.github.io", "x.vercel.app": owned by whoever claimed the subdomain) and aggregators.
 */
export function vendorDomain(raw: string): string | null {
  const host = raw.toLowerCase().trim().replace(/\.$/, "").replace(/^www\./, "");
  if (!HOSTNAME.test(host)) return null;
  const registrable = getDomain(host, { allowPrivateDomains: true });
  if (!registrable || registrable !== getDomain(host)) return null;
  return AGGREGATOR_DOMAINS.some((a) => onDomain(registrable, a)) ? null : registrable;
}

/** Keeps only domains a vendor could own and https URLs on them, and lists common docs hosts. */
export function cleanPlan(value: unknown): Plan {
  const raw = (value && typeof value === "object" ? value : {}) as { officialDomains?: unknown; docUrls?: unknown };
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

  const domains = [...new Set(strings(raw.officialDomains).map(vendorDomain).filter((d): d is string => d !== null))].slice(0, MAX_DOMAINS);
  const suggested = strings(raw.docUrls).flatMap((u) => {
    try {
      const url = new URL(u);
      url.hash = "";
      return url.protocol === "https:" && domains.some((d) => onDomain(url.hostname.toLowerCase(), d)) ? [url.href] : [];
    } catch {
      return [];
    }
  });
  const fallbacks = domains.flatMap((d) => [`https://developers.${d}/`, `https://developer.${d}/`, `https://docs.${d}/`]);
  return { domains, suggested: [...new Set(suggested)].slice(0, MAX_SUGGESTED), fallbacks };
}

/**
 * Reads the suggested pages (or, if none can be read, the common docs hosts), then the best OAuth
 * links on them until the page budget is spent. Only pages on trusted hosts count: the planned
 * domains, plus any host the vendor's own server redirected a suggested, query-free URL to (such
 * as developers.dropbox.com to docs.dropboxapi.com).
 */
async function readDocs(plan: Plan, options: FetchOptions, onEvent: RunOptions["onEvent"]): Promise<{ pages: DocPage[]; trusted: string[] }> {
  const pages: DocPage[] = [];
  const seen = new Set<string>();
  const trusted = [...plan.domains];
  const isTrusted = (url: string) => trusted.some((d) => onDomain(hostOf(url), d));
  const vendorRedirect = (requested: string, landed: string) => new URL(requested).search === "" && vendorDomain(hostOf(landed)) !== null;

  const readAll = async (urls: string[], followVendorRedirects: boolean) => {
    const fresh = urls.filter((u) => !seen.has(u)).slice(0, MAX_PAGES - pages.length);
    for (const u of fresh) seen.add(u);
    const results = await Promise.all(
      fresh.map(async (url) => {
        const page = await fetchDoc(url, options);
        const ok = page !== null && (isTrusted(page.url) || (followVendorRedirects && vendorRedirect(url, page.url)));
        onEvent?.({ type: "fetch", url, ok });
        return ok ? page : null;
      }),
    );
    for (const page of results) {
      if (!page || pages.some((p) => p.url === page.url)) continue;
      if (!isTrusted(page.url)) trusted.push(hostOf(page.url));
      pages.push(page);
      seen.add(page.url);
    }
  };

  await readAll(plan.suggested, true);
  if (pages.length === 0) await readAll(plan.fallbacks, false);
  options.signal?.throwIfAborted();
  if (pages.length > 0) await readAll(pickLinks(pages, trusted, seen, MAX_PAGES - pages.length), false);
  return { pages, trusted };
}
