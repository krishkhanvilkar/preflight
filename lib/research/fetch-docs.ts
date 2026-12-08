import { HTMLElement, TextNode, parse } from "node-html-parser";
import { isAllowedUrl, resolvesPublic, systemLookup, type Lookup } from "../probe.ts";
import { publicFetch } from "../public-fetch.ts";
import { AGGREGATOR_DOMAINS } from "./evidence.ts";

/** One vendor docs page, as our own server read it. */
export interface DocPage {
  url: string;
  title: string;
  text: string;
  links: { url: string; text: string }[];
}

export interface FetchOptions {
  /** Defaults to publicFetch, which refuses non-public addresses when it connects. Injected in tests. */
  fetch?: typeof fetch;
  /** DNS pre-check, so a private host fails before any request. Defaults to real DNS. */
  lookup?: Lookup;
  timeoutMs?: number;
  /** The caller's own cancellation, on top of the per-page timeout. */
  signal?: AbortSignal;
  /** Wait before the one retry of a host that stumbled. Tests set 0. */
  retryDelayMs?: number;
}

const TIMEOUT_MS = 8_000;
const RETRY_DELAY_MS = 600;
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;
/** Under this, the page is a JavaScript shell or an error page, not documentation. */
const MIN_TEXT_CHARS = 300;
const MAX_TEXT_CHARS = 18_000;
const MAX_LINKS = 400;
const USER_AGENT = "Mozilla/5.0 (compatible; PreflightDocsReader/1.0; reads public developer docs)";
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const READABLE = /^(text\/html|text\/plain|text\/markdown|application\/xhtml\+xml)/i;

/**
 * Fetches one public https page and reduces it to text and links. Every redirect hop is checked
 * again, so a public URL can't bounce the server onto a private address, and the timeout covers
 * the whole chain. Returns null for anything that isn't readable documentation.
 */
export async function fetchDoc(url: string, options: FetchOptions = {}): Promise<DocPage | null> {
  const fetched = await fetchWithRetry(url, options, READABLE);
  if (!fetched) return null;
  const page = /html/i.test(fetched.type) ? htmlToPage(fetched.body, fetched.url) : { title: "", text: tidy(fetched.body), links: [] };
  if (page.text.length < MIN_TEXT_CHARS) return null;
  return { url: fetched.url, ...page, text: page.text.slice(0, MAX_TEXT_CHARS) };
}

const SITEMAP = /^(application|text)\/xml/i;
const MAX_SITEMAP_URLS = 5_000;

/**
 * The https page URLs a sitemap lists, through the same checks as fetchDoc. Some vendors list
 * pages there that no docs page links to: Infisical's OAuth-applications guide is one.
 */
export async function fetchSitemap(url: string, options: FetchOptions = {}): Promise<string[]> {
  const fetched = await fetchWithRetry(url, options, SITEMAP);
  if (!fetched) return [];
  const urls = new Set<string>();
  for (const match of fetched.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
    const resolved = resolveLink(match[1].replace(/&amp;/g, "&"), fetched.url);
    if (resolved?.startsWith("https://")) urls.add(resolved);
    if (urls.size >= MAX_SITEMAP_URLS) break;
  }
  return [...urls];
}

async function fetchWithRetry(url: string, options: FetchOptions, accept: RegExp): Promise<Fetched | null> {
  const first = await fetchOnce(url, options, accept);
  if (first !== "transient") return first;
  // A docs host that times out or answers 5xx once usually answers the next time, and one page
  // missing can leave the writer with too little to go on.
  if (options.signal?.aborted) return null;
  await new Promise((resolve) => setTimeout(resolve, options.retryDelayMs ?? RETRY_DELAY_MS));
  const second = await fetchOnce(url, options, accept);
  return second === "transient" ? null : second;
}

interface Fetched {
  url: string;
  type: string;
  body: string;
}

/** One attempt. "transient" means it may work on a second try: a network error, a timeout, 5xx or 429. */
async function fetchOnce(url: string, options: FetchOptions, accept: RegExp): Promise<Fetched | null | "transient"> {
  const doFetch = options.fetch ?? publicFetch;
  const lookup = options.lookup ?? systemLookup;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;

  let current = stripHash(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!current || !isAllowedUrl(current) || !(await resolvesPublic(current, lookup))) return null;
    let res: Response;
    try {
      res = await doFetch(current, {
        redirect: "manual",
        signal,
        headers: { accept: "text/html,text/plain;q=0.9,*/*;q=0.1", "user-agent": USER_AGENT },
      });
    } catch {
      return "transient";
    }
    if (REDIRECTS.has(res.status)) {
      await discard(res);
      const location = res.headers.get("location");
      current = location ? resolveLink(location, current) : null;
      continue;
    }
    if (res.status >= 500 || res.status === 429) {
      await discard(res);
      return "transient";
    }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !accept.test(type)) {
      await discard(res);
      return null;
    }
    const body = await readCapped(res, MAX_BYTES);
    return body === null ? null : { url: current, type, body };
  }
  return null;
}

/** Releases the connection of a response we won't read. */
const discard = (res: Response) => res.body?.cancel().catch(() => undefined);

