import type { Metadata } from "next";
import Link from "next/link";
import { syncedDate, toolkits } from "@/lib/catalog/load.ts";
import { computeSupplyStats } from "@/lib/supply.ts";
import { goalLibrary, STATUSES, statusCounts } from "@/lib/library.ts";
import { guideStatuses } from "@/lib/research/guide-statuses.ts";

export const metadata: Metadata = {
  title: "Supply",
  description: "How many Composio OAuth toolkits a developer can launch on today, and where setup steps are missing.",
};

const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

export default async function SupplyPage() {
  const s = computeSupplyStats(toolkits);
  const pipeline = statusCounts(goalLibrary(toolkits, await guideStatuses()));
  const segments = [
    { kind: "ship_on_managed", label: "Composio's OAuth app", value: s.managed },
    { kind: "nothing_to_register", label: "Registers itself (DCR)", value: s.bringYourOwnBreakdown.nothing_to_register },
    { kind: "machine_to_machine", label: "Machine-to-machine", value: s.bringYourOwnBreakdown.machine_to_machine },
    { kind: "register_app", label: "Your own OAuth app", value: s.bringYourOwnBreakdown.register_app },
  ];

  return (
    <div className="space-y-14">
      <header className="max-w-2xl space-y-3">
        <h1 className="text-4xl font-semibold tracking-tight">Supply</h1>
        <p className="text-lg leading-relaxed text-muted">
          All {s.totalToolkits} toolkits in Composio&apos;s catalog, synced {syncedDate}. Run{" "}
          <code className="font-mono text-sm">npm run sync</code> to rebuild these numbers from the public docs.
        </p>
      </header>

      <section aria-labelledby="supply" className="space-y-5">
        <h2 id="supply" className="text-2xl font-semibold tracking-tight">
          What a developer finds for {s.oauthToolkits} OAuth toolkits
        </h2>
        <div className="flex h-10 w-full overflow-hidden rounded-sm border border-ink" role="img" aria-label="Share of OAuth toolkits by setup path">
          {segments.map((seg) => (
            <div key={seg.kind} className={`verdict-${seg.kind} bg-[var(--v)]`} style={{ width: `${(seg.value / s.oauthToolkits) * 100}%` }} />
          ))}
        </div>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {segments.map((seg) => (
            <div key={seg.kind} className={`verdict-${seg.kind} border-l-4 border-[var(--v)] pl-3`}>
              <dt className="text-sm text-muted">{seg.label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {seg.value} <span className="text-base font-normal text-muted">{pct(seg.value, s.oauthToolkits)}</span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="max-w-2xl leading-relaxed">
          Composio&apos;s directory has two buckets, its own OAuth app and bring your own, and files{" "}
          {s.listedBringYourOwn} toolkits under the second. The {s.bringYourOwnBreakdown.nothing_to_register} that use
          Dynamic Client Registration fit neither: nobody creates an app for them. That leaves{" "}
          {s.bringYourOwnBreakdown.register_app} where a developer actually has to.
        </p>
      </section>

      <section aria-labelledby="health" className="max-w-2xl space-y-4">
        <h2 id="health" className="text-2xl font-semibold tracking-tight">
          Health of supply
        </h2>
        <p className="leading-relaxed">
          Of the {s.bringYourOwnBreakdown.register_app} toolkits that need your own app, {s.registerAppWithGuidance} have
          OAuth setup steps on Composio and {s.registerAppWithoutGuidance} have none. Coverage is{" "}
          {pct(s.registerAppWithGuidance, s.bringYourOwnBreakdown.register_app)}.
        </p>
        <p className="leading-relaxed">
          Composio&apos;s guides at composio.dev/auth cover {s.composioGuides} toolkits, and {s.composioGuidesOnManaged}{" "}
          of those already run on Composio&apos;s OAuth app, where a developer needs no setup to launch.
        </p>
      </section>

      <section aria-labelledby="pipeline" className="max-w-2xl space-y-4">
        <h2 id="pipeline" className="text-2xl font-semibold tracking-tight">
          Pipeline status
        </h2>
        <p className="leading-relaxed">
          Guides for the <Link href="/library" className="underline">library&apos;s 100 apps</Link>, by stage. A guide
          moves forward only with evidence: a second model writes it again from the same vendor pages, then a person
          follows it on the vendor&apos;s console to an Active connection.
        </p>
        <ol className="flex flex-wrap gap-x-8 gap-y-3">
          {STATUSES.map((status) => (
            <li key={status}>
              <span className="block text-sm text-muted">{status}</span>
              <span className="text-2xl font-semibold tabular-nums">{pipeline[status]}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
