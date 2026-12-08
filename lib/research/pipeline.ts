import { getDomain } from "tldts";
import { AGGREGATOR_DOMAINS, labelEvidence, type LabeledGuide } from "./evidence.ts";
import { fetchDoc, fetchSitemap, hostOf, onDomain, pickLinks, type DocPage, type FetchOptions } from "./fetch-docs.ts";
import { compareGuides, type GuideComparison } from "./compare.ts";
import { LlmError, completeJson, type JsonRequest, type LlmConfig, type ModelCooldown } from "./llm.ts";
import { PLAN_SYSTEM, WRITE_SYSTEM, planPrompt, writePrompt, type ResearchSubject } from "./prompts.ts";
import { RESEARCHED_GUIDE_SCHEMA, validateResearchedGuide, type ResearchedGuide } from "./schema.ts";

/** Pages the model may suggest. Common docs hosts are tried only if they and their links come to fewer than MIN_PAGES. */
const MAX_SUGGESTED = 6;
const MAX_DOMAINS = 3;
/** Pages handed to the writer. The second hop only fetches what still fits. */
const MAX_PAGES = 10;
/** Below this, the common docs hosts are read too, for their links. */
const MIN_PAGES = 2;
/** How many times links are followed: a docs hub links to the guides, which link to the OAuth page. */
const LINK_DEPTH = 2;
/** Hosts whose sitemaps are read, and the pages taken from them, when no suggested page is about OAuth. */
const MAX_SITEMAP_HOSTS = 2;
const SITEMAP_PAGES = 3;
const isOAuthPage = (page: DocPage) => /oauth|authoriz|authent/i.test(`${new URL(page.url).pathname} ${page.title}`);
const CHARS_PER_PAGE = 12_000;

export type ResearchEvent =
  | { type: "plan"; domains: string[] }
  /** landed: where redirects ended, if not at url. duplicate: that page had already been read. */
  | { type: "fetch"; url: string; ok: boolean; landed?: string; duplicate?: boolean }
  | { type: "writing"; pages: number }
  /** A model failed or ran out of time, and the next one is taking the call. */
  | { type: "fallback"; from: string; to: string; reason: string }
  /** A fast model's guide, to show while a slower model writes it again. */
  | { type: "draft"; result: ResearchResult }
  | { type: "deepening"; model: string };

/** A fast model's draft, then a slower model's rewrite of the same pages. */
export interface SecondPass {
  draftModel: string;
  /** What the rewrite changed from the draft, and where the two agreed. Null when it failed. */
  comparison: GuideComparison | null;
  /** Why the draft stands, when no deeper model finished: timeout, unavailable, rate_limited, ... */
  failure: string | null;
}

