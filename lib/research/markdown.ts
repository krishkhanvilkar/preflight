import { CALLBACK } from "../composio.ts";
import type { ResearchResult } from "./pipeline.ts";

/** Model-written text is plain text: escape anything Markdown would turn into a link, image or code. */
const md = (text: string) => text.replace(/[\\`*_[\]()<>!|]/g, "\\$&");
const mdUrl = (url: string) => url.replace(/[()<>\s]/g, (c) => encodeURIComponent(c));
const tag = (evidence: string, source?: string) => (source ? `[${evidence}](${mdUrl(source)})` : evidence);

/** A researched guide as Markdown, evidence labels and sources kept, for pasting into a doc or PR. */
export function researchedGuideAsMarkdown(name: string, r: ResearchResult): string {
  const g = r.guide;
  const lines: string[] = [
    `# Register an OAuth app for ${name}`,
    "",
    md(g.summary),
    "",
    `- Difficulty: ${g.difficulty}. ${md(g.difficultyReason)}`,
    g.timeToFirstConnection ? `- First connection: ${md(g.timeToFirstConnection)}` : null,
    g.timeToProduction ? `- Production: ${md(g.timeToProduction)}${g.productionWaitingOn ? ` (waiting on ${md(g.productionWaitingOn)})` : ""}` : null,
    g.developerConsoleUrl ? `- Developer console: <${mdUrl(g.developerConsoleUrl)}>` : null,
    `- Callback URL to register: \`${CALLBACK.current}\``,
    "",
  ].filter((l): l is string => l !== null);

  if (g.prerequisites.length) {
    lines.push("## Before you start", "", ...g.prerequisites.map((p) => `- ${md(p.item)} (${tag(p.evidence, p.source)})`), "");
  }
  lines.push(
    "## Steps",
    "",
    ...g.steps.map((s, i) => `${i + 1}. **${md(s.title)}** (${s.actor === "human" ? "by hand" : "scriptable"}, ${tag(s.evidence, s.source)}): ${md(s.detail)}`),
    "",
  );
  if (g.redirectUriField.name) {
    lines.push(`Paste the callback into **${md(g.redirectUriField.name)}** (${tag(g.redirectUriField.evidence, g.redirectUriField.source)}).`, "");
  }
  if (g.scopes.length) {
    lines.push("## Scopes", "", ...g.scopes.map((s) => `- ${md(s.name)}: ${md(s.purpose)} (${tag(s.evidence, s.source)})`), "");
  }
  const review = { yes: "Required", no: "Not required", unknown: "Unknown" }[g.review.required];
  lines.push(
    "## Review before production",
    "",
    `${review}${g.review.name ? `: ${md(g.review.name)}` : ""}${g.review.detail ? `. ${md(g.review.detail)}` : ""} (${tag(g.review.evidence, g.review.source)})`,
    "",
  );
  if (g.blockers.length) lines.push("## Blockers", "", ...g.blockers.map((b) => `- ${md(b.blocker)} Fallback: ${md(b.fallback)}`), "");
  if (g.unknowns.length) lines.push("## Still unknown", "", ...g.unknowns.map((u) => `- ${md(u)}`), "");
  lines.push(
    "---",
    `Written by ${r.model} from ${r.retrievedUrls.length} vendor pages read on ${r.researchedAt.slice(0, 10)}. ` +
      `${g.coverage.documented} of ${g.coverage.total} sourced lines trace to the vendor's own docs. Not yet checked by a person.`,
  );
  return lines.join("\n");
}
