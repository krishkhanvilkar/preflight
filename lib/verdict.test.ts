import { describe, expect, test } from "vitest";
import { computeVerdict } from "./verdict.ts";
import type { ToolkitEntry } from "./catalog/types.ts";

const toolkit = (over: Partial<ToolkitEntry>): ToolkitEntry => ({
  slug: "x",
  name: "X",
  tools: 1,
  triggers: 0,
  authSchemes: [],
  managed: null,
  ...over,
});

describe("computeVerdict", () => {
  test("DCR OAuth means there is nothing to register", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["DCR_OAUTH"], managed: false }));
    expect(v.kind).toBe("nothing_to_register");
    expect(v.registrationRequired).toBe(false);
  });

  test("a managed OAuth2 toolkit ships today on Composio's app", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["OAUTH2"], managed: true }));
    expect(v.kind).toBe("ship_on_managed");
    expect(v.registrationRequired).toBe(false);
  });

  test("an unmanaged OAuth2 toolkit needs the developer's own app", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["OAUTH2"], managed: false }));
    expect(v.kind).toBe("register_app");
    expect(v.registrationRequired).toBe(true);
  });

  test("S2S only is machine-to-machine, with no consent screen", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["S2S_OAUTH2"], managed: false }));
    expect(v.kind).toBe("machine_to_machine");
  });

  test("a toolkit with no OAuth scheme needs no OAuth app at all", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["API_KEY"], managed: null }));
    expect(v.kind).toBe("no_oauth");
    expect(v.registrationRequired).toBe(false);
  });

  test("OAuth2 wins over S2S when deciding, and S2S is listed as an alternative", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["OAUTH2", "S2S_OAUTH2"], managed: true }));
    expect(v.kind).toBe("ship_on_managed");
    expect(v.alternatives).toEqual(["S2S_OAUTH2"]);
  });

  test("non-OAuth schemes on an OAuth toolkit are listed as alternatives", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["BASIC", "OAUTH2"], managed: false }));
    expect(v.kind).toBe("register_app");
    expect(v.alternatives).toEqual(["BASIC"]);
  });

  test("every verdict cites Composio data as its evidence", () => {
    const v = computeVerdict(toolkit({ slug: "vercel", authSchemes: ["OAUTH2"], managed: false }));
    expect(v.evidence).toEqual({
      label: "Composio data",
      url: "https://docs.composio.dev/toolkits/vercel",
    });
  });

  test("OAuth 1.0a counts as OAuth: a managed OAUTH1 toolkit (Trello) ships on Composio's app", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["OAUTH1"], managed: true }));
    expect(v.kind).toBe("ship_on_managed");
  });

  test("an unmanaged OAUTH1 toolkit needs the developer's own app", () => {
    const v = computeVerdict(toolkit({ authSchemes: ["OAUTH1"], managed: false }));
    expect(v.kind).toBe("register_app");
  });

  test("rare schemes get a readable label instead of a raw constant", () => {
    const v = computeVerdict(toolkit({ name: "Acme", authSchemes: ["GOOGLE_SERVICE_ACCOUNT"] }));
    expect(v.kind).toBe("no_oauth");
    expect(v.summary).toContain("a Google service account key");
  });

  test("a toolkit with no auth schemes at all is reported as unknown, not guessed", () => {
    const v = computeVerdict(toolkit({ authSchemes: [] }));
    expect(v.kind).toBe("unknown");
  });
});
