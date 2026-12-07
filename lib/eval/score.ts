/**
 * Scores a researched guide against facts a person checked by hand in the vendor's docs.
 * A fact the guide gets right is "right"; one it leaves out or marks unknown is "missed";
 * one it states differently is "wrong". Missing is honest; wrong is the costly kind.
 */
import type { RedirectTakes, ResearchedGuide } from "../research/schema.ts";

type ReviewAnswer = ResearchedGuide["review"]["required"];

export type Check =
  | { kind: "console"; pattern: string }
  | { kind: "redirectField"; pattern: string }
  | { kind: "takes"; expected: RedirectTakes }
  | { kind: "review"; accept: ReviewAnswer[] }
  | { kind: "mentions"; pattern: string };

export interface Fact {
  id: string;
  claim: string;
  source: string;
  check: Check;
}

export interface AnswerKey {
  app: string;
  checkedOn: string;
  facts: Fact[];
}

export type Verdict = "right" | "missed" | "wrong";

/** The fields scored. Both the raw guide and the evidence-labelled one have them. */
export type Gradable = Pick<
  ResearchedGuide,
  "summary" | "difficultyReason" | "developerConsoleUrl" | "timeToFirstConnection" | "timeToProduction" | "productionWaitingOn" | "blockers"
> & {
  prerequisites: { item: string }[];
  steps: { title: string; detail: string }[];
  review: { required: ReviewAnswer; name: string | null; detail: string | null };
  redirectUriField: { name: string | null; takes: RedirectTakes };
};

export interface FactResult {
  id: string;
  verdict: Verdict;
  /** What the guide said, for a person reading the scoreboard. */
  said: string | null;
}

const matches = (pattern: string, text: string) => new RegExp(pattern, "i").test(text);

/** Every line of prose a developer would read, joined, so a fact counts wherever the guide puts it. */
function prose(g: Gradable): string {
  return [
    g.summary,
    g.difficultyReason,
    g.timeToFirstConnection,
    g.timeToProduction,
    g.productionWaitingOn,
    ...g.prerequisites.map((p) => p.item),
    ...g.steps.flatMap((s) => [s.title, s.detail]),
    g.review.name,
    g.review.detail,
    g.redirectUriField.name,
    ...g.blockers.flatMap((b) => [b.blocker, b.fallback]),
  ]
    .filter(Boolean)
    .join("\n");
}

function judge(g: Gradable, check: Check): { verdict: Verdict; said: string | null } {
  switch (check.kind) {
    case "console": {
      const said = g.developerConsoleUrl;
      return { said, verdict: said === null ? "missed" : matches(check.pattern, said) ? "right" : "wrong" };
    }
    case "redirectField": {
      const said = g.redirectUriField.name;
      return { said, verdict: said === null ? "missed" : matches(check.pattern, said) ? "right" : "wrong" };
    }
    case "takes": {
      const said = g.redirectUriField.takes;
      return { said, verdict: said === "unknown" ? "missed" : said === check.expected ? "right" : "wrong" };
    }
    case "review": {
      const said = g.review.required;
      if (check.accept.includes(said)) return { said, verdict: "right" };
      return { said, verdict: said === "unknown" ? "missed" : "wrong" };
    }
    case "mentions":
      return matches(check.pattern, prose(g)) ? { said: "mentioned", verdict: "right" } : { said: null, verdict: "missed" };
  }
}

export function scoreGuide(g: Gradable, facts: Fact[]): FactResult[] {
  return facts.map((f) => ({ id: f.id, ...judge(g, f.check) }));
}

export function summarize(results: { verdict: Verdict }[]) {
  const count = (v: Verdict) => results.filter((r) => r.verdict === v).length;
  const total = results.length;
  return { right: count("right"), missed: count("missed"), wrong: count("wrong"), total, accuracy: total ? count("right") / total : 0 };
}
