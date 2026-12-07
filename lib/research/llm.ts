/**
 * One JSON-returning chat call to any OpenAI-compatible endpoint, over plain fetch. The default
 * is Google's Gemini API on its free tier; Groq, OpenRouter or a local server work by setting
 * LLM_BASE_URL and LLM_MODEL. No SDK, no paid account.
 */

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
/**
 * Listed as "Free of charge" on the Gemini API free tier (ai.google.dev/gemini-api/docs/pricing).
 * Flash Lite goes first because it answers: it finished 15 of 15 eval runs in 5 to 7 s, with 500
 * free requests a day. See evals/runs for the scored runs behind every model choice here.
 */
export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Sent as reasoning_effort. Gemini 3 can't switch thinking off, so the default asks for little. */
  reasoningEffort: string | null;
  /**
   * This model's share of a run when another model is next in line. Unset means the fast-model
   * shares in pipeline.ts. A slow model that gets the fast share is cut off while still thinking.
   */
  timeouts?: { plan: number; write: number };
  /** A slower, more thorough model: after a fast model's draft, it writes the guide again. */
  deep?: boolean;
}

type Env = Record<string, string | undefined>;

/** The model settings from the environment, or null when live research isn't configured. */
export function llmConfigFromEnv(env: Env = process.env): LlmConfig | null {
  const apiKey = env.LLM_API_KEY?.trim();
  if (!apiKey) return null;
  const custom = env.LLM_BASE_URL?.trim();
  const baseUrl = custom ? (custom.endsWith("/") ? custom : `${custom}/`) : GEMINI_BASE_URL;
  const isGemini = baseUrl === GEMINI_BASE_URL;
  const model = env.LLM_MODEL?.trim() || (isGemini ? GEMINI_DEFAULT_MODEL : "");
  if (!model) return null;
  return { baseUrl, apiKey, model, reasoningEffort: env.LLM_REASONING_EFFORT?.trim() || (isGemini ? "low" : null) };
}

/**
 * NVIDIA's hosted open models (build.nvidia.com): a free, rate-limited key, OpenAI-compatible.
 * Nemotron 3 Ultra is the default because it was the most accurate model scored: 26 to 27 of 31
 * hand-checked facts with none wrong, and it finished 15 of 15 runs, in 50 to 90 s. Kimi K3.1 Pro
 * and Step 5 preview finished none in December 2026. `npm run eval` reruns that comparison.
 */
export const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1/";
export const NVIDIA_DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b";
/** Nemotron plans in about 10 s and writes in 40 to 110 s: its share when a model is behind it. */
export const NVIDIA_TIMEOUTS = { plan: 30_000, write: 120_000 };
/**
 * Tried last. The newest Flash, but in the December 2026 eval it finished 0 of 10 runs (overloaded,
 * then its 20-a-day free quota), so it backs the others up instead of leading.
 */
export const GEMINI_LAST_MODEL = "gemini-3.8-flash";

const list = (value: string) =>
  value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Every model live research may use, in the order to try them; empty when none is configured.
 * 1. The LLM_* model (Gemini Flash Lite): a draft in seconds.
 * 2. NVIDIA's open models, when that key is set: slower and more accurate. They also write the
 *    second, deeper pass after a fast draft.
 * 3. LLM_FALLBACK_MODELS (Gemini 3.8 Flash), last.
 * Free tiers get overloaded at different times, so a call falls through to the next model rather
 * than failing.
 */
export function llmChainFromEnv(env: Env = process.env): LlmConfig[] {
  const chain: LlmConfig[] = [];
  const add = (config: LlmConfig) => {
    if (!chain.some((c) => c.baseUrl === config.baseUrl && c.model === config.model)) chain.push(config);
  };
  const primary = llmConfigFromEnv(env);
  if (primary) add(primary);
  const nvidiaKey = env.NVIDIA_API_KEY?.trim();
  if (nvidiaKey) {
    for (const model of list(env.NVIDIA_MODELS ?? NVIDIA_DEFAULT_MODEL)) {
      add({ baseUrl: NVIDIA_BASE_URL, apiKey: nvidiaKey, model, reasoningEffort: null, timeouts: NVIDIA_TIMEOUTS, deep: true });
    }
  }
  if (primary) {
    const isGemini = primary.baseUrl === GEMINI_BASE_URL;
    const later = env.LLM_FALLBACK_MODELS !== undefined ? list(env.LLM_FALLBACK_MODELS) : isGemini && !env.LLM_MODEL?.trim() ? [GEMINI_LAST_MODEL] : [];
    for (const model of later) add({ ...primary, model });
  }
  return chain;
}

/**
 * Remembers which models just failed for reasons that last, so the next runs skip them for a while
 * instead of each paying the wait. A used-up quota or a refused key lasts: those get the full
 * cooldown. Overload and slowness pass within a minute or so, and benching the fast model longer
 * would cost every reader the quick draft. One per server instance.
 */
