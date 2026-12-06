import { isAllowedUrl, probeOAuth, systemLookup } from "@/lib/probe.ts";
import { publicFetch } from "@/lib/public-fetch.ts";
import { createRateLimiter } from "@/lib/rate-limit.ts";

const PROBES_PER_MINUTE = 10;
const limiter = createRateLimiter({ limit: PROBES_PER_MINUTE, windowMs: 60_000 });

const clientKey = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";

/** GET /api/probe?url=https://... → ProbeResult. Read-only; public https hosts only. */
export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url")?.trim() ?? "";
  if (!isAllowedUrl(url)) {
    return Response.json({ error: "Enter a public https URL, like https://mcp.attio.com/mcp." }, { status: 400 });
  }

  const decision = limiter(clientKey(request));
  if (!decision.allowed) {
    return Response.json(
      { error: `Too many checks. Try again in ${decision.retryAfterSeconds} seconds.` },
      { status: 429, headers: { "retry-after": String(decision.retryAfterSeconds) } },
    );
  }

  const result = await probeOAuth(url, { lookup: systemLookup, fetch: publicFetch });
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}
