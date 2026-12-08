import { describe, expect, test } from "vitest";
import { fetchDoc, fetchSitemap, htmlToPage, pickLinks, type DocPage } from "./fetch-docs.ts";

const prose = "Register an OAuth app in the developer console. ".repeat(12);
const html = (body: string, title = "Docs") => `<html><head><title>${title}</title><script>steal()</script></head><body>${body}</body></html>`;
const ok = (body: string, type = "text/html; charset=utf-8") => new Response(body, { status: 200, headers: { "content-type": type } });
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });
const publicDns = async () => ["93.184.216.34"];

function fakeFetch(routes: Record<string, () => Response>) {
  const calls: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const route = routes[url];
    if (!route) return new Response("missing", { status: 404, headers: { "content-type": "text/html" } });
    return route();
  }) as typeof fetch;
  return { impl, calls };
}

describe("fetchDoc", () => {
  test("reads a docs page into text, dropping scripts and navigation", async () => {
    const { impl } = fakeFetch({
      "https://docs.acme.com/oauth": () => ok(html(`<nav>Home Pricing</nav><main><h1>OAuth apps</h1><p>${prose}</p></main>`, "OAuth apps")),
    });
    const page = await fetchDoc("https://docs.acme.com/oauth#top", { fetch: impl, lookup: publicDns });
    expect(page?.url).toBe("https://docs.acme.com/oauth");
    expect(page?.title).toBe("OAuth apps");
    expect(page?.text).toContain("Register an OAuth app");
    expect(page?.text).not.toContain("steal()");
    expect(page?.text).not.toContain("Pricing");
  });

  test("tries once more when a docs host stumbles, but not when the page isn't there", async () => {
    let tries = 0;
    const { impl, calls } = fakeFetch({
      "https://docs.acme.com/oauth": () => {
        tries += 1;
        if (tries === 1) throw new TypeError("fetch failed");
        return ok(html(`<p>${prose}</p>`));
      },
      "https://docs.acme.com/busy": () => new Response("busy", { status: 503, headers: { "content-type": "text/html" } }),
    });
    expect((await fetchDoc("https://docs.acme.com/oauth", { fetch: impl, lookup: publicDns, retryDelayMs: 0 }))?.url).toBe("https://docs.acme.com/oauth");
    expect(await fetchDoc("https://docs.acme.com/busy", { fetch: impl, lookup: publicDns, retryDelayMs: 0 })).toBeNull();
    expect(await fetchDoc("https://docs.acme.com/gone", { fetch: impl, lookup: publicDns, retryDelayMs: 0 })).toBeNull();
    expect(calls.filter((u) => u.endsWith("/busy"))).toHaveLength(2);
    expect(calls.filter((u) => u.endsWith("/gone"))).toHaveLength(1);
  });

  test("follows redirects and checks every hop", async () => {
    const { impl, calls } = fakeFetch({
      "https://acme.com/docs": () => redirect("/docs/oauth"),
      "https://acme.com/docs/oauth": () => ok(html(`<p>${prose}</p>`)),
    });
    expect((await fetchDoc("https://acme.com/docs", { fetch: impl, lookup: publicDns }))?.url).toBe("https://acme.com/docs/oauth");
    expect(calls).toHaveLength(2);
  });

  test("refuses a redirect to a private address", async () => {
    const { impl, calls } = fakeFetch({ "https://acme.com/docs": () => redirect("https://internal.acme.com/") });
    const lookup = async (host: string) => (host === "internal.acme.com" ? ["10.0.0.5"] : ["93.184.216.34"]);
    expect(await fetchDoc("https://acme.com/docs", { fetch: impl, lookup })).toBeNull();
    expect(calls).toEqual(["https://acme.com/docs"]);
  });

  test("refuses http, private hosts, non-text responses and empty shells", async () => {
    const { impl } = fakeFetch({
      "https://acme.com/app.pdf": () => ok("%PDF", "application/pdf"),
      "https://acme.com/spa": () => ok(html(`<div id="root"></div>`)),
    });
    for (const url of ["http://acme.com/docs", "https://localhost/docs", "https://acme.com/app.pdf", "https://acme.com/spa", "https://acme.com/404"]) {
      expect(await fetchDoc(url, { fetch: impl, lookup: publicDns }), url).toBeNull();
    }
  });

  test("treats a malformed redirect as an unreadable page instead of failing the run", async () => {
    const { impl } = fakeFetch({ "https://acme.com/docs": () => redirect("http://[x") });
    expect(await fetchDoc("https://acme.com/docs", { fetch: impl, lookup: publicDns })).toBeNull();
  });

  test("gives up after too many redirects", async () => {
    const { impl } = fakeFetch({
      "https://acme.com/a": () => redirect("/b"),
      "https://acme.com/b": () => redirect("/c"),
      "https://acme.com/c": () => redirect("/d"),
      "https://acme.com/d": () => redirect("/e"),
      "https://acme.com/e": () => ok(html(`<p>${prose}</p>`)),
    });
    expect(await fetchDoc("https://acme.com/a", { fetch: impl, lookup: publicDns })).toBeNull();
  });
});

