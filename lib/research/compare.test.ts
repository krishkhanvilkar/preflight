import { describe, expect, test } from "vitest";
import { compareGuides, type ComparableGuide } from "./compare.ts";

const base: ComparableGuide = {
  developerConsoleUrl: null,
  difficulty: "Medium",
  timeToFirstConnection: null,
  timeToProduction: null,
  productionWaitingOn: null,
  review: { required: "unknown", name: null },
  redirectUriField: { name: "Redirect URL", takes: "url" },
  prerequisites: [{ item: "An account" }],
  steps: [{ title: "Create the app" }, { title: "Add the redirect" }],
  scopes: [{ name: "read" }],
  blockers: [],
  unknowns: ["Review", "Rate limits"],
  coverage: { documented: 3, total: 6 },
};

describe("compareGuides", () => {
  test("names what the second pass found, changed or dropped, in plain words", () => {
    const deeper: ComparableGuide = {
      ...base,
      developerConsoleUrl: "https://www.strava.com/settings/api",
      review: { required: "yes", name: "Developer Program review" },
      redirectUriField: { name: "Authorization Callback Domain", takes: "domain" },
      blockers: [{ blocker: "Single-player mode" }],
      unknowns: ["Rate limits"],
      coverage: { documented: 7, total: 9 },
    };
    const { changes } = compareGuides(base, deeper);
    expect(changes.map((c) => c.field)).toEqual(["developerConsoleUrl", "review", "redirectUriField", "blockers", "unknowns", "coverage"]);
    expect(changes[0]).toMatchObject({ kind: "added", label: "Developer console", before: null, after: "https://www.strava.com/settings/api" });
    expect(changes[1]).toMatchObject({ kind: "added", before: null, after: "yes (Developer Program review)" });
    expect(changes[2]).toMatchObject({ kind: "changed", before: "Redirect URL, takes a url", after: "Authorization Callback Domain, takes a domain" });
    expect(changes[3]).toMatchObject({ kind: "added", before: "none", after: "1: Single-player mode" });
    expect(changes[4]).toMatchObject({ before: "2", after: "1" });
    expect(changes[5]).toMatchObject({ before: "3 of 6", after: "7 of 9" });
  });

  test("counts a fact both passes state the same way as agreement, which is evidence, not a change", () => {
    const same = { ...base, developerConsoleUrl: "https://linear.app/settings/api/", review: { required: "no", name: null } };
    const { changes, agreed } = compareGuides({ ...same, developerConsoleUrl: "https://LINEAR.app/settings/api" }, same);
    expect(changes).toEqual([]);
    expect(agreed).toEqual(["Developer console", "App review", "Redirect field", "Difficulty"]);
  });

  test("says when the second pass dropped a fact the draft had", () => {
    const { changes } = compareGuides({ ...base, timeToProduction: "2 to 4 weeks" }, base);
    expect(changes).toEqual([{ field: "timeToProduction", label: "Time to production", kind: "removed", before: "2 to 4 weeks", after: null }]);
  });

  test("ignores wording the model changed but not the fact, such as case and spacing", () => {
    const { changes } = compareGuides({ ...base, timeToFirstConnection: "About 15 minutes" }, { ...base, timeToFirstConnection: "about  15 minutes" });
    expect(changes).toEqual([]);
  });
});
