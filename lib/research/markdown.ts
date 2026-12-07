import { CALLBACK, callbackFor } from "../composio.ts";
import { estimateEffort } from "./effort.ts";
import { modelName } from "./model-names.ts";
import type { ResearchResult } from "./pipeline.ts";

/** "1 page", "3 pages". */
export const pagesRead = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;

/** Model-written text is plain text: escape anything Markdown would turn into a link, image or code. */
const md = (text: string) => text.replace(/[\\`*_[\]()<>!|]/g, "\\$&");
const mdUrl = (url: string) => url.replace(/[()<>\s]/g, (c) => encodeURIComponent(c));
const tag = (evidence: string, source?: string) => (source ? `[${evidence}](${mdUrl(source)})` : evidence);

/** A researched guide as Markdown, evidence labels and sources kept, for pasting into a doc or PR. */
export function researchedGuideAsMarkdown(name: string, r: ResearchResult): string {
  const g = r.guide;
  const effort = estimateEffort(g);
  const timed = (e: typeof effort.production) => `${md(e.text)}${e.basis === "stated" ? "" : ` (${e.basis === "estimated" ? "estimate" : "unknown"}: ${md(e.why)})`}`;
  const lines: string[] = [
    `# Register an OAuth app for ${name}`,
    "",
    md(g.summary),
    "",
    `- Difficulty: ${g.difficulty}. ${md(g.difficultyReason)}`,
    `- First connection: ${timed(effort.firstConnection)}`,
    `- Production: ${timed(effort.production)}`,
    effort.split ? `- Who does what: ${effort.split.human} steps by hand, ${effort.split.agent} scriptable` : null,
    effort.limitedMode ? `- Until approved: ${md(effort.limitedMode)}` : null,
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
    const value = g.redirectUriField.takes === "domain" ? `the domain \`${callbackFor("domain")}\`` : "the callback";
    lines.push(`Enter ${value} into **${md(g.redirectUriField.name)}** (${tag(g.redirectUriField.evidence, g.redirectUriField.source)}).`, "");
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
  const pass = r.secondPass;
  const check = !pass
    ? ""
    : pass.comparison
      ? ` Drafted by ${modelName(pass.draftModel)}, then written again from the same pages by ${modelName(r.model)}` +
        (pass.comparison.agreed.length ? `; both agree on ${pass.comparison.agreed.join(", ").toLowerCase()}.` : ".")
      : ` A fast draft by ${modelName(pass.draftModel)}; the second model's check didn't finish.`;
  lines.push(
    "---",
    `Written by ${modelName(r.model)} from ${pagesRead(r.retrievedUrls.length).replace("page", "vendor page")} read on ${r.researchedAt.slice(0, 10)}. ` +
      `${g.coverage.documented} of ${g.coverage.total} sourced lines trace to the vendor's own docs.${check} Not yet checked by a person.`,
  );
  return lines.join("\n");
}
