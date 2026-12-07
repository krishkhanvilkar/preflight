/**
 * Runs the real research pipeline on every app in evals/answer-keys.json and scores each guide
 * against the hand-checked facts. Two ways to run it:
 *
 *   node scripts/eval.ts --models gemini-3.5-flash-lite,nvidia/nemotron-3-ultra-550b-a55b
 *     Each model on its own, with 120 s per call, to compare quality and real speed.
 *
 *   node scripts/eval.ts --chain
 *     The deployed setup: the model chain from .env.local, the route's 170 s limit and per-model
 *     shares, the cooldown, and the fast draft (scored too) before the deeper rewrite.
 *
 * Add --apps Strava,Zoom to run a few. Results and a scoreboard go to evals/runs/<date>/.
 * Keys come from .env.local and are never printed or saved.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scoreGuide, summarize, type AnswerKey, type FactResult } from "../lib/eval/score.ts";
import { GEMINI_BASE_URL, LlmError, NVIDIA_BASE_URL, createModelCooldown, llmChainFromEnv, type LlmConfig } from "../lib/research/llm.ts";
import { runResearch, type ResearchEvent, type ResearchResult } from "../lib/research/pipeline.ts";

process.loadEnvFile(".env.local");

const MODEL_CALL_MS = 120_000;
const ROUTE_LIMIT_MS = 170_000;
const COOLDOWN_MS = 10 * 60_000;

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const chainMode = process.argv.includes("--chain");
const list = (value: string | undefined) => value?.split(",").map((s) => s.trim()).filter(Boolean);

const keys: AnswerKey[] = JSON.parse(readFileSync("evals/answer-keys.json", "utf8")).keys;
const wantedApps = list(arg("apps"));
const apps = wantedApps ? keys.filter((k) => wantedApps.includes(k.app)) : keys;

const chain = llmChainFromEnv();
const keyFor = (base: string) => chain.find((c) => c.baseUrl === base);
function configFor(model: string): LlmConfig | null {
  const listed = chain.find((c) => c.model === model);
  if (listed) return listed;
  const base = model.includes("/") ? keyFor(NVIDIA_BASE_URL) : keyFor(GEMINI_BASE_URL);
  return base ? { ...base, model } : null;
}

interface Run {
  app: string;
  label: string;
  seconds: number;
  answeredBy: string | null;
  fallbacks: string[];
  /** In chain mode, the fast draft shown before the deeper rewrite, scored on its own. */
  draft: { model: string; seconds: number; facts: FactResult[] } | null;
  pages: number;
  error: string | null;
  facts: FactResult[];
  result: ResearchResult | null;
}

const describeError = (error: unknown) =>
  error instanceof LlmError ? `${error.kind}${error.status ? ` ${error.status}` : ""}` : error instanceof Error ? `${error.name}: ${error.message}` : String(error);

const cooldown = createModelCooldown(COOLDOWN_MS);

async function runOne(key: AnswerKey, label: string, models: LlmConfig[], chained: boolean): Promise<Run> {
  const started = Date.now();
  const fallbacks: string[] = [];
  let draft: Run["draft"] = null;
  const onEvent = (e: ResearchEvent) => {
    if (e.type === "fallback") fallbacks.push(`${e.from} ${e.reason}`);
    if (e.type === "draft") draft = { model: e.result.model, seconds: (Date.now() - started) / 1000, facts: scoreGuide(e.result.guide, key.facts) };
  };
  const subject = { kind: "name" as const, name: key.app };
  try {
    const result = await runResearch(
      chained
        ? { models, subject, cooldown, signal: AbortSignal.timeout(ROUTE_LIMIT_MS), onEvent }
        : { models, subject, callTimeoutMs: { plan: MODEL_CALL_MS, write: MODEL_CALL_MS }, onEvent },
    );
    return {
      app: key.app,
      label,
      seconds: (Date.now() - started) / 1000,
      answeredBy: result.model,
      fallbacks,
      draft,
      pages: result.retrievedUrls.length,
      error: null,
      facts: scoreGuide(result.guide, key.facts),
      result,
    };
  } catch (error) {
    return {
      app: key.app,
      label,
      seconds: (Date.now() - started) / 1000,
      answeredBy: null,
      fallbacks,
      draft,
      pages: 0,
      error: describeError(error),
      // A run that fails gives the developer nothing: every fact is missed.
      facts: key.facts.map((f) => ({ id: f.id, verdict: "missed", said: null })),
      result: null,
    };
  }
}