function stripHash(raw: string): string | null {
  try {
    const u = new URL(raw);
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

function resolveLink(href: string, base: string): string | null {
  try {
    return stripHash(new URL(href, base).href);
  } catch {
    return null;
  }
}

async function readCapped(res: Response, maxBytes: number): Promise<string | null> {
  if (!res.body) return null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

const tidy = (text: string) =>
  text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

/** Text from the main content; links from the whole page, since docs sidebars point to the right page. */
export function htmlToPage(html: string, base: string): Omit<DocPage, "url"> {
  const root = parse(html);
  const title = root.querySelector("title")?.text.trim() ?? "";

  const seen = new Set<string>();
  const links: DocPage["links"] = [];
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#") || /^(javascript|mailto|tel):/i.test(href)) continue;
    const resolved = resolveLink(href, base);
    if (!resolved || !resolved.startsWith("https://") || seen.has(resolved)) continue;
    seen.add(resolved);
    links.push({ url: resolved, text: a.text.replace(/\s+/g, " ").trim().slice(0, 100) });
    if (links.length >= MAX_LINKS) break;
  }

  for (const node of root.querySelectorAll("script, style, noscript, svg, nav, header, footer, aside, form")) node.remove();
  const main =
    root.querySelector("main") ?? root.querySelector("article") ?? root.querySelector("[role=main]") ?? root.querySelector("body") ?? root;
  keepOffHostAddresses(main, base);
  return { title, text: tidy(main.structuredText), links };
}

/**
 * Docs name the console by link text ("the App Management page") on another host (api.slack.com,
 * app.notion.com). Plain text would drop the address, so the writer couldn't say where to start.
 */
function keepOffHostAddresses(main: HTMLElement, base: string) {
  const pageHost = hostOf(base);
  for (const a of main.querySelectorAll("a[href]")) {
    const resolved = resolveLink(a.getAttribute("href") ?? "", base);
    if (!resolved?.startsWith("https://") || hostOf(resolved) === pageHost) continue;
    const text = a.text.replace(/\s+/g, " ").trim();
    if (text.includes(resolved.replace(/\/$/, ""))) continue;
    a.replaceWith(new TextNode(text ? `${text} (${resolved})` : resolved, a.parentNode));
  }
}

export const hostOf = (url: string) => new URL(url).hostname.toLowerCase();
export const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Words that only turn up on pages about registering, authorising or reviewing an OAuth app. */
const STRONG = [
  "oauth", "authoriz", "authent", "redirect", "callback", "scope", "credential", "consent", "verif", "review", "publish", "marketplace", "token",
  // Where vendors such as Strava say how to register an app.
  "getting-started", "getting started", "quickstart", "quick start",
];
/** Words that make such a page more likely, but appear on marketing pages too. */
const WEAK = ["app", "client", "regist", "developer", "integration", "permission", "security", "listing", "install"];
const SKIP =
  /\.(pdf|png|jpe?g|gif|svg|zip|mp4)$|\/(login|signin|sign-in|signup|sign-up|pricing|careers|legal|privacy|terms|blog|news|press|events|customers|community|webinars?|deprecated|legacy|archived?)(\/|$)/i;
/** A beta copy of a docs page; the current page is read instead when both are linked. */
const BETA = /\/beta(?=\/)/i;

const DOCS_PATH = /\/(docs|guides?|reference|api-reference)\//i;
/** A host that serves only developer documentation, such as developer.deel.com. */
const DOCS_HOST = /^(developers?|docs|devdocs|dev)\./i;

const count = (words: string[], haystack: string) => words.reduce((n, word) => n + (haystack.includes(word) ? 1 : 0), 0);

/** 0 unless the link names an OAuth word and at least one more signal. OAuth words count double. */
function score(url: string, text: string): number {
  const { pathname, hostname } = new URL(url);
  const haystack = `${pathname} ${text}`.toLowerCase();
  const strong = count(STRONG, haystack);
  // A page under /docs/ or on a developer host is documentation, not marketing. Notion names its
  // OAuth guide "Enterprise-managed authorization" and Deel titles its page "OAuth 2.0": one OAuth
  // word and nothing else.
  const weak = count(WEAK, haystack) + (DOCS_PATH.test(pathname) || DOCS_HOST.test(hostname) ? 1 : 0);
  return strong >= 1 && strong + weak >= 2 ? strong * 2 + weak : 0;
}

/** The most relevant unread links on the given domains, best first. Never an aggregator. */
export function pickLinks(pages: DocPage[], domains: string[], seen: Set<string>, limit: number): string[] {
  const best = new Map<string, number>();
  for (const page of pages) {
    for (const link of page.links) {
      if (seen.has(link.url) || SKIP.test(new URL(link.url).pathname)) continue;
      const host = hostOf(link.url);
      if (!domains.some((d) => onDomain(host, d)) || AGGREGATOR_DOMAINS.some((d) => onDomain(host, d))) continue;
      const s = score(link.url, link.text);
      if (s > 0) best.set(link.url, Math.max(best.get(link.url) ?? 0, s));
    }
  }
  // Deel links every guide three times: /api/x, /api/beta/x and /api/deprecated/x.
  for (const url of best.keys()) {
    if (BETA.test(url) && best.has(url.replace(BETA, ""))) best.delete(url);
  }
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)
    .slice(0, Math.max(0, limit))
    .map(([url]) => url);
}
