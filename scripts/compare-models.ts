/**
 * Runs the real research pipeline for one app on each model in turn, and prints how long each took
 * and what it found. Used to pick the model order; rerun it when the free model lists change.
 *
 *   node scripts/compare-models.ts Strava
 *   node scripts/compare-models.ts Strava "moonshotai/kimi-k3.1-pro,gemini-3.8-flash"
 *
 * Keys come from .env.local and are never printed. Each model gets 120 s per call here, so the
 * numbers show its real speed rather than the app's time budget.
 */
import { GEMINI_BASE_URL, LlmError, NVIDIA_BASE_URL, llmChainFromEnv, type LlmConfig } from "../lib/research/llm.ts";
import { runResearch, type ResearchEvent } from "../lib/research/pipeline.ts";

process.loadEnvFile(".env.local");
const [name = "Strava", wanted] = process.argv.slice(2);

const known = llmChainFromEnv();
const keyFor = (base: string) => known.find((c) => c.baseUrl === base);
const configFor = (model: string): LlmConfig | null => {
  const listed = known.find((c) => c.model === model);
  if (listed) return listed;
  const base = model.includes("/") ? keyFor(NVIDIA_BASE_URL) : keyFor(GEMINI_BASE_URL);
  return base ? { ...base, model } : null;
};
const models = wanted ? wanted.split(",").map((m) => m.trim()) : known.map((c) => c.model);

for (const model of models) {
  const config = configFor(model);
  if (!config) {
    console.log(`${model}: no key for its provider in .env.local`);
    continue;
  }
  const started = Date.now();
  const at: Partial<Record<ResearchEvent["type"], number>> = {};
  try {
    const r = await runResearch({
      models: [config],
      subject: { kind: "name", name },
      callTimeoutMs: { plan: 120_000, write: 120_000 },
      onEvent: (e) => {
        at[e.type] ??= Date.now() - started;
      },
    });
    const g = r.guide;
    const seconds = (ms: number) => (ms / 1000).toFixed(1);
    console.log(
      [
        `${model}: ok in ${seconds(Date.now() - started)} s (plan ${seconds(at.plan ?? 0)} s, write ${seconds(Date.now() - started - (at.writing ?? 0))} s)`,
        `  pages ${r.retrievedUrls.length}, documented ${g.coverage.documented}/${g.coverage.total}, steps ${g.steps.length}, scopes ${g.scopes.length}`,
        `  console ${g.developerConsoleUrl ?? "-"}`,
        `  redirect field ${g.redirectUriField.name ?? "-"} (takes ${g.redirectUriField.takes})`,
        `  review ${g.review.required}${g.review.name ? `: ${g.review.name}` : ""}`,
        `  blockers ${g.blockers.map((b) => b.blocker).join(" | ") || "-"}`,
        `  unknowns ${g.unknowns.length}`,
      ].join("\n"),
    );
  } catch (error) {
    const why = error instanceof LlmError ? `${error.kind} ${error.status ?? ""} ${error.detail?.slice(0, 160) ?? ""}` : String(error);
    console.log(`${model}: FAILED after ${((Date.now() - started) / 1000).toFixed(1)} s: ${why}`);
  }
}
