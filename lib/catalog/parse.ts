import type { ToolkitEntry, ToolkitPage } from "./types.ts";

// | [Attio MCP](/toolkits/attio_mcp.md) | `ATTIO_MCP` | 63 | 0 | DCR_OAUTH | No |
const INDEX_ROW =
  /^\|\s*\[(.+?)\]\(\/toolkits\/([a-z0-9_]+)\.md\)\s*\|\s*`[^`]*`\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|\s*$/;

const COMPOSIO_CALLBACK = /https:\/\/backend\.composio\.dev\/api\/v[\d.]+\/[a-z0-9/_-]*[a-z0-9_-]/gi;
const SETUP_HINT = /redirect (url|uri)|callback url|oauth client|client id|client secret/i;

export function splitSchemes(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== "—" && s !== "-");
}

function parseManaged(raw: string): boolean | null {
  const value = raw.trim().toLowerCase();
  if (value === "yes") return true;
  if (value === "no") return false;
  return null;
}

/** Parses the "All Toolkits" table. Rows that don't match the format are skipped. */
export function parseToolkitIndex(markdown: string): ToolkitEntry[] {
  return markdown.split(/\r?\n/).flatMap((line) => {
    const m = INDEX_ROW.exec(line.trim());
    if (!m) return [];
    const [, name, slug, tools, triggers, auth, managed] = m;
    return [
      {
        slug,
        name,
        tools: Number(tools),
        triggers: Number(triggers),
        authSchemes: splitSchemes(auth),
        managed: parseManaged(managed),
      },
    ];
  });
}

function headerField(markdown: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`^- \\*\\*${escaped}\\*\\*\\s*(.+)$`, "m").exec(markdown);
  return m ? m[1].trim() : "";
}

/** Everything before the long "## Tools" reference, which holds no auth facts. */
function factsSection(markdown: string): string {
  const cut = markdown.search(/^## Tools\s*$/m);
  return cut === -1 ? markdown : markdown.slice(0, cut);
}

/** Parses the header and FAQ of one toolkit page. */
export function parseToolkitPage(markdown: string): ToolkitPage {
  const text = factsSection(markdown);
  const faqStart = text.search(/^## Frequently Asked Questions\s*$/m);
  const faq = faqStart === -1 ? "" : text.slice(faqStart);

  const name = /^# (.+)$/m.exec(text)?.[1].trim() ?? "";
  const afterTitle = text.split(/^# .+$/m)[1] ?? "";
  const description =
    afterTitle
      .split(/\r?\n\r?\n/)
      .map((p) => p.trim())
      .find((p) => p.length > 0 && !p.startsWith("-") && !p.startsWith("#")) ?? "";

  const redirectUris = [...new Set(faq.match(COMPOSIO_CALLBACK) ?? [])];
  const faqTitles = [...faq.matchAll(/^### (.+)$/gm)].map((m) => m[1].trim());

  return {
    name,
    description,
    category: headerField(text, "Category:"),
    authSchemes: splitSchemes(headerField(text, "Auth:")),
    managed: parseManaged(headerField(text, "Composio-managed OAuth available?")),
    redirectUris,
    faqTitles,
    hasOAuthSetupSteps: redirectUris.length > 0 || SETUP_HINT.test(faq),
  };
}
