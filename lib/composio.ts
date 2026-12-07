/** Composio facts used across guides. Each one cites the page it came from. */

export const CALLBACK = {
  current: "https://backend.composio.dev/api/v3/toolkits/auth/callback",
  legacy: "https://backend.composio.dev/api/v1/auth-apps/add",
  source: "https://docs.composio.dev/docs/authentication/programmatic-auth-configs",
} as const;

/** What to type into a vendor's redirect field: the callback URL, or only its host when the field takes a domain. */
export const callbackFor = (takes: "url" | "domain" | "unknown") =>
  takes === "domain" ? new URL(CALLBACK.current).host : CALLBACK.current;

export const DOCS = {
  managedVsCustom: "https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app",
  whiteLabeling: "https://docs.composio.dev/docs/authentication/white-labeling-authentication",
  glossary: "https://docs.composio.dev/reference/glossary",
  managedDirectory: "https://docs.composio.dev/toolkits/managed-auth",
  authConfigs: "https://dashboard.composio.dev/~/project/auth-configs",
} as const;

export const toolkitDocsUrl = (slug: string) => `https://docs.composio.dev/toolkits/${slug}`;

/**
 * Which callback a developer should register. Composio documents v3 as current and v1 as
 * a supported legacy default that some toolkits still use. What breaks a connection is a
 * mismatch, so if the toolkit's own page names a URL we surface that one first.
 */
export function recommendedCallback(pageRedirectUris: string[] = []): {
  url: string;
  why: string;
} {
  if (pageRedirectUris.includes(CALLBACK.legacy)) {
    return {
      url: CALLBACK.legacy,
      why: "This toolkit's Composio page uses the legacy callback, which Composio still supports. Register it exactly, or register the current one and set oauth_redirect_uri to match.",
    };
  }
  return {
    url: CALLBACK.current,
    why: "Composio's current callback. Also set it as oauth_redirect_uri in your auth config: some toolkit defaults still use the legacy URL, and any mismatch fails with redirect_uri_mismatch.",
  };
}
