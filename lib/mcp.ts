/**
 * Preflight as an MCP server, so the coding agent doing the setup reads the same verdict and
 * guide a developer sees on the site. Stateless JSON-RPC over the Streamable HTTP transport:
 * every request is answered with plain JSON, nothing is kept between calls, and every tool is
 * read-only. Live research stays on the website, where its cost and rate limit are visible.
 */
import { syncedDate, toolkits } from "./catalog/load.ts";
import type { CatalogToolkit } from "./catalog/types.ts";
import { goalLibrary, LIBRARY_SIZE } from "./library.ts";
import { researchedGuideAsMarkdown } from "./research/markdown.ts";
import { storedGuide, storedStatus, storedStatuses } from "./research/stored.ts";
import { isConfident, resolveApp } from "./resolve.ts";
import { guideAsMarkdown, setupSteps } from "./steps.ts";
import { computeVerdict, RESEARCH_KINDS } from "./verdict.ts";

/**
 * Two eras of the protocol, both served on one endpoint. Modern clients (2026-07-28 on) send the
 * version in every request's `_meta` and never call `initialize`; legacy clients open with an
 * `initialize` handshake. Newest first in each list.
 */
export const MODERN_VERSIONS = ["2026-07-28"];
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const SUPPORTED_VERSIONS = [...MODERN_VERSIONS, ...LEGACY_VERSIONS];
const SERVER_INFO = { name: "preflight", title: "Preflight", version: "1.1.0" };
const INSTRUCTIONS =
  "Before connecting an app through Composio, call check_app to learn whether the developer must register their own OAuth app, then get_setup_guide for the steps. Lines marked Inferred or Unknown need checking on the vendor's console.";
/** The tool list and server description change only when the catalog is synced and redeployed. */
const CACHE_TTL_MS = 3_600_000;
const MAX_APP_CHARS = 200;
const DEFAULT_LIBRARY_ROWS = 20;

type Id = string | number | null;
export type RpcError = { code: number; message: string; data?: unknown };
export type Reply = { jsonrpc: "2.0"; id: Id; result: unknown } | { jsonrpc: "2.0"; id: Id; error: RpcError };

/** JSON-RPC error codes the transport needs, including the two the 2026-07-28 revision defines. */
export const RPC = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  headerMismatch: -32020,
  unsupportedVersion: -32022,
} as const;

const APP_INPUT = {
  type: "object",
  properties: { app: { type: "string", description: "An app's name, Composio toolkit slug, or website URL, e.g. \"Azure DevOps\" or \"https://vercel.com\"." } },
  required: ["app"],
  additionalProperties: false,
};
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const TOOLS = [
  {
    name: "check_app",
    title: "Do I need my own OAuth app?",
    description:
      "Says whether connecting an app through Composio needs the developer to register their own OAuth app, from Composio's catalog (no model involved). Returns the verdict: nothing to register (Dynamic Client Registration), Composio-managed, register your own, machine-to-machine credentials, or no OAuth.",
    inputSchema: APP_INPUT,
    annotations: READ_ONLY,
  },
  {
    name: "get_setup_guide",
    title: "Setup guide for an app",
    description:
      "Returns the setup guide for an app on Composio as Markdown: the Composio side from Composio's catalog, plus, when one has been researched, the vendor side (console, redirect field, scopes, review, blockers) written from the vendor's own docs. Every line says how it is known (Composio data, Documented with its source page, Inferred, Unknown).",
    inputSchema: APP_INPUT,
    annotations: READ_ONLY,
  },
  {
    name: "list_library",
    title: "Apps with no setup steps",
    description: `Lists the Composio toolkits where a developer must register their own OAuth app and Composio has no setup steps, ranked by tool count, with each guide's status (Queued, Draft, Agent-checked, Verified, Stale). Up to ${LIBRARY_SIZE}.`,
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: LIBRARY_SIZE, description: `How many rows, default ${DEFAULT_LIBRARY_ROWS}.` } },
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
];

