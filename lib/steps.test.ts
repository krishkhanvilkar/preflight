import { describe, expect, test } from "vitest";
import { guideAsMarkdown, setupSteps } from "./steps.ts";
import { computeVerdict } from "./verdict.ts";
import { CALLBACK } from "./composio.ts";
import type { CatalogToolkit } from "./catalog/types.ts";

const tk = (extra: Partial<CatalogToolkit>): CatalogToolkit => ({
  slug: "acme",
  name: "Acme",
  tools: 10,
  triggers: 0,
  authSchemes: ["OAUTH2"],
  managed: false,
  hasOAuthSetupSteps: false,
  composioGuideUrl: null,
  ...extra,
});

const stepsFor = (t: CatalogToolkit) => setupSteps(t, computeVerdict(t));

describe("setupSteps", () => {
  test("register-your-own-app guides hand over Composio's current callback", () => {
    const steps = stepsFor(tk({}));
    expect(steps.find((s) => s.copy)?.copy).toBe(CALLBACK.current);
  });

  test("uses the legacy callback when the toolkit's own page names it", () => {
    const steps = stepsFor(tk({ redirectUris: [CALLBACK.legacy] }));
    expect(steps.find((s) => s.copy)?.copy).toBe(CALLBACK.legacy);
  });

  test("never invents the provider's developer console: that step is Unknown", () => {
    expect(stepsFor(tk({}))[0].evidence).toBe("Unknown");
  });

  test("DCR and machine-to-machine guides have no redirect URI to copy", () => {
    expect(stepsFor(tk({ authSchemes: ["DCR_OAUTH"] })).some((s) => s.copy)).toBe(false);
    expect(stepsFor(tk({ authSchemes: ["S2S_OAUTH2"] })).some((s) => s.copy)).toBe(false);
  });

  test("every step carries an evidence label, and every non-Unknown step a source", () => {
    for (const t of [tk({}), tk({ managed: true }), tk({ authSchemes: ["API_KEY"] })]) {
      for (const s of stepsFor(t)) {
        if (s.evidence !== "Unknown") expect(s.source).toMatch(/^https:\/\//);
      }
    }
  });

  test("an unknown auth method gets no steps rather than guessed ones", () => {
    expect(stepsFor(tk({ authSchemes: [] }))).toEqual([]);
  });
});

describe("guideAsMarkdown", () => {
  test("numbers the steps and keeps the evidence and source on each", () => {
    const t = tk({});
    const v = computeVerdict(t);
    const md = guideAsMarkdown(t, v, setupSteps(t, v), "6 Dec 2026");
    expect(md).toContain("# Acme on Composio: Register your own OAuth app");
    expect(md).toContain("1. **Create an OAuth app in Acme** (Unknown)");
    expect(md).toContain(`\`${CALLBACK.current}\``);
    expect(md).toContain("synced 6 Dec 2026");
  });
});
