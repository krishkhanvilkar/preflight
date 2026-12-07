import { describe, expect, test } from "vitest";
import { serveMcp } from "./mcp-http.ts";
import { handleMcp, LEGACY_VERSIONS, RPC, SUPPORTED_VERSIONS } from "./mcp.ts";

const ORIGIN = "https://preflight.example";
const call = (method: string, params?: unknown, id: number | string = 1) => handleMcp({ jsonrpc: "2.0", id, method, params }, ORIGIN);
const tool = (name: string, args: unknown) => {
  const reply = call("tools/call", { name, arguments: args });
  if (!reply || !("result" in reply)) throw new Error(`expected a result, got ${JSON.stringify(reply)}`);
  return reply.result as { content: { text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };
};

describe("MCP handshake", () => {
  test("agrees on the client's protocol version when it knows it", () => {
    expect(call("initialize", { protocolVersion: "2025-06-18" })).toMatchObject({ id: 1, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} } } });
  });

  test("offers its newest version when the client asks for one it doesn't know", () => {
    expect(call("initialize", { protocolVersion: "1999-01-01" })).toMatchObject({ result: { protocolVersion: LEGACY_VERSIONS[0] } });
  });

  test("answers ping, and gives no reply to a notification", () => {
    expect(call("ping", undefined, "a")).toEqual({ jsonrpc: "2.0", id: "a", result: {} });
    expect(handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, ORIGIN)).toBeNull();
  });

  test("rejects a batch, a non-JSON-RPC body and an unknown method with the right codes", () => {
    expect(handleMcp([{ jsonrpc: "2.0", id: 1, method: "ping" }], ORIGIN)).toMatchObject({ error: { code: RPC.invalidRequest } });
    expect(handleMcp({ id: 1, method: "ping" }, ORIGIN)).toMatchObject({ error: { code: RPC.invalidRequest } });
    expect(call("resources/list")).toMatchObject({ error: { code: RPC.methodNotFound } });
  });

  test("lists three read-only tools", () => {
    const reply = call("tools/list") as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
    expect(reply.result.tools.map((t) => t.name)).toEqual(["check_app", "get_setup_guide", "list_library"]);
    expect(reply.result.tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });
});

describe("check_app", () => {
  test("gives the catalog verdict for a managed app, with a link to its guide", () => {
    const r = tool("check_app", { app: "Gmail" });
    expect(r.structuredContent).toMatchObject({ status: "match", slug: "gmail", verdict: "ship_on_managed", registrationRequired: false });
    expect(r.content[0].text).toContain(`${ORIGIN}/g/gmail`);
  });

  test("resolves an MCP server URL to a toolkit that registers itself", () => {
    expect(tool("check_app", { app: "https://mcp.attio.com/mcp" }).structuredContent).toMatchObject({ slug: "attio_mcp", verdict: "nothing_to_register" });
  });

  test("asks about a near-miss name instead of answering for another app", () => {
    const r = tool("check_app", { app: "Strava" });
    expect(r.structuredContent).toMatchObject({ status: "not_found", suggestion: { slug: "strale" } });
    expect(r.content[0].text).toContain("Did you mean");
  });

  test("says so when nothing matches, and points to live research", () => {
    const r = tool("check_app", { app: "Qwxzrtplk" });
    expect(r.structuredContent).toMatchObject({ status: "not_found", suggestion: null });
    expect(r.content[0].text).toContain(`${ORIGIN}/search?q=Qwxzrtplk`);
  });

  test("returns a tool error, not a crash, for a missing or oversized app", () => {
    expect(tool("check_app", {}).isError).toBe(true);
    expect(tool("check_app", { app: "x".repeat(201) }).isError).toBe(true);
  });

  test("rejects a tool that doesn't exist", () => {
    expect(call("tools/call", { name: "register_app", arguments: {} })).toMatchObject({ error: { code: RPC.invalidParams } });
  });
});

describe("get_setup_guide", () => {
  test("includes the stored vendor-side guide when one exists, labelled as not followed by a person", () => {
    const text = tool("get_setup_guide", { app: "Azure DevOps" }).content[0].text;
    expect(text).toContain("Azure DevOps on Composio");
    expect(text).toContain("Register an OAuth app for Azure DevOps");
    expect(text).toContain("no person has followed it");
  });

  test("points to live research when no guide is stored", () => {
    const text = tool("get_setup_guide", { app: "Procore Core" }).content[0].text;
    expect(text).toContain("No researched guide is stored");
  });
});

describe("list_library", () => {
  test("returns the requested number of gap apps with their status", () => {
    const r = tool("list_library", { limit: 3 });
    expect((r.structuredContent?.rows as unknown[]).length).toBe(3);
  });

  test("refuses a limit outside 1 to 100", () => {
    expect(tool("list_library", { limit: 0 }).isError).toBe(true);
    expect(tool("list_library", { limit: "5" }).isError).toBe(true);
  });
});

