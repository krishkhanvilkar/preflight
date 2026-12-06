import { describe, expect, test } from "vitest";
import { costOf, createSpendTracker } from "./cost.ts";
import { readSharedResearch, sharePath, signShare, verifyShare } from "./share.ts";
import { researchedGuideAsMarkdown } from "./markdown.ts";
import { labelEvidence } from "./evidence.ts";
import type { ResearchResult } from "./agent.ts";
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
      redirectUriField: { name: "Callback URL", sourceUrl: DOC },
      blockers: [],
      unknowns: ["How long review takes."],
    },
    [DOC],
  ),
  searches: ["acme oauth"],
  retrievedUrls: [DOC],
  model: "claude-opus-5-5",
  costUsd: 0.31,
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
  });
});
import { readTranscript } from "./transcript.ts";

describe("costOf", () => {
  test("prices tokens at Claude Opus 5.5 rates and searches at $10 per 1,000", () => {
    const usd = costOf({
      input_tokens: 1_000_000,
      output_tokens: 100_000,
      cache_read_input_tokens: 1_000_000,
      cache_creation_input_tokens: 0,
      server_tool_use: { web_search_requests: 5 },
    });
    // 4.00 input + 2.00 output + 0.20 cache read + 0.05 searches
    expect(usd).toBeCloseTo(6.25, 5);
  });

  test("treats missing usage fields as zero", () => {
    expect(costOf({ input_tokens: 0, output_tokens: 0 })).toBe(0);
  });
});

describe("createSpendTracker", () => {
  const at = (hour: string) => new Date(`2026-12-06T${hour}:00:00Z`);

  test("holds a worst case for runs in flight, so concurrent runs can't overspend", () => {
    const t = createSpendTracker(3);
    expect(t.reserve(1.5, at("10"))).not.toBeNull();
    expect(t.reserve(1.5, at("10"))).not.toBeNull();
    expect(t.reserve(1.5, at("10"))).toBeNull();
  });

  test("charges the real cost of a finished run and frees the rest", () => {
    const t = createSpendTracker(3);
    const run = t.reserve(1.5, at("10"))!;
    run.add(0.2);
    run.add(0.1);
    run.settle(true, at("10"));
    // 0.3 spent: two more worst-case runs fit, a third doesn't.
    expect(t.reserve(1.35, at("11"))).not.toBeNull();
    expect(t.reserve(1.35, at("11"))).not.toBeNull();
    expect(t.reserve(0.1, at("11"))).toBeNull();
  });

  test("charges at least the reservation when a run is cut off, once, and resets the next day", () => {
    const t = createSpendTracker(2);
    const run = t.reserve(1.5, at("10"))!;
    run.add(0.2);
    run.settle(false, at("10"));
    run.settle(false, at("10"));
    expect(t.reserve(1, at("11"))).toBeNull();
    expect(t.reserve(1, new Date("2026-12-07T00:00:01Z"))).not.toBeNull();
  });
});

describe("hardening", () => {
  test("only counts an official domain the agent actually read a page on", () => {
    const g = labelEvidence(
      { ...research.guide, officialDomains: ["acme.com", "attacker.example"], developerConsoleUrl: "https://attacker.example/login", steps: [], prerequisites: [], scopes: [], review: { required: "no", name: null, detail: null, sourceUrl: null }, redirectUriField: { name: null, sourceUrl: null } } as never,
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

describe("readTranscript", () => {
  const blocks = [
    { type: "server_tool_use", id: "a", name: "web_search", input: { query: "vercel oauth integration" } },
    {
      type: "web_search_tool_result",
      tool_use_id: "a",
      content: [
        { type: "web_search_result", url: "https://vercel.com/docs/integrations", title: "Integrations", encrypted_content: "x", page_age: null },
      ],
    },
    { type: "server_tool_use", id: "b", name: "web_fetch", input: { url: "https://vercel.com/docs/integrations/create" } },
    {
      type: "web_fetch_tool_result",
      tool_use_id: "b",
      content: { type: "web_fetch_result", url: "https://vercel.com/docs/integrations/create", retrieved_at: null, content: {} },
    },
    { type: "server_tool_use", id: "c", name: "web_fetch", input: { url: "https://vercel.com/blocked" } },
    { type: "web_fetch_tool_result", tool_use_id: "c", content: { type: "web_fetch_tool_result_error", error_code: "url_not_allowed" } },
    { type: "text", text: "Notes: open the console." },
    { type: "web_search_tool_result", tool_use_id: "d", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } },
  ];

  test("collects searches, successful fetches, retrieved URLs and the notes", () => {
    const t = readTranscript(blocks);
    expect(t.searches).toEqual(["vercel oauth integration"]);
    expect(t.retrievedUrls).toEqual([
      "https://vercel.com/docs/integrations",
      "https://vercel.com/docs/integrations/create",
    ]);
    expect(t.fetched).toEqual(["https://vercel.com/docs/integrations/create"]);
    expect(t.notes).toBe("Notes: open the console.");
  });

  test("never counts a failed fetch as retrieved", () => {
    expect(readTranscript(blocks).retrievedUrls).not.toContain("https://vercel.com/blocked");
  });
});