const text = (body: string, structuredContent?: object) => ({ content: [{ type: "text", text: body }], ...(structuredContent ? { structuredContent } : {}) });
const toolError = (message: string) => ({ content: [{ type: "text", text: message }], isError: true });

function appArg(args: unknown): string | null {
  const app = (args as { app?: unknown } | undefined)?.app;
  return typeof app === "string" && app.trim().length > 0 && app.length <= MAX_APP_CHARS ? app.trim() : null;
}

/** The toolkit an input names, or the text to send back when it doesn't name exactly one. */
function find(app: string, origin: string): { toolkit: CatalogToolkit } | { reply: ReturnType<typeof text> } {
  const r = resolveApp(app, toolkits);
  if (r.status === "match" && isConfident(r)) return { toolkit: r.toolkit as CatalogToolkit };
  if (r.status === "candidates") {
    const rows = r.candidates.map((t) => `- ${t.name} (\`${t.slug}\`): ${computeVerdict(t).title}`);
    return {
      reply: text(`"${app}" matches ${r.candidates.length} toolkits on Composio. Ask again with one of these slugs:\n\n${rows.join("\n")}`, {
        status: "candidates",
        candidates: r.candidates.map((t) => ({ slug: t.slug, name: t.name, verdict: computeVerdict(t).kind })),
      }),
    };
  }
  const suggestion = r.status === "match" ? r.toolkit : null;
  const research = `${origin}/search?q=${encodeURIComponent(app)}`;
  const body = suggestion
    ? `No toolkit is called "${app}". Did you mean ${suggestion.name} (\`${suggestion.slug}\`)? If not, it isn't on Composio; an agent can read its developer docs at ${research}.`
    : `"${app}" isn't on Composio, so there is no auth config to set up. An agent can read its developer docs and write a guide at ${research}.`;
  return { reply: text(body, { status: "not_found", suggestion: suggestion ? { slug: suggestion.slug, name: suggestion.name } : null }) };
}

function checkApp(app: string, origin: string) {
  const found = find(app, origin);
  if ("reply" in found) return found.reply;
  const t = found.toolkit;
  const v = computeVerdict(t);
  const guideUrl = `${origin}/g/${t.slug}`;
  const body = [
    `${t.name} (\`${t.slug}\`): ${v.title}.`,
    v.summary,
    `Register your own OAuth app: ${v.registrationRequired ? "yes" : "no"}.`,
    v.alternatives.length ? `Also accepts: ${v.alternatives.join(", ")}.` : null,
    `From Composio's catalog, synced ${syncedDate}. Guide: ${guideUrl}`,
  ].filter(Boolean);
  return text(body.join("\n"), {
    status: "match",
    slug: t.slug,
    name: t.name,
    verdict: v.kind,
    title: v.title,
    registrationRequired: v.registrationRequired,
    alternatives: v.alternatives,
    guideUrl,
    source: v.evidence.url,
  });
}

function setupGuide(app: string, origin: string) {
  const found = find(app, origin);
  if ("reply" in found) return found.reply;
  const t = found.toolkit;
  const v = computeVerdict(t);
  const parts = [guideAsMarkdown(t, v, setupSteps(t, v), syncedDate)];
  const stored = storedGuide(t.slug);
  if (stored) {
    parts.push(
      `Researched from ${t.name}'s own docs on ${stored.researchedOn} (status: ${storedStatus(stored)}). A model wrote it; no person has followed it on the console yet.`,
      researchedGuideAsMarkdown(t.name, stored.result),
    );
  } else if (RESEARCH_KINDS.has(v.kind)) {
    parts.push(`No researched guide is stored for ${t.name} yet. Open ${origin}/g/${t.slug} and press Research to have an agent read ${t.name}'s developer docs live (one to two minutes).`);
  }
  return text(parts.join("\n\n---\n\n"));
}

