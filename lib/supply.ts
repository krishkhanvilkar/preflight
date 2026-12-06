import type { CatalogToolkit } from "./catalog/types.ts";
import { computeVerdict } from "./verdict.ts";
import { hasOAuth } from "./catalog/schemes.ts";

const isOAuth = (t: CatalogToolkit) => hasOAuth(t.authSchemes);
const hasGuidance = (t: CatalogToolkit) => t.hasOAuthSetupSteps || t.composioGuideUrl !== null;
const kindOf = (t: CatalogToolkit) => computeVerdict(t).kind;

export interface SupplyStats {
  totalToolkits: number;
  oauthToolkits: number;
  managed: number;
  /** What Composio's directory files under "Bring your own OAuth app". */
  listedBringYourOwn: number;
  bringYourOwnBreakdown: { nothing_to_register: number; machine_to_machine: number; register_app: number };
  registerAppWithGuidance: number;
  registerAppWithoutGuidance: number;
  composioGuides: number;
  composioGuidesOnManaged: number;
}

/** Supply-health numbers for the /supply page and the memo. Pure: same catalog, same numbers. */
export function computeSupplyStats(catalog: CatalogToolkit[]): SupplyStats {
  const oauth = catalog.filter(isOAuth);
  const byo = oauth.filter((t) => t.managed !== true);
  const count = (kind: string) => byo.filter((t) => kindOf(t) === kind).length;
  const registerApp = byo.filter((t) => kindOf(t) === "register_app");
  const guided = catalog.filter((t) => t.composioGuideUrl !== null);

  return {
    totalToolkits: catalog.length,
    oauthToolkits: oauth.length,
    managed: oauth.length - byo.length,
    listedBringYourOwn: byo.length,
    bringYourOwnBreakdown: {
      nothing_to_register: count("nothing_to_register"),
      machine_to_machine: count("machine_to_machine"),
      register_app: registerApp.length,
    },
    registerAppWithGuidance: registerApp.filter(hasGuidance).length,
    registerAppWithoutGuidance: registerApp.filter((t) => !hasGuidance(t)).length,
    composioGuides: guided.length,
    composioGuidesOnManaged: guided.filter((t) => t.managed === true).length,
  };
}

/**
 * Toolkits where a developer must register an app and finds no steps anywhere,
 * ranked by tool count. Tool count is a demand proxy only; Composio has real usage data.
 */
export function gapBacklog(catalog: CatalogToolkit[]): CatalogToolkit[] {
  return catalog
    .filter((t) => isOAuth(t) && t.managed !== true && kindOf(t) === "register_app" && !hasGuidance(t))
    .sort((a, b) => b.tools - a.tools || a.slug.localeCompare(b.slug));
}
