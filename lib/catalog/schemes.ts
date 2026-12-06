/**
 * Auth schemes as Composio's toolkit index spells them. One list, shared by the verdict,
 * the supply stats and the sync, so they can't drift apart.
 * Census of all 2,155 toolkits on Dec 6, 2026: API_KEY 1503, OAUTH2 341, DCR_OAUTH 322,
 * S2S_OAUTH2 60, BASIC 40, NO_AUTH 38, BEARER_TOKEN 14, and one each of OAUTH1 (Trello),
 * BASIC_WITH_JWT, GOOGLE_SERVICE_ACCOUNT, SAML.
 */
export const OAUTH_SCHEMES = ["OAUTH2", "OAUTH1", "DCR_OAUTH", "S2S_OAUTH2"] as const;

/** Schemes where an end user signs in and consents, so someone must own an OAuth app. */
export const USER_CONSENT_OAUTH = ["OAUTH2", "OAUTH1"] as const;

export const isOAuthScheme = (s: string) => (OAUTH_SCHEMES as readonly string[]).includes(s);
export const isUserConsentOAuth = (s: string) => (USER_CONSENT_OAUTH as readonly string[]).includes(s);
export const hasOAuth = (schemes: string[]) => schemes.some(isOAuthScheme);

const LABELS: Record<string, string> = {
  OAUTH2: "OAuth 2.0",
  OAUTH1: "OAuth 1.0a",
  DCR_OAUTH: "OAuth with Dynamic Client Registration",
  S2S_OAUTH2: "machine-to-machine OAuth (client credentials)",
  API_KEY: "an API key",
  BEARER_TOKEN: "a bearer token",
  BASIC: "a username and password (Basic auth)",
  BASIC_WITH_JWT: "Basic auth exchanged for a JWT",
  GOOGLE_SERVICE_ACCOUNT: "a Google service account key",
  SAML: "SAML single sign-on",
  NO_AUTH: "no authentication",
};

export const schemeLabel = (scheme: string) => LABELS[scheme] ?? scheme.toLowerCase().replace(/_/g, " ");