export function createModelCooldown(cooldownMs: number, now: () => number = Date.now, briefMs = Math.min(cooldownMs, 60_000)) {
  const until = new Map<string, number>();
  return {
    isCooling: (model: string) => (until.get(model) ?? 0) > now(),
    failed: (model: string, reason = "rate_limited") =>
      void until.set(model, now() + (reason === "rate_limited" || reason === "auth" ? cooldownMs : briefMs)),
    answered: (model: string) => void until.delete(model),
  };
}
export type ModelCooldown = ReturnType<typeof createModelCooldown>;

export type LlmFailure = "auth" | "rate_limited" | "unavailable" | "rejected" | "refused" | "truncated" | "bad_json";

const MESSAGES: Record<LlmFailure, string> = {
  auth: "The model provider rejected this deployment's API key.",
  rate_limited: "The free model quota is used up for the moment. Try again in a minute.",
  unavailable: "The model provider isn't responding. Try again in a minute.",
  rejected: "The model provider rejected the request.",
  refused: "The model declined to answer.",
  truncated: "The model ran out of room before it finished.",
  bad_json: "The model's answer wasn't valid JSON.",
};

/** A failed model call. The message is safe to show a user; `detail` is for server logs. */
export class LlmError extends Error {
  readonly kind: LlmFailure;
  readonly status?: number;
  readonly detail?: string;

  constructor(kind: LlmFailure, status?: number, detail?: string) {
    super(MESSAGES[kind]);
    this.name = "LlmError";
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

export interface JsonRequest {
  config: LlmConfig;
  /** Schema name, required by the json_schema response format. */
  name: string;
  schema: object;
  system: string;
  user: string;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  /** Wait before retrying a provider that is down. Tests set 0. */
  retryDelayMs?: number;
  /** False when another model is next in line: an outage then fails at once rather than waiting. */
  retryUnavailable?: boolean;
}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1_500;
type Mode = "schema" | "json";

/**
 * Asks for output matching `schema` and returns it parsed but unvalidated: callers check the
 * shape in code. Strict JSON Schema first. A provider that rejects the request (HTTP 400) gets one
 * retry in plain JSON mode with the schema written into the prompt; one that is down gets a retry
 * after a short wait. Auth, quota and refusals are never retried.
 */
export async function completeJson(req: JsonRequest): Promise<unknown> {
  let mode: Mode = "schema";
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await callOnce(req, mode);
    } catch (error) {
      if (!(error instanceof LlmError) || attempt >= MAX_ATTEMPTS) throw error;
      if (error.kind === "rejected" && mode === "schema") mode = "json";
      else if (error.kind === "unavailable" && req.retryUnavailable !== false) await wait(req.retryDelayMs ?? RETRY_DELAY_MS, req.signal);
      else throw error;
    }
  }
}

async function callOnce(req: JsonRequest, mode: Mode): Promise<unknown> {
  const { config } = req;
  const system =
    mode === "schema"
      ? req.system
      : `${req.system}\n\nReply with a single JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(req.schema)}`;
  const body = {
    model: config.model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: req.user },
    ],
    response_format:
      mode === "schema"
        ? { type: "json_schema", json_schema: { name: req.name, schema: req.schema, strict: true } }
        : { type: "json_object" },
    ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
  };

  let res: Response;
  try {
    res = await (req.fetch ?? fetch)(`${config.baseUrl}chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: req.signal,
    });
  } catch (error) {
    // The caller's own abort or timeout stays as it is, so it can tell that apart from an outage.
    if (req.signal?.aborted) throw error;
    throw new LlmError("unavailable", undefined, error instanceof Error ? error.message : String(error));
  }

  if (!res.ok) {
    // Some providers echo part of the key in error bodies. This detail only goes to server logs.
    const detail = (await res.text().catch(() => "")).replaceAll(config.apiKey, "[redacted]").slice(0, 500);
    throw new LlmError(failureFor(res.status, detail), res.status, detail);
  }

  const data = (await res.json().catch((error: unknown) => {
    // A timeout while the body streams in is the caller's abort, not bad JSON.
    if (req.signal?.aborted) throw error;
    return null;
  })) as {
    choices?: { finish_reason?: string; message?: { content?: unknown; refusal?: unknown } }[];
  } | null;
  const choice = data?.choices?.[0];
  if (!choice) throw new LlmError("bad_json", res.status, "response had no choices");
  if (choice.message?.refusal || choice.finish_reason === "content_filter") throw new LlmError("refused", res.status);
  if (choice.finish_reason === "length") throw new LlmError("truncated", res.status);
  return parseJsonText(typeof choice.message?.content === "string" ? choice.message.content : "");
}

function failureFor(status: number, detail: string): LlmFailure {
  if (status === 401 || status === 403) return "auth";
  // Gemini answers a bad key with 400 INVALID_ARGUMENT rather than 401.
  if (status === 400 && /api[ _-]?key/i.test(detail)) return "auth";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "unavailable";
  return "rejected";
}

/** JSON text to a value. Tolerates a Markdown code fence, which plain JSON mode sometimes adds. */
export function parseJsonText(text: string): unknown {
  const unfenced = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(unfenced);
  } catch {
    throw new LlmError("bad_json", undefined, text.slice(0, 200));
  }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}
