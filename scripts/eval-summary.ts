/**
 * Writes evals/summary.json, which the /evals page shows, from the raw runs in evals/runs. Each
 * round below is one folder of runs (optionally only some labels). Rerun after a new eval:
 *
 *   node scripts/eval-summary.ts
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AnswerKey } from "../lib/eval/score.ts";
import { summarizeRound, type SavedRun } from "../lib/eval/summary.ts";

interface Round {
  id: string;
  date: string;
  dir: string;
  title: string;
  note: string;
  /** Run labels to include; all when unset. */
  labels?: (label: string) => boolean;
}

const ROUNDS: Round[] = [
  {
    id: "models-1",
    date: "2026-12-06",
    dir: "2026-12-06/before-link-fix",
    title: "Seven free models, one pipeline",
    note: "Each model planned, read and wrote on its own, with 120 s per call. Gemini 3.8 Flash, Kimi K3.1 Pro and Step 5 preview finished none of their runs: overloaded, out of quota, or past the limit.",
  },
  {
    id: "models-2",
    date: "2026-12-06",
    dir: "2026-12-06/after-link-fix",
    title: "After fixing two bugs the eval found",
    note: "The page reader dropped link addresses, and the console filter rejected consoles on a second vendor domain. Both fixes are in fetch-docs.ts and evidence.ts, with tests.",
  },
  {
    id: "models-3",
    date: "2026-12-06",
    dir: "2026-12-06",
    title: "Repeat run of the two finalists",
    note: "Same code, run again to see how much scores move between identical runs. Flash Lite moved by up to 3 facts; the ranking held.",
    labels: (l) => l !== "chain",
  },
  {
    id: "chain-old",
    date: "2026-12-06",
    dir: "2026-12-06",
    title: "Previous setup: Gemini 3.8 Flash first",
    note: "3.8 Flash ran out of its 20-a-day quota, so Flash Lite wrote every guide. This is what a reviewer would have got.",
    labels: (l) => l === "chain",
  },
  {
    id: "chain-try-1",
    date: "2026-12-07",
    dir: "2026-12-07/first-try",
    title: "First try of the new design",
    note: "Two runs failed and two came without a fast draft. The causes, each fixed with a test: one Gemini 503 benched Flash Lite for 10 minutes; Flash Lite handed a one-second overload to a 90-second model instead of retrying; the link scorer skipped Notion's OAuth guides; and a docs host that stumbled once was never asked again.",
    labels: (l) => l === "chain",
  },
  {
    id: "chain-new",
    date: "2026-12-07",
    dir: "2026-12-07",
    title: "Fast draft, then Nemotron, 3.8 Flash last",
    note: "The route's own chain, time limit and cooldown, after the fixes above. Google's free tier was congested during this run: Flash Lite timed out or returned 503 on all five apps (a separate check that day took 13.5 s for Linear and got a 503 on Strava), so no fast draft was shown and Nemotron wrote every guide. No run failed and no fact was wrong.",
    labels: (l) => l === "chain",
  },
  {
    id: "chain-sitemap",
    date: "2026-12-08",
    dir: "2026-12-08",
    title: "This deployment: after the sitemap step",
    note: "Re-run after the reader learned to check a vendor's sitemap when no suggested page is about OAuth (Infisical's OAuth guide is listed only there). Same total as 7 Dec, 24 of 31 with none wrong. Notion gained a fact; Zoom lost one because Nemotron ran past the time limit and the fast draft stood.",
    labels: (l) => l === "chain",
  },
];

const keys: AnswerKey[] = JSON.parse(readFileSync("evals/answer-keys.json", "utf8")).keys;

const rounds = ROUNDS.flatMap((round) => {
  const dir = join("evals", "runs", round.dir);
  if (!existsSync(dir)) {
    console.log(`${round.id}: ${dir} not found, skipped`);
    return [];
  }
  const runs = readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f.includes("__"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as SavedRun)
    .filter((r) => !round.labels || round.labels(r.label));
  if (runs.length === 0) {
    console.log(`${round.id}: no runs, skipped`);
    return [];
  }
  const { labels, ...rest } = round;
  void labels;
  return [{ ...rest, dir: undefined, ...summarizeRound(runs) }];
});

const summary = {
  facts: keys.map((k) => ({ app: k.app, checkedOn: k.checkedOn, facts: k.facts.map(({ id, claim, source }) => ({ id, claim, source })) })),
  rounds,
};
writeFileSync(join("evals", "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(`Wrote evals/summary.json: ${rounds.length} rounds`);
