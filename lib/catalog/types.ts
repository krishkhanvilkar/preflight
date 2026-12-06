/** One row of Composio's toolkit index (https://docs.composio.dev/toolkits.md). */
export interface ToolkitEntry {
  /** Page slug, lowercase, e.g. "attio_mcp". Used in docs URLs and our routes. */
  slug: string;
  name: string;
  tools: number;
  triggers: number;
  /** e.g. ["OAUTH2", "S2S_OAUTH2"], in the order Composio lists them. */
  authSchemes: string[];
  /** true / false for OAuth toolkits; null when Composio shows "—" (no OAuth). */
  managed: boolean | null;
}

/** A toolkit as stored in data/catalog.json: index row + page facts + guide coverage. */
export interface CatalogToolkit extends ToolkitEntry {
  description?: string;
  category?: string;
  redirectUris?: string[];
  faqTitles?: string[];
  /** Setup steps for your own OAuth app on the toolkit page (OAuth toolkits only). */
  hasOAuthSetupSteps: boolean;
  /** Matching guide on https://composio.dev/auth, if one exists. */
  composioGuideUrl: string | null;
}

/** The committed snapshot written by scripts/sync-catalog.mts. */
export interface Catalog {
  syncedAt: string;
  sources: string[];
  toolkits: CatalogToolkit[];
}

/** Facts read from one toolkit page (https://docs.composio.dev/toolkits/{slug}.md). */
export interface ToolkitPage {
  name: string;
  description: string;
  category: string;
  authSchemes: string[];
  managed: boolean | null;
  /** Composio callback URLs the page tells developers to register, de-duplicated. */
  redirectUris: string[];
  /** FAQ question headings, e.g. "How do I set up custom OAuth credentials for Zendesk?" */
  faqTitles: string[];
  /** True when the page gives steps for registering your own OAuth app. */
  hasOAuthSetupSteps: boolean;
}
