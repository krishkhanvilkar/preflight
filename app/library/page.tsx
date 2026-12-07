import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { toolkits } from "@/lib/catalog/load.ts";
import { isUserConsentOAuth } from "@/lib/catalog/schemes.ts";
import { goalLibrary, LIBRARY_SIZE, statusCounts } from "@/lib/library.ts";
import { STALE_AFTER_DAYS, storedStatuses } from "@/lib/research/stored.ts";
import { schemeLabel } from "@/lib/verdict.ts";

export const metadata: Metadata = {
  title: "Library",
  description: `The ${LIBRARY_SIZE} Composio toolkits where developers must register their own OAuth app and find no setup steps.`,
};

/** Statuses depend on today's date (Stale after 90 days), so they are cached for a day, not fixed at build. */
async function guideStatuses() {
  "use cache";
  cacheLife("days");
  return storedStatuses();
}

export default async function LibraryPage() {
  const rows = goalLibrary(toolkits, await guideStatuses());
  const counts = statusCounts(rows);
  const ready = rows.length - counts.Queued;
  return (
    <div className="space-y-8">
      <header className="max-w-2xl space-y-3">
        <h1 className="text-4xl font-semibold tracking-tight">The {rows.length} apps with no setup steps</h1>
        <p className="text-lg leading-relaxed text-muted">
          Each needs a developer to register their own OAuth app, and Composio has no OAuth steps for it on the toolkit
          page or at composio.dev/auth. Ranked by tool count, which stands in for demand. Composio&apos;s usage data
          would rank them better.
        </p>
        <p className="leading-relaxed text-muted">
          {ready > 0 ? `${ready} of ${rows.length} have a guide ready to read; any of the rest` : "Any of them"} can be researched
          live from its page. A guide
          starts as a <strong className="font-medium text-ink">Draft</strong> (one model wrote it from the vendor&apos;s docs),
          becomes <strong className="font-medium text-ink">Agent-checked</strong> when a second model writes it again,{" "}
          <strong className="font-medium text-ink">Verified</strong> only when a person follows it on the vendor&apos;s
          console, and <strong className="font-medium text-ink">Stale</strong> after {STALE_AFTER_DAYS} days.
        </p>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-ink text-muted">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">Rank</th>
              <th scope="col" className="py-2 pr-4 font-medium">App</th>
              <th scope="col" className="py-2 pr-4 font-medium">Category</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Tools</th>
              <th scope="col" className="py-2 pr-4 font-medium">Also accepts</th>
              <th scope="col" className="py-2 font-medium">Guide status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {rows.map(({ rank, toolkit: t, status }) => {
              const alternatives = t.authSchemes.filter((s) => !isUserConsentOAuth(s)).map(schemeLabel);
              return (
                <tr key={t.slug} className="hover:bg-surface">
                  <td className="py-2 pr-4 text-muted tabular-nums">{rank}</td>
                  <td className="py-2 pr-4">
                    <Link href={`/g/${t.slug}`} className="font-medium hover:underline">
                      {t.name}
                    </Link>
                  </td>
                  <td className="py-2 pr-4 text-muted">{t.category ?? "Not listed"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{t.tools}</td>
                  <td className="py-2 pr-4 text-muted">{alternatives.join(", ") || "OAuth only"}</td>
                  <td className="py-2">{status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
