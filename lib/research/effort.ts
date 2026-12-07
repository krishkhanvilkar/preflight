/**
 * Time and effort for a researched guide. A duration the vendor's docs state is used as stated.
 * Otherwise the estimate comes from the guide's own shape (steps by hand, who must act first,
 * whether a review gates production) and says so, with its working, so it is never passed off as
 * a documented figure.
 */

export interface EffortInput {
  timeToFirstConnection: string | null;
  timeToProduction: string | null;
  productionWaitingOn: string | null;
  prerequisites: { item: string }[];
  steps: { actor: "agent" | "human"; title: string }[];
  review: { required: "yes" | "no" | "unknown"; name: string | null };
  blockers: { blocker: string }[];
}

export interface Estimate {
  text: string;
  /** stated: the docs give it. estimated: worked out from the guide. unknown: not enough to say. */
  basis: "stated" | "estimated" | "unknown";
  why: string;
}

export interface Effort {
  firstConnection: Estimate;
  production: Estimate;
  /** Steps a person must do in a browser, and steps an agent or script can do. Null when the docs gave no steps. */
  split: { human: number; agent: number } | null;
  /** The restricted mode a new app runs in until it's approved, when a blocker names one. */
  limitedMode: string | null;
}

/** Minutes for a step done by hand in a console, and for one a script runs. Rough, by design. */
const HUMAN_STEP_MIN = 6;
const AGENT_STEP_MIN = 2;
/** Creating the auth config in Composio and connecting a test account. */
const COMPOSIO_SETUP_MIN = 10;
/** Waiting on another person (an admin, billing) adds about this much to a first connection. */
const WAIT_FOR_OTHERS_MIN = 15;

const GATES: [RegExp, string][] = [
  [/\b(admin|administrator|owner)\b/i, "an admin"],
  [/\bpaid\b|\b(pro|business|enterprise|premium|team) plan\b|subscription|billing/i, "a paid plan"],
  [/verif(y|ied|ication)|due diligence|\bKY[BC]\b/i, "a verified account"],
];
const LIMITED = /single[- ]player|limited to|sandbox|development mode|test mode|beta app|own account|allow ?list|only (?:you|your)/i;

const bucket = (minutes: number) =>
  minutes <= 15 ? "Under 15 minutes" : minutes <= 30 ? "15 to 30 minutes" : minutes <= 60 ? "30 to 60 minutes" : "1 to 2 hours";

const joinAnd = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function estimateEffort(g: EffortInput): Effort {
  const human = g.steps.filter((s) => s.actor === "human").length;
  const agent = g.steps.length - human;
  const gates = GATES.filter(([re]) => g.prerequisites.some((p) => re.test(p.item))).map(([, name]) => name);
  const limitedMode = g.blockers.find((b) => LIMITED.test(b.blocker))?.blocker ?? null;

  const minutes = COMPOSIO_SETUP_MIN + human * HUMAN_STEP_MIN + agent * AGENT_STEP_MIN + gates.length * WAIT_FOR_OTHERS_MIN;
  const stepsWhy = `${plural(human, "step")} by hand, ${agent} scriptable, then the auth config in Composio`;
  const firstConnection: Estimate = g.timeToFirstConnection
    ? { text: g.timeToFirstConnection, basis: "stated", why: "The vendor's docs give this duration." }
    : g.steps.length === 0
      ? { text: "Unknown", basis: "unknown", why: "The docs read don't list the steps to register an app, so there's nothing to estimate from." }
      : {
        text: bucket(minutes),
        basis: "estimated",
        why: gates.length ? `${stepsWhy}, and you may need ${joinAnd(gates)} first.` : `${stepsWhy}, nothing to wait for.`,
      };

  const waitingOn = g.productionWaitingOn ?? g.review.name;
  let production: Estimate;
  if (g.timeToProduction) {
    production = { text: `${g.timeToProduction}${g.productionWaitingOn ? `, waiting on ${g.productionWaitingOn}` : ""}`, basis: "stated", why: "The vendor's docs give this duration." };
  } else if (g.review.required === "yes") {
    production = { text: `Days to weeks, waiting on ${waitingOn ?? "the vendor's review"}`, basis: "estimated", why: "The docs say a review is required but not how long it takes." };
  } else if (g.review.required === "no") {
    production = { text: "Same day: no review", basis: "estimated", why: "The docs say no review is needed before other people can connect." };
  } else {
    production = { text: "Unknown", basis: "unknown", why: "The docs read don't say whether production needs a review. Ask the vendor before you plan a launch date." };
  }

  return { firstConnection, production, split: g.steps.length ? { human, agent } : null, limitedMode };
}
