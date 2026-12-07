import { normalizeUrl } from "./evidence.ts";

/**
 * What a fast model's draft and a slower model's rewrite of the same pages say differently. Two
 * models reading the same docs and landing on the same fact is evidence too, so agreement is
 * reported beside the changes.
 */

/** The parts of a guide that are compared. The labelled guide fits. */
export interface ComparableGuide {
  developerConsoleUrl: string | null;
  difficulty: string;
  timeToFirstConnection: string | null;
  timeToProduction: string | null;
  productionWaitingOn: string | null;
  review: { required: string; name: string | null };
  redirectUriField: { name: string | null; takes: string };
  prerequisites: unknown[];
  steps: unknown[];
  scopes: unknown[];
  blockers: { blocker: string }[];
  unknowns: string[];
  coverage: { documented: number; total: number };
}

export interface GuideChange {
  field: string;
  label: string;
  /** added: the draft didn't say; removed: the rewrite doesn't say; changed: they differ. */
  kind: "added" | "changed" | "removed";
  before: string | null;
  after: string | null;
}

export interface GuideComparison {
  changes: GuideChange[];
  /** Labels of facts both passes stated, and stated the same way. */
  agreed: string[];
}

const plain = (s: string | null) => (s === null ? null : s.trim().replace(/\s+/g, " ").toLowerCase());
const urlKey = (s: string | null) => (s === null ? null : (normalizeUrl(s) ?? s).toLowerCase());

const review = (g: ComparableGuide) => (g.review.required === "unknown" ? null : g.review.name ? `${g.review.required} (${g.review.name})` : g.review.required);
const redirect = (g: ComparableGuide) => (g.redirectUriField.name ? `${g.redirectUriField.name}, takes a ${g.redirectUriField.takes}` : null);
const blockers = (g: ComparableGuide) => (g.blockers.length === 0 ? "none" : `${g.blockers.length}: ${g.blockers.map((b) => b.blocker).join("; ")}`);

interface Fact {
  field: string;
  label: string;
  value: (g: ComparableGuide) => string | null;
  /** What counts as the same fact. Defaults to the text, ignoring case and spacing. */
  key?: (s: string | null) => string | null;
  /** A count, where a different number is a change but the same number isn't agreement on a fact. */
  tally?: boolean;
}

const FACTS: Fact[] = [
  { field: "developerConsoleUrl", label: "Developer console", value: (g) => g.developerConsoleUrl, key: urlKey },
  // The review's name is wording; whether there is one is the fact.
  { field: "review", label: "App review", value: review, key: (s) => plain(s)?.split(" (")[0] ?? null },
  { field: "redirectUriField", label: "Redirect field", value: redirect },
  { field: "difficulty", label: "Difficulty", value: (g) => g.difficulty },
  { field: "timeToFirstConnection", label: "Time to first connection", value: (g) => g.timeToFirstConnection },
  { field: "timeToProduction", label: "Time to production", value: (g) => g.timeToProduction },
  { field: "productionWaitingOn", label: "Production waits on", value: (g) => g.productionWaitingOn },
  { field: "prerequisites", label: "Prerequisites", value: (g) => String(g.prerequisites.length), tally: true },
  { field: "steps", label: "Steps", value: (g) => String(g.steps.length), tally: true },
  { field: "scopes", label: "Scopes", value: (g) => String(g.scopes.length), tally: true },
  { field: "blockers", label: "Blockers", value: blockers, key: (s) => s?.split(":")[0] ?? null, tally: true },
  { field: "unknowns", label: "Open questions", value: (g) => String(g.unknowns.length), tally: true },
  { field: "coverage", label: "Lines backed by a page read", value: (g) => `${g.coverage.documented} of ${g.coverage.total}`, tally: true },
];

export function compareGuides(draft: ComparableGuide, final: ComparableGuide): GuideComparison {
  const changes: GuideChange[] = [];
  const agreed: string[] = [];
  for (const { field, label, value, key = plain, tally } of FACTS) {
    const before = value(draft);
    const after = value(final);
    if (key(before) === key(after)) {
      if (before !== null && !tally) agreed.push(label);
      continue;
    }
    const kind = before === null || before === "none" ? "added" : after === null ? "removed" : "changed";
    changes.push({ field, label, kind, before, after });
  }
  return { changes, agreed };
}
