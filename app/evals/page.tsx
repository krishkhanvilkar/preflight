import type { Metadata } from "next";
import Link from "next/link";
import summary from "@/evals/summary.json";
import type { LaneSummary } from "@/lib/eval/summary.ts";
import type { Verdict } from "@/lib/eval/score.ts";
import { modelName } from "@/lib/research/model-names.ts";

export const metadata: Metadata = {
  title: "How right are the guides?",
  description: "Every model choice in Preflight was measured: 31 facts taken from five vendors' own docs, and every live guide scored against them.",
};

interface Round {
  id: string;
  date: string;
  title: string;
  note: string;
  lanes: LaneSummary[];
  verdicts: Record<string, Record<string, Record<string, Verdict>>>;
}
const rounds = summary.rounds as unknown as Round[];
const totalFacts = summary.facts.reduce((n, k) => n + k.facts.length, 0);

const laneName = (label: string) => (label === "chain" ? "Deployed chain" : modelName(label));
const current = rounds.find((r) => r.id === "chain-sitemap") ?? null;
const finalists = rounds.find((r) => r.id === "models-3");
const firstRun = rounds.find((r) => r.id === "models-1");
const fixedRun = rounds.find((r) => r.id === "models-2");
const nemotron = (r: Round | undefined) => r?.lanes.find((l) => l.label === "nvidia/nemotron-3-ultra-550b-a55b");

