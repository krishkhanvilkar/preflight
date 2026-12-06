import type { CatalogToolkit } from "@/lib/catalog/types.ts";
import { schemeLabel, type Verdict } from "@/lib/verdict.ts";

const yesNo = (value: boolean | null) => (value === null ? "Not listed" : value ? "Yes" : "No");

/**
 * The verdict as a flight progress strip: a coloured stub with the answer, then the facts
 * it rests on, cell by cell. Colour comes from the verdict kind and nothing else.
 */
export function VerdictStrip({ toolkit, verdict, syncedDate }: { toolkit: CatalogToolkit; verdict: Verdict; syncedDate: string }) {
  const cells = [
    { label: "Your own OAuth app", value: verdict.registrationRequired ? "Required" : "Not required" },
    { label: "Composio's OAuth app", value: yesNo(toolkit.managed) },
    { label: "Auth methods", value: toolkit.authSchemes.map(schemeLabel).join(", ") || "None listed" },
    { label: "Checked against", value: `Composio catalog, ${syncedDate}` },
  ];
  return (
    <section
      aria-label="Verdict"
      className={`verdict-${verdict.kind} strip-enter grid overflow-hidden rounded-sm border border-[var(--v)] bg-surface md:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)]`}
    >
      <div className="border-b-4 border-[var(--v)] bg-[var(--v-tint)] px-5 py-5 md:border-r-4 md:border-b-0">
        <p className="text-2xl leading-tight font-semibold text-[var(--v)]">{verdict.title}</p>
      </div>
      <dl className="grid grid-cols-2 md:grid-cols-4 md:divide-x md:divide-rule">
        {cells.map((cell) => (
          <div key={cell.label} className="px-4 py-4">
            <dt className="text-xs text-muted">{cell.label}</dt>
            <dd className="mt-1 text-sm font-medium">{cell.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** A small chip for lists, in the same colour language as the strip. */
export function VerdictChip({ kind, title }: { kind: Verdict["kind"]; title: string }) {
  return (
    <span
      className={`verdict-${kind} inline-block rounded-sm border-l-4 border-[var(--v)] bg-[var(--v-tint)] px-2 py-0.5 text-xs font-medium whitespace-nowrap text-[var(--v)]`}
    >
      {title}
    </span>
  );
}