describe("fetchSitemap", () => {
  const xml = (locs: string[]) => `<?xml version="1.0"?><urlset>${locs.map((l) => `<url><loc> ${l} </loc></url>`).join("")}</urlset>`;

  test("lists the https pages a sitemap names, once each", async () => {
    const { impl } = fakeFetch({
      "https://acme.com/docs/sitemap.xml": () =>
        ok(xml(["https://acme.com/docs/oauth/apps", "https://acme.com/docs/oauth/apps", "http://acme.com/old", "https://acme.com/docs/a?x=1&amp;y=2"]), "text/xml"),
    });
    expect(await fetchSitemap("https://acme.com/docs/sitemap.xml", { fetch: impl, lookup: publicDns })).toEqual([
      "https://acme.com/docs/oauth/apps",
      "https://acme.com/docs/a?x=1&y=2",
    ]);
  });

  test("returns nothing for an HTML page, a missing sitemap or a private host", async () => {
    const { impl } = fakeFetch({ "https://acme.com/sitemap.xml": () => ok(html(`<p>${prose}</p>`)) });
    const lookup = async (host: string) => (host === "internal.acme.com" ? ["10.0.0.5"] : ["93.184.216.34"]);
    for (const url of ["https://acme.com/sitemap.xml", "https://acme.com/docs/sitemap.xml", "https://internal.acme.com/sitemap.xml"]) {
      expect(await fetchSitemap(url, { fetch: impl, lookup }), url).toEqual([]);
    }
  });
});

describe("htmlToPage", () => {
  test("keeps https links, resolved and de-duplicated, including sidebar links", () => {
    const page = htmlToPage(
      html(`<nav><a href="/docs/oauth/apps">Create an OAuth app</a></nav><main><a href="/docs/oauth/apps#x">again</a><a href="javascript:x()">bad</a><a href="http://acme.com/insecure">http</a></main>`),
      "https://acme.com/docs",
    );
    expect(page.links).toEqual([{ url: "https://acme.com/docs/oauth/apps", text: "Create an OAuth app" }]);
  });

  test("keeps the address of a link to another host in the text, since that is usually the console", () => {
    const page = htmlToPage(
      html(
        `<main><p>Find your client ID on the <a href="https://api.slack.com/apps">App Management</a> page.</p>` +
          `<p>See <a href="/docs/scopes">scopes</a> and <a href="https://www.strava.com/settings/api">https://www.strava.com/settings/api</a>.</p></main>`,
      ),
      "https://docs.slack.dev/authentication",
    );
    expect(page.text).toContain("App Management (https://api.slack.com/apps) page");
    expect(page.text).toContain("See scopes and https://www.strava.com/settings/api.");
  });
});

describe("pickLinks", () => {
  const page = (links: DocPage["links"]): DocPage => ({ url: "https://acme.com/docs", title: "", text: "", links });

  test("counts a docs path as the second signal, so a guide named by one OAuth word still gets read", () => {
    const picked = pickLinks(
      [
        page([
          { url: "https://developers.acme.com/guides/mcp/enterprise-managed-authorization", text: "Enterprise-managed authorization" },
          { url: "https://developers.acme.com/docs/tokens", text: "Tokens" },
          { url: "https://acme.com/security", text: "Security" },
          { url: "https://acme.com/token-sale", text: "Token sale" },
        ]),
      ],
      ["acme.com"],
      new Set(),
      5,
    );
    expect(picked).toEqual(["https://developers.acme.com/docs/tokens", "https://developers.acme.com/guides/mcp/enterprise-managed-authorization"]);
  });

  test("counts a developer docs host as the second signal, so Deel's link titled only 'OAuth 2.0' gets read", () => {
    const picked = pickLinks(
      [
        page([
          { url: "https://developer.acme.com/api/oauth", text: "OAuth 2.0" },
          { url: "https://developer.acme.com/api/quickstart", text: "Guides" },
          { url: "https://acme.com/api/oauth", text: "OAuth 2.0" },
          { url: "https://developer.acme.com/api/payroll", text: "Payroll" },
        ]),
      ],
      ["acme.com"],
      new Set(),
      5,
    );
    expect([...picked].sort()).toEqual(["https://developer.acme.com/api/oauth", "https://developer.acme.com/api/quickstart"]);
  });

  test("skips deprecated docs and prefers the current page to its beta copy, so the budget isn't spent twice", () => {
    const picked = pickLinks(
      [
        page([
          { url: "https://developer.acme.com/api/quickstart", text: "Quickstart" },
          { url: "https://developer.acme.com/api/beta/quickstart", text: "Quickstart" },
          { url: "https://developer.acme.com/api/deprecated/quickstart", text: "Quickstart" },
          { url: "https://developer.acme.com/legacy/oauth", text: "OAuth" },
          { url: "https://developer.acme.com/api/beta/oauth-apps", text: "OAuth apps" },
        ]),
      ],
      ["acme.com"],
      new Set(),
      5,
    );
    expect([...picked].sort()).toEqual(["https://developer.acme.com/api/beta/oauth-apps", "https://developer.acme.com/api/quickstart"]);
  });

  test("ranks OAuth pages on the vendor's domains and skips the rest", () => {
    const picked = pickLinks(
      [
        page([
          { url: "https://acme.com/blog/launch", text: "Our launch" },
          { url: "https://developer.acme.com/docs/oauth/register-app", text: "Register an OAuth app" },
          { url: "https://acme.com/docs/scopes", text: "OAuth scopes and permissions" },
          { url: "https://evil.example/oauth/app", text: "OAuth app setup" },
          { url: "https://acme.com/login", text: "Developer login" },
          { url: "https://github.com/acme/oauth-app", text: "OAuth app sample" },
          { url: "https://acme.com/docs/seen", text: "OAuth app" },
          { url: "https://acme.com/app-integrations/slack", text: "Slack integration app" },
          { url: "https://acme.com/blog/oauth-tips", text: "OAuth tips for app developers" },
        ]),
      ],
      ["acme.com"],
      new Set(["https://acme.com/docs/seen"]),
      5,
    );
    expect([...picked].sort()).toEqual(["https://acme.com/docs/scopes", "https://developer.acme.com/docs/oauth/register-app"]);
  });
});
