import { describe, expect, test } from "vitest";
import { handleMcp, PROTOCOL_VERSIONS, RPC } from "./mcp.ts";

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
    expect(call("initialize", { protocolVersion: "1999-01-01" })).toMatchObject({ result: { protocolVersion: PROTOCOL_VERSIONS[0] } });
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
