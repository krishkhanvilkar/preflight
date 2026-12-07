import { RPC } from "@/lib/mcp.ts";
import { originAllowed, serveMcp } from "@/lib/mcp-http.ts";
import { createRateLimiter } from "@/lib/rate-limit.ts";

/**
 * POST /api/mcp: Preflight's MCP server (Streamable HTTP, stateless, JSON replies).
 * Add it to a client as a remote server at https://<this site>/api/mcp. Every tool is read-only
 * and answers from the synced catalog and stored guides, so a call costs no model time. It speaks
 * both the 2026-07-28 revision (no handshake) and 2025-03-26 to 2025-11-25 (initialize first).
 */
const CALLS_PER_MINUTE = 60;
const MAX_BODY_BYTES = 64_000;
/** Vercel sets VERCEL; anywhere else this runs on someone's machine, where DNS rebinding is the risk. */
const SERVE = { local: !process.env.VERCEL };
const limiter = createRateLimiter({ limit: CALLS_PER_MINUTE, windowMs: 60_000 });

const clientKey = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";

/** Public, read-only and cookie-free, so any page may call it; the Origin check is in serveMcp. */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-method, mcp-name",
  "access-control-allow-methods": "POST, OPTIONS",
};

const rpcError = (code: number, message: string, status: number, headers?: Record<string, string>) =>
  Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers: { ...CORS, ...headers } });

export async function POST(request: Request) {
  if (!originAllowed(request.headers.get("origin"), request.url, SERVE)) return rpcError(RPC.invalidRequest, "Origin not allowed.", 403);
  const decision = limiter(clientKey(request));
  if (!decision.allowed) {
    return rpcError(RPC.invalidRequest, `Too many calls. Try again in ${decision.retryAfterSeconds} seconds.`, 429, {
      "retry-after": String(decision.retryAfterSeconds),
    });
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return rpcError(RPC.invalidRequest, "Request too large.", 413);
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return rpcError(RPC.parse, "The body isn't valid JSON.", 400);
  }

  const { status, body } = serveMcp(message, request.headers, request.url, SERVE);
  if (!body) return new Response(null, { status, headers: CORS });
  return Response.json(body, { status, headers: { ...CORS, "cache-control": "no-store" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, "access-control-max-age": "86400" } });
}

/** This server never pushes messages, so there is no event stream to open. */
export function GET() {
  return new Response("Preflight's MCP server takes JSON-RPC over POST.", { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
}

/** Stateless: there is no session to end. */
export function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, allow: "POST, OPTIONS" } });
}
