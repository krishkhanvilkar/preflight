import { describe, expect, test } from "vitest";
import { isAllowedUrl, isPrivateAddress } from "./probe.ts";
import { publicFetch, publicOnlyLookup } from "./public-fetch.ts";

describe("isPrivateAddress", () => {
  test("covers every non-public IPv4 range, not just the RFC 1918 basics", () => {
    for (const ip of ["0.1.2.3", "10.0.0.1", "100.64.0.1", "100.127.255.255", "127.0.0.1", "169.254.169.254", "172.31.0.1", "192.0.0.8", "192.168.1.1", "198.18.0.1", "198.19.255.255", "224.0.0.1", "255.255.255.255", "not-an-ip"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
  });

  test("lets real public addresses through, right up to the edges of the blocked ranges", () => {
    for (const ip of ["8.8.8.8", "93.184.216.34", "100.63.255.255", "100.128.0.0", "172.32.0.1", "198.20.0.1", "223.255.255.255"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  test("covers IPv6 loopback, unique-local, link-local, mapped and NAT64", () => {
    for (const ip of ["::1", "::", "fd00::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::a00:1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    expect(isPrivateAddress("2606:4700::1111")).toBe(false);
  });
});

describe("isAllowedUrl", () => {
  test("refuses private names, trailing-dot tricks and IP literals in private ranges", () => {
    for (const url of ["https://localhost./", "https://LOCALHOST/", "https://printer.local/", "https://100.64.0.1/", "https://0.0.0.0/", "https://[::1]/", "http://example.com/"]) {
      expect(isAllowedUrl(url), url).toBe(false);
    }
    expect(isAllowedUrl("https://docs.example.com/oauth")).toBe(true);
    expect(isAllowedUrl("https://93.184.216.34/")).toBe(true);
  });
});

describe("publicFetch", () => {
  test("refuses an IP literal in a private range before connecting", async () => {
    await expect(publicFetch("https://127.0.0.1/")).rejects.toThrow(/non-public/);
    await expect(publicFetch("https://[::1]/")).rejects.toThrow(/non-public/);
  });

  test("refuses a name that resolves to a private address, at connect time", async () => {
    const error = (await publicFetch("https://localhost:8443/").catch((e: unknown) => e)) as Error & { cause?: { code?: string } };
    expect(error).toBeInstanceOf(Error);
    expect(error.cause?.code).toBe("EPRIVATEADDR");
  });

  test("the connect-time lookup refuses private answers", async () => {
    const code = await new Promise((resolve) => publicOnlyLookup("localhost", {}, (e) => resolve(e?.code)));
    expect(code).toBe("EPRIVATEADDR");
  });
});
