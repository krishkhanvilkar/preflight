import type { ResearchResult } from "@/lib/research/agent.ts";
import { CALLBACK } from "@/lib/composio.ts";
import { EvidenceTag } from "./evidence-tag.tsx";

const REVIEW_TEXT = { yes: "Required", no: "Not required", unknown: "Not stated in the docs" } as const;

const shortUrl = (url: string) => url.replace(/^https:\/\//, "").replace(/\/$/, "");

/** The agent's guide. Every sourced line shows how it's known; nothing here is marked verified. */
export function ResearchedGuide({ name, research }: { name: string; research: ResearchResult }) {
  const g = research.guide;
  const facts: [string, React.ReactNode][] = [
    ["Difficulty", `${g.difficulty}. ${g.difficultyReason}`],
    ["First connection", g.timeToFirstConnection ?? "Not stated in the docs"],
    [
      "Production",
      g.timeToProduction
        ? `${g.timeToProduction}${g.productionWaitingOn ? `, waiting on ${g.productionWaitingOn}` : ""}`
        : "Not stated in the docs",
    ],
  ];
  facts.push([
    "Treated as official",
    g.officialDomains.length ? g.officialDomains.join(", ") : "No vendor domain confirmed, so nothing is marked Documented",
  ]);
  if (g.developerConsoleUrl) {
    facts.push([
      "Developer console",
      <a key="console" href={g.developerConsoleUrl} className="underline break-all" target="_blank" rel="noreferrer">
        {shortUrl(g.developerConsoleUrl)}
      </a>,
    ]);
  }

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <p className="max-w-2xl text-lg leading-relaxed">{g.summary}</p>
        <dl className="grid max-w-3xl grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {g.prerequisites.length > 0 && (
        <Block title="Before you start">
          <ul className="space-y-2">
            {g.prerequisites.map((p) => (
              <li key={p.item} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span>{p.item}</span>
                <EvidenceTag label={p.evidence} source={p.source} />
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title={`Register the app in ${name}`}>
        <ol className="space-y-6">
          {g.steps.map((s, i) => (
            <li key={`${i}-${s.title}`} className="grid grid-cols-[2rem_1fr] gap-x-3">
              <span className="pt-0.5 text-lg font-semibold text-muted tabular-nums">{i + 1}</span>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <h4 className="text-lg font-semibold">{s.title}</h4>
                  <span className="text-xs text-muted">{s.actor === "human" ? "By hand" : "Scriptable"}</span>
                  <EvidenceTag label={s.evidence} source={s.source} />
                </div>
                <p className="leading-relaxed">{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-l-4 border-rule pl-4">
          <span>
            Paste <code className="font-mono text-sm break-all">{CALLBACK.current}</code> into{" "}
            {g.redirectUriField.name ? <strong>{g.redirectUriField.name}</strong> : "the redirect URI field"}.
          </span>
          <EvidenceTag label={g.redirectUriField.name ? g.redirectUriField.evidence : "Unknown"} source={g.redirectUriField.source} />
        </p>
      </Block>

      {g.scopes.length > 0 && (
        <Block title="Scopes">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
            {g.scopes.map((s) => (
              <div key={s.name} className="contents">
                <dt>
                  <code className="font-mono text-sm">{s.name}</code>
                </dt>
                <dd className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span>{s.purpose}</span>
                  <EvidenceTag label={s.evidence} source={s.source} />
                </dd>
              </div>
            ))}
          </dl>
        </Block>
      )}

      <Block title="Review before production">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span>
            {REVIEW_TEXT[g.review.required]}
            {g.review.name ? `: ${g.review.name}` : ""}
            {g.review.detail ? `. ${g.review.detail}` : ""}
          </span>
          <EvidenceTag label={g.review.required === "unknown" ? "Unknown" : g.review.evidence} source={g.review.source} />
        </p>
      </Block>

      {g.blockers.length > 0 && (
        <Block title="What could stop you">
          <ul className="space-y-3">
            {g.blockers.map((b) => (
              <li key={b.blocker}>
                <p>{b.blocker}</p>
                <p className="text-muted">Fallback: {b.fallback}</p>
              </li>
            ))}
          </ul>
        </Block>
      )}

      {g.unknowns.length > 0 && (
        <Block title="The docs didn't say">
          <ul className="list-disc space-y-1 pl-5 text-muted">
            {g.unknowns.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </Block>
      )}

      <footer className="space-y-3 border-t border-rule pt-5 text-sm leading-relaxed text-muted">
        <p>
          Researched by an agent ({research.model}) on {new Date(research.researchedAt).toUTCString().slice(0, 16)}.{" "}
          {g.coverage.documented} of {g.coverage.total} sourced lines trace to a page it read on{" "}
          {g.officialDomains.join(", ") || "the vendor's site"}; the rest are marked Inferred. No person has checked
          this guide yet. Research cost ${research.costUsd.toFixed(2)}.
        </p>
        <details>
          <summary className="cursor-pointer">Pages the agent read ({research.retrievedUrls.length})</summary>
          <ul className="mt-2 space-y-1">
            {research.retrievedUrls.map((u) => (
              <li key={u} className="break-all">
                {u.startsWith("https://") ? (
                  <a href={u} className="underline" target="_blank" rel="noreferrer">
                    {shortUrl(u)}
                  </a>
                ) : (
                  u
                )}
              </li>
            ))}
          </ul>
        </details>
      </footer>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="max-w-3xl space-y-4">
      <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
      {children}
    </section>
  );
}
