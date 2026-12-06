import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from "node:dns";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";
import { isPrivateAddress } from "./probe.ts";

type LookupCallback = (error: NodeJS.ErrnoException | null, address?: string | LookupAddress[], family?: number) => void;

/**
 * DNS for outgoing connections that refuses any answer containing a non-public address. It
 * runs when the socket connects, so a host can't pass a pre-check and then resolve to an
 * internal address for the real request (DNS rebinding).
 */
export function publicOnlyLookup(hostname: string, options: LookupOptions, callback: LookupCallback): void {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
      const refused: NodeJS.ErrnoException = new Error(`${hostname} resolves to a non-public address`);
      refused.code = "EPRIVATEADDR";
      return callback(refused);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

const agent = new Agent({ connect: { lookup: publicOnlyLookup as never } });

/**
 * fetch for URLs that came from outside: a model, a user or a web page. Connects only to
 * public addresses, checked at connect time on every request, redirects included.
 */
export const publicFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // An IP literal never reaches the lookup above, so it is checked here instead.
  if (isIP(host) && isPrivateAddress(host)) throw new TypeError(`Refused to connect to non-public address ${host}`);
  return undiciFetch(url, { ...(init as object), dispatcher: agent } as never);
}) as unknown as typeof fetch;
