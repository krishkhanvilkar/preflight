import { describe, expect, test } from "vitest";
import { extractGuideSlugs, guideUrlFor } from "./guides.ts";

const html = `
  <a href="/auth/gmail">Gmail</a>
  <a href="https://composio.dev/auth/google-search-console">GSC</a>
  <a href="/auth/slack_legacy_vs_standard">Slack legacy vs standard</a>
  <a href="/auth/gmail">Gmail again</a>
  <a href="/pricing">Pricing</a>`;

describe("extractGuideSlugs", () => {
  test("collects each guide slug once, from relative and absolute links", () => {
    expect(extractGuideSlugs(html)).toEqual(["gmail", "google-search-console", "slack_legacy_vs_standard"]);
  });
});

describe("guideUrlFor", () => {
  const guides = extractGuideSlugs(html);

  test("matches a toolkit slug exactly", () => {
    expect(guideUrlFor("gmail", guides)).toBe("https://composio.dev/auth/gmail");
  });

  test("matches when the guide uses hyphens and the toolkit uses underscores", () => {
    expect(guideUrlFor("google_search_console", guides)).toBe(
      "https://composio.dev/auth/google-search-console",
    );
  });

  test("returns null when no guide exists", () => {
    expect(guideUrlFor("vercel", guides)).toBeNull();
  });
});
