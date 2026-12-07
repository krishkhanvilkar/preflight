import { describe, expect, test } from "vitest";
import { readSharedResearch, sharePath, signShare, verifyShare } from "./share.ts";
import { researchedGuideAsMarkdown } from "./markdown.ts";
import { labelEvidence } from "./evidence.ts";
import type { ResearchResult } from "./pipeline.ts";
import type { CatalogToolkit } from "../catalog/types.ts";

const DOC = "https://developer.acme.com/oauth";
const research: ResearchResult = {
  guide: labelEvidence(
    {
      officialDomains: ["acme.com"],
      summary: "Register an app in the Acme console.",
      difficulty: "Medium",
      difficultyReason: "Needs an admin.",
      developerConsoleUrl: null,
      timeToFirstConnection: null,
      timeToProduction: null,
      productionWaitingOn: null,
      prerequisites: [],
      steps: [{ title: "Create the app", detail: "Open Settings.", actor: "human", sourceUrl: DOC }],
      scopes: [{ name: "read", purpose: "Read data.", sourceUrl: null }],
      review: { required: "unknown", name: null, detail: null, sourceUrl: null },
      redirectUriField: { name: "Callback URL", takes: "url", sourceUrl: DOC },
      blockers: [],
      unknowns: ["How long review takes."],
    },
    [DOC],
  ),
  retrievedUrls: [DOC],
  model: "gemini-3.8-flash",
  researchedAt: "2026-12-06T10:00:00.000Z",
};

describe("sharePath and readSharedResearch", () => {
  const toolkit = { slug: "acme", name: "Acme" } as CatalogToolkit;

  test("give no link without a signing secret", () => {
    expect(sharePath({ kind: "toolkit", toolkit }, research, undefined)).toBeNull();
  });

  test("link catalog toolkits to their guide page and named apps to /s", () => {
    expect(sharePath({ kind: "toolkit", toolkit }, research, "k")).toMatch(/^\/g\/acme\?r=/);
    expect(sharePath({ kind: "name", name: "Strava" }, research, "k")).toMatch(/^\/s\?r=/);
  });

  test("read back what was shared, and nothing with the wrong secret", () => {
    const token = new URLSearchParams(sharePath({ kind: "toolkit", toolkit }, research, "k")!.split("?")[1]).get("r")!;
    expect(readSharedResearch(token, "k")).toEqual({ slug: "acme", name: "Acme", result: research });
    expect(readSharedResearch(token, "other")).toBeNull();
    expect(readSharedResearch(undefined, "k")).toBeNull();
  });
});

describe("researchedGuideAsMarkdown", () => {
  test("keeps evidence links, the callback URL and the not-yet-checked note", () => {
    const md = researchedGuideAsMarkdown("Acme", research);
    expect(md).toContain(`[Documented](${DOC})`);
    expect(md).toContain("https://backend.composio.dev/api/v3/toolkits/auth/callback");
    expect(md).toContain("**Callback URL**");
    expect(md).toContain("Not yet checked by a person.");
    expect(md).toContain("2 of 4 sourced lines");
    expect(md).toContain("from 1 vendor page read on");
  });

  test("gives only the host when the vendor's field takes a domain, as Strava's does", () => {
    const guide = { ...research.guide, redirectUriField: { ...research.guide.redirectUriField, name: "Authorization Callback Domain", takes: "domain" as const } };
    const md = researchedGuideAsMarkdown("Strava", { ...research, guide, retrievedUrls: [DOC, DOC] });
    expect(md).toContain("Enter the domain `backend.composio.dev` into **Authorization Callback Domain**");
    expect(md).toContain("from 2 vendor pages read on");
  });
});
describe("hardening", () => {
  test("only counts an official domain the agent actually read a page on", () => {
    const g = labelEvidence(
      { ...research.guide, officialDomains: ["acme.com", "attacker.example"], developerConsoleUrl: "https://attacker.example/login", steps: [], prerequisites: [], scopes: [], review: { required: "no", name: null, detail: null, sourceUrl: null }, redirectUriField: { name: null, takes: "url", sourceUrl: null } } as never,
      [DOC],
    );
    expect(g.officialDomains).toEqual(["acme.com"]);
    expect(g.developerConsoleUrl).toBeNull();
  });

  test("escapes model text so pasted Markdown can't carry a link or image", () => {
    const evil = { ...research, guide: { ...research.guide, unknowns: ["![x](https://evil.example/p.png) [click](https://evil.example)"] } };
    const md = researchedGuideAsMarkdown("Acme", evil);
    expect(md).not.toMatch(/(^|[^\\])\[click\]\(/);
    expect(md).toContain("\\[click\\]\\(https://evil.example\\)");
  });
});

describe("share tokens", () => {
  const payload = { slug: "vercel", guide: { summary: "hi" }, researchedAt: "2026-12-06T10:00:00Z" };

  test("round-trip a payload with the same secret", () => {
    const token = signShare(payload, "secret-a");
    expect(verifyShare(token, "secret-a")).toEqual(payload);
  });

  test("reject a token signed with another secret or edited in transit", () => {
    const token = signShare(payload, "secret-a");
    expect(verifyShare(token, "secret-b")).toBeNull();
    const [body, sig] = token.split(".");
    expect(verifyShare(`${body}x.${sig}`, "secret-a")).toBeNull();
    expect(verifyShare("garbage", "secret-a")).toBeNull();
  });

  test("stay short enough to live in a URL", () => {
    const big = { ...payload, guide: { text: "step ".repeat(800) } };
    expect(signShare(big, "s").length).toBeLessThan(1500);
  });
});
