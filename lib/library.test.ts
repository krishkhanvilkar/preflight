import { describe, expect, test } from "vitest";
import { goalLibrary, statusCounts } from "./library.ts";
import type { CatalogToolkit } from "./catalog/types.ts";

const tk = (slug: string, tools: number, extra: Partial<CatalogToolkit> = {}): CatalogToolkit => ({
  slug,
  name: slug,
  tools,
  triggers: 0,
  authSchemes: ["OAUTH2"],
  managed: false,
  hasOAuthSetupSteps: false,
  composioGuideUrl: null,
  ...extra,
});

const catalog = [
  tk("small", 5),
  tk("big", 50),
  tk("guided", 90, { hasOAuthSetupSteps: true }),
  tk("managed", 99, { managed: true }),
  tk("dcr", 80, { authSchemes: ["DCR_OAUTH"] }),
  tk("apikey", 70, { authSchemes: ["API_KEY"] }),
];

describe("goalLibrary", () => {
  test("keeps only register-your-own-app toolkits with no guidance, biggest first", () => {
    const rows = goalLibrary(catalog);
    expect(rows.map((r) => r.toolkit.slug)).toEqual(["big", "small"]);
    expect(rows.map((r) => r.rank)).toEqual([1, 2]);
  });

  test("defaults every row to Queued and applies known statuses", () => {
    const rows = goalLibrary(catalog, { small: "Verified" });
    expect(rows.find((r) => r.toolkit.slug === "big")?.status).toBe("Queued");
    expect(rows.find((r) => r.toolkit.slug === "small")?.status).toBe("Verified");
  });

  test("caps the library at the requested size", () => {
    expect(goalLibrary(catalog, {}, 1)).toHaveLength(1);
  });

  test("counts rows per lifecycle status, including zeros", () => {
    const counts = statusCounts(goalLibrary(catalog, { small: "Draft" }));
    expect(counts).toEqual({ Queued: 1, Draft: 1, "Agent-checked": 0, Verified: 0, Stale: 0 });
  });
});