export default function EvalsPage() {
  const deployed = current?.lanes[0];
  const latestGrid = current ?? finalists;
  const before = nemotron(firstRun);
  const after = nemotron(fixedRun);
  const repeat = nemotron(finalists);
  const earlierDraft = rounds.find((r) => r.id === "chain-try-1")?.lanes[0]?.draft ?? null;
  return (
    <article className="space-y-16">
      <header className="max-w-3xl space-y-4">
        <h1 className="text-5xl font-semibold tracking-tight">How right are the guides?</h1>
        <p className="text-lg leading-relaxed text-muted">
          Every model choice here was measured, not assumed. The answer keys hold {totalFacts} facts from the developer docs of{" "}
          {summary.facts.map((k) => k.app).join(", ")}, each with its source page. I ran the real pipeline on those apps and scored every
          guide it wrote. A fact
          is <strong className="font-semibold text-ink">right</strong> when it matches the docs,{" "}
          <strong className="font-semibold text-ink">missed</strong> when the guide leaves it out or says it&apos;s unknown,
          and <strong className="font-semibold text-ink">wrong</strong> when it says something else. Missed is the safe
          failure; wrong is the one that costs a developer a day.
        </p>
      </header>

      {deployed && (
        <section aria-labelledby="now" className="space-y-5">
          <h2 id="now" className="text-2xl font-semibold tracking-tight">
            What a reader gets now
          </h2>
          <dl className={`grid max-w-3xl gap-px overflow-hidden rounded-sm border border-rule bg-rule ${deployed.draft ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            {deployed.draft && (
              <Figure label={`Fast draft, on screen in a median ${Math.round(deployed.draft.medianSeconds)} s`} value={`${deployed.draft.right} of ${deployed.draft.total}`} />
            )}
            <Figure label={`Checked guide, done in a median ${Math.round(deployed.medianSeconds)} s`} value={`${deployed.right} of ${deployed.total}`} />
            <Figure label="Facts stated wrongly" value={String(deployed.wrong)} />
          </dl>
          <p className="max-w-3xl leading-relaxed text-muted">
            Gemini 3.5 Flash Lite writes a draft in seconds, so there is something to read at once. Nemotron 3 Ultra then
            writes the guide again from the same pages, and the page shows what it changed and where the two agree. Gemini
            3.8 Flash is tried last.{" "}
            {deployed.failedRuns > 0 ? `${deployed.failedRuns} of ${deployed.runs} runs failed.` : `All ${deployed.runs} runs finished.`}
          </p>
          {!deployed.draft && (
            <p className="max-w-3xl leading-relaxed text-muted">
              In this round Google&apos;s free tier was congested, so no draft arrived in time and Nemotron wrote every guide;
              the page says so while it waits. The figures above are that worst case.
              {earlierDraft &&
                ` When Flash Lite does answer, its draft is on screen in about ${Math.round(earlierDraft.medianSeconds)} s; in the first try of this design it got ${earlierDraft.right} of ${earlierDraft.total} facts right on the one app where it answered.`}
            </p>
          )}
        </section>
      )}

      <section aria-labelledby="models" className="space-y-8">
        <div className="max-w-3xl space-y-2">
          <h2 id="models" className="text-2xl font-semibold tracking-tight">
            Every model, scored
          </h2>
          <p className="leading-relaxed text-muted">
            All free tiers, December 2026, newest round first. Each bar runs from right (green) through missed (gray) to
            wrong (red). A run that never finished counts every fact as missed, because the developer got nothing.
          </p>
        </div>
        {[...rounds].reverse().map((round, i) => (
          <RoundBlock key={round.id} round={round} open={i < 2} />
        ))}
      </section>

      <section aria-labelledby="caught" className="max-w-3xl space-y-4">
        <h2 id="caught" className="text-2xl font-semibold tracking-tight">
          What the eval caught in my own code
        </h2>
        <p className="leading-relaxed">
          The first round showed every model missing the developer console, even on pages that link to it. The fault was
          mine, in two places:
        </p>
        <ol className="list-decimal space-y-3 pl-5 leading-relaxed">
          <li>
            The page reader kept a link&apos;s words (&ldquo;the App Management page&rdquo;) and dropped its address (
            <code className="font-mono text-sm">api.slack.com/apps</code>), so no model could see where the console was. A link
            that leaves the docs site now keeps its address in the text.
          </li>
          <li>
            A console counted only on a domain where a page had been read, so Slack&apos;s console (docs on{" "}
            <code className="font-mono text-sm">slack.dev</code>, console on <code className="font-mono text-sm">slack.com</code>)
            was always thrown away. It now also counts when the vendor&apos;s own docs link to that exact address. Invented
            addresses are still dropped.
          </li>
        </ol>
        {before && after && repeat && (
          <p className="leading-relaxed">
            Nemotron went from {before.right} to {after.right}, then {repeat.right} of {totalFacts} right on a repeat run, with no
            wrong facts added.
          </p>
        )}
        <p className="leading-relaxed">
          The first run of the two-model design found four more, all about staying fast when a free model has a bad minute:
        </p>
        <ol className="list-decimal space-y-3 pl-5 leading-relaxed" start={3}>
          <li>One overloaded answer benched the fast model for 10 minutes, so later readers got no quick draft. Overload now benches a model for a minute; a used-up quota still benches it for ten.</li>
          <li>The fast model handed a one-second overload straight to a model that takes a minute and a half. It now retries briefly first.</li>
          <li>
            The link scorer skipped Notion&apos;s OAuth guides, because a title like &ldquo;Enterprise-managed authorization&rdquo;
            carries one OAuth word and nothing else. A page under <code className="font-mono text-sm">/docs/</code> or{" "}
            <code className="font-mono text-sm">/guides/</code> now counts as a second signal.
          </li>
          <li>A docs host that failed to answer once was never asked again. It now gets one retry; a missing page doesn&apos;t.</li>
        </ol>
        <p className="leading-relaxed">
          A live run on Deel, an app outside the answer keys, found three more. The first draft came from one page and said
          nothing useful; after these fixes it read ten and found the console path, the due-diligence check and the App Store
          review:
        </p>
        <ol className="list-decimal space-y-3 pl-5 leading-relaxed" start={7}>
          <li>
            Every Deel docs address redirects to one hub, the hub links to the guides, and only the guides link to the OAuth
            page. Links were followed one level deep, and a link titled just &ldquo;OAuth 2.0&rdquo; scored as noise. Links
            are now followed two levels, and a developer docs host counts as a second signal.
          </li>
          <li>
            Deel links each guide three times, under <code className="font-mono text-sm">/beta/</code> and{" "}
            <code className="font-mono text-sm">/deprecated/</code> too, which spent the page budget on copies. Deprecated
            docs are now skipped, and a beta copy is skipped when the current page is linked.
          </li>
          <li>
            With no steps found, the effort estimate still said &ldquo;under 15 minutes&rdquo;. It now says unknown, and a
            due-diligence or KYC check counts as waiting on someone.
          </li>
        </ol>
      </section>

      {latestGrid && (
        <section aria-labelledby="facts" className="space-y-6">
          <div className="max-w-3xl space-y-2">
            <h2 id="facts" className="text-2xl font-semibold tracking-tight">
              Fact by fact
            </h2>
            <p className="leading-relaxed text-muted">
              {latestGrid.title}. Each claim links to the page it was checked against on {summary.facts[0]?.checkedOn}.
            </p>
          </div>
          <FactGrid round={latestGrid} />
        </section>
      )}

      <section aria-labelledby="limits" className="max-w-3xl space-y-4">
        <h2 id="limits" className="text-2xl font-semibold tracking-tight">
          What this doesn&apos;t show
        </h2>
        <ul className="list-disc space-y-2 pl-5 leading-relaxed">
          <li>
            Five apps and {totalFacts} facts is a check, not a benchmark. The ranking held on every repeat; the exact scores moved
            by up to 3 facts between identical runs.
          </li>
          <li>
            The facts are the ones a developer gets stuck on: console, redirect field, review, limited modes. Wording and step
            order aren&apos;t scored.
          </li>
          <li>Free models change, and get busy by the hour. A rerun next month can differ.</li>
          <li>
            A right answer here still isn&apos;t &ldquo;verified&rdquo;. The guides keep their evidence labels and say no person
            has checked them.
          </li>
        </ul>
        <p className="text-sm text-muted">
          Rerun it with <code className="font-mono">npm run eval -- --chain</code>, then{" "}
          <code className="font-mono">node scripts/eval-summary.ts</code>. The answer keys are in{" "}
          <code className="font-mono">evals/answer-keys.json</code>, and every raw run is in{" "}
          <code className="font-mono">evals/runs</code>.
        </p>
      </section>

      <p>
        <Link href="/" className="underline">
          Look up an app
        </Link>
      </p>
    </article>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse gap-1 bg-surface px-5 py-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-3xl font-semibold tabular-nums tracking-tight">{value}</dd>
    </div>
  );
}

interface Row {
  key: string;
  name: string;
  right: number;
  missed: number;
  wrong: number;
  total: number;
  meta: string;
}

function rowsFor(lanes: LaneSummary[]): Row[] {
  return [...lanes]
    .sort((a, b) => b.right - a.right || a.medianSeconds - b.medianSeconds)
    .flatMap((l) => [
      ...(l.draft
        ? [{ key: `${l.label}-draft`, name: "Fast draft (shown first)", right: l.draft.right, missed: l.draft.total - l.draft.right, wrong: 0, total: l.draft.total, meta: `median ${Math.round(l.draft.medianSeconds)} s` }]
        : []),
      {
        key: l.label,
        name: l.draft ? "Checked guide (replaces it)" : laneName(l.label),
        right: l.right,
        missed: l.missed,
        wrong: l.wrong,
        total: l.total,
        meta: `${l.runs - l.failedRuns} of ${l.runs} runs finished, median ${Math.round(l.medianSeconds)} s`,
      },
    ]);
}

function RoundBlock({ round, open }: { round: Round; open: boolean }) {
  return (
    <details open={open} className="group max-w-5xl space-y-4">
      <summary className="cursor-pointer list-none">
        <span className="text-lg font-semibold">
          <span aria-hidden className="mr-2 inline-block text-muted transition-transform group-open:rotate-90">
            ›
          </span>
          {round.title}
        </span>
        <span className="ml-3 text-sm text-muted">{round.date}</span>
      </summary>
      <p className="max-w-3xl leading-relaxed text-muted">{round.note}</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{round.title}: facts right, missed and wrong per model</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Share of facts</th>
              <th scope="col">Right, missed, wrong</th>
              <th scope="col">Runs and time</th>
            </tr>
          </thead>
          <tbody>
            {rowsFor(round.lanes).map((r) => (
              <tr key={r.key} className="border-b border-rule align-middle last:border-0">
                <th scope="row" className="w-56 py-2.5 pr-4 text-left font-medium whitespace-nowrap">
                  {r.name}
                </th>
                <td className="w-full min-w-40 py-2.5 pr-4">
                  <ScoreBar right={r.right} missed={r.missed} wrong={r.wrong} total={r.total} />
                </td>
                <td className="py-2.5 pr-4 whitespace-nowrap tabular-nums">
                  {r.right} right, {r.missed} missed, {r.wrong} wrong
                </td>
                <td className="py-2.5 whitespace-nowrap text-muted">{r.meta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** Right is the verdict green; missed a neutral gray; wrong a red kept apart from the verdict palette. Checked with the dataviz validator: CVD ΔE ≥ 11, contrast ≥ 3:1. */
const SEGMENTS = [
  { key: "right", color: "var(--v-nothing)" },
  { key: "missed", color: "#7d8996" },
  { key: "wrong", color: "#b5452f" },
] as const;

/** One bar per model: right, then missed, then wrong, as shares of the facts checked. */
function ScoreBar(counts: { right: number; missed: number; wrong: number; total: number }) {
  return (
    <div className="flex h-3 gap-0.5" aria-hidden>
      {SEGMENTS.map(({ key, color }) =>
        counts[key] > 0 ? (
          <span
            key={key}
            title={`${counts[key]} of ${counts.total} ${key}`}
            className="h-full first:rounded-l-[4px] last:rounded-r-[4px]"
            style={{ width: `${(counts[key] / counts.total) * 100}%`, background: color }}
          />
        ) : null,
      )}
    </div>
  );
}

const MARK: Record<Verdict, { text: string; className: string }> = {
  right: { text: "Right", className: "text-[var(--v-nothing)]" },
  missed: { text: "Missed", className: "text-muted" },
  wrong: { text: "Wrong", className: "font-semibold text-[#b5452f]" },
};

function FactGrid({ round }: { round: Round }) {
  const labels = round.lanes.map((l) => l.label);
  return (
    <div className="max-w-5xl overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Each answer-key fact and how each model did on it</caption>
        <thead>
          <tr className="border-b border-ink text-left">
            <th scope="col" className="py-2 pr-4 font-medium">
              Fact
            </th>
            {labels.map((l) => (
              <th key={l} scope="col" className="py-2 pr-4 font-medium whitespace-nowrap">
                {laneName(l)}
              </th>
            ))}
          </tr>
        </thead>
        {summary.facts.map((key) => (
          <tbody key={key.app}>
            <tr>
              <th scope="rowgroup" colSpan={labels.length + 1} className="pt-5 pb-1 text-left text-base font-semibold">
                {key.app}
              </th>
            </tr>
            {key.facts.map((f) => (
              <tr key={f.id} className="border-b border-rule align-baseline">
                <td className="py-1.5 pr-4">
                  <a href={f.source} className="underline decoration-rule hover:decoration-ink" target="_blank" rel="noreferrer">
                    {f.claim}
                  </a>
                </td>
                {labels.map((l) => {
                  const v = round.verdicts[key.app]?.[f.id]?.[l];
                  return (
                    <td key={l} className={`py-1.5 pr-4 whitespace-nowrap ${v ? MARK[v].className : "text-muted"}`}>
                      {v ? MARK[v].text : "Not run"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
