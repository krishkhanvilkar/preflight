import { describe, expect, test } from "vitest";
import { probeOAuth } from "./probe.ts";

type Routes = Record<string, unknown>;

/** A fake fetch that serves JSON for known URLs and 404 for everything else. */
const fakeFetch = (routes: Routes) =>
  (async (input: string | URL) => {
    const url = String(input);
    if (!(url in routes)) return new Response("not found", { status: 404 });
    return Response.json(routes[url]);
  }) as typeof fetch;

// Shapes copied from Attio's live metadata (fetched Dec 5, 2026).
const ATTIO: Routes = {
  "https://mcp.attio.com/.well-known/oauth-protected-resource": {
    resource: "https://mcp.attio.com/mcp",
    authorization_servers: ["https://app.attio.com"],
  },
  "https://app.attio.com/.well-known/oauth-authorization-server": {
    issuer: "https://mcp.attio.com",
    authorization_endpoint: "https://app.attio.com/oidc/authorize",
    token_endpoint: "https://app.attio.com/oidc/token",
    registration_endpoint: "https://app.attio.com/oauth/register",
    scopes_supported: ["openid", "offline_access", "mcp", "email"],
  },
};

describe("probeOAuth", () => {
  test("follows protected-resource metadata to the auth server and detects DCR", async () => {
    const r = await probeOAuth("https://mcp.attio.com/mcp", { fetch: fakeFetch(ATTIO) });
    expect(r.found).toBe(true);
    expect(r.authorizationServer).toBe("https://app.attio.com");
    expect(r.supportsDcr).toBe(true);
    expect(r.registrationEndpoint).toBe("https://app.attio.com/oauth/register");
    expect(r.scopes).toEqual(["openid", "offline_access", "mcp", "email"]);
  });

  test("falls back to the auth-server document at the URL's own origin", async () => {
    const r = await probeOAuth("https://auth.example.com", {
      fetch: fakeFetch({
        "https://auth.example.com/.well-known/oauth-authorization-server": {
          authorization_endpoint: "https://auth.example.com/authorize",
          token_endpoint: "https://auth.example.com/token",
        },
      }),
    });
    expect(r.found).toBe(true);
    expect(r.supportsDcr).toBe(false);
    expect(r.supportsCimd).toBe(false);
  });

  test("reads OpenID Connect discovery when there is no OAuth metadata document", async () => {
    const r = await probeOAuth("https://id.example.com", {
      fetch: fakeFetch({
        "https://id.example.com/.well-known/openid-configuration": {
          authorization_endpoint: "https://id.example.com/auth",
          token_endpoint: "https://id.example.com/token",
          registration_endpoint: "https://id.example.com/register",
        },
      }),
    });
    expect(r.supportsDcr).toBe(true);
    expect(r.documentUrl).toBe("https://id.example.com/.well-known/openid-configuration");
  });

  test("detects Client ID Metadata Document support", async () => {
    const r = await probeOAuth("https://cimd.example.com", {
      fetch: fakeFetch({
        "https://cimd.example.com/.well-known/oauth-authorization-server": {
          authorization_endpoint: "https://cimd.example.com/a",
          token_endpoint: "https://cimd.example.com/t",
          client_id_metadata_document_supported: true,
        },
      }),
    });
    expect(r.supportsCimd).toBe(true);
  });

  test("reports not found, without throwing, when nothing is published", async () => {
    const r = await probeOAuth("https://nothing.example.com", { fetch: fakeFetch({}) });
    expect(r.found).toBe(false);
    expect(r.supportsDcr).toBe(false);
  });

  test("rejects non-https and private-network URLs before fetching anything", async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    for (const url of ["http://example.com", "https://localhost", "https://127.0.0.1", "https://10.0.0.5", "https://169.254.169.254"]) {
      const r = await probeOAuth(url, { fetch: spy });
      expect(r.found).toBe(false);
      expect(r.error).toMatch(/not allowed/);
    }
    expect(called).toBe(false);
  });

  test("refuses a public name that resolves to a private address", async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    const lookup = async () => ["10.0.0.5"];
    const r = await probeOAuth("https://internal.example.com", { fetch: spy, lookup });
    expect(r.error).toMatch(/private/);
    expect(called).toBe(false);
  });

  test("proceeds when the name resolves only to public addresses", async () => {
    const r = await probeOAuth("https://mcp.attio.com/mcp", { fetch: fakeFetch(ATTIO), lookup: async () => ["34.120.1.1"] });
    expect(r.found).toBe(true);
  });

  test("ignores a document whose endpoints aren't https", async () => {
    const r = await probeOAuth("https://bad.example.com", {
      fetch: fakeFetch({
        "https://bad.example.com/.well-known/oauth-authorization-server": {
          authorization_endpoint: "http://bad.example.com/a",
          token_endpoint: "http://bad.example.com/t",
        },
      }),
    });
    expect(r.found).toBe(false);
  });
});
