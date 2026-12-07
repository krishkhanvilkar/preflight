import Link from "next/link";
import { toolkits } from "@/lib/catalog/load.ts";
import { computeSupplyStats } from "@/lib/supply.ts";
import { computeVerdict } from "@/lib/verdict.ts";
import { McpCommand } from "./_components/mcp-command.tsx";
import { SearchForm } from "./_components/search-form.tsx";
import { VerdictChip } from "./_components/verdict-strip.tsx";

/** One app per verdict, so the examples show the whole range of answers. */
const EXAMPLES = ["attio_mcp", "gmail", "azure_devops", "canvas", "vercel", "mongodb"];

export default function Home() {
  const s = computeSupplyStats(toolkits);
  const examples = EXAMPLES.flatMap((slug) => {
    const t = toolkits.find((x) => x.slug === slug);
    return t ? [{ t, v: computeVerdict(t) }] : [];
  });

  return (
    <div className="space-y-16">
      <SearchForm sentence />

      <section aria-labelledby="examples" className="space-y-3">
        <h2 id="examples" className="text-sm text-muted">
          Try one
        </h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-3">
          {examples.map(({ t, v }) => (
            <li key={t.slug} className="flex items-center gap-2">
              <Link href={`/g/${t.slug}`} className="font-medium underline decoration-rule hover:decoration-ink">
                {t.name}
              </Link>
              <VerdictChip kind={v.kind} title={v.title} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="why" className="max-w-2xl space-y-4 text-lg leading-relaxed">
        <h2 id="why" className="text-2xl font-semibold tracking-tight">
          Why this exists
        </h2>
        <p>
          Composio lists {s.oauthToolkits} toolkits that use OAuth. It runs the OAuth app for {s.managed} of them, and{" "}
          {s.bringYourOwnBreakdown.nothing_to_register} more register themselves with Dynamic Client Registration. For{" "}
          {s.bringYourOwnBreakdown.register_app}, a developer has to create an OAuth app with the provider first, and{" "}
          {s.registerAppWithoutGuidance} of those have no setup steps on Composio.
        </p>
        <p>
          Preflight answers the first question for each one, from Composio&apos;s own catalog: do you need your own app,
          and what do you do next. See the <Link href="/supply" className="underline">supply numbers</Link> or the{" "}
          <Link href="/library" className="underline">100 apps with no steps yet</Link>.
        </p>
        <p>
          For an app with no steps, an agent reads the vendor&apos;s own docs and writes them, live: a fast draft in seconds,
          then a second model checks it. Every line says how it&apos;s known, and the{" "}
          <Link href="/evals" className="underline">evals</Link> show how often the guides get the hard facts right.
        </p>
      </section>

      <section aria-labelledby="agents" className="max-w-2xl space-y-4">
        <h2 id="agents" className="text-2xl font-semibold tracking-tight">
          Use it from your coding agent
        </h2>
        <p className="text-lg leading-relaxed">
          The agent wiring up the integration can ask Preflight directly. It&apos;s an MCP server with three read-only tools:{" "}
          <code className="font-mono text-base">check_app</code> for the verdict,{" "}
          <code className="font-mono text-base">get_setup_guide</code> for the steps with their evidence, and{" "}
          <code className="font-mono text-base">list_library</code> for the apps with no steps yet.
        </p>
        <McpCommand />
      </section>
    </div>
  );
}