export interface ResearchResult {
  guide: LabeledGuide;
  /** Every page our server read and handed to the model, in the order it read them. */
  retrievedUrls: string[];
  model: string;
  researchedAt: string;
  /** Set when a fast model drafted the guide and a deeper model was asked to write it again. */
  secondPass?: SecondPass;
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
  /** Models to try in order. A call that fails or runs out of time on one goes to the next. */
  models: LlmConfig[];
  /** Per-call time budgets for every model but the last. Tests shorten them. */
  callTimeoutMs?: { plan?: number; write?: number };
  /** Shared across runs, so a model that just failed is skipped for a while. */
  cooldown?: ModelCooldown;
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
export async function runResearch({ models, subject, onEvent, signal, complete = completeJson, fetchOptions, callTimeoutMs, cooldown }: RunOptions): Promise<ResearchResult> {
  const turn = { models, complete, signal, onEvent, cooldown };
  const planned = await askInTurn(turn, {
    request: { name: "docs_plan", schema: PLAN_SCHEMA, system: PLAN_SYSTEM, user: planPrompt(subject) },
    // A model that doesn't recognise the app hands it on: another model may know it.
    accept: (value) => {
      const plan = cleanPlan(value);
      if (plan.domains.length > 0) return plan;
      throw new ResearchError("no_docs", "The model doesn't know where this app's developer docs are. Check the spelling, or try the vendor's own name.");
    },
    timeoutMs: callTimeoutMs?.plan ?? PLAN_TIMEOUT_MS,
    phase: "plan",
  });
  const plan = planned.value;
  onEvent?.({ type: "plan", domains: plan.domains });

  const { pages, trusted } = await readDocs(plan, { ...fetchOptions, signal }, onEvent);
  if (pages.length === 0) {
    throw new ResearchError("no_docs", `Couldn't read any developer docs on ${plan.domains.join(", ")}. The site may need JavaScript or block automated readers.`);
  }

  onEvent?.({ type: "writing", pages: pages.length });
  const write: Ask<ResearchedGuide>["request"] = { name: "oauth_app_guide", schema: RESEARCHED_GUIDE_SCHEMA, system: WRITE_SYSTEM, user: writePrompt(subject, pages, CHARS_PER_PAGE) };
  // A guide that fails the schema counts as that model failing, so the next model gets a turn.
  const accept = (value: unknown) => {
    const parsed = validateResearchedGuide(value);
    if (!parsed.ok) throw new ResearchError("invalid_output", `The guide didn't match its schema: ${parsed.error}.`);
    return parsed.guide;
  };
  const timeoutMs = callTimeoutMs?.write ?? WRITE_TIMEOUT_MS;
  const written = await askInTurn(turn, { request: write, accept, timeoutMs, phase: "write" });

  const retrievedUrls = pages.map((p) => p.url);
  const linkedFromDocs = pages.flatMap((p) => p.links.map((l) => l.url));
  // The hosts we chose to read are the trust boundary, not whatever the writer lists.
  const finish = (guide: ResearchedGuide, model: string): ResearchResult => ({
    guide: labelEvidence({ ...guide, officialDomains: trusted }, retrievedUrls, linkedFromDocs),
    retrievedUrls,
    model,
    researchedAt: new Date().toISOString(),
  });
  const draft = finish(written.value, written.model);

  // A fast model's draft is shown at once; a deeper model behind it then writes the guide again
  // from the same pages. Models that already are the deep ones aren't asked twice.
  const writer = models.findIndex((m) => m.model === written.model);
  const firstDeep = models.findIndex((m, i) => i > writer && m.deep);
  if (models[writer]?.deep || firstDeep < 0) return draft;
  const deeper = models.slice(firstDeep);

  onEvent?.({ type: "draft", result: draft });
  onEvent?.({ type: "deepening", model: deeper[0].model });
  try {
    const rewritten = await askInTurn({ ...turn, models: deeper }, { request: write, accept, timeoutMs, phase: "write" });
    const final = finish(rewritten.value, rewritten.model);
    return { ...final, secondPass: { draftModel: draft.model, comparison: compareGuides(draft.guide, final.guide), failure: null } };
  } catch (error) {
    // The draft is a whole guide: the run running out of time, or every deeper model failing,
    // leaves it standing. A bug in our own code still surfaces.
    if (!signal?.aborted && !isModelFailure(error)) throw error;
    return { ...draft, secondPass: { draftModel: draft.model, comparison: null, failure: signal?.aborted ? "timeout" : failureReason(error) } };
  }
}

/**
 * Each model's share of the run's 80 seconds, except the last model's, which gets what is left. A
 * fast model plans in about 1 s and writes in about 3 s; one past its share is queued, not thinking.
 */
const PLAN_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 25_000;

interface Turn {
  models: LlmConfig[];
  complete: (req: JsonRequest) => Promise<unknown>;
  signal?: AbortSignal;
  onEvent?: (e: ResearchEvent) => void;
  cooldown?: ModelCooldown;
}

interface Ask<T> {
  request: Omit<JsonRequest, "config" | "signal" | "retryUnavailable">;
  /** Checks the answer. Throwing ResearchError hands the call to the next model. */
  accept: (value: unknown) => T;
  /** The fast models' share; a model with its own `timeouts` uses those instead. */
  timeoutMs: number;
  phase: "plan" | "write";
}

/** A failure that belongs to one model, so another model may still answer. */
const isModelFailure = (error: unknown) =>
  error instanceof LlmError ||
  error instanceof ResearchError ||
  (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"));

/** Failures that say the model is busy, not that this one answer was bad: worth skipping it a while. */
const LASTING: ReadonlySet<string> = new Set(["unavailable", "rate_limited", "auth", "timeout"]);

/**
 * Asks each model in turn until one gives an acceptable answer, and says which one did. Free tiers
 * get overloaded at different times. Fast models and the last model retry an outage briefly; a
 * slow model hands it straight on. Each model works within its share of the time. The last model may use whatever time
 * the run has left. Models in cooldown are skipped unless every model is. The run's own deadline,
 * or the reader leaving, stops everything.
 */
async function askInTurn<T>({ models: all, complete, signal, onEvent, cooldown }: Turn, { request, accept, timeoutMs, phase }: Ask<T>): Promise<{ value: T; model: string }> {
  if (all.length === 0) throw new LlmError("unavailable", undefined, "no model is configured");
  const ready = all.filter((c) => !cooldown?.isCooling(c.model));
  const models = ready.length > 0 ? ready : all;
  let lastError: unknown;
  for (const [i, config] of models.entries()) {
    const last = i === models.length - 1;
    const share = config.timeouts?.[phase] ?? timeoutMs;
    const callSignal = last && signal ? signal : AbortSignal.any([AbortSignal.timeout(share), ...(signal ? [signal] : [])]);
    try {
      // A fast model's 503 usually clears in a second, far sooner than a slow model would answer.
      const value = accept(await complete({ ...request, config, signal: callSignal, retryUnavailable: last || !config.deep }));
      cooldown?.answered(config.model);
      return { value, model: config.model };
    } catch (error) {
      if (signal?.aborted || !isModelFailure(error)) throw error;
      lastError = error;
      const reason = failureReason(error);
      if (LASTING.has(reason)) cooldown?.failed(config.model, reason);
      if (!last) onEvent?.({ type: "fallback", from: config.model, to: models[i + 1].model, reason });
    }
  }
  throw lastError;
}

function failureReason(error: unknown): string {
  if (error instanceof LlmError) return error.kind;
  if (error instanceof ResearchError) return error.reason;
  return "timeout";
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
  const landedOn = new Set<string>();

  const readAll = async (urls: string[], followVendorRedirects: boolean) => {
    const fresh = urls.filter((u) => !seen.has(u)).slice(0, MAX_PAGES - pages.length);
    for (const u of fresh) seen.add(u);
    const results = await Promise.all(
      fresh.map(async (url) => {
        const page = await fetchDoc(url, options);
        const ok = page !== null && (isTrusted(page.url) || (followVendorRedirects && vendorRedirect(url, page.url)));
        if (!ok || page.url === url) {
          onEvent?.({ type: "fetch", url, ok });
        } else {
          // Several suggested URLs often redirect to one docs hub; say so, or "Read" four times
          // followed by "writing from 1 page" looks like a bug.
          onEvent?.({ type: "fetch", url, ok, landed: page.url, ...(landedOn.has(page.url) ? { duplicate: true } : {}) });
        }
        if (ok) landedOn.add(page.url);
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

  const followLinks = async () => {
    for (let depth = 0; depth < LINK_DEPTH && pages.length > 0 && pages.length < MAX_PAGES; depth += 1) {
      options.signal?.throwIfAborted();
      const before = pages.length;
      await readAll(pickLinks(pages, trusted, seen, MAX_PAGES - pages.length), false);
      if (pages.length === before) return;
    }
  };

  const fromSitemaps = async () => {
    const origins = [...new Set(pages.map((p) => new URL(p.url).origin))].slice(0, MAX_SITEMAP_HOSTS);
    const candidates = origins.flatMap((origin) => {
      const sections = pages.map((p) => new URL(p.url)).filter((u) => u.origin === origin).map((u) => u.pathname.split("/")[1]).filter(Boolean);
      return [`${origin}/sitemap.xml`, ...[...new Set(sections)].slice(0, 1).map((s) => `${origin}/${s}/sitemap.xml`)];
    });
    const listed = (await Promise.all(candidates.map((u) => fetchSitemap(u, options)))).flat();
    const sitemap: DocPage = { url: candidates[0] ?? "", title: "", text: "", links: listed.map((url) => ({ url, text: "" })) };
    await readAll(pickLinks([sitemap], trusted, seen, Math.min(SITEMAP_PAGES, MAX_PAGES - pages.length)), false);
  };

  await readAll(plan.suggested, true);
  // Link-following can't reach a page nothing links to. If no suggested page is about OAuth, the
  // vendor's sitemap may list one: Infisical's OAuth-applications guide is only there.
  if (pages.length > 0 && !pages.some(isOAuthPage)) await fromSitemaps();
  await followLinks();
  // One good page is too thin to answer every research question: the docs home links to the rest.
  if (pages.length < MIN_PAGES) {
    await readAll(plan.fallbacks, false);
    await followLinks();
  }
  return { pages, trusted };
}
