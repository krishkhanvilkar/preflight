import Anthropic from "@anthropic-ai/sdk";
import { getToolkit } from "@/lib/catalog/load.ts";
import { createRateLimiter } from "@/lib/rate-limit.ts";
import { ResearchError, runResearch, type ResearchResult } from "@/lib/research/agent.ts";
import { createSpendTracker } from "@/lib/research/cost.ts";
import type { ResearchSubject } from "@/lib/research/prompts.ts";
import { createResultCache, parseResearchRequest, sseFrame, subjectKey } from "@/lib/research/request.ts";
import { sharePath } from "@/lib/research/share.ts";

/** A research run is a few searches and fetches plus two model calls: about a minute. */
export const maxDuration = 120;

const TIME_LIMIT_MS = 100_000;
const RUNS_PER_HOUR = 3;
const RUNS_PER_HOUR_ALL_USERS = 20;
const MAX_IN_FLIGHT = 3;
/** Upper bound for one run: two research turns of up to 4 searches and 5 fetches each, plus the write-up. */
const WORST_CASE_RUN_USD = 1.5;
const DEFAULT_DAILY_BUDGET_USD = 5;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const limiter = createRateLimiter({ limit: RUNS_PER_HOUR, windowMs: HOUR_MS });
const globalLimiter = createRateLimiter({ limit: RUNS_PER_HOUR_ALL_USERS, windowMs: HOUR_MS });
let inFlight = 0;
const cache = createResultCache<ResearchResult>({ ttlMs: DAY_MS, maxEntries: 200 });
const budget = createSpendTracker(Number(process.env.RESEARCH_DAILY_BUDGET_USD) || DEFAULT_DAILY_BUDGET_USD);
let client: Anthropic | undefined;

/** On Vercel the platform sets these headers; elsewhere they can be forged, so everyone shares one bucket. */
const clientKey = (request: Request) =>
  (process.env.VERCEL &&
    (request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim())) ||
  "shared";

const refuse = (status: number, reason: string, error: string, headers?: Record<string, string>) =>
  Response.json({ reason, error }, { status, headers: { "cache-control": "no-store", ...headers } });

function finished(subject: ResearchSubject, result: ResearchResult) {
  return { result, share: sharePath(subject, result, process.env.PREFLIGHT_SHARE_SECRET) };
}

function failureMessage(error: unknown): string {
  if (error instanceof ResearchError) return error.message;
  if (error instanceof Anthropic.APIUserAbortError || (error instanceof Error && error.name === "TimeoutError")) {
    return "The research took longer than its time limit.";
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return "The model is busy right now. Try again in a minute.";
  }
  return "The research failed before it finished.";
}

/**
 * POST /api/research  { slug } | { name }  →  text/event-stream
 * Events: search { query }, fetch { url }, writing, done { result, share }, error { message }.
 * Refusals before streaming come back as JSON with a reason the page can act on.
 */
export async function POST(request: Request) {
  const parsed = parseResearchRequest(await request.json().catch(() => null), getToolkit);
  if (!parsed.ok) return refuse(400, "bad_request", parsed.error);
  const { subject } = parsed;
  const key = subjectKey(subject);

  const cached = cache.get(key);
  if (cached) {
    return stream(async (send) => {
      try {
        send("done", finished(subject, cached));
      } catch (error) {
        console.error("research cache replay failed", key, error);
        send("error", { message: "The saved guide couldn't be loaded. Try again." });
      }
    });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return refuse(503, "not_configured", "Live research isn't switched on for this deployment.");
  }
  if (inFlight >= MAX_IN_FLIGHT) {
    return refuse(503, "busy", "Other research is running right now. Try again in a minute.", { "retry-after": "60" });
  }
  const decision = limiter(clientKey(request));
  if (!decision.allowed) {
    const minutes = Math.ceil(decision.retryAfterSeconds / 60);
    return refuse(429, "rate_limited", `That's ${RUNS_PER_HOUR} researches this hour. Try again in ${minutes} minutes.`, {
      "retry-after": String(decision.retryAfterSeconds),
    });
  }
  const everyone = globalLimiter("all");
  if (!everyone.allowed) {
    return refuse(503, "busy", "This demo has run its research quota for the hour. Try again later.", {
      "retry-after": String(everyone.retryAfterSeconds),
    });
  }
  const spend = budget.reserve(WORST_CASE_RUN_USD);
  if (!spend) {
    return refuse(503, "budget", "Today's research budget is used up. Try again tomorrow.");
  }

  client ??= new Anthropic();
  const anthropic = client;
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(TIME_LIMIT_MS)]);

  inFlight += 1;
  return stream(
    async (send) => {
      let completed = false;
      try {
        const result = await runResearch({
          client: anthropic,
          subject,
          signal,
          onEvent: (e) => send(e.type, e),
          onCost: (usd) => spend.add(usd),
        });
        completed = true;
        cache.set(key, result);
        send("done", finished(subject, result));
      } catch (error) {
        // A model call that failed or was cut off still cost something: charge the reservation.
        completed = error instanceof ResearchError;
        console.error("research failed", key, error);
        send("error", { message: failureMessage(error) });
      } finally {
        spend.settle(completed);
        inFlight -= 1;
      }
    },
    () => abort.abort(),
  );
}

function stream(run: (send: (event: string, data: unknown) => void) => Promise<void>, onCancel?: () => void) {
  const encoder = new TextEncoder();
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (open) controller.enqueue(encoder.encode(sseFrame(event, data)));
      };
      await run(send);
      if (open) controller.close();
      open = false;
    },
    cancel() {
      open = false;
      onCancel?.();
    },
  });
  return new Response(body, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
