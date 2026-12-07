import { describe, expect, test } from "vitest";
import { GEMINI_BASE_URL, LlmError, NVIDIA_BASE_URL, completeJson, createModelCooldown, llmChainFromEnv, llmConfigFromEnv, parseJsonText, type LlmConfig } from "./llm.ts";

const config: LlmConfig = { baseUrl: GEMINI_BASE_URL, apiKey: "test-key", model: "gemini-3.8-flash", reasoningEffort: "low" };
const schema = { type: "object", properties: { a: { type: "number" } }, required: ["a"], additionalProperties: false };

const reply = (content: string, finish_reason = "stop") =>
  Response.json({ choices: [{ finish_reason, message: { role: "assistant", content } }] });
const status = (code: number, text = "error") => new Response(text, { status: code });

/** A fetch that answers with each response in turn and records what it was sent. */
function scripted(...responses: (() => Response)[]) {
  const sent: { url: string; init: RequestInit; body: Record<string, unknown> }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(input), init: init ?? {}, body: JSON.parse(String(init?.body)) });
    const next = responses.shift();
    if (!next) throw new Error("no more scripted responses");
    return next();
  }) as typeof fetch;
  return { impl, sent };
}

const ask = (impl: typeof fetch) =>
  completeJson({ config, name: "thing", schema, system: "Be exact.", user: "Give a.", fetch: impl, retryDelayMs: 0 });

describe("llmChainFromEnv", () => {
  const ids = (env: Record<string, string>) => llmChainFromEnv(env).map((c) => `${c.baseUrl === NVIDIA_BASE_URL ? "nvidia" : "gemini"}:${c.model}`);

  test("is empty with no key at all", () => {
    expect(llmChainFromEnv({})).toEqual([]);
  });

  test("drafts with Flash Lite, deepens with NVIDIA's open model, and keeps 3.8 Flash last", () => {
    expect(ids({ NVIDIA_API_KEY: "n", LLM_API_KEY: "g" })).toEqual(["gemini:gemini-3.5-flash-lite", "nvidia:nvidia/nemotron-3-ultra-550b-a55b", "gemini:gemini-3.8-flash"]);
    expect(ids({ NVIDIA_API_KEY: "n" })).toEqual(["nvidia:nvidia/nemotron-3-ultra-550b-a55b"]);
    expect(ids({ LLM_API_KEY: "g" })).toEqual(["gemini:gemini-3.5-flash-lite", "gemini:gemini-3.8-flash"]);
  });

  test("lets each provider's models be listed, and skips repeats", () => {
    expect(
      ids({ NVIDIA_API_KEY: "n", NVIDIA_MODELS: "a/one, b/two, a/one", LLM_API_KEY: "g", LLM_FALLBACK_MODELS: "gemini-3.5-flash-lite, gemini-x" }),
    ).toEqual(["gemini:gemini-3.5-flash-lite", "nvidia:a/one", "nvidia:b/two", "gemini:gemini-x"]);
    expect(ids({ LLM_API_KEY: "g", LLM_FALLBACK_MODELS: "" })).toEqual(["gemini:gemini-3.5-flash-lite"]);
    expect(ids({ LLM_API_KEY: "g", LLM_MODEL: "gemini-3.8-flash" })).toEqual(["gemini:gemini-3.8-flash"]);
  });

  test("sends no reasoning setting to NVIDIA, and keeps each key with its own provider", () => {
    const [gemini, nvidia, last] = llmChainFromEnv({ NVIDIA_API_KEY: "n", LLM_API_KEY: "g" });
    expect(nvidia).toMatchObject({ apiKey: "n", reasoningEffort: null });
    expect(gemini).toMatchObject({ apiKey: "g", reasoningEffort: "low" });
    expect(last).toMatchObject({ apiKey: "g", reasoningEffort: "low" });
  });

  test("gives NVIDIA's slower model a longer share of the time than the fast models", () => {
    const [gemini, nvidia] = llmChainFromEnv({ NVIDIA_API_KEY: "n", LLM_API_KEY: "g" });
    expect(gemini.timeouts).toBeUndefined();
    expect(nvidia.timeouts?.write).toBeGreaterThan(60_000);
  });
});

describe("createModelCooldown", () => {
  test("benches a model out of quota or refused for the full time, but an overloaded or slow one only briefly", () => {
    let now = 0;
    const cooldown = createModelCooldown(600_000, () => now, 60_000);
    cooldown.failed("quota", "rate_limited");
    cooldown.failed("busy", "unavailable");
    cooldown.failed("slow", "timeout");
    now = 60_001;
    expect(cooldown.isCooling("quota")).toBe(true);
    expect(cooldown.isCooling("busy")).toBe(false);
    expect(cooldown.isCooling("slow")).toBe(false);
  });

  test("skips a model that just failed until the cooldown ends, and forgets it once it answers", () => {
    let now = 1_000;
    const cooldown = createModelCooldown(60_000, () => now);
    expect(cooldown.isCooling("m")).toBe(false);
    cooldown.failed("m");
    expect(cooldown.isCooling("m")).toBe(true);
    now += 60_001;
    expect(cooldown.isCooling("m")).toBe(false);
    cooldown.failed("m");
    cooldown.answered("m");
    expect(cooldown.isCooling("m")).toBe(false);
  });
});

