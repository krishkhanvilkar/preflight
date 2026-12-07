import type { ToolkitEntry } from "./catalog/types.ts";
import { isOAuthScheme, isUserConsentOAuth, schemeLabel } from "./catalog/schemes.ts";

export { schemeLabel };

export type VerdictKind =
  | "nothing_to_register"
  | "ship_on_managed"
  | "register_app"
  | "machine_to_machine"
  | "no_oauth"
  | "unknown";

/** Verdicts where the vendor side still has work Composio data can't describe, so research helps. */
export const RESEARCH_KINDS: ReadonlySet<VerdictKind> = new Set(["register_app", "ship_on_managed", "machine_to_machine", "unknown"]);

export interface Verdict {
  kind: VerdictKind;
  title: string;
  summary: string;
  /** Does the developer have to register an OAuth app with the provider before launch? */
  registrationRequired: boolean;
  /** Other auth schemes this toolkit accepts, e.g. ["API_KEY"]. */
  alternatives: string[];
  evidence: { label: "Composio data"; url: string };
}

function decide(schemes: string[], managed: boolean | null): VerdictKind {
  if (schemes.length === 0) return "unknown";
  if (schemes.includes("DCR_OAUTH")) return "nothing_to_register";
  if (schemes.some(isUserConsentOAuth)) return managed ? "ship_on_managed" : "register_app";
  if (schemes.includes("S2S_OAUTH2")) return "machine_to_machine";
  return "no_oauth";
}

/** The scheme the verdict is about; everything else the toolkit accepts is an alternative. */
function primaryScheme(kind: VerdictKind, schemes: string[]): string | null {
  if (kind === "nothing_to_register") return "DCR_OAUTH";
  if (kind === "machine_to_machine") return "S2S_OAUTH2";
  if (kind === "ship_on_managed" || kind === "register_app") return schemes.find(isUserConsentOAuth) ?? null;
  return null;
}

function copy(kind: VerdictKind, t: ToolkitEntry): { title: string; summary: string } {
  const others = t.authSchemes.filter((s) => !isOAuthScheme(s)).map(schemeLabel);
  switch (kind) {
    case "nothing_to_register":
      return {
        title: "Nothing to register",
        summary: `${t.name} registers Composio as a client automatically (Dynamic Client Registration). Your users approve access and that's it. There's no OAuth app for you to create.`,
      };
    case "ship_on_managed":
      return {
        title: "Ship today on Composio's OAuth app",
        summary: `Composio already runs an OAuth app for ${t.name}, and it works in production. Register your own later if you need your app's name on the consent screen, scopes Composio doesn't request, or a rate limit you don't share with other Composio customers.`,
      };
    case "register_app":
      return {
        title: "Register your own OAuth app",
        summary: `Composio doesn't provide a shared OAuth app for ${t.name}. You create one in ${t.name}'s developer settings, then give Composio its client ID and secret in a custom auth config.`,
      };
    case "machine_to_machine":
      return {
        title: "Machine-to-machine credentials",
        summary: `${t.name} uses client credentials: there's no consent screen. Each customer creates a service account or API client in their own ${t.name} account and connects its client ID and secret.`,
      };
    case "no_oauth":
      return {
        title: "No OAuth app needed",
        summary: `${t.name} connects to Composio with ${others.join(" or ")}. There's no OAuth app to create or get approved.`,
      };
    default:
      return {
        title: "Auth method not listed",
        summary: `Composio's catalog doesn't list an auth method for ${t.name}. Check the toolkit page before planning.`,
      };
  }
}

/**
 * The verdict comes only from Composio's own catalog data, never from a model,
 * so the first line of every guide can't be made up.
 */
export function computeVerdict(t: ToolkitEntry): Verdict {
  const kind = decide(t.authSchemes, t.managed);
  const primary = primaryScheme(kind, t.authSchemes);
  return {
    kind,
    ...copy(kind, t),
    registrationRequired: kind === "register_app",
    alternatives: primary ? t.authSchemes.filter((s) => s !== primary) : [],
    evidence: { label: "Composio data", url: `https://docs.composio.dev/toolkits/${t.slug}` },
  };
}
