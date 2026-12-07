/**
 * Researches a few library toolkits ahead of time and stores the guides in data/guides.json, so
 * their pages open with a full guide instead of a button. The live flow is unchanged: each page
 * still offers "Research again".
 *
 *   node scripts/seed-guides.ts --apps deel,canvas,azure_devops
 *
 * Uses the deepest model in the chain (Nemotron when NVIDIA_API_KEY is set) with generous time,
 * since nobody is waiting. Keys come from .env.local and are never printed or saved.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Catalog } from "../lib/catalog/types.ts";
import { LlmError, llmChainFromEnv } from "../lib/research/llm.ts";
import { runResearch, type ResearchEvent } from "../lib/research/pipeline.ts";
import type { StoredGuides } from "../lib/research/stored.ts";

process.loadEnvFile(".env.local");

const CALL_MS = 180_000;
const FILE = "data/guides.json";

const i = process.argv.indexOf("--apps");
const slugs = i === -1 ? [] : process.argv[i + 1].split(",").map((s) => s.trim()).filter(Boolean);
if (slugs.length === 0) {
  console.log("Usage: node scripts/seed-guides.ts --apps slug1,slug2");
  process.exit(1);
}

// The deep model goes first with long timeouts (a model's own timeouts win over callTimeoutMs, so
// they are replaced here). The rest of the chain stays behind it; the stored guide records which
// model wrote it, so a fallback is visible on the page.
const chain = llmChainFromEnv();
const generous = { plan: CALL_MS, write: CALL_MS };
const models = [...chain.filter((c) => c.deep), ...chain.filter((c) => !c.deep)].map((c) => ({ ...c, timeouts: generous }));
if (models.length === 0) {
  console.log("No model to run. Set NVIDIA_API_KEY or LLM_API_KEY in .env.local.");
  process.exit(1);
}

const { toolkits } = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
const store: StoredGuides = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { guides: {} };
const today = new Date().toISOString().slice(0, 10);

for (const slug of slugs) {
  const toolkit = toolkits.find((t) => t.slug === slug);
  if (!toolkit) {
    console.log(`${slug}: not in the catalog, skipped`);
    continue;
  }
  const started = Date.now();
  let pages = 0;
  let phase = "plan";
  const onEvent = (e: ResearchEvent) => {
    if (e.type === "plan") phase = "fetch";
    if (e.type === "writing") {
      pages = e.pages;
      phase = "write";
    }
    if (e.type === "fallback") console.log(`  ${e.from} ${e.reason}, ${e.to} takes over`);
  };
  try {
    const result = await runResearch({ models, subject: { kind: "toolkit", toolkit }, callTimeoutMs: generous, onEvent });
    store.guides[slug] = { researchedOn: today, result };
    // Written after every app, so one failure later doesn't lose the earlier guides.
    writeFileSync(FILE, `${JSON.stringify(store, null, 2)}\n`);
    console.log(`${slug}: ${result.model}, ${pages} pages, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  } catch (error) {
    const why = error instanceof LlmError ? `${error.kind}${error.status ? ` ${error.status}` : ""}` : error instanceof Error ? error.message : String(error);
    console.log(`${slug}: failed during ${phase} (${why}), kept any earlier guide`);
  }
}
