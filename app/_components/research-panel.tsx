"use client";

import { useRef, useState } from "react";
import type { ResearchEvent, ResearchResult } from "@/lib/research/pipeline.ts";
import { researchedGuideAsMarkdown } from "@/lib/research/markdown.ts";
import { parseSseFrames } from "@/lib/research/request.ts";
import { CopyButton } from "./copy-button.tsx";
import { ResearchedGuide } from "./researched-guide.tsx";

type Subject = { slug: string } | { name: string };

type State =
  | { status: "idle" }
  | { status: "running"; log: ResearchEvent[] }
  | { status: "done"; result: ResearchResult; share: string | null }
  | { status: "failed"; message: string; log: ResearchEvent[] };

const hostAndPath = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

function describe(e: ResearchEvent): string {
  if (e.type === "plan") return `Reading the developer docs on ${e.domains.join(", ")}`;
  if (e.type === "fetch") return `${e.ok ? "Read" : "Couldn't read"} ${hostAndPath(e.url)}`;
  return `Writing the guide from ${e.pages} ${e.pages === 1 ? "page" : "pages"}`;
}

/** Runs the research through /api/research and shows its progress, then the guide. */
export function ResearchPanel({ subject, name }: { subject: Subject; name: string }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const log = useRef<ResearchEvent[]>([]);

  async function run() {
    log.current = [];
    setState({ status: "running", log: [] });
    const fail = (message: string) => setState({ status: "failed", message, log: log.current });

    let res: Response;
    try {
      res = await fetch("/api/research", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(subject),
      });
    } catch {
      return fail("Couldn't reach the research service. Check your connection and try again.");
    }
    if (!res.ok || !res.body) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return fail(body.error ?? `Research didn't start (${res.status}).`);
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
      if (done) break;
      const { frames, rest } = parseSseFrames(buffer + value);
      buffer = rest;
      for (const { event, data } of frames) {
        if (event === "done") {
          const d = data as { result: ResearchResult; share: string | null };
          return setState({ status: "done", result: d.result, share: d.share });
        }
        if (event === "error") return fail((data as { message: string }).message);
        log.current = [...log.current, data as ResearchEvent];
        setState({ status: "running", log: log.current });
      }
    }
    fail("The research stopped before it finished. Try again.");
  }

  if (state.status === "done") {
    const shareUrl = state.share && typeof window !== "undefined" ? new URL(state.share, window.location.origin).href : null;
    return (
      <div className="space-y-8">
        <div className="flex flex-wrap gap-3">
          <CopyButton text={researchedGuideAsMarkdown(name, state.result)} label="Copy as Markdown" />
          {shareUrl && <CopyButton text={shareUrl} label="Copy share link" />}
        </div>
        <ResearchedGuide name={name} research={state.result} />
      </div>
    );
  }

  const running = state.status === "running";
  const entries = state.status === "idle" ? [] : state.log;
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={run}
        disabled={running}
        className="rounded-sm border border-ink px-4 py-2 text-sm font-medium hover:bg-ink hover:text-paper disabled:opacity-60"
      >
        {running ? "Researching…" : state.status === "failed" ? "Try again" : `Research ${name}'s developer docs`}
      </button>
      <div aria-live="polite" className="space-y-2 text-sm">
        {running && entries.length === 0 && <p className="text-muted">Finding the docs. This usually takes under a minute.</p>}
        {entries.length > 0 && (
          <ol className="max-w-3xl space-y-1 font-mono text-xs text-muted">
            {entries.map((e, i) => (
              <li key={i} className="break-all">
                {describe(e)}
              </li>
            ))}
          </ol>
        )}
        {state.status === "failed" && <p className="text-[var(--v-unknown)]">{state.message}</p>}
      </div>
    </div>
  );
}
