import { describe, expect, test } from "vitest";
import type { ResearchedGuide } from "../research/schema.ts";
import { scoreGuide, summarize, type Fact } from "./score.ts";

const guide = (over: Partial<ResearchedGuide> = {}): ResearchedGuide => ({
  officialDomains: ["strava.com"],
  summary: "New apps start in single-player mode.",
  difficulty: "Medium",
  difficultyReason: "Needs a subscription.",
  developerConsoleUrl: "https://www.strava.com/settings/api",
  timeToFirstConnection: null,
  timeToProduction: null,
  productionWaitingOn: null,
  prerequisites: [],
  steps: [{ title: "Set the callback", detail: "Enter your domain.", actor: "human", sourceUrl: null }],
  scopes: [],
  review: { required: "yes", name: "App review", detail: "Needed past 10 athletes.", sourceUrl: null },
  redirectUriField: { name: "Authorization Callback Domain", takes: "domain", sourceUrl: null },
  blockers: [],
  unknowns: [],
  ...over,
});

const fact = (check: Fact["check"]): Fact => ({ id: "x", claim: "", source: "", check });

describe("scoreGuide", () => {
  test("marks each kind of fact right when the guide states it", () => {
    const checks: Fact["check"][] = [
      { kind: "console", pattern: "strava\\.com/settings/api" },
      { kind: "redirectField", pattern: "callback domain" },
      { kind: "takes", expected: "domain" },
      { kind: "review", accept: ["yes"] },
      { kind: "mentions", pattern: "single[- ]player" },
      { kind: "mentions", pattern: "\\b10\\b[^.]{0,40}athlete" },
    ];
    expect(scoreGuide(guide(), checks.map(fact)).map((r) => r.verdict)).toEqual(Array(6).fill("right"));
  });

  test("calls a contrary claim wrong but a gap missed", () => {
    const wrong = guide({
      developerConsoleUrl: "https://developers.strava.com/",
      redirectUriField: { name: "Redirect URI", takes: "url", sourceUrl: null },
      review: { required: "no", name: null, detail: null, sourceUrl: null },
    });
    const checks: Fact["check"][] = [
      { kind: "console", pattern: "strava\\.com/settings/api" },
      { kind: "redirectField", pattern: "callback domain" },
      { kind: "takes", expected: "domain" },
      { kind: "review", accept: ["yes"] },
    ];
    expect(scoreGuide(wrong, checks.map(fact)).map((r) => r.verdict)).toEqual(["wrong", "wrong", "wrong", "wrong"]);

    const silent = guide({
      summary: "",
      difficultyReason: "",
      developerConsoleUrl: null,
      redirectUriField: { name: null, takes: "unknown", sourceUrl: null },
      review: { required: "unknown", name: null, detail: null, sourceUrl: null },
    });
    expect(scoreGuide(silent, [...checks, { kind: "mentions" as const, pattern: "single[- ]player" }].map(fact)).map((r) => r.verdict)).toEqual(
      Array(5).fill("missed"),
    );
  });

  test("reads mentions from every prose field, ignoring case", () => {
    const g = guide({ summary: "", blockers: [{ blocker: "Only your OWN account can connect", fallback: "Ask for review" }] });
    expect(scoreGuide(g, [fact({ kind: "mentions", pattern: "only your own" })])[0].verdict).toBe("right");
  });
});

describe("summarize", () => {
  test("counts right, missed and wrong, and the share right", () => {
    expect(summarize([{ verdict: "right" }, { verdict: "missed" }, { verdict: "wrong" }, { verdict: "right" }])).toEqual({
      right: 2,
      missed: 1,
      wrong: 1,
      total: 4,
      accuracy: 0.5,
    });
  });
});
