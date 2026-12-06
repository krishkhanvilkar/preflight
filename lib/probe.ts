/**
 * Live, read-only check of a provider's published OAuth metadata.
 * RFC 9728 (protected resource) → RFC 8414 (authorization server) → OpenID discovery.
 * Never registers a client, never sends credentials.
 */

export interface ProbeResult {
  url: string;
  checkedAt: string;
  found: boolean;
  documentUrl?: string;
  authorizationServer?: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  registrationEndpoint?: string;
  /** Dynamic Client Registration (RFC 7591): the client can register itself. */
  supportsDcr: boolean;
  /** Client ID Metadata Documents: the MCP spec's preferred registration method. */
  supportsCimd: boolean;
  scopes: string[];
  error?: string;
}

/** Resolves a hostname to its IP addresses. Injected so tests never touch real DNS. */
export type Lookup = (hostname: string) => Promise<string[]>;

interface ProbeOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** When set, every host is resolved first and refused if any address is private. */
  lookup?: Lookup;
}

type ResolvedOptions = { fetch: typeof fetch; timeoutMs: number; lookup?: Lookup };

const DEFAULT_TIMEOUT_MS = 6_000;

const PRIVATE_HOST =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[.*\])$/i;

/** Only public https hosts. Blocks the SSRF basics: loopback, private ranges, link-local, IPv6 literals. */
export function isAllowedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !PRIVATE_HOST.test(u.hostname);
  } catch {
    return false;
  }
}

const PRIVATE_IPV6 = /^(::1?|f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*|::ffff:.*)$/i;

/** Loopback, private, link-local and unspecified addresses, IPv4 or IPv6. */
export function isPrivateAddress(ip: string): boolean {
  return ip.includes(":") ? PRIVATE_IPV6.test(ip) : PRIVATE_HOST.test(ip);
}

/** Real DNS for the API route. Fetch resolves again, so this narrows rebinding rather than closing it. */
export const systemLookup: Lookup = async (hostname) => {
  const { lookup } = await import("node:dns/promises");
  return (await lookup(hostname, { all: true })).map((a) => a.address);
};

async function resolvesPublic(url: string, lookup?: Lookup): Promise<boolean> {
  if (!lookup) return true;
  try {
    const addresses = await lookup(new URL(url).hostname);
    return addresses.length > 0 && !addresses.some(isPrivateAddress);
  } catch {
    return false;
  }
}

type Json = Record<string, unknown>;

async function getJson(url: string, opts: ResolvedOptions): Promise<Json | null> {
  if (!isAllowedUrl(url) || !(await resolvesPublic(url, opts.lookup))) return null;
  try {
    const res = await opts.fetch(url, {
      signal: AbortSignal.timeout(opts.timeoutMs),
      redirect: "error",
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Json) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const httpsOrUndefined = (v: unknown) => {
  const s = str(v);
  return s && isAllowedUrl(s) ? s : undefined;
};

/** Discovery paths for an issuer, including the RFC 8414 path-insertion form. */
function discoveryUrls(issuer: string): string[] {
  const u = new URL(issuer);
  const path = u.pathname.replace(/\/$/, "");
  const urls = [
    `${u.origin}/.well-known/oauth-authorization-server${path}`,
    `${u.origin}/.well-known/openid-configuration${path}`,
  ];
  if (path) {
    urls.push(`${u.origin}/.well-known/oauth-authorization-server`, `${u.origin}/.well-known/openid-configuration`);
  }
  return [...new Set(urls)];
}

export async function probeOAuth(url: string, options: ProbeOptions = {}): Promise<ProbeResult> {
  const opts: ResolvedOptions = {
    fetch: options.fetch ?? fetch,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    lookup: options.lookup,
  };
  const base: ProbeResult = {
    url,
    checkedAt: new Date().toISOString(),
    found: false,
    supportsDcr: false,
    supportsCimd: false,
    scopes: [],
  };
  if (!isAllowedUrl(url)) return { ...base, error: "URL not allowed: use a public https address" };
  if (!(await resolvesPublic(url, opts.lookup))) {
    return { ...base, error: "URL not allowed: that host doesn't resolve, or resolves to a private address" };
  }

  const origin = new URL(url).origin;
  const resource = await getJson(`${origin}/.well-known/oauth-protected-resource`, opts);
  const servers = Array.isArray(resource?.authorization_servers)
    ? resource.authorization_servers.map(String).filter(isAllowedUrl)
    : [];
  const issuers = [...new Set([...servers, origin])];

  for (const issuer of issuers) {
    for (const documentUrl of discoveryUrls(issuer)) {
      const doc = await getJson(documentUrl, opts);
      const authorizationEndpoint = httpsOrUndefined(doc?.authorization_endpoint);
      const tokenEndpoint = httpsOrUndefined(doc?.token_endpoint);
      if (!doc || !authorizationEndpoint || !tokenEndpoint) continue;
      const registrationEndpoint = httpsOrUndefined(doc.registration_endpoint);
      return {
        ...base,
        found: true,
        documentUrl,
        authorizationServer: issuer,
        authorizationEndpoint,
        tokenEndpoint,
        registrationEndpoint,
        supportsDcr: Boolean(registrationEndpoint),
        supportsCimd: doc.client_id_metadata_document_supported === true,
        scopes: Array.isArray(doc.scopes_supported) ? doc.scopes_supported.map(String) : [],
      };
    }
  }
  return base;
}
