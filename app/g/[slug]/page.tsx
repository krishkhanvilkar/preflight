import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getToolkit, syncedDate, toolkits } from "@/lib/catalog/load.ts";
import type { CatalogToolkit } from "@/lib/catalog/types.ts";
import { computeVerdict } from "@/lib/verdict.ts";
import { resolveApp } from "@/lib/resolve.ts";
import { guideAsMarkdown, setupSteps } from "@/lib/steps.ts";
import { CALLBACK, DOCS, toolkitDocsUrl } from "@/lib/composio.ts";
import { VerdictChip, VerdictStrip } from "../../_components/verdict-strip.tsx";
import { EvidenceTag } from "../../_components/evidence-tag.tsx";
import { CopyButton } from "../../_components/copy-button.tsx";
import { ProbePanel } from "../../_components/probe-panel.tsx";
import { ResearchPanel } from "../../_components/research-panel.tsx";
import { ResearchedGuide } from "../../_components/researched-guide.tsx";
import { readSharedResearch } from "@/lib/research/share.ts";
import { storedGuide } from "@/lib/research/stored.ts";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ r?: string | string[] }> };

/** Blocks instead of streaming: data is in memory, and redirects and 404s keep real HTTP statuses. */
export const instant = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = getToolkit((await params).slug);
  if (!t) return { title: "Not found" };
  const v = computeVerdict(t);
  return { title: `${t.name}: ${v.title}`, description: v.summary };
}

const REDIRECT_KINDS = new Set(["register_app", "ship_on_managed"]);
const REPO = "https://github.com/krishkhanvilkar/preflight";

/** A prefilled issue, so a wrong step comes back with what the console showed instead. */
const reportUrl = (t: CatalogToolkit) =>
  `${REPO}/issues/new?${new URLSearchParams({
    title: `Problem with the ${t.name} guide`,
    body: `Page: /g/${t.slug}

Which step or line is wrong:

What the vendor's console or docs show instead (a link helps):
`,
  })}`;
/** Verdicts where the vendor side still has work Composio data can't describe. */
const RESEARCH_KINDS = new Set(["register_app", "ship_on_managed", "machine_to_machine", "unknown"]);

function relatedTo(t: CatalogToolkit): CatalogToolkit[] {
  const r = resolveApp(t.name, toolkits);
  if (r.status !== "match") return [];
  return r.related
    .filter((x) => x.slug !== t.slug)
    .map((x) => getToolkit(x.slug))
    .filter((x): x is CatalogToolkit => x !== undefined);
}

