import { summarize, type FactResult, type Verdict } from "./score.ts";

/** One research run as `scripts/eval.ts` saves it; only the fields a summary needs. */
export interface SavedRun {
  app: string;
  label: string;
  seconds: number;
  answeredBy: string | null;
  error: string | null;
  facts: FactResult[];
  draft?: { model: string; seconds: number; facts: FactResult[] } | null;
}

export interface LaneSummary {
  label: string;
  right: number;
  missed: number;
  wrong: number;
  total: number;
  runs: number;
  failedRuns: number;
  medianSeconds: number;
  /** For a fast-draft-then-deepen run: how the draft alone scored, and when it arrived. */
  draft: { right: number; total: number; medianSeconds: number } | null;
}

export interface RoundSummary {
  lanes: LaneSummary[];
  /** verdicts[app][factId][label] */
  verdicts: Record<string, Record<string, Record<string, Verdict>>>;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10;
};

/** Folds one eval round's runs into per-model totals and a per-fact grid, in the order lanes first appear. */
export function summarizeRound(runs: SavedRun[]): RoundSummary {
  const labels = [...new Set(runs.map((r) => r.label))];
  const lanes = labels.map((label): LaneSummary => {
    const mine = runs.filter((r) => r.label === label);
    const s = summarize(mine.flatMap((r) => r.facts));
    const drafts = mine.flatMap((r) => (r.draft ? [r.draft] : []));
    const d = summarize(drafts.flatMap((x) => x.facts));
    return {
      label,
      right: s.right,
      missed: s.missed,
      wrong: s.wrong,
      total: s.total,
      runs: mine.length,
      failedRuns: mine.filter((r) => r.error).length,
      medianSeconds: median(mine.map((r) => r.seconds)),
      draft: drafts.length ? { right: d.right, total: d.total, medianSeconds: median(drafts.map((x) => x.seconds)) } : null,
    };
  });
  const verdicts: RoundSummary["verdicts"] = {};
  for (const run of runs) {
    for (const f of run.facts) {
      ((verdicts[run.app] ??= {})[f.id] ??= {})[run.label] = f.verdict;
    }
  }
  return { lanes, verdicts };
}
