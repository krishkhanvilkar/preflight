import { parse } from "node-html-parser";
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
}

const TIMEOUT_MS = 8_000;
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
      return null;
    }
    if (REDIRECTS.has(res.status)) {
      await discard(res);
      const location = res.headers.get("location");
      current = location ? resolveLink(location, current) : null;
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !READABLE.test(type)) {
      await discard(res);
      return null;
    }
    const body = await readCapped(res, MAX_BYTES);
    if (body === null) return null;
    const page = /html/i.test(type) ? htmlToPage(body, current) : { title: "", text: tidy(body), links: [] };
    if (page.text.length < MIN_TEXT_CHARS) return null;
    return { url: current, ...page, text: page.text.slice(0, MAX_TEXT_CHARS) };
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
  return { title, text: tidy(main.structuredText), links };
}

export const hostOf = (url: string) => new URL(url).hostname.toLowerCase();
export const onDomain = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** Words that only turn up on pages about registering, authorising or reviewing an OAuth app. */
const STRONG = ["oauth", "authoriz", "authent", "redirect", "callback", "scope", "credential", "consent", "verif", "review", "publish", "marketplace", "token"];
/** Words that make such a page more likely, but appear on marketing pages too. */
const WEAK = ["app", "client", "regist", "developer", "integration", "permission", "security", "listing", "install"];
const SKIP =
  /\.(pdf|png|jpe?g|gif|svg|zip|mp4)$|\/(login|signin|sign-in|signup|sign-up|pricing|careers|legal|privacy|terms|blog|news|press|events|customers|community|webinars?)(\/|$)/i;

const count = (words: string[], haystack: string) => words.reduce((n, word) => n + (haystack.includes(word) ? 1 : 0), 0);

/** 0 unless the link names an OAuth word and at least one more signal. OAuth words count double. */
function score(url: string, text: string): number {
  const haystack = `${new URL(url).pathname} ${text}`.toLowerCase();
  const strong = count(STRONG, haystack);
  const weak = count(WEAK, haystack);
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
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)
    .slice(0, Math.max(0, limit))
    .map(([url]) => url);
}
