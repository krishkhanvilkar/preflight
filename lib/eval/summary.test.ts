import { describe, expect, test } from "vitest";
import { summarizeRound, type SavedRun } from "./summary.ts";

const run = (label: string, app: string, verdicts: ("right" | "missed" | "wrong")[], extra: Partial<SavedRun> = {}): SavedRun => ({
  app,
  label,
  seconds: 10,
  answeredBy: label,
  error: null,
  facts: verdicts.map((verdict, i) => ({ id: `${app.toLowerCase()}-${i}`, verdict, said: null })),
  ...extra,
});

describe("summarizeRound", () => {
  test("totals each model's verdicts and failed runs, and takes the median time", () => {
    const { lanes } = summarizeRound([
      run("fast", "Strava", ["right", "missed"], { seconds: 5 }),
      run("fast", "Linear", ["right", "wrong"], { seconds: 7 }),
      run("fast", "Zoom", ["missed", "missed"], { seconds: 6, error: "timeout" }),
      run("slow", "Strava", ["right", "right"], { seconds: 80 }),
    ]);
    expect(lanes[0]).toEqual({ label: "fast", right: 2, missed: 3, wrong: 1, total: 6, runs: 3, failedRuns: 1, medianSeconds: 6, draft: null });
    expect(lanes[1]).toMatchObject({ label: "slow", right: 2, total: 2, medianSeconds: 80 });
  });

  test("scores a fast draft separately from the guide that replaced it", () => {
    const draftFacts = [{ id: "strava-0", verdict: "missed" as const, said: null }];
    const { lanes } = summarizeRound([run("chain", "Strava", ["right"], { seconds: 70, draft: { model: "lite", seconds: 9, facts: draftFacts } })]);
    expect(lanes[0].draft).toEqual({ right: 0, total: 1, medianSeconds: 9 });
  });

  test("lays out each fact's verdict per model for the grid", () => {
    const { verdicts } = summarizeRound([run("a", "Slack", ["right"]), run("b", "Slack", ["wrong"])]);
    expect(verdicts).toEqual({ Slack: { "slack-0": { a: "right", b: "wrong" } } });
  });
});
