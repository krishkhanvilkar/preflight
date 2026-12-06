import { describe, expect, test } from "vitest";
import { computeSupplyStats, gapBacklog } from "./supply.ts";
import type { CatalogToolkit } from "./catalog/types.ts";

const t = (slug: string, over: Partial<CatalogToolkit>): CatalogToolkit => ({
  slug,
  name: slug,
  tools: 10,
  triggers: 0,
  authSchemes: ["API_KEY"],
  managed: null,
  hasOAuthSetupSteps: false,
  composioGuideUrl: null,
  ...over,
});

const catalog: CatalogToolkit[] = [
  t("gmail", { authSchemes: ["OAUTH2"], managed: true, composioGuideUrl: "https://composio.dev/auth/gmail" }),
  t("attio_mcp", { authSchemes: ["DCR_OAUTH"], managed: false }),
  t("mongodb", { authSchemes: ["S2S_OAUTH2"], managed: false }),
  t("shopify", { authSchemes: ["OAUTH2"], managed: false, hasOAuthSetupSteps: true, tools: 50 }),
  t("vercel", { authSchemes: ["OAUTH2", "API_KEY"], managed: false, tools: 414 }),
  t("canvas", { authSchemes: ["OAUTH2"], managed: false, tools: 574 }),
  t("xero", { authSchemes: ["OAUTH2"], managed: false, composioGuideUrl: "https://composio.dev/auth/xero" }),
  t("ably", { authSchemes: ["API_KEY"] }),
  t("trello", { authSchemes: ["OAUTH1"], managed: true }),
];

describe("computeSupplyStats", () => {
  const s = computeSupplyStats(catalog);

  test("counts all toolkits and the OAuth ones", () => {
    expect(s.totalToolkits).toBe(9);
    expect(s.oauthToolkits).toBe(8);
  });

  test("splits OAuth toolkits into managed and listed bring-your-own (OAuth 1.0a counts)", () => {
    expect(s.managed).toBe(2);
    expect(s.listedBringYourOwn).toBe(6);
  });

  test("breaks bring-your-own down by what the developer actually has to do", () => {
    expect(s.bringYourOwnBreakdown).toEqual({
      nothing_to_register: 1,
      machine_to_machine: 1,
      register_app: 4,
    });
  });

  test("counts register-app toolkits with any setup guidance (FAQ steps or a Composio guide)", () => {
    expect(s.registerAppWithGuidance).toBe(2);
    expect(s.registerAppWithoutGuidance).toBe(2);
  });

  test("counts how many Composio guides cover toolkits that are already managed", () => {
    expect(s.composioGuides).toBe(2);
    expect(s.composioGuidesOnManaged).toBe(1);
  });
});

describe("gapBacklog", () => {
  test("lists register-app toolkits with no guidance, most tools first", () => {
    expect(gapBacklog(catalog).map((x) => x.slug)).toEqual(["canvas", "vercel"]);
  });
});
