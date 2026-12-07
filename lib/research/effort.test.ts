import { describe, expect, test } from "vitest";
import { estimateEffort, type EffortInput } from "./effort.ts";

const guide = (overrides: Partial<EffortInput> = {}): EffortInput => ({
  timeToFirstConnection: null,
  timeToProduction: null,
  productionWaitingOn: null,
  prerequisites: [{ item: "A Linear workspace" }],
  steps: [
    { actor: "human", title: "Create the app" },
    { actor: "human", title: "Add the callback" },
    { actor: "agent", title: "Exchange the code" },
  ],
  review: { required: "no", name: null },
  blockers: [],
  ...overrides,
});

describe("estimateEffort", () => {
  test("uses a duration the docs state, and says so", () => {
    const e = estimateEffort(guide({ timeToFirstConnection: "About 10 minutes", timeToProduction: "1 to 2 weeks", productionWaitingOn: "App review" }));
    expect(e.firstConnection).toEqual({ text: "About 10 minutes", basis: "stated", why: "The vendor's docs give this duration." });
    expect(e.production).toMatchObject({ text: "1 to 2 weeks, waiting on App review", basis: "stated" });
  });

  test("estimates the first connection from the steps when the docs give no time, and shows its working", () => {
    const e = estimateEffort(guide());
    expect(e.firstConnection.basis).toBe("estimated");
    expect(e.firstConnection.text).toBe("15 to 30 minutes");
    expect(e.firstConnection.why).toBe("2 steps by hand, 1 scriptable, then the auth config in Composio, nothing to wait for.");
    expect(e.split).toEqual({ human: 2, agent: 1 });
  });

  test("says unknown rather than 'under 15 minutes' when the docs read gave no steps at all", () => {
    const e = estimateEffort(guide({ steps: [] }));
    expect(e.firstConnection).toEqual({
      text: "Unknown",
      basis: "unknown",
      why: "The docs read don't list the steps to register an app, so there's nothing to estimate from.",
    });
    expect(e.split).toBeNull();
  });

  test("adds time when someone else has to act first, such as an admin or a paid plan", () => {
    const e = estimateEffort(guide({ prerequisites: [{ item: "A Zoom admin account" }, { item: "A paid Pro plan" }] }));
    expect(e.firstConnection.text).toBe("30 to 60 minutes");
    expect(e.firstConnection.why).toContain("an admin and a paid plan first");
  });

  test("counts a due-diligence or KYC check as waiting on someone, as Deel's CDD check is", () => {
    const e = estimateEffort(guide({ prerequisites: [{ item: "A Deel account with a completed Customer Due Diligence (CDD) check" }] }));
    expect(e.firstConnection.why).toContain("a verified account first");
    expect(estimateEffort(guide({ prerequisites: [{ item: "Pass KYB for your company" }] })).firstConnection.why).toContain("a verified account first");
  });

  test("doesn't take a free plan for a paid one", () => {
    expect(estimateEffort(guide({ prerequisites: [{ item: "Any Strava account, the free plan works" }] })).firstConnection.why).toContain("nothing to wait for");
  });

  test("puts production at days to weeks when a review is required but its length isn't stated", () => {
    const e = estimateEffort(guide({ review: { required: "yes", name: "Marketplace review" } }));
    expect(e.production).toEqual({
      text: "Days to weeks, waiting on Marketplace review",
      basis: "estimated",
      why: "The docs say a review is required but not how long it takes.",
    });
  });

  test("says production is as soon as the first connection when the docs say no review is needed", () => {
    expect(estimateEffort(guide()).production).toMatchObject({ text: "Same day: no review", basis: "estimated" });
  });

  test("leaves production unknown rather than guessing when the docs don't say whether there's a review", () => {
    const e = estimateEffort(guide({ review: { required: "unknown", name: null } }));
    expect(e.production).toMatchObject({ basis: "unknown", text: "Unknown" });
  });

  test("names a limited mode the app runs in until it is approved", () => {
    const e = estimateEffort(guide({ review: { required: "yes", name: null }, blockers: [{ blocker: "New apps are limited to 1 athlete (single-player mode) until reviewed." }] }));
    expect(e.limitedMode).toBe("New apps are limited to 1 athlete (single-player mode) until reviewed.");
  });
});
