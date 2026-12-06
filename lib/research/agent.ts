import type Anthropic from "@anthropic-ai/sdk";
import type {
  BetaContentBlock,
  BetaMessage,
  BetaMessageParam,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { costOf } from "./cost.ts";
import { AGGREGATOR_DOMAINS, labelEvidence, type LabeledGuide } from "./evidence.ts";
import {
  RESEARCH_SYSTEM,
  STRUCTURE_SYSTEM,
  researchPrompt,
  structurePrompt,
  type ResearchSubject,
} from "./prompts.ts";
import { RESEARCHED_GUIDE_SCHEMA, parseResearchedGuide } from "./schema.ts";
import { fetchUrlOf, readTranscript, searchQueryOf } from "./transcript.ts";

export const MODEL = "claude-opus-5-5";
/** Server-side fallback: if the model declines on policy grounds, the API retries on its default substitute. */
const BETAS = ["server-side-fallback-2026-07-01"];
const LIMITS = { searches: 4, fetches: 5, fetchTokens: 10_000, resumes: 1, researchTokens: 16_000, guideTokens: 8_000 };

export type ResearchEvent =
  | { type: "search"; query: string }
  | { type: "fetch"; url: string }
  | { type: "writing" };

export interface ResearchResult {
  guide: LabeledGuide;
  searches: string[];
  retrievedUrls: string[];
  model: string;
  costUsd: number;
  researchedAt: string;
}

export type ResearchFailure = "refused" | "incomplete" | "invalid_output";

export class ResearchError extends Error {
  constructor(
    readonly reason: ResearchFailure,
    message: string,
    readonly costUsd = 0,
  ) {
    super(message);
    this.name = "ResearchError";
  }
}

interface RunOptions {
  client: Pick<Anthropic, "beta">;
  subject: ResearchSubject;
  onEvent?: (e: ResearchEvent) => void;
  /** Called with each model call's cost as it completes, including calls before a failure. */
  onCost?: (usd: number) => void;
  signal?: AbortSignal;
}

/**
 * Two calls. The first searches and reads the vendor's docs and writes notes. The second,
 * with no tools, turns those notes into the guide schema. Fetched pages only ever reach the
 * first call; the guide is written from the agent's own notes, and every source it cites is
 * checked in code against the pages that were actually retrieved.
 */
export async function runResearch({ client, subject, onEvent, onCost, signal }: RunOptions): Promise<ResearchResult> {
  let costUsd = 0;
  const tally = (m: BetaMessage) => {
    const usd = costOf(m.usage);
    costUsd += usd;
    onCost?.(usd);
    return m;
  };

  const blocks = await researchPhase(client, subject, onEvent, signal, tally, () => costUsd);
  const transcript = readTranscript(blocks.content);
  if (!transcript.notes) throw new ResearchError("incomplete", "The research returned no notes.", costUsd);

  onEvent?.({ type: "writing" });
  const structured = tally(
    await client.beta.messages.create(
      {
        model: MODEL,
        betas: BETAS,
        fallbacks: "default",
        max_tokens: LIMITS.guideTokens,
        system: STRUCTURE_SYSTEM,
        output_config: { effort: "low", format: { type: "json_schema", schema: RESEARCHED_GUIDE_SCHEMA } },
        messages: [{ role: "user", content: structurePrompt(subject, transcript.notes, transcript.retrievedUrls) }],
      },
      { signal },
    ),
  );
  if (structured.stop_reason === "refusal") throw new ResearchError("refused", "The model declined to write this guide.", costUsd);

  const text = structured.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = parseResearchedGuide(text);
  if (!parsed.ok) throw new ResearchError("invalid_output", `The guide didn't match its schema: ${parsed.error}.`, costUsd);

  return {
    guide: labelEvidence(parsed.guide, transcript.retrievedUrls),
    searches: transcript.searches,
    retrievedUrls: transcript.retrievedUrls,
    model: blocks.model,
    costUsd,
    researchedAt: new Date().toISOString(),
  };
}

async function researchPhase(
  client: Pick<Anthropic, "beta">,
  subject: ResearchSubject,
  onEvent: RunOptions["onEvent"],
  signal: AbortSignal | undefined,
  tally: (m: BetaMessage) => BetaMessage,
  spent: () => number,
): Promise<{ content: BetaContentBlock[]; model: string }> {
  const messages: BetaMessageParam[] = [{ role: "user", content: researchPrompt(subject) }];
  const content: BetaContentBlock[] = [];

  for (let turn = 0; turn <= LIMITS.resumes; turn += 1) {
    const stream = client.beta.messages.stream(
      {
        model: MODEL,
        betas: BETAS,
        fallbacks: "default",
        max_tokens: LIMITS.researchTokens,
        system: RESEARCH_SYSTEM,
        thinking: { type: "adaptive" },
        output_config: { effort: "medium" },
        tools: [
          {
            type: "web_search_20260209",
            name: "web_search",
            max_uses: LIMITS.searches,
            blocked_domains: AGGREGATOR_DOMAINS,
            allowed_callers: ["direct"],
          },
          {
            type: "web_fetch_20260209",
            name: "web_fetch",
            max_uses: LIMITS.fetches,
            max_content_tokens: LIMITS.fetchTokens,
            blocked_domains: AGGREGATOR_DOMAINS,
            allowed_callers: ["direct"],
          },
        ],
        messages,
      },
      { signal },
    );
    stream.on("contentBlock", (block) => {
      const query = searchQueryOf(block);
      if (query) onEvent?.({ type: "search", query });
      const url = fetchUrlOf(block);
      if (url) onEvent?.({ type: "fetch", url });
    });

    const message = tally(await stream.finalMessage());
    content.push(...message.content);

    if (message.stop_reason === "refusal") throw new ResearchError("refused", "The model declined to research this app.", spent());
    if (message.stop_reason !== "pause_turn") return { content, model: message.model };
    // The server paused a long tool loop: send the turn back as it stands and the model carries on.
    messages.push({ role: "assistant", content: message.content });
  }
  throw new ResearchError("incomplete", "The research ran past its turn limit.", spent());
}
