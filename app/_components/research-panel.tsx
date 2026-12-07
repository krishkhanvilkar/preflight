"use client";

import { useEffect, useRef, useState } from "react";
import type { ResearchEvent, ResearchResult } from "@/lib/research/pipeline.ts";
import { researchedGuideAsMarkdown } from "@/lib/research/markdown.ts";
import { failureWhy, modelName } from "@/lib/research/model-names.ts";
import { parseSseFrames } from "@/lib/research/request.ts";
import { CopyButton } from "./copy-button.tsx";
import { ResearchedGuide } from "./researched-guide.tsx";

type Subject = { slug: string } | { name: string };
type Finished = { result: ResearchResult; share: string | null };
/** Seconds from pressing the button to the draft, and to the finished guide. */
type Timing = { draft?: number; done?: number };

type State =
  | { status: "idle" }
  | { status: "running"; log: ResearchEvent[] }
  | { status: "drafted"; draft: Finished; deepModel: string; since: number; timing: Timing }
  | { status: "done"; final: Finished; timing: Timing; note?: string }
  | { status: "failed"; message: string; log: ResearchEvent[] };

const hostAndPath = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

function describeFetch(e: Extract<ResearchEvent, { type: "fetch" }>): string {
  const url = hostAndPath(e.url);
  if (!e.ok) return `Couldn't read ${url}`;
  if (!e.landed) return `Read ${url}`;
  if (e.duplicate) return `${url} redirects to ${hostAndPath(e.landed)}, already read`;
  return `Read ${url}, which redirects to ${hostAndPath(e.landed)}`;
}

function describe(e: ResearchEvent): string {
  if (e.type === "plan") return `Reading the developer docs on ${e.domains.join(", ")}`;
  if (e.type === "fetch") return describeFetch(e);
  if (e.type === "fallback") return `${modelName(e.from)} ${failureWhy(e.reason)}, so ${modelName(e.to)} is taking over`;
  if (e.type === "writing") return `Writing the guide from ${e.pages} ${e.pages === 1 ? "page" : "pages"}`;
  if (e.type === "deepening") return `${modelName(e.model)} is writing it again to check it`;
  return "Draft ready";
}

const seconds = (since: number) => Math.round((Date.now() - since) / 1000);

/** A guide researched ahead of time (data/guides.json), shown until the reader asks for a fresh run. */
type Stored = { result: ResearchResult; researchedOn: string };

/** Runs the research through /api/research: progress, then a fast draft, then the checked guide. */
export function ResearchPanel({ subject, name, stored }: { subject: Subject; name: string; stored?: Stored }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const log = useRef<ResearchEvent[]>([]);

  async function run() {
    const started = Date.now();
    const timing: Timing = {};
    let draft: Finished | null = null;
    log.current = [];
    setState({ status: "running", log: [] });
    // Once a draft is on screen, a failure keeps it there with a note instead of taking it away.
    const fail = (message: string) =>
      draft
        ? setState({ status: "done", final: draft, timing, note: `The second check stopped: ${message}` })
        : setState({ status: "failed", message, log: log.current });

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
          timing.done = seconds(started);
          return setState({ status: "done", final: data as Finished, timing });
        }
        if (event === "error") return fail((data as { message: string }).message);
        if (event === "draft") {
          draft = data as Finished;
          timing.draft = seconds(started);
          continue;
        }
        const e = data as ResearchEvent;
        log.current = [...log.current, e];
        if (e.type === "deepening" && draft) setState({ status: "drafted", draft, deepModel: e.model, since: Date.now(), timing });
        else if (!draft) setState({ status: "running", log: log.current });
      }
    }
    fail("The research stopped before it finished. Try again.");
  }

  if (state.status === "drafted" || state.status === "done") {
    const shown = state.status === "drafted" ? state.draft : state.final;
    return (
      <div className="space-y-8">
        {state.status === "drafted" ? (
          <Checking model={state.deepModel} draftModel={state.draft.result.model} pages={state.draft.result.retrievedUrls.length} since={state.since} />
        ) : (
          <Toolbar name={name} finished={shown} timing={state.timing} note={state.note} />
        )}
        <div className={state.status === "drafted" ? "opacity-80" : undefined}>
          <ResearchedGuide name={name} research={shown.result} />
        </div>
      </div>
    );
  }

  if (state.status === "idle" && stored) {
    const pages = stored.result.retrievedUrls.length;
    return (
      <div className="space-y-8">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton text={researchedGuideAsMarkdown(name, stored.result)} label="Copy as Markdown" />
            <button
              type="button"
              onClick={run}
              className="rounded-sm border border-ink px-3 py-1.5 text-sm font-medium hover:bg-ink hover:text-paper"
            >
              Research again
            </button>
          </div>
          <p className="max-w-3xl text-sm text-muted">
            Researched ahead of time on {stored.researchedOn} by {modelName(stored.result.model)}, from {pages}{" "}
            {pages === 1 ? "page" : "pages"} of {name}&apos;s docs. No person has followed it on the console yet. Research
            again to read the docs as they are today, live, in one to two minutes.
          </p>
        </div>
        <ResearchedGuide name={name} research={stored.result} />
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
        {running && entries.length === 0 && <p className="text-muted">Finding the docs. A first draft usually takes under 20 seconds.</p>}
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
      {stored && (
        <div className="space-y-4 pt-4">
          <p className="max-w-3xl text-sm text-muted">
            {state.status === "failed" ? "The fresh run didn't finish, so this is" : "Until the fresh run finishes, this is"} the
            guide researched on {stored.researchedOn}.
          </p>
          <div className="opacity-80">
            <ResearchedGuide name={name} research={stored.result} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Shown above the draft while the deeper model rewrites it. */
function Checking({ model, draftModel, pages, since }: { model: string; draftModel: string; pages: number; since: number }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setElapsed(seconds(since)), 1000);
    return () => clearInterval(timer);
  }, [since]);
  return (
    <div aria-live="polite" className="max-w-3xl border-l-4 border-[var(--v-managed)] bg-surface px-4 py-3 text-sm leading-relaxed">
      <p className="font-medium">
        This is {modelName(draftModel)}&apos;s fast draft. {modelName(model)} is writing the guide again from the same{" "}
        {pages} {pages === 1 ? "page" : "pages"} to check it.
      </p>
      <p className="text-muted">
        <span className="tabular-nums">{elapsed} s</span> so far; it usually takes one to two minutes. The guide updates here, with
        what changed.
      </p>
    </div>
  );
}

function Toolbar({ name, finished, timing, note }: { name: string; finished: Finished; timing: Timing; note?: string }) {
  const shareUrl = finished.share && typeof window !== "undefined" ? new URL(finished.share, window.location.origin).href : null;
  const times = [timing.draft !== undefined && `draft in ${timing.draft} s`, timing.done !== undefined && `finished in ${timing.done} s`].filter(Boolean);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <CopyButton text={researchedGuideAsMarkdown(name, finished.result)} label="Copy as Markdown" />
        {shareUrl && <CopyButton text={shareUrl} label="Copy share link" />}
        {times.length > 0 && <span className="text-sm text-muted">Researched live: {times.join(", ")}.</span>}
      </div>
      {note && <p className="text-sm text-[var(--v-unknown)]">{note}</p>}
    </div>
  );
}
