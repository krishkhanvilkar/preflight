/**
 * One JSON-returning chat call to any OpenAI-compatible endpoint, over plain fetch. The default
 * is Google's Gemini API on its free tier; Groq, OpenRouter or a local server work by setting
 * LLM_BASE_URL and LLM_MODEL. No SDK, no paid account.
 */

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
/** Listed as "Free of charge" on the Gemini API free tier (ai.google.dev/gemini-api/docs/pricing). */
export const GEMINI_DEFAULT_MODEL = "gemini-3.8-flash";

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Sent as reasoning_effort. Gemini 3 can't switch thinking off, so the default asks for little. */
  reasoningEffort: string | null;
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
      else if (error.kind === "unavailable") await wait(req.retryDelayMs ?? RETRY_DELAY_MS, req.signal);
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
