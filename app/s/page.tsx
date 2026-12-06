import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { readSharedResearch } from "@/lib/research/share.ts";
import { researchedGuideAsMarkdown } from "@/lib/research/markdown.ts";
import { ResearchedGuide } from "../_components/researched-guide.tsx";
import { CopyButton } from "../_components/copy-button.tsx";

type Props = { searchParams: Promise<{ r?: string | string[] }> };

/** Blocks instead of streaming: the guide is in the link, and a bad link keeps a real 404. */
export const instant = false;

async function tokenOf(searchParams: Props["searchParams"]) {
  const { r } = await searchParams;
  return typeof r === "string" ? r : undefined;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const s = readSharedResearch(await tokenOf(searchParams), process.env.PREFLIGHT_SHARE_SECRET);
  return s ? { title: `${s.name}: researched OAuth setup`, description: s.result.guide.summary } : { title: "Not found" };
}

/** A shared guide for an app that isn't in Composio's catalog. Catalog apps share at /g/{slug}. */
export default async function SharedResearchPage({ searchParams }: Props) {
  const token = await tokenOf(searchParams);
  const s = readSharedResearch(token, process.env.PREFLIGHT_SHARE_SECRET);
  if (!s || !token) notFound();
  if (s.slug) redirect(`/g/${s.slug}?r=${token}`);

  return (
    <article className="space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted">Not on Composio yet</p>
        <h1 className="text-5xl font-semibold tracking-tight">{s.name}</h1>
        <p className="max-w-2xl text-lg leading-relaxed text-muted">
          An agent wrote this from {s.name}&apos;s own docs, and each line says how it&apos;s known. Composio has no
          toolkit for it, so you&apos;d add it as a custom one.{" "}
          <Link href={`/search?q=${encodeURIComponent(s.name)}`} className="underline">
            Check its OAuth metadata
          </Link>{" "}
          first: if it supports Dynamic Client Registration, there&apos;s no app to register.
        </p>
      </header>
      <CopyButton text={researchedGuideAsMarkdown(s.name, s.result)} label="Copy as Markdown" />
      <ResearchedGuide name={s.name} research={s.result} />
    </article>
  );
}
