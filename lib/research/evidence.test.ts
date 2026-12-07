import { describe, expect, test } from "vitest";
import { labelEvidence, normalizeUrl } from "./evidence.ts";
import { parseResearchedGuide, type ResearchedGuide } from "./schema.ts";

const guide = (over: Partial<ResearchedGuide> = {}): ResearchedGuide => ({
  officialDomains: ["vercel.com"],
  summary: "Create an integration in the Vercel dashboard.",
  difficulty: "Easy",
  difficultyReason: "Self-serve, no review.",
  developerConsoleUrl: "https://vercel.com/dashboard/integrations/console",
  timeToFirstConnection: "15 minutes",
  timeToProduction: null,
  productionWaitingOn: null,
  prerequisites: [{ item: "A Vercel account", sourceUrl: null }],
  steps: [
    { title: "Open the integrations console", detail: "…", actor: "human", sourceUrl: "https://vercel.com/docs/integrations/create-integration#setup" },
    { title: "Set the redirect URL", detail: "…", actor: "agent", sourceUrl: "https://vercel.com/docs/not-read" },
    { title: "Copy the client secret", detail: "…", actor: "human", sourceUrl: "https://medium.com/some-post" },
  ],
  scopes: [],
  review: { required: "unknown", name: null, detail: null, sourceUrl: null },
  redirectUriField: { name: "Redirect URL", takes: "url", sourceUrl: "https://docs.vercel.com/integrations/" },
  blockers: [],
  unknowns: ["Whether marketplace review is needed for private use"],
  ...over,
});

const retrieved = [
  "https://vercel.com/docs/integrations/create-integration",
  "https://medium.com/some-post",
  "https://docs.vercel.com/integrations",
];

describe("normalizeUrl", () => {
  test("drops the fragment, trailing slash and host case so the same page matches", () => {
    expect(normalizeUrl("https://Vercel.com/docs/x/#a")).toBe("https://vercel.com/docs/x");
  });
  test("returns null for anything that isn't an https URL", () => {
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("not a url")).toBeNull();
  });
});

describe("labelEvidence", () => {
  const labeled = labelEvidence(guide(), retrieved);

  test("a step is Documented only when the agent read that page on the vendor's own domain", () => {
    expect(labeled.steps[0].evidence).toBe("Documented");
    expect(labeled.steps[0].source).toBe("https://vercel.com/docs/integrations/create-integration#setup");
  });

  test("a source the agent never retrieved is dropped and the step becomes Inferred", () => {
    expect(labeled.steps[1].evidence).toBe("Inferred");
    expect(labeled.steps[1].source).toBeUndefined();
  });

  test("a retrieved page off the vendor's domain keeps its link but stays Inferred", () => {
    expect(labeled.steps[2].evidence).toBe("Inferred");
    expect(labeled.steps[2].source).toBe("https://medium.com/some-post");
  });

  test("subdomains of an official domain count as official", () => {
    expect(labeled.redirectUriField.evidence).toBe("Documented");
  });

  test("an item with no source is Inferred", () => {
    expect(labeled.prerequisites[0].evidence).toBe("Inferred");
  });

  test("aggregators can't be declared official", () => {
    const l = labelEvidence(guide({ officialDomains: ["medium.com", "vercel.com"] }), retrieved);
    expect(l.officialDomains).toEqual(["vercel.com"]);
    expect(l.steps[2].evidence).toBe("Inferred");
  });

  test("counts how many sourced lines are Documented", () => {
    expect(labeled.coverage).toEqual({ documented: 2, total: 6 });
  });

  test("a developer console URL off the official domains is dropped", () => {
    const l = labelEvidence(guide({ developerConsoleUrl: "https://evil.example.com/login" }), retrieved);
    expect(l.developerConsoleUrl).toBeNull();
  });

  test("keeps a console on another domain when the vendor's own docs link to that exact address", () => {
    // Slack: docs on slack.dev, console on api.slack.com.
    const linked = ["https://api.slack.com/apps"];
    expect(labelEvidence(guide({ developerConsoleUrl: "https://api.slack.com/apps/" }), retrieved, linked).developerConsoleUrl).toBe(
      "https://api.slack.com/apps/",
    );
    expect(labelEvidence(guide({ developerConsoleUrl: "https://api.slack.com/admin" }), retrieved, linked).developerConsoleUrl).toBeNull();
  });
});

describe("parseResearchedGuide", () => {
  test("accepts a well-formed guide", () => {
    const r = parseResearchedGuide(JSON.stringify(guide()));
    expect(r.ok).toBe(true);
  });

  test("rejects malformed JSON and missing fields with a reason", () => {
    expect(parseResearchedGuide("{").ok).toBe(false);
    const r = parseResearchedGuide(JSON.stringify({ ...guide(), steps: "nope" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/steps/);
  });

  test("rejects an unknown difficulty or actor", () => {
    expect(parseResearchedGuide(JSON.stringify({ ...guide(), difficulty: "Trivial" })).ok).toBe(false);
    const bad = guide();
    expect(
      parseResearchedGuide(JSON.stringify({ ...bad, steps: [{ ...bad.steps[0], actor: "robot" }] })).ok,
    ).toBe(false);
  });
});
