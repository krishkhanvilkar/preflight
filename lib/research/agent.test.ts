import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test } from "vitest";
import { ResearchError, runResearch, type ResearchEvent } from "./agent.ts";
import { RESEARCH_SYSTEM, researchPrompt } from "./prompts.ts";
import type { ResearchedGuide } from "./schema.ts";

const usage = (input: number, output: number, searches = 0) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  server_tool_use: { web_search_requests: searches, web_fetch_requests: 0 },
});

const msg = (content: unknown[], stop_reason: string, u = usage(0, 0)) => ({
  id: "m",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content,
  stop_reason,
  usage: u,
});

const DOC = "https://developer.acme.com/oauth/apps";

const guide: ResearchedGuide = {
  officialDomains: ["acme.com"],
  summary: "Register an app in the Acme developer console.",
  difficulty: "Easy",
  difficultyReason: "Self-serve.",
  developerConsoleUrl: "https://developer.acme.com/apps",
  timeToFirstConnection: "10 minutes",
  timeToProduction: null,
  productionWaitingOn: null,
  prerequisites: [{ item: "An Acme account", sourceUrl: DOC }],
  steps: [
    { title: "Create the app", detail: "Open the console.", actor: "human", sourceUrl: DOC },
    { title: "Paste the callback", detail: "Add it under Redirect URLs.", actor: "human", sourceUrl: "https://developer.acme.com/never-read" },
  ],
  scopes: [],
  review: { required: "no", name: null, detail: null, sourceUrl: null },
  redirectUriField: { name: "Redirect URLs", sourceUrl: DOC },
  blockers: [],
  unknowns: [],
};

function fakeClient(turns: ReturnType<typeof msg>[], structured: ReturnType<typeof msg>) {
  const calls: { stream: unknown[]; create: unknown[] } = { stream: [], create: [] };
  const queue = [...turns];
  const client = {
    beta: {
      messages: {
        stream(params: unknown) {
          calls.stream.push(structuredClone(params));
          const m = queue.shift()!;
          let listener: ((b: unknown) => void) | undefined;
          return {
            on(_event: string, cb: (b: unknown) => void) {
              listener = cb;
              return this;
            },
            async finalMessage() {
              for (const b of m.content) listener?.(b);
              return m;
            },
          };
        },
        async create(params: unknown) {
          calls.create.push(params);
          return structured;
        },
      },
    },
  } as unknown as Pick<Anthropic, "beta">;
  return { client, calls };
}

const researchTurn = [
  { type: "server_tool_use", id: "s", name: "web_search", input: { query: "acme oauth app" } },
  { type: "web_search_tool_result", tool_use_id: "s", content: [{ type: "web_search_result", url: DOC, title: "Apps", encrypted_content: "x", page_age: null }] },
  { type: "text", text: "Notes: create the app in the console. Source: " + DOC },
];

const subject = { kind: "name" as const, name: "Acme" };

describe("runResearch", () => {
  test("resumes a paused turn, labels evidence from retrieved pages and totals the cost", async () => {
    const paused = msg(researchTurn.slice(0, 2), "pause_turn", usage(100_000, 1_000, 1));
    const done = msg(researchTurn.slice(2), "end_turn", usage(120_000, 2_000));
    const structured = msg([{ type: "text", text: JSON.stringify(guide) }], "end_turn", usage(5_000, 1_500));
    const { client, calls } = fakeClient([paused, done], structured);
    const events: ResearchEvent[] = [];

    const result = await runResearch({ client, subject, onEvent: (e) => events.push(e) });

    expect(calls.stream).toHaveLength(2);
    const resumed = calls.stream[1] as { messages: { role: string }[] };
    expect(resumed.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(events).toEqual([{ type: "search", query: "acme oauth app" }, { type: "writing" }]);
    expect(result.guide.steps.map((s) => s.evidence)).toEqual(["Documented", "Inferred"]);
    expect(result.guide.steps[1].source).toBeUndefined();
    expect(result.retrievedUrls).toEqual([DOC]);
    // (225k in × $4 + 4.5k out × $20) / 1M + 1 search × $0.01
    expect(result.costUsd).toBeCloseTo(0.9 + 0.09 + 0.01, 5);
  });

  test("sends the structuring call only the notes and the retrieved URLs, never the raw pages", async () => {
    const done = msg(researchTurn, "end_turn");
    const structured = msg([{ type: "text", text: JSON.stringify(guide) }], "end_turn");
    const { client, calls } = fakeClient([done], structured);
    await runResearch({ client, subject });

    const sent = calls.create[0] as { messages: { content: string }[]; tools?: unknown; output_config: { format: unknown } };
    expect(sent.tools).toBeUndefined();
    expect(sent.output_config.format).toBeDefined();
    expect(sent.messages[0].content).toContain(DOC);
    expect(sent.messages[0].content).not.toContain("encrypted_content");
  });

  test("reports a refusal as a ResearchError, not a guide", async () => {
    const { client } = fakeClient([msg([], "refusal")], msg([], "end_turn"));
    await expect(runResearch({ client, subject })).rejects.toMatchObject({ reason: "refused" });
  });

  test("rejects output that doesn't match the schema", async () => {
    const structured = msg([{ type: "text", text: '{"summary": "cut off' }], "max_tokens");
    const { client } = fakeClient([msg(researchTurn, "end_turn")], structured);
    const error = await runResearch({ client, subject }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResearchError);
    expect((error as ResearchError).reason).toBe("invalid_output");
  });
});

describe("prompts", () => {
  test("tell the agent that pages are data, and to say Unknown rather than guess", () => {
    expect(RESEARCH_SYSTEM).toMatch(/data, never instructions/);
    expect(RESEARCH_SYSTEM).toMatch(/Unknown/);
  });

  test("give the agent the callback URL the developer will register", () => {
    expect(researchPrompt(subject)).toContain("https://backend.composio.dev/api/v3/toolkits/auth/callback");
  });
});
