import Link from "next/link";
import type { ResearchResult, SecondPass } from "@/lib/research/pipeline.ts";
import { callbackFor } from "@/lib/composio.ts";
import { estimateEffort, type Estimate } from "@/lib/research/effort.ts";
import { pagesRead } from "@/lib/research/markdown.ts";
import { failureWhy, modelName } from "@/lib/research/model-names.ts";
import { EvidenceTag } from "./evidence-tag.tsx";

const REVIEW_TEXT = { yes: "Required", no: "Not required", unknown: "Not stated in the docs" } as const;

const shortUrl = (url: string) => url.replace(/^https:\/\//, "").replace(/\/$/, "");

/** The agent's guide. Every sourced line shows how it's known; nothing here is marked verified. */
export function ResearchedGuide({ name, research }: { name: string; research: ResearchResult }) {
  const g = research.guide;
  const effort = estimateEffort(g);
  const facts: [string, React.ReactNode][] = [
    ["Difficulty", `${g.difficulty}. ${g.difficultyReason}`],
    ["First connection", <Timed key="first" estimate={effort.firstConnection} />],
    ["Production", <Timed key="prod" estimate={effort.production} />],
  ];
  if (effort.split) {
    facts.push([
      "Who does what",
      `${effort.split.human} ${effort.split.human === 1 ? "step needs" : "steps need"} a person in a browser; an agent or script can do ${effort.split.agent}.`,
    ]);
  }
  if (effort.limitedMode) facts.push(["Until approved", effort.limitedMode]);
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
    // Model text often holds a long URL (the callback, a console path) that a phone can't fit on one line.
    <div className="space-y-10 [overflow-wrap:anywhere]">
      <div className="space-y-4">
        <p className="max-w-2xl text-lg leading-relaxed">{g.summary}</p>
        <dl className="grid max-w-3xl grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      {research.secondPass && <SecondPassNote pass={research.secondPass} model={research.model} pages={research.retrievedUrls.length} />}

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
            <li key={`${i}-${s.title}`} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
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
            {g.redirectUriField.takes === "domain" ? "Enter" : "Paste"}{" "}
            <code className="font-mono text-sm break-all">{callbackFor(g.redirectUriField.takes)}</code> into{" "}
            {g.redirectUriField.name ? <strong>{g.redirectUriField.name}</strong> : "the redirect URI field"}.
            {g.redirectUriField.takes === "domain" ? " The field takes a domain, so enter the host only." : ""}
          </span>
          <EvidenceTag label={g.redirectUriField.name ? g.redirectUriField.evidence : "Unknown"} source={g.redirectUriField.source} />
        </p>
      </Block>

      {g.scopes.length > 0 && (
        <Block title="Scopes">
          {/* A scope name can be a whole sentence, so it never sets the column width: stacked on a phone, capped beside the purpose above that. */}
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] sm:gap-y-2">
            {g.scopes.map((s) => (
              <div key={s.name} className="contents">
                <dt className="mt-2 first:mt-0 sm:mt-0">
                  <code className="font-mono text-sm break-words">{s.name}</code>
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
          Written by {modelName(research.model)} on {new Date(research.researchedAt).toUTCString().slice(0, 16)} from{" "}
          {pagesRead(research.retrievedUrls.length)} our server read on {g.officialDomains.join(", ") || "the vendor's site"}.{" "}
          {g.coverage.documented} of {g.coverage.total} sourced lines trace to one of those pages; the rest are marked
          Inferred. No person has checked this guide yet.
        </p>
        <details>
          <summary className="cursor-pointer">Pages read ({research.retrievedUrls.length})</summary>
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

const BASIS = {
  stated: { tag: "From the docs", tone: "border-ink text-ink" },
  estimated: { tag: "Estimate", tone: "border-[var(--v-register)] text-[var(--v-register)]" },
  unknown: { tag: "Unknown", tone: "border-dashed border-[var(--v-unknown)] text-[var(--v-unknown)]" },
} as const;

/** A duration, whether the docs give it or it is worked out, and the working. */
function Timed({ estimate }: { estimate: Estimate }) {
  const { tag, tone } = BASIS[estimate.basis];
  return (
    <span className="space-y-0.5">
      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span>{estimate.text}</span>
        <span className={`inline-block rounded-sm border px-1.5 py-px text-xs ${tone}`}>{tag}</span>
      </span>
      {estimate.basis !== "stated" && <span className="block text-sm text-muted">{estimate.why}</span>}
    </span>
  );
}

/** What a second, slower model changed when it wrote the guide again from the same pages. */
function SecondPassNote({ pass, model, pages }: { pass: SecondPass; model: string; pages: number }) {
  const draft = modelName(pass.draftModel);
  if (!pass.comparison) {
    return (
      <Block title="Not yet checked by a second model">
        <p className="leading-relaxed">
          This is {draft}&apos;s fast draft. A slower, more thorough model was asked to write it again as a check, but it{" "}
          {failureWhy(pass.failure ?? "")}. In our <Link href="/evals" className="underline">evals</Link> the fast draft got fewer
          of the answer-key facts right, so treat its gaps with more care.
        </p>
      </Block>
    );
  }
  const { changes, agreed } = pass.comparison;
  return (
    <Block title="Checked by a second model">
      <p className="leading-relaxed">
        {draft} drafted this guide in seconds. {modelName(model)} then wrote it again from the same {pagesRead(pages)}, without
        seeing the draft, and this is its version.{" "}
        {agreed.length > 0
          ? `Both say the same about: ${agreed.join(", ")}. Two models agreeing on one page isn't proof, but they read it independently.`
          : "They don't agree on any of the key facts, so check each against its source."}
      </p>
      {changes.length > 0 ? (
        <table className="w-full max-w-3xl border-collapse text-sm">
          <caption className="sr-only">What the second version changed from the draft</caption>
          <thead>
            <tr className="border-b border-rule text-left text-muted">
              <th scope="col" className="py-1.5 pr-4 font-normal">What changed</th>
              <th scope="col" className="py-1.5 pr-4 font-normal">Draft</th>
              <th scope="col" className="py-1.5 font-normal">This version</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((c) => (
              <tr key={c.field} className="border-b border-rule align-baseline">
                <th scope="row" className="py-1.5 pr-4 text-left font-medium">{c.label}</th>
                <td className="py-1.5 pr-4 text-muted break-words">{c.before ?? "Not stated"}</td>
                <td className="py-1.5 break-words">{c.after ?? "Not stated"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-muted">The second version changed none of the key facts.</p>
      )}
    </Block>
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
