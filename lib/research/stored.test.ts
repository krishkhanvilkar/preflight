import { describe, expect, test } from "vitest";
import { getToolkit } from "../catalog/load.ts";
import { normalizeUrl } from "./evidence.ts";
import { storedGuides, storedStatus, type StoredGuide } from "./stored.ts";

describe("storedStatus", () => {
  const guide = (researchedOn: string, secondPass?: object) =>
    ({ researchedOn, result: { secondPass } }) as unknown as StoredGuide;
  const today = new Date("2026-12-07T12:00:00Z");

  test("a guide one model wrote is a Draft", () => {
    expect(storedStatus(guide("2026-12-07"), today)).toBe("Draft");
  });

  test("a guide a second model rewrote is Agent-checked", () => {
    expect(storedStatus(guide("2026-12-07", { from: "a" }), today)).toBe("Agent-checked");
  });

  test("a guide with a date that doesn't parse is Stale", () => {
    expect(storedStatus(guide("last week"), today)).toBe("Stale");
  });

  test("a guide older than 90 days is Stale, however it was checked", () => {
    expect(storedStatus(guide("2026-08-01", { from: "a" }), today)).toBe("Stale");
    expect(storedStatus(guide("2026-09-10"), today)).toBe("Draft");
  });
});

/** Stored guides ship in the repo, so they are held to the same evidence rules as a live run. */
describe("stored guides", () => {
  const entries = Object.entries(storedGuides());

  test("the store loads", () => {
    expect(Array.isArray(entries)).toBe(true);
  });

  test.each(entries)("%s is a catalog toolkit with a dated guide written from pages our server read", (slug, stored) => {
    expect(getToolkit(slug)?.slug).toBe(slug);
    expect(stored.researchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(stored.result.model).toBeTruthy();
    expect(stored.result.retrievedUrls.length).toBeGreaterThan(0);
    expect(stored.result.guide.steps.length).toBeGreaterThan(0);
  });

  test.each(entries)("%s holds only https links and nothing that looks like a credential", (_slug, stored) => {
    const g = stored.result.guide;
    const urls = [...stored.result.retrievedUrls, g.developerConsoleUrl, ...[...g.steps, ...g.scopes, ...g.prerequisites, g.review, g.redirectUriField].map((l) => l.source)];
    for (const u of urls.filter((u): u is string => typeof u === "string")) expect(new URL(u).protocol).toBe("https:");
    expect(JSON.stringify(stored)).not.toMatch(/bearer\s|nvapi-|AIza[0-9A-Za-z_-]{20}|sk-[A-Za-z0-9]{20}/i);
  });

  test.each(entries)("%s marks a line Documented only when its source is a page that was read", (_slug, stored) => {
    const read = new Set(stored.result.retrievedUrls.map(normalizeUrl));
    const g = stored.result.guide;
    for (const line of [...g.steps, ...g.scopes, ...g.prerequisites, g.review, g.redirectUriField]) {
      if (line.evidence === "Documented") expect(read.has(normalizeUrl(String(line.source)))).toBe(true);
    }
  });
});
