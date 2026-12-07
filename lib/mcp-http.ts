/**
 * The HTTP side of Preflight's MCP server: which era a request speaks, the checks the Streamable
 * HTTP transport requires before the body is trusted, and the status code for each outcome.
 * `lib/mcp.ts` answers the JSON-RPC; this file decides whether to let it.
 */
import { handleMcp, handleModern, LEGACY_VERSIONS, MODERN_VERSIONS, RPC, SUPPORTED_VERSIONS, type Reply, type RpcError } from "./mcp.ts";

type HeaderReader = { get(name: string): string | null };
export type HttpReply = { status: number; body: Reply | null };
/** `local`: the server runs on someone's machine (not on Vercel), where DNS rebinding is the risk. */
export type ServeOptions = { local: boolean };

const VERSION_META = "io.modelcontextprotocol/protocolVersion";
// localhost, *.localhost, 127.x.x.x, [::1] and IPv4-mapped [::ffff:7f..] (how URL writes ::ffff:127.x), with an optional trailing dot.
const LOOPBACK = /^(([a-z0-9-]+\.)*localhost|127(\.\d{1,3}){3}|\[::1\]|\[::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}\])\.?$/i;
const BASE64_SENTINEL = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/;

const reply = (status: number, id: string | number | null, error: RpcError): HttpReply => ({ status, body: { jsonrpc: "2.0", id, error } });

/**
 * The spec requires an Origin check against DNS rebinding, which targets servers on a person's
 * own machine. There the request's Host can't be trusted (a rebound attacker page sends its own
 * name), so a local server takes requests only addressed to a loopback name and only from
 * loopback pages. The deployed server is public, read-only and takes no credentials, so any web
 * origin may call it, but a malformed or opaque ("null") Origin is refused.
 */
export function originAllowed(origin: string | null, requestUrl: string, { local }: ServeOptions): boolean {
  if (local && !LOOPBACK.test(new URL(requestUrl).hostname)) return false;
  if (origin === null) return true;
  let from: URL;
  try {
    from = new URL(origin);
  } catch {
    return false;
  }
  if (from.protocol !== "https:" && from.protocol !== "http:") return false;
  return local ? LOOPBACK.test(from.hostname) : true;
}

/** `Mcp-Name` may carry a non-ASCII name as `=?base64?…?=`; compare the decoded value. */
function headerValue(raw: string | null): string | null {
  if (raw === null) return null;
  const encoded = BASE64_SENTINEL.exec(raw.trim());
  return encoded ? Buffer.from(encoded[1], "base64").toString("utf8") : raw.trim();
}

type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

/** The version in the body's `_meta`, whatever its type; undefined when the key is absent. */
function metaVersion(m: Message): unknown {
  return (m.params as { _meta?: Record<string, unknown> } | undefined)?._meta?.[VERSION_META];
}

/** Every header the modern transport mirrors from the body must be present and agree with it. */
function headerMismatch(m: Message & { method: string }, version: unknown, headers: HeaderReader): string | null {
  const sent = headers.get("mcp-protocol-version")?.trim();
  if (typeof version !== "string") return `Request _meta has no text ${VERSION_META}`;
  if (sent !== version) return `MCP-Protocol-Version header '${sent ?? ""}' does not match body value '${version}'`;
  const method = headerValue(headers.get("mcp-method"));
  if (method !== m.method) return `Mcp-Method header '${method ?? ""}' does not match body value '${m.method}'`;
  if (m.method === "tools/call") {
    const name = (m.params as { name?: unknown } | undefined)?.name;
    const header = headerValue(headers.get("mcp-name"));
    if (header !== name) return `Mcp-Name header '${header ?? ""}' does not match body value '${String(name)}'`;
  }
  return null;
}

function serveModern(m: Message & { method: string }, id: string | number | null, headers: HeaderReader, origin: string): HttpReply {
  const version = metaVersion(m);
  // An unknown version is reported as such first, so the client learns which ones to retry with.
  if (typeof version === "string" && !MODERN_VERSIONS.includes(version)) {
    return reply(400, id, { code: RPC.unsupportedVersion, message: "Unsupported protocol version", data: { supported: SUPPORTED_VERSIONS, requested: version } });
  }
  const mismatch = headerMismatch(m, version, headers);
  if (mismatch) return reply(400, id, { code: RPC.headerMismatch, message: `Header mismatch: ${mismatch}` });
  if (m.id === undefined) return { status: 202, body: null };
  const body = handleModern({ id, method: m.method, params: m.params }, origin);
  const notFound = "error" in body && body.error.code === RPC.methodNotFound;
  return { status: notFound ? 404 : 200, body };
}

/** One parsed JSON-RPC body in, the HTTP status and the reply (null for 202 with no body) out. */
export function serveMcp(message: unknown, headers: HeaderReader, requestUrl: string, options: ServeOptions): HttpReply {
  if (!originAllowed(headers.get("origin"), requestUrl, options)) return reply(403, null, { code: RPC.invalidRequest, message: "Origin not allowed." });
  const origin = new URL(requestUrl).origin;
  const m = message as Message | null;
  const id = typeof m?.id === "string" || typeof m?.id === "number" ? m.id : null;
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") {
    return reply(400, id, { code: RPC.invalidRequest, message: "Send one JSON-RPC 2.0 request object." });
  }

  const sentVersion = headers.get("mcp-protocol-version")?.trim();
  if (metaVersion(m) !== undefined || (sentVersion !== undefined && MODERN_VERSIONS.includes(sentVersion))) {
    return serveModern(m as Message & { method: string }, id, headers, origin);
  }
  // Legacy era. A request with no version header is a 2025-03-26 client, which predates it.
  if (sentVersion !== undefined && !LEGACY_VERSIONS.includes(sentVersion)) {
    return reply(400, id, { code: RPC.unsupportedVersion, message: "Unsupported protocol version", data: { supported: SUPPORTED_VERSIONS, requested: sentVersion } });
  }
  const body = handleMcp(m, origin);
  return body ? { status: 200, body } : { status: 202, body: null };
}
