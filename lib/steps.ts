import type { CatalogToolkit } from "./catalog/types.ts";
import type { Verdict } from "./verdict.ts";
import { CALLBACK, DOCS, recommendedCallback, toolkitDocsUrl } from "./composio.ts";

/** How sure we are of a line, and why. Shown next to every step. */
export type EvidenceLabel =
  | "Verified by hand"
  | "Agent-checked"
  | "Composio data"
  | "Documented"
  | "Inferred"
  | "Unknown";

export interface Step {
  title: string;
  body: string;
  evidence: EvidenceLabel;
  source?: string;
  /** A value the developer pastes somewhere, shown with a copy button. */
  copy?: string;
}

const connectStep = (name: string): Step => ({
  title: "Connect a test account",
  body: `Start a connection to ${name} with a Connect Link, approve it as a test user, and check that the connected account shows as Active.`,
  evidence: "Documented",
  source: DOCS.glossary,
});

function registerSteps(t: CatalogToolkit): Step[] {
  const callback = recommendedCallback(t.redirectUris);
  return [
    {
      title: `Create an OAuth app in ${t.name}`,
      body: `Composio's catalog doesn't say where ${t.name}'s developer console is or what its app review involves. Find it in ${t.name}'s own developer docs before you plan a launch date.`,
      evidence: "Unknown",
    },
    {
      title: "Add Composio's callback as the redirect URI",
      body: callback.why,
      evidence: "Documented",
      source: CALLBACK.source,
      copy: callback.url,
    },
    {
      title: "Create a custom auth config in Composio",
      body: `In the Composio dashboard, add an auth config for ${t.name} that uses your own credentials. Paste the client ID and secret from your OAuth app, and set oauth_redirect_uri to the URL you registered.`,
      evidence: "Documented",
      source: DOCS.managedVsCustom,
    },
    connectStep(t.name),
  ];
}

function managedSteps(t: CatalogToolkit): Step[] {
  return [
    {
      title: "Create an auth config on Composio's OAuth app",
      body: `Add an auth config for ${t.name} and keep Composio's managed credentials. Nothing to register with ${t.name}.`,
      evidence: "Composio data",
      source: toolkitDocsUrl(t.slug),
    },
    connectStep(t.name),
    {
      title: "Move to your own OAuth app when you need to",
      body: `Your users see Composio on the consent screen until you do. Register your own app for your name and logo, scopes Composio doesn't request, or rate limits you don't share.`,
      evidence: "Documented",
      source: DOCS.whiteLabeling,
    },
  ];
}

function dcrSteps(t: CatalogToolkit): Step[] {
  return [
    {
      title: "Create an auth config",
      body: `${t.name} supports Dynamic Client Registration, so Composio registers itself as a client the first time someone connects. There are no client credentials for you to create.`,
      evidence: "Composio data",
      source: toolkitDocsUrl(t.slug),
    },
    connectStep(t.name),
  ];
}

function machineSteps(t: CatalogToolkit): Step[] {
  return [
    {
      title: `Each customer creates an API client in ${t.name}`,
      body: `Client credentials have no consent screen and no redirect URI. Your customer creates a service account or API client in their own ${t.name} account and gives you its client ID and secret.`,
      evidence: "Composio data",
      source: toolkitDocsUrl(t.slug),
    },
    {
      title: "Connect with those credentials",
      body: "Collect the client ID and secret in your connection flow, then check that the connected account shows as Active.",
      evidence: "Documented",
      source: DOCS.glossary,
    },
  ];
}

function noOAuthSteps(t: CatalogToolkit, v: Verdict): Step[] {
  return [
    {
      title: "Collect the credential your users already have",
      body: v.summary,
      evidence: "Composio data",
      source: toolkitDocsUrl(t.slug),
    },
    connectStep(t.name),
  ];
}

/** The ordered setup path for a toolkit. Built from Composio data and Composio's docs only. */
export function setupSteps(t: CatalogToolkit, v: Verdict): Step[] {
  switch (v.kind) {
    case "register_app":
      return registerSteps(t);
    case "ship_on_managed":
      return managedSteps(t);
    case "nothing_to_register":
      return dcrSteps(t);
    case "machine_to_machine":
      return machineSteps(t);
    case "no_oauth":
      return noOAuthSteps(t, v);
    default:
      return [];
  }
}

/** Plain-text version of a guide, for pasting into a coding agent or a ticket. */
export function guideAsMarkdown(t: CatalogToolkit, v: Verdict, steps: Step[], syncedDate: string): string {
  const lines = [
    `# ${t.name} on Composio: ${v.title}`,
    "",
    v.summary,
    "",
    ...steps.flatMap((s, i) => [
      `${i + 1}. **${s.title}** (${s.evidence}${s.source ? `: ${s.source}` : ""})`,
      `   ${s.body}`,
      ...(s.copy ? [`   \`${s.copy}\``] : []),
    ]),
    "",
    `Source: ${toolkitDocsUrl(t.slug)}, synced ${syncedDate}.`,
  ];
  return lines.join("\n");
}
