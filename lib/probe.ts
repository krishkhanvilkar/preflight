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

const PRIVATE_NAME = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.home\.arpa)$/i;
const IPV4 = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/;

/** Only public https hosts: no private names, no IPv4 literals outside public ranges, no IPv6 literals. */
export function isAllowedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (!host || host.startsWith("[")) return false;
    return IPV4.test(host) ? !isPrivateAddress(host) : !PRIVATE_NAME.test(host);
  } catch {
    return false;
  }
}

/**
 * IPv4 ranges that aren't the public internet: this-network, private, carrier-grade NAT,
 * loopback, link-local, IETF protocol, private, benchmarking, and multicast plus reserved.
 */
const NON_PUBLIC_V4: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
];

function v4ToInt(ip: string): number | null {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return parts.reduce((acc, n) => acc * 256 + n, 0);
}

function inBlock(ip: number, [base, bits]: [string, number]): boolean {
  const size = 2 ** (32 - bits);
  return Math.floor(ip / size) === Math.floor((v4ToInt(base) ?? 0) / size);
}

/** Loopback, unspecified, unique-local, link-local, IPv4-mapped and NAT64 addresses. */
const PRIVATE_IPV6 = /^(::1?|f[cd][0-9a-f]{0,2}:.*|fe[89ab][0-9a-f]?:.*|::ffff:.*|64:ff9b:.*)$/i;

/** True for any address that isn't on the public internet. Input that doesn't parse counts as private. */
export function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) return PRIVATE_IPV6.test(ip);
  const n = v4ToInt(ip);
  return n === null || NON_PUBLIC_V4.some((block) => inBlock(n, block));
}

/** Real DNS, as a fast pre-check. publicFetch repeats the check at connect time, which closes rebinding. */
export const systemLookup: Lookup = async (hostname) => {
  const { lookup } = await import("node:dns/promises");
  return (await lookup(hostname, { all: true })).map((a) => a.address);
};

export async function resolvesPublic(url: string, lookup?: Lookup): Promise<boolean> {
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
