import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { parseToolkitIndex, parseToolkitPage } from "./parse.ts";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "__fixtures__", name), "utf8");

describe("parseToolkitIndex", () => {
  const entries = parseToolkitIndex(fixture("toolkits-index.md"));

  test("reads every table row and skips the header", () => {
    expect(entries).toHaveLength(14);
  });

  test("reads slug from the page link, not the display constant", () => {
    const attio = entries.find((e) => e.name === "Attio MCP");
    expect(attio).toEqual({
      slug: "attio_mcp",
      name: "Attio MCP",
      tools: 63,
      triggers: 0,
      authSchemes: ["DCR_OAUTH"],
      managed: false,
    });
  });

  test("splits multiple auth schemes and reads managed Yes", () => {
    const gmail = entries.find((e) => e.slug === "gmail");
    expect(gmail?.authSchemes).toEqual(["OAUTH2", "S2S_OAUTH2"]);
    expect(gmail?.managed).toBe(true);
  });

  test("treats a dash in Managed App as not applicable (null)", () => {
    const codekit = entries.find((e) => e.slug === "0codekit");
    expect(codekit?.managed).toBeNull();
    expect(codekit?.authSchemes).toEqual(["API_KEY"]);
  });

  test("returns an empty list for text with no toolkit table", () => {
    expect(parseToolkitIndex("# Nothing here")).toEqual([]);
  });
});

describe("parseToolkitPage", () => {
  test("reads the header facts of a DCR toolkit", () => {
    const page = parseToolkitPage(fixture("attio_mcp.md"));
    expect(page.category).toBe("model context protocol");
    expect(page.authSchemes).toEqual(["DCR_OAUTH"]);
    expect(page.managed).toBe(false);
    expect(page.redirectUris).toEqual([]);
    expect(page.hasOAuthSetupSteps).toBe(false);
  });

  test("finds the redirect URI and setup steps in a toolkit FAQ", () => {
    const page = parseToolkitPage(fixture("zendesk.md"));
    expect(page.managed).toBe(true);
    expect(page.redirectUris).toEqual(["https://backend.composio.dev/api/v1/auth-apps/add"]);
    expect(page.hasOAuthSetupSteps).toBe(true);
    expect(page.faqTitles).toContain("How do I set up custom OAuth credentials for Zendesk?");
  });

  test("de-duplicates redirect URIs that appear more than once", () => {
    const page = parseToolkitPage(fixture("gmail.md"));
    expect(page.redirectUris).toEqual(["https://backend.composio.dev/api/v1/auth-apps/add"]);
  });

  test("reports no setup steps for a bring-your-own toolkit without a FAQ", () => {
    const page = parseToolkitPage(fixture("azure_devops.md"));
    expect(page.authSchemes).toEqual(["BASIC", "OAUTH2"]);
    expect(page.hasOAuthSetupSteps).toBe(false);
  });
});
