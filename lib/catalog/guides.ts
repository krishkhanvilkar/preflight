const GUIDE_LINK = /href="(?:https:\/\/composio\.dev)?\/auth\/([a-z0-9_-]+)"/gi;

/** Guide slugs linked from https://composio.dev/auth, in page order, without repeats. */
export function extractGuideSlugs(html: string): string[] {
  return [...new Set([...html.matchAll(GUIDE_LINK)].map((m) => m[1].toLowerCase()))];
}

const canonical = (slug: string) => slug.replace(/-/g, "_");

/** The composio.dev/auth guide for a toolkit, or null. Guides sometimes use hyphens. */
export function guideUrlFor(toolkitSlug: string, guideSlugs: string[]): string | null {
  const hit = guideSlugs.find((g) => canonical(g) === canonical(toolkitSlug));
  return hit ? `https://composio.dev/auth/${hit}` : null;
}
