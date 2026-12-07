import { handleMcp, RPC } from "@/lib/mcp.ts";
import { createRateLimiter } from "@/lib/rate-limit.ts";

/**
 * POST /api/mcp: Preflight's MCP server (Streamable HTTP, stateless, JSON replies).
 * Add it to a client as a remote server at https://<this site>/api/mcp. Every tool is read-only
 * and answers from the synced catalog and stored guides, so a call costs no model time.
 */
const CALLS_PER_MINUTE = 60;
const MAX_BODY_BYTES = 64_000;
const limiter = createRateLimiter({ limit: CALLS_PER_MINUTE, windowMs: 60_000 });

const clientKey = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";

const rpcError = (code: number, message: string, status: number, headers?: HeadersInit) =>
  Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers });

export async function POST(request: Request) {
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

  const reply = handleMcp(message, new URL(request.url).origin);
  if (!reply) return new Response(null, { status: 202 });
  return Response.json(reply, { headers: { "cache-control": "no-store" } });
}

/** This server never pushes messages, so there is no event stream to open. */
export function GET() {
  return new Response("Preflight's MCP server takes JSON-RPC over POST.", { status: 405, headers: { allow: "POST" } });
}

/** Stateless: there is no session to end. */
export function DELETE() {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
