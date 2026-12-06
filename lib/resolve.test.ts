import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { parseToolkitIndex } from "./catalog/parse.ts";
import { isConfident, resolveApp } from "./resolve.ts";

const entries = parseToolkitIndex(
  readFileSync(path.join(__dirname, "catalog", "__fixtures__", "toolkits-index.md"), "utf8"),
);

describe("resolveApp", () => {
  test("matches an exact display name, case-insensitively", () => {
    const r = resolveApp("gmail", entries);
    expect(r.status).toBe("match");
    if (r.status === "match") expect(r.toolkit.slug).toBe("gmail");
  });

  test("matches a multi-word name typed with spaces", () => {
    const r = resolveApp("Azure DevOps", entries);
    expect(r.status === "match" && r.toolkit.slug).toBe("azure_devops");
  });

  test("matches a website URL by its domain", () => {
    const r = resolveApp("https://vercel.com/integrations", entries);
    expect(r.status === "match" && r.toolkit.slug).toBe("vercel");
  });

  test("matches a bare domain with a subdomain", () => {
    const r = resolveApp("mcp.attio.com", entries);
    expect(r.status === "match" && r.toolkit.slug).toBe("attio_mcp");
  });

  test("forgives a small misspelling", () => {
    const r = resolveApp("vercell", entries);
    expect(r.status === "match" && r.toolkit.slug).toBe("vercel");
  });

  test("a spelling match is a suggestion, never a confident answer", () => {
    // "Strava" is one edit from "Strale", a different product: guessing would give a wrong verdict.
    expect(isConfident(resolveApp("vercell", entries))).toBe(false);
    expect(isConfident(resolveApp("Vercel", entries))).toBe(true);
    expect(isConfident(resolveApp("mcp.attio.com", entries))).toBe(true);
    expect(isConfident(resolveApp("nothing-like-this", entries))).toBe(false);
  });

  test("an ambiguous family name returns the exact match plus its relatives", () => {
    const r = resolveApp("Zoho", entries);
    expect(r.status).toBe("match");
    if (r.status === "match") {
      expect(r.toolkit.slug).toBe("zoho");
      expect(r.related.map((t) => t.slug)).toEqual(["zoho_mail", "zoho_projects"]);
    }
  });

  test("an app that is not on Composio returns none, with the cleaned name", () => {
    const r = resolveApp("Strava", entries);
    expect(r).toEqual({ status: "none", query: "strava" });
  });

  test("empty or whitespace input returns none", () => {
    expect(resolveApp("   ", entries).status).toBe("none");
  });
});