describe("Streamable HTTP, 2026-07-28 (no handshake)", () => {
  const URL_ = `${ORIGIN}/api/mcp`;
  const MODERN = "2026-07-28";
  const modern = (method: string, params: Record<string, unknown> = {}, version = MODERN) => ({
    jsonrpc: "2.0",
    id: 7,
    method,
    params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientCapabilities": {} } },
  });
  const headers = (h: Record<string, string>) => new Headers(h);
  const send = (msg: unknown, h: Record<string, string>, url = URL_, local = false) => serveMcp(msg, headers(h), url, { local });

  test("server/discover lists every version, the tools capability and cache hints", () => {
    const r = send(modern("server/discover"), { "mcp-protocol-version": MODERN, "mcp-method": "server/discover" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      id: 7,
      result: { resultType: "complete", supportedVersions: SUPPORTED_VERSIONS, capabilities: { tools: {} }, cacheScope: "public", _meta: { "io.modelcontextprotocol/serverInfo": { name: "preflight" } } },
    });
  });

  test("tools/call works with matching headers, including a Base64-encoded Mcp-Name", () => {
    const msg = modern("tools/call", { name: "check_app", arguments: { app: "Gmail" } });
    const plain = send(msg, { "mcp-protocol-version": MODERN, "mcp-method": "tools/call", "mcp-name": "check_app" });
    expect(plain).toMatchObject({ status: 200, body: { result: { resultType: "complete", structuredContent: { slug: "gmail" } } } });
    const encoded = `=?base64?${Buffer.from("check_app").toString("base64")}?=`;
    expect(send(msg, { "mcp-protocol-version": MODERN, "mcp-method": "tools/call", "mcp-name": encoded }).status).toBe(200);
  });

  test("a missing or mismatched header is a 400 HeaderMismatch", () => {
    const msg = modern("tools/call", { name: "check_app", arguments: { app: "Gmail" } });
    const cases: Record<string, string>[] = [
      { "mcp-method": "tools/call", "mcp-name": "check_app" },
      { "mcp-protocol-version": MODERN, "mcp-name": "check_app" },
      { "mcp-protocol-version": MODERN, "mcp-method": "tools/call", "mcp-name": "list_library" },
      { "mcp-protocol-version": "2025-11-25", "mcp-method": "tools/call", "mcp-name": "check_app" },
    ];
    for (const h of cases) {
      expect(send(msg, h)).toMatchObject({ status: 400, body: { error: { code: RPC.headerMismatch } } });
    }
  });

  test("an unknown version is a 400 that names the supported ones", () => {
    const r = send(modern("tools/list", {}, "2099-01-01"), { "mcp-protocol-version": "2099-01-01", "mcp-method": "tools/list" });
    expect(r).toMatchObject({ status: 400, body: { error: { code: RPC.unsupportedVersion, data: { supported: SUPPORTED_VERSIONS, requested: "2099-01-01" } } } });
  });

  test("methods this revision removed are a 404 Method not found", () => {
    const r = send(modern("ping"), { "mcp-protocol-version": MODERN, "mcp-method": "ping" });
    expect(r).toMatchObject({ status: 404, body: { error: { code: RPC.methodNotFound } } });
  });

  test("a legacy client still gets the initialize handshake, and an unknown legacy version header is refused", () => {
    expect(send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25" } }, {})).toMatchObject({ status: 200, body: { result: { protocolVersion: "2025-11-25" } } });
    expect(send({ jsonrpc: "2.0", method: "notifications/initialized" }, { "mcp-protocol-version": "2025-11-25" })).toEqual({ status: 202, body: null });
    expect(send({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { "mcp-protocol-version": "1999-01-01" }).status).toBe(400);
  });

  test("an unknown or malformed version is named as such, even with the header missing", () => {
    expect(send(modern("tools/list", {}, "2099-01-01"), { "mcp-method": "tools/list" })).toMatchObject({ status: 400, body: { error: { code: RPC.unsupportedVersion } } });
    const numeric = { jsonrpc: "2.0", id: 9, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": 5 } } };
    expect(send(numeric, { "mcp-method": "tools/list" })).toMatchObject({ status: 400, body: { error: { code: RPC.headerMismatch } } });
  });

  test("Origin: any well-formed web origin when deployed, only localhost pages when local", () => {
    const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const LOCAL = "http://localhost:3000/api/mcp";
    expect(send(list, { origin: "https://claude.ai" }).status).toBe(200);
    expect(send(list, { origin: "null" }).status).toBe(403);
    expect(send(list, { origin: "https://evil.example" }, LOCAL, true).status).toBe(403);
    expect(send(list, { origin: "http://localhost:6274" }, LOCAL, true).status).toBe(200);
    expect(send(list, { origin: "http://app.localhost." }, LOCAL, true).status).toBe(200);
    expect(send(list, { origin: "http://[::ffff:127.0.0.1]:5173" }, LOCAL, true).status).toBe(200);
  });

  test("a local server refuses a rebound host, whatever the Origin says", () => {
    const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    expect(send(list, { origin: "http://evil.example:3000" }, "http://evil.example:3000/api/mcp", true).status).toBe(403);
    expect(send(list, {}, "http://192.168.1.20:3000/api/mcp", true).status).toBe(403);
  });
});