describe("llmConfigFromEnv", () => {
  test("is off without a key", () => {
    expect(llmConfigFromEnv({})).toBeNull();
    expect(llmConfigFromEnv({ LLM_API_KEY: "  " })).toBeNull();
  });

  test("defaults to Gemini's free model with low reasoning effort", () => {
    expect(llmConfigFromEnv({ LLM_API_KEY: "k" })).toEqual({ ...config, apiKey: "k", model: "gemini-3.5-flash-lite" });
  });

  test("needs a model name for any other provider, and adds the trailing slash", () => {
    expect(llmConfigFromEnv({ LLM_API_KEY: "k", LLM_BASE_URL: "https://api.groq.com/openai/v1" })).toBeNull();
    expect(llmConfigFromEnv({ LLM_API_KEY: "k", LLM_BASE_URL: "https://api.groq.com/openai/v1", LLM_MODEL: "llama-3.3-70b-versatile" })).toEqual({
      baseUrl: "https://api.groq.com/openai/v1/",
      apiKey: "k",
      model: "llama-3.3-70b-versatile",
      reasoningEffort: null,
    });
  });
});

describe("completeJson", () => {
  test("asks for strict JSON Schema output and returns the parsed object", async () => {
    const { impl, sent } = scripted(() => reply('{"a":1}'));
    expect(await ask(impl)).toEqual({ a: 1 });
    expect(sent[0].url).toBe(`${GEMINI_BASE_URL}chat/completions`);
    expect((sent[0].init.headers as Record<string, string>).authorization).toBe("Bearer test-key");
    expect(sent[0].body).toMatchObject({
      model: "gemini-3.8-flash",
      reasoning_effort: "low",
      response_format: { type: "json_schema", json_schema: { name: "thing", schema, strict: true } },
    });
  });

  test("falls back to plain JSON mode, with the schema in the prompt, when the schema is rejected", async () => {
    const { impl, sent } = scripted(
      () => status(400, "Invalid JSON payload: anyOf is not supported"),
      () => reply('```json\n{"a":2}\n```'),
    );
    expect(await ask(impl)).toEqual({ a: 2 });
    expect(sent[1].body.response_format).toEqual({ type: "json_object" });
    const system = (sent[1].body.messages as { content: string }[])[0].content;
    expect(system).toContain(JSON.stringify(schema));
  });

  test("retries once a provider that is down, then succeeds", async () => {
    const { impl, sent } = scripted(() => status(503), () => reply('{"a":3}'));
    expect(await ask(impl)).toEqual({ a: 3 });
    expect(sent).toHaveLength(2);
  });

  test("hands an outage straight back when another model is next in line", async () => {
    const { impl, sent } = scripted(() => status(503), () => reply('{"a":3}'));
    const error = await completeJson({ config, name: "thing", schema, system: "s", user: "u", fetch: impl, retryDelayMs: 0, retryUnavailable: false }).catch((e: unknown) => e);
    expect((error as LlmError).kind).toBe("unavailable");
    expect(sent).toHaveLength(1);
  });

  test("never retries a bad key or a spent quota", async () => {
    for (const [response, kind] of [
      [() => status(401), "auth"],
      [() => status(400, '{"error":{"message":"API key not valid. Please pass a valid API key."}}'), "auth"],
      [() => status(429), "rate_limited"],
    ] as const) {
      const { impl, sent } = scripted(response, () => reply('{"a":9}'));
      const error = await ask(impl).catch((e: unknown) => e);
      expect(error, kind).toBeInstanceOf(LlmError);
      expect((error as LlmError).kind).toBe(kind);
      expect(sent).toHaveLength(1);
    }
  });

  test("reports an answer cut off by the token limit, or refused, instead of parsing it", async () => {
    const cut = await ask(scripted(() => reply('{"a":', "length")).impl).catch((e: unknown) => e);
    expect((cut as LlmError).kind).toBe("truncated");
    const refused = await ask(scripted(() => reply("", "content_filter")).impl).catch((e: unknown) => e);
    expect((refused as LlmError).kind).toBe("refused");
  });

  test("gives up after three attempts", async () => {
    const { impl, sent } = scripted(() => status(500), () => status(502), () => status(503), () => reply('{"a":1}'));
    expect(((await ask(impl).catch((e: unknown) => e)) as LlmError).kind).toBe("unavailable");
    expect(sent).toHaveLength(3);
  });

  test("passes the caller's own abort through untouched", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("stopped", "AbortError"));
    const impl = (async (_: unknown, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return reply('{"a":1}');
    }) as typeof fetch;
    const error = await completeJson({ config, name: "t", schema, system: "", user: "", fetch: impl, signal: controller.signal }).catch(
      (e: unknown) => e,
    );
    expect(error).not.toBeInstanceOf(LlmError);
    expect((error as Error).name).toBe("AbortError");
  });

  test("never puts the API key in an error a user could see", async () => {
    const error = (await ask(scripted(() => status(401, "denied")).impl).catch((e: unknown) => e)) as LlmError;
    expect(`${error.message} ${error.detail}`).not.toContain("test-key");
  });
});

describe("parseJsonText", () => {
  test("rejects text that isn't JSON", () => {
    expect(() => parseJsonText("Sure! Here is the guide.")).toThrow(LlmError);
  });
});
