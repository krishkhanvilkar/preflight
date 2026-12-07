import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { toolkits } from "@/lib/catalog/load.ts";
import { isConfident, resolveApp } from "@/lib/resolve.ts";
import { computeVerdict } from "@/lib/verdict.ts";
import { SearchForm } from "../_components/search-form.tsx";
import { VerdictChip } from "../_components/verdict-strip.tsx";
import { ProbePanel } from "../_components/probe-panel.tsx";
import { ResearchPanel } from "../_components/research-panel.tsx";
import { parseResearchRequest } from "@/lib/research/request.ts";

export const metadata: Metadata = { title: "Search" };

/** Blocks instead of streaming: data is in memory, and redirects and 404s keep real HTTP statuses. */
export const instant = false;

const MAX_QUERY_LENGTH = 200;
const hasScheme = (q: string) => /^https?:\/\//i.test(q);
const looksLikeUrl = (q: string) => hasScheme(q) || /^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(q);

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, MAX_QUERY_LENGTH) ?? "";
  if (!q) redirect("/");

  const result = resolveApp(q, toolkits);
  if (result.status === "match" && isConfident(result)) redirect(`/g/${result.toolkit.slug}`);
  const suggestion = result.status === "match" ? result.toolkit : null;
  const researchable = !looksLikeUrl(q) && parseResearchRequest({ name: q }, () => undefined).ok;

  return (
    <div className="space-y-10">
      <SearchForm defaultValue={q} />

      {result.status === "candidates" ? (
        <section aria-labelledby="candidates" className="space-y-4">
          <h1 id="candidates" className="text-3xl font-semibold tracking-tight">
            Which one do you mean?
          </h1>
          <p className="text-muted">&ldquo;{q}&rdquo; matches more than one toolkit on Composio.</p>
          <ul className="divide-y divide-rule border-y border-rule">
            {result.candidates.map((t) => {
              const v = computeVerdict(t);
              return (
                <li key={t.slug} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <Link href={`/g/${t.slug}`} className="font-medium hover:underline">
                    {t.name} <span className="font-mono text-xs text-muted">{t.slug}</span>
                  </Link>
                  <VerdictChip kind={v.kind} title={v.title} />
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section aria-labelledby="none" className="max-w-2xl space-y-4">
          <h1 id="none" className="text-3xl font-semibold tracking-tight">
            {suggestion ? <>No toolkit is called &ldquo;{q}&rdquo;</> : <>&ldquo;{q}&rdquo; isn&apos;t on Composio yet</>}
          </h1>
          {suggestion && (
            <p className="text-lg">
              Did you mean{" "}
              <Link href={`/g/${suggestion.slug}`} className="font-medium underline">
                {suggestion.name}
              </Link>
              ?
            </p>
          )}
          <p className="leading-relaxed">
            No toolkit in Composio&apos;s catalog matches that name, so there&apos;s no auth config to set up. You can still
            check whether the provider publishes OAuth metadata, which tells you if it supports Dynamic Client
            Registration. If it does, Composio can add it as a custom MCP toolkit without anyone creating an OAuth app.
          </p>
          <ProbePanel defaultUrl={looksLikeUrl(q) ? (hasScheme(q) ? q : `https://${q}`) : ""} />
          {researchable && (
            <div className="space-y-3 pt-6">
              <h2 className="text-xl font-semibold tracking-tight">Or read {q}&apos;s developer docs</h2>
              <p className="leading-relaxed text-muted">
                An agent reads the vendor&apos;s own docs and writes the setup guide: where to register an OAuth app,
                what the redirect field is called, which scopes to ask for, and whether there&apos;s a review. Each line
                says how it&apos;s known.
              </p>
              <ResearchPanel subject={{ name: q }} name={q} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