const lanes: { label: string; models: LlmConfig[]; chained: boolean }[] = chainMode
  ? [{ label: "chain", models: chain, chained: true }]
  : (list(arg("models")) ?? chain.map((c) => c.model)).flatMap((model) => {
      const config = configFor(model);
      if (!config) {
        console.log(`${model}: no key for its provider in .env.local, skipped`);
        return [];
      }
      return [{ label: model, models: [config], chained: false }];
    });

if (lanes.length === 0 || lanes.some((l) => l.models.length === 0)) {
  console.log("No model to run. Set LLM_API_KEY or NVIDIA_API_KEY in .env.local.");
  process.exit(1);
}

// Models run side by side (separate quotas); each model's apps run one after another.
const runs = (
  await Promise.all(
    lanes.map(async (lane) => {
      const done: Run[] = [];
      for (const key of apps) {
        const run = await runOne(key, lane.label, lane.models, lane.chained);
        const s = summarize(run.facts);
        console.log(`${lane.label} · ${key.app}: ${s.right}/${s.total} right, ${s.wrong} wrong, ${run.seconds.toFixed(1)} s${run.error ? ` (failed: ${run.error})` : ""}`);
        done.push(run);
      }
      return done;
    }),
  )
).flat();

const date = new Date().toISOString().slice(0, 10);
const dir = join("evals", "runs", date);
mkdirSync(dir, { recursive: true });
const safe = (s: string) => s.replace(/[^a-z0-9.-]+/gi, "_");
for (const run of runs) writeFileSync(join(dir, `${safe(run.label)}__${safe(run.app)}.json`), JSON.stringify(run, null, 2));

const pct = (n: number) => `${Math.round(n * 100)}%`;
const lines = [
  `# Scoreboard, ${date}${chainMode ? " (deployed chain)" : ""}`,
  "",
  `Facts checked by hand: ${apps.reduce((n, k) => n + k.facts.length, 0)} across ${apps.map((k) => k.app).join(", ")}. Right = matches the vendor's docs; missed = left out or marked unknown; wrong = stated differently.`,
  "",
  "| Model | Right | Missed | Wrong | Failed runs | Median time |",
  "|---|---|---|---|---|---|",
];
for (const lane of lanes) {
  const mine = runs.filter((r) => r.label === lane.label);
  const s = summarize(mine.flatMap((r) => r.facts));
  const times = mine.map((r) => r.seconds).sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)] ?? 0;
  lines.push(`| ${lane.label} | ${s.right}/${s.total} (${pct(s.accuracy)}) | ${s.missed} | ${s.wrong} | ${mine.filter((r) => r.error).length}/${mine.length} | ${median.toFixed(1)} s |`);
  const drafts = mine.flatMap((r) => (r.draft ? [r.draft] : []));
  if (drafts.length) {
    const d = summarize(drafts.flatMap((x) => x.facts));
    const dt = drafts.map((x) => x.seconds).sort((a, b) => a - b);
    lines.push(`| ${lane.label}, fast draft only | ${d.right}/${d.total} (${pct(d.accuracy)}) | ${d.missed} | ${d.wrong} | ${mine.length - drafts.length}/${mine.length} without a draft | ${dt[Math.floor(dt.length / 2)].toFixed(1)} s |`);
  }
}
lines.push("", "## Per fact", "");
for (const key of apps) {
  lines.push(`### ${key.app}`, "", `| Fact | ${lanes.map((l) => l.label).join(" | ")} |`, `|---|${lanes.map(() => "---").join("|")}|`);
  for (const fact of key.facts) {
    const cells = lanes.map((l) => {
      const run = runs.find((r) => r.label === l.label && r.app === key.app);
      const f = run?.facts.find((x) => x.id === fact.id);
      if (!f) return "-";
      return f.verdict === "right" ? "right" : f.verdict === "wrong" ? `**wrong** (${f.said})` : "missed";
    });
    lines.push(`| ${fact.id}: ${fact.claim} | ${cells.join(" | ")} |`);
  }
  for (const f of runs.filter((r) => r.app === key.app && r.error)) lines.push("", `${f.label} failed after ${f.seconds.toFixed(1)} s: ${f.error}`);
  for (const f of runs.filter((r) => r.app === key.app && r.fallbacks.length)) {
    lines.push("", `${f.label}: answered by ${f.answeredBy ?? "nobody"} after ${f.fallbacks.join(", ")}`);
  }
  lines.push("");
}
const board = join(dir, chainMode ? "scoreboard-chain.md" : "scoreboard-models.md");
writeFileSync(board, lines.join("\n"));
console.log(`\nWrote ${board}`);
