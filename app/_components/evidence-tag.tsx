import type { EvidenceLabel } from "@/lib/steps.ts";

const TONE: Record<EvidenceLabel, string> = {
  "Verified by hand": "border-[var(--v-nothing)] text-[var(--v-nothing)]",
  "Agent-checked": "border-[var(--v-managed)] text-[var(--v-managed)]",
  "Composio data": "border-ink text-ink",
  Documented: "border-ink text-ink",
  Inferred: "border-[var(--v-register)] text-[var(--v-register)]",
  Unknown: "border-[var(--v-unknown)] text-[var(--v-unknown)] border-dashed",
};

/** Says how a line is known. Links to the source when there is one. */
export function EvidenceTag({ label, source }: { label: EvidenceLabel; source?: string }) {
  const className = `inline-block rounded-sm border px-1.5 py-px text-xs ${TONE[label]}`;
  if (!source) return <span className={className}>{label}</span>;
  return (
    <a href={source} className={`${className} hover:underline`} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}
