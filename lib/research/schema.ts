/**
 * The shape the research agent hands back. Every factual line carries the URL it came from
 * (or null), so the evidence labeler can check it against the pages the agent actually read.
 */

export const DIFFICULTIES = ["Easy", "Medium", "Hard"] as const;
export const ACTORS = ["agent", "human"] as const;
export const REVIEW = ["yes", "no", "unknown"] as const;
/** What the vendor's redirect field accepts. Strava's "Authorization Callback Domain" takes a host, not a URL. */
export const REDIRECT_TAKES = ["url", "domain", "unknown"] as const;
export type RedirectTakes = (typeof REDIRECT_TAKES)[number];

type Sourced = { sourceUrl: string | null };

export interface ResearchedGuide {
  /** The vendor's own domains, e.g. ["vercel.com"]. Only these count as official sources. */
  officialDomains: string[];
  summary: string;
  difficulty: (typeof DIFFICULTIES)[number];
  difficultyReason: string;
  developerConsoleUrl: string | null;
  timeToFirstConnection: string | null;
  timeToProduction: string | null;
  productionWaitingOn: string | null;
  prerequisites: ({ item: string } & Sourced)[];
  steps: ({ title: string; detail: string; actor: (typeof ACTORS)[number] } & Sourced)[];
  scopes: ({ name: string; purpose: string } & Sourced)[];
  review: { required: (typeof REVIEW)[number]; name: string | null; detail: string | null } & Sourced;
  redirectUriField: { name: string | null; takes: RedirectTakes } & Sourced;
  blockers: { blocker: string; fallback: string }[];
  unknowns: string[];
}

const str = { type: "string" } as const;
const nullableStr = { anyOf: [{ type: "string" }, { type: "null" }] } as const;
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const arrayOf = (items: unknown) => ({ type: "array", items });

/** JSON Schema for `output_config.format`. Mirrors ResearchedGuide field for field. */
export const RESEARCHED_GUIDE_SCHEMA = obj({
  officialDomains: arrayOf(str),
  summary: str,
  difficulty: { type: "string", enum: [...DIFFICULTIES] },
  difficultyReason: str,
  developerConsoleUrl: nullableStr,
  timeToFirstConnection: nullableStr,
  timeToProduction: nullableStr,
  productionWaitingOn: nullableStr,
  prerequisites: arrayOf(obj({ item: str, sourceUrl: nullableStr })),
  steps: arrayOf(obj({ title: str, detail: str, actor: { type: "string", enum: [...ACTORS] }, sourceUrl: nullableStr })),
  scopes: arrayOf(obj({ name: str, purpose: str, sourceUrl: nullableStr })),
  review: obj({ required: { type: "string", enum: [...REVIEW] }, name: nullableStr, detail: nullableStr, sourceUrl: nullableStr }),
  redirectUriField: obj({ name: nullableStr, takes: { type: "string", enum: [...REDIRECT_TAKES] }, sourceUrl: nullableStr }),
  blockers: arrayOf(obj({ blocker: str, fallback: str })),
  unknowns: arrayOf(str),
});

export type ParseResult = { ok: true; guide: ResearchedGuide } | { ok: false; error: string };

type Check = (value: unknown, path: string) => string | null;

const isStr: Check = (v, p) => (typeof v === "string" ? null : `${p} must be a string`);
const isNullableStr: Check = (v, p) => (v === null || typeof v === "string" ? null : `${p} must be a string or null`);
const isOneOf =
  (values: readonly string[]): Check =>
  (v, p) =>
    typeof v === "string" && values.includes(v) ? null : `${p} must be one of ${values.join(", ")}`;
const isArrayOf =
  (item: Check): Check =>
  (v, p) => {
    if (!Array.isArray(v)) return `${p} must be an array`;
    for (const [i, x] of v.entries()) {
      const e = item(x, `${p}[${i}]`);
      if (e) return e;
    }
    return null;
  };
const isObject =
  (shape: Record<string, Check>): Check =>
  (v, p) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return `${p} must be an object`;
    for (const [key, check] of Object.entries(shape)) {
      const e = check((v as Record<string, unknown>)[key], `${p}.${key}`);
      if (e) return e;
    }
    return null;
  };

const guideCheck = isObject({
  officialDomains: isArrayOf(isStr),
  summary: isStr,
  difficulty: isOneOf(DIFFICULTIES),
  difficultyReason: isStr,
  developerConsoleUrl: isNullableStr,
  timeToFirstConnection: isNullableStr,
  timeToProduction: isNullableStr,
  productionWaitingOn: isNullableStr,
  prerequisites: isArrayOf(isObject({ item: isStr, sourceUrl: isNullableStr })),
  steps: isArrayOf(isObject({ title: isStr, detail: isStr, actor: isOneOf(ACTORS), sourceUrl: isNullableStr })),
  scopes: isArrayOf(isObject({ name: isStr, purpose: isStr, sourceUrl: isNullableStr })),
  review: isObject({ required: isOneOf(REVIEW), name: isNullableStr, detail: isNullableStr, sourceUrl: isNullableStr }),
  redirectUriField: isObject({ name: isNullableStr, takes: isOneOf(REDIRECT_TAKES), sourceUrl: isNullableStr }),
  blockers: isArrayOf(isObject({ blocker: isStr, fallback: isStr })),
  unknowns: isArrayOf(isStr),
});

/**
 * Checks model output in code as well: not every provider enforces a schema, and the ones that
 * do can still stop early.
 */
export function validateResearchedGuide(value: unknown): ParseResult {
  const error = guideCheck(value, "guide");
  return error ? { ok: false, error } : { ok: true, guide: value as ResearchedGuide };
}

export function parseResearchedGuide(text: string): ParseResult {
  try {
    return validateResearchedGuide(JSON.parse(text));
  } catch {
    return { ok: false, error: "output is not valid JSON" };
  }
}
