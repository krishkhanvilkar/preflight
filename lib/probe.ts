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

interface ProbeOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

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

type Json = Record<string, unknown>;

async function getJson(url: string, opts: Required<ProbeOptions>): Promise<Json | null> {
  if (!isAllowedUrl(url)) return null;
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
  const opts = { fetch: options.fetch ?? fetch, timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS };
  const base: ProbeResult = {
    url,
    checkedAt: new Date().toISOString(),
    found: false,
    supportsDcr: false,
    supportsCimd: false,
    scopes: [],
  };
  if (!isAllowedUrl(url)) return { ...base, error: "URL not allowed: use a public https address" };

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