export default async function GuidePage({ params, searchParams }: Props) {
  const t = getToolkit((await params).slug);
  if (!t) notFound();
  const { r } = await searchParams;
  const shared = readSharedResearch(typeof r === "string" ? r : undefined, process.env.PREFLIGHT_SHARE_SECRET);
  const sharedResearch = shared?.slug === t.slug ? shared.result : null;
  const stored = storedGuide(t.slug);

  const v = computeVerdict(t);
  const steps = setupSteps(t, v);
  const related = relatedTo(t);
  const facts = [t.category, `${t.tools} tools`, t.triggers ? `${t.triggers} triggers` : null].filter(Boolean);

  return (
    <article className="space-y-12">
      <header className="space-y-3">
        <p className="text-sm text-muted">{facts.join(", ")}</p>
        <h1 className="text-5xl font-semibold tracking-tight">{t.name}</h1>
        {t.description && <p className="max-w-2xl text-lg leading-relaxed text-muted">{t.description}</p>}
      </header>

      <div className="space-y-4">
        <VerdictStrip toolkit={t} verdict={v} syncedDate={syncedDate} />
        <p className="max-w-2xl text-lg leading-relaxed">{v.summary}</p>
      </div>

      {steps.length > 0 && (
        <section aria-labelledby="steps" className="space-y-6">
          <div className="flex max-w-3xl flex-wrap items-baseline justify-between gap-3">
            <h2 id="steps" className="text-2xl font-semibold tracking-tight">
              Set it up
            </h2>
            <CopyButton text={guideAsMarkdown(t, v, steps, syncedDate)} label="Copy as Markdown" />
          </div>
          <ol className="max-w-3xl space-y-7">
            {steps.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
                <span className="pt-0.5 text-lg font-semibold text-muted tabular-nums">{i + 1}</span>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-lg font-semibold">{s.title}</h3>
                    <EvidenceTag label={s.evidence} source={s.source} />
                  </div>
                  <p className="leading-relaxed">{s.body}</p>
                  {s.copy && (
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 overflow-x-auto rounded-sm border border-rule bg-surface px-3 py-2 font-mono text-sm whitespace-nowrap">
                        {s.copy}
                      </code>
                      <CopyButton text={s.copy} />
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {REDIRECT_KINDS.has(v.kind) && (
        <section aria-labelledby="redirect" className="max-w-3xl space-y-3 border-l-4 border-rule pl-5">
          <h2 id="redirect" className="text-xl font-semibold tracking-tight">
            Why connections fail at the redirect
          </h2>
          <p className="leading-relaxed">
            Providers compare the redirect URI character for character. Composio documents{" "}
            <code className="font-mono text-sm break-all">{CALLBACK.current}</code> as its current callback and still
            supports the older <code className="font-mono text-sm break-all">{CALLBACK.legacy}</code>, which some toolkit
            defaults use. Register one, and set <code className="font-mono text-sm">oauth_redirect_uri</code> in your auth
            config to the same URL, or the provider rejects the login with redirect_uri_mismatch.
          </p>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <EvidenceTag label="Documented" source={CALLBACK.source} />
            {t.redirectUris?.length ? (
              <span>
                {t.name}&apos;s page names <code className="font-mono break-all">{t.redirectUris.join(", ")}</code>
              </span>
            ) : null}
          </p>
        </section>
      )}

      {(RESEARCH_KINDS.has(v.kind) || sharedResearch) && (
        <section aria-labelledby="research" className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 id="research" className="text-2xl font-semibold tracking-tight">
              {sharedResearch ? `Researched from ${t.name}'s docs` : `The ${t.name} side`}
            </h2>
            <p className="leading-relaxed text-muted">
              {sharedResearch
                ? "Someone shared this guide. An agent wrote it from the vendor's own docs; each line says how it's known."
                : stored
                  ? `Composio's data covers the Composio side. An agent read ${t.name}'s developer docs for the rest: where to register, what the redirect field is called, which scopes to ask for, and whether there's a review before production. Each line says how it's known.`
                  : `Composio's data covers the Composio side. An agent can read ${t.name}'s developer docs for the rest: where to register, what the redirect field is called, which scopes to ask for, and whether there's a review before production. Each line it writes says how it's known.`}
            </p>
          </div>
          {sharedResearch ? (
            <ResearchedGuide name={t.name} research={sharedResearch} />
          ) : (
            <ResearchPanel subject={{ slug: t.slug }} name={t.name} stored={stored ?? undefined} />
          )}
        </section>
      )}

      {v.kind === "nothing_to_register" && (
        <section aria-labelledby="probe" className="space-y-3">
          <h2 id="probe" className="text-xl font-semibold tracking-tight">
            Check the provider&apos;s metadata yourself
          </h2>
          <p className="max-w-2xl leading-relaxed text-muted">
            Reads the provider&apos;s published OAuth metadata live. It doesn&apos;t register anything.
          </p>
          <ProbePanel />
        </section>
      )}

      {(t.faqTitles?.length || t.composioGuideUrl) && (
        <section aria-labelledby="composio" className="max-w-3xl space-y-3">
          <h2 id="composio" className="text-xl font-semibold tracking-tight">
            Already on Composio&apos;s pages
          </h2>
          {t.composioGuideUrl && (
            <p>
              Setup guide:{" "}
              <a href={t.composioGuideUrl} className="underline" target="_blank" rel="noreferrer">
                {t.composioGuideUrl.replace("https://", "")}
              </a>
            </p>
          )}
          {t.faqTitles?.length ? (
            <>
              <p className="text-muted">
                The{" "}
                <a href={toolkitDocsUrl(t.slug)} className="underline" target="_blank" rel="noreferrer">
                  toolkit page
                </a>{" "}
                answers:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-muted">
                {t.faqTitles.slice(0, 8).map((title) => (
                  <li key={title}>{title}</li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      )}

      {related.length > 0 && (
        <section aria-labelledby="related" className="space-y-3">
          <h2 id="related" className="text-xl font-semibold tracking-tight">
            Related toolkits
          </h2>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {related.map((r) => {
              const rv = computeVerdict(r);
              return (
                <li key={r.slug} className="flex items-center gap-2">
                  <Link href={`/g/${r.slug}`} className="underline decoration-rule hover:decoration-ink">
                    {r.name}
                  </Link>
                  <VerdictChip kind={rv.kind} title={rv.title} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <footer className="border-t border-rule pt-5 text-sm leading-relaxed text-muted">
        The verdict is computed from{" "}
        <a href={toolkitDocsUrl(t.slug)} className="underline" target="_blank" rel="noreferrer">
          Composio&apos;s {t.name} toolkit page
        </a>{" "}
        and catalog, synced {syncedDate}. No model wrote it. For managed and custom auth, see{" "}
        <a href={DOCS.managedVsCustom} className="underline" target="_blank" rel="noreferrer">
          Composio&apos;s explainer
        </a>
        . Something wrong or out of date?{" "}
        <a href={reportUrl(t)} className="underline" target="_blank" rel="noreferrer">
          Report it
        </a>
        .
      </footer>
    </article>
  );
}