function listLibrary(args: unknown) {
  const limit = (args as { limit?: unknown } | undefined)?.limit ?? DEFAULT_LIBRARY_ROWS;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > LIBRARY_SIZE) {
    return toolError(`limit must be a whole number from 1 to ${LIBRARY_SIZE}.`);
  }
  const rows = goalLibrary(toolkits, storedStatuses()).slice(0, limit);
  const lines = rows.map((r) => `${r.rank}. ${r.toolkit.name} (\`${r.toolkit.slug}\`), ${r.toolkit.tools} tools: ${r.status}`);
  return text(`Composio toolkits that need your own OAuth app and have no setup steps, by tool count:\n\n${lines.join("\n")}`, {
    rows: rows.map((r) => ({ rank: r.rank, slug: r.toolkit.slug, name: r.toolkit.name, tools: r.toolkit.tools, status: r.status })),
  });
}

function callTool(params: unknown, origin: string) {
  const { name, arguments: args } = (params ?? {}) as { name?: unknown; arguments?: unknown };
  if (name === "list_library") return listLibrary(args);
  if (name !== "check_app" && name !== "get_setup_guide") return null;
  const app = appArg(args);
  if (!app) return toolError(`Pass "app": an app's name, Composio slug or URL, up to ${MAX_APP_CHARS} characters.`);
  return name === "check_app" ? checkApp(app, origin) : setupGuide(app, origin);
}

function initialize(params: unknown) {
  const asked = (params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
  return {
    protocolVersion: typeof asked === "string" && LEGACY_VERSIONS.includes(asked) ? asked : LEGACY_VERSIONS[0],
    capabilities: { tools: { listChanged: false } },
    serverInfo: SERVER_INFO,
    instructions: INSTRUCTIONS,
  };
}

/** A JSON-RPC request the transport has already checked for shape. */
export type Request = { id: Id; method: string; params?: unknown };

/**
 * One modern (2026-07-28) request in, one reply out. There is no handshake: the version, already
 * checked by the transport, rides on every request, and every result says it is complete and which
 * server produced it. `ping` and `initialize` don't exist in this era, so they are unknown methods.
 */
export function handleModern(req: Request, origin: string): Reply {
  const base = { resultType: "complete", _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO } };
  const ok = (result: object): Reply => ({ jsonrpc: "2.0", id: req.id, result: { ...result, ...base } });
  const cacheable = { ttlMs: CACHE_TTL_MS, cacheScope: "public" };
  switch (req.method) {
    case "server/discover":
      return ok({ supportedVersions: SUPPORTED_VERSIONS, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...cacheable });
    case "tools/list":
      return ok({ tools: TOOLS, ...cacheable });
    case "tools/call": {
      const result = callTool(req.params, origin);
      return result
        ? ok(result)
        : { jsonrpc: "2.0", id: req.id, error: { code: RPC.invalidParams, message: `Unknown tool. Tools: ${TOOLS.map((t) => t.name).join(", ")}.` } };
    }
    default:
      return { jsonrpc: "2.0", id: req.id, error: { code: RPC.methodNotFound, message: `Method not found: ${req.method}` } };
  }
}

/** One legacy JSON-RPC message in, one reply out; null for a notification, which gets no reply. */
export function handleMcp(message: unknown, origin: string): Reply | null {
  const m = message as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown } | null;
  const id: Id = typeof m?.id === "string" || typeof m?.id === "number" ? m.id : null;
  const fail = (code: number, msg: string): Reply => ({ jsonrpc: "2.0", id, error: { code, message: msg } });
  if (!m || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") {
    return fail(RPC.invalidRequest, "Send one JSON-RPC 2.0 request object.");
  }
  if (m.id === undefined) return null;
  const ok = (result: unknown): Reply => ({ jsonrpc: "2.0", id, result });

  switch (m.method) {
    case "initialize":
      return ok(initialize(m.params));
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call": {
      const result = callTool(m.params, origin);
      return result ? ok(result) : fail(RPC.invalidParams, `Unknown tool. Tools: ${TOOLS.map((t) => t.name).join(", ")}.`);
    }
    default:
      return fail(RPC.methodNotFound, `Method not found: ${m.method}`);
  }
}
