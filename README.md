# Preflight

**Before you connect an app through Composio: do you need your own OAuth app, and what do you do next?**

Preflight answers that for every toolkit in Composio's catalog. If Composio has no setup steps for an app, an agent reads the vendor's own developer docs and writes a guide, and every line of the guide shows how it is known.

Live: **https://preflight-black.vercel.app** · Built for the Composio APM, Integrations take-home.

**If you have five minutes:**
1. [`/supply`](https://preflight-black.vercel.app/supply): of 548 "bring your own" toolkits, only 202 need a developer to register an app, and 182 of those have no setup steps on Composio.
2. [`/g/deel`](https://preflight-black.vercel.app/g/deel): a stored guide. Every line says whether it came from a vendor page (with the link), was inferred, or is unknown.
3. [`/library`](https://preflight-black.vercel.app/library): open an app without a guide and click **Research {app}'s developer docs**. A draft arrives in seconds; a second model rewrites it a minute or two later and the page shows what changed.
4. [`/evals`](https://preflight-black.vercel.app/evals): 31 facts from vendor docs. The best model got 27 right and none wrong, and every miss is listed.

---

## The problem, in Composio's own numbers

From Composio's public toolkit catalog, synced and counted by `npm run sync` (see `/supply`):

| | Toolkits |
|---|---:|
| All toolkits | 2,155 |
| Use OAuth | 687 |
| Composio runs the OAuth app (managed) | 139 |
| Bring your own app | 548 |
| … of which register themselves (Dynamic Client Registration) | 322 |
| … of which use machine-to-machine credentials | 24 |
| … of which a developer must **register an OAuth app first** | **202** |
| … … with setup steps on Composio | 20 |
| … … **with no setup steps** | **182** |

The directory sorts apps into two buckets, managed and bring-your-own, and DCR apps fit neither: they are "bring your own" but need no registration at all. So "bring your own" covers 548 apps, yet only 202 of them ask anything of the developer, and 182 of those 202 come with no instructions. Preflight is built for those 182 apps.

## Try it

1. Open the home page and search for an app by name, or paste its URL.
2. **Verdict first.** Do you need your own app? The answer comes from Composio's catalog and no model is involved: managed, self-registering (DCR), machine-to-machine, register-your-own, or not OAuth.
3. If it's register-your-own and has no steps, click **Research {app}'s developer docs**. A fast model writes a draft from the vendor's docs in seconds. A second, larger model then writes the guide again from the same pages, and the page shows what changed between the two.
4. Every line carries a tag saying how it is known. **Composio data** comes from the catalog. **Documented** means the line comes from a vendor page the agent read, and links to that page. **Inferred** means it doesn't, and **Unknown** is shown as unknown, not guessed. Time estimates carry **From the docs**, **Estimate** (with the working) or **Unknown**.
5. **Share** gives a signed link (`/s?…`) that renders the same guide, and the signature stops anyone editing it and passing it off as Preflight's. **Copy as Markdown** gives the text for a ticket or a doc.

Other pages: `/library` lists the 100 register-your-own apps with no steps, ranked by tool count, each with its guide status (Queued, Draft, Agent-checked, Verified, Stale). `/supply` has the numbers above. `/evals` shows how the guides score against facts taken from the vendors' own docs.

### From a coding agent (MCP)

Preflight is also an MCP server, so the agent wiring up an integration reads the same answer the developer does. Three read-only tools: `check_app` (the verdict, from the catalog), `get_setup_guide` (Composio's steps plus any researched vendor guide, with evidence labels) and `list_library`. They answer from the catalog and stored guides, so a call costs no model time.

```bash
claude mcp add --transport http preflight https://preflight-black.vercel.app/api/mcp
```

It is stateless JSON-RPC over the Streamable HTTP transport, with no SDK dependency (`lib/mcp.ts` for the tools, `lib/mcp-http.ts` for the transport rules, `app/api/mcp/route.ts`). It speaks both eras of the protocol on one endpoint:

- **2026-07-28** (no handshake): `server/discover`, the version in every request's `_meta`, results marked `resultType: "complete"` with cache hints, and the `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` headers checked against the body (a mismatch is a 400 `HeaderMismatch`, an unknown version a 400 that lists the supported ones).
- **2025-03-26 to 2025-11-25** (`initialize` first), which is what Claude Code sent when I connected it on 8 Dec.

The `Origin` header is checked as the spec requires. Run locally, the server answers only requests addressed to a loopback name from loopback pages, so a DNS-rebound page is refused whatever it claims; deployed, it refuses a malformed or opaque origin. 60 calls a minute per client, and tests for both eras, every header rule, each tool and bad input.

## What I learned

- **The gap is narrower and deeper than the directory suggests.** 548 apps are "bring your own", but 322 of them register themselves, so the real work is 202 apps, and 182 of those have no steps anywhere on Composio.
- **The facts that cost a developer a day are console facts, not OAuth facts.** Strava's redirect field is called "Authorization Callback Domain" and takes a domain, not a URL. Strava apps need review past 10 connected athletes. Deel blocks app creation until a due-diligence check passes. The guide's fields (console, redirect field, review, blockers) are built around these.
- **What gets read matters more than which model reads it.** On Deel the first guide came from one page and was useless. Following links two levels deep gave ten pages, the console path and the gate. The evals and the Deel run found nine problems, each in my own code rather than in a model. Checking the deployed site on 8 Dec found a tenth on the library's top app: Infisical's guide came back with nothing documented, because its OAuth-applications pages appear in the docs sitemap and link-following never reached them. When no suggested page is about OAuth, the reader now checks the vendor's sitemap. On the same app that took the guide from 0 of 2 lines Documented to 8 of 8, with the console path, the redirect field and the one scope.
- **Free models mostly fail by leaving things out.** Across every eval round, one model stated one fact wrongly, twice: Flash Lite said Notion needs a review before other workspaces can connect, and Notion's docs say review "is not required". An invented gate is the costliest kind of error, because the developer waits on something that doesn't exist. That is one reason the fast draft gets replaced by a second model's version. Every other miss was an omission, which is why "missed" and "wrong" are scored apart, and why a missed fact shows as Unknown instead of a guess.
- **Documented is not the same as right.** A Databricks guide came back with 15 of 17 lines Documented from ten real Databricks pages, and answered the wrong question: it explained service-principal (machine-to-machine) secrets, while Composio's Databricks toolkit needs a user-consent OAuth app. Evidence labels check where a line came from, not whether it answers the developer's question, so a person reads each stored guide before it ships, and this one didn't. A later Vercel guide failed the same way: it read Vercel's Marketplace pages and concluded Vercel has no self-serve OAuth registration, when the Integrations Console issues a client ID, secret and redirect URL. Its unknowns were honest, but its verdict was wrong, so it wasn't stored either.
- **A wrong step can come from the prompt, not the model.** Canvas and a live BigCommerce run on the deployed site both told the developer to build the OAuth callback and token exchange, which Composio does for them. Two vendors with the same mistake pointed at the prompt: it said what the client ID was for, but not who runs the flow. One added rule fixed both. BigCommerce went to 15 of 15 Documented with the console's own field name ("Auth callback URL"), and Canvas lost its three code steps.
- **Name matching needs restraint.** One edit turns "Strava" (not on Composio) into "Strale" (on it), so a spelling match is offered as "Did you mean…?" and never taken as the answer. The edge-case set is in `evals/live-run.md` (`node scripts/live-run.ts`).

## How it works

```
 search / URL
     │
     ▼
 resolve ──► Composio catalog (synced JSON, no runtime calls)
     │            │
     │            ▼
     │       verdict engine ── deterministic, tested: managed · DCR · M2M · register · not OAuth
     │
     ▼  register-your-own with no steps
 live probe ─── reads /.well-known/oauth-authorization-server and openid-configuration
     │           (SSRF-guarded: public https only, DNS pinned, every redirect re-checked)
     ▼
 research agent (server-sent events)
   1. plan   : fast model picks the vendor's docs pages
   2. fetch  : our server reads up to 10 pages (vendor domains only, no aggregators)
   3. draft  : Gemini 3.5 Flash Lite writes the guide        ── ~6 s, shown at once
   4. deepen : Nemotron 3 Ultra writes it again from the same pages ── 1–2 min
   5. compare: field-by-field diff of draft vs final, shown to the reader
     │          (Gemini 3.8 Flash is last in the chain, used only if both fail)
     ▼
 guide + evidence tags + effort estimate + signed share link
```

## Key decisions

**Facts before models.** The verdict, the redirect URL Composio expects, and whether steps exist all come from Composio's catalog, in tested code with no LLM. The model only does the part that needs reading: what the vendor's console calls things, which scopes exist, whether an app needs review.

**Model choice was measured.** The model order comes from scoring seven free models against 31 facts from the vendors' own docs across Strava, Linear, Notion, Slack and Zoom, five runs each (`npm run eval`, results in `evals/runs/`, summary on `/evals`):

| Model | Right (of 31) | Wrong | Failed runs | Median time |
|---|---:|---:|---:|---:|
| Nemotron 3 Ultra (NVIDIA, free) | 27 | 0 | 0/5 | 85 s |
| Gemini 3.5 Flash Lite | 18 | 0 | 0/5 | 6 s |
| MiniMax M3.1 Flash | 13–18 | 0 | 1–2/5 | 57–69 s |
| Nemotron 3.5 Lightning | 10 | 0 | 1/5 | 84 s |
| Gemini 3.8 Flash | 0 | 0 | 5/5 (free-tier 503s) | — |
| Kimi K3.1 Pro, Step 5 Preview | 0 | 0 | 5/5 (timeouts) | — |

These figures come from the latest round for each model; `/evals` shows every round.

**A fast draft, then a deeper second pass.** No single free model was both fast and accurate: Flash Lite is 14× faster, and Nemotron gets 9 more facts right. So the reader gets Flash Lite's draft in seconds, and Nemotron's version replaces it one to two minutes later, with a table of what changed. If Nemotron fails or runs out of time, the draft stays, labelled "Not yet checked by a second model". A guide is never lost to a slow model.

**Built for how free models fail.** Free tiers return 503s, rate-limit and stall, and the code handles each case separately:
- Fast models retry a 503 briefly; a slow model hands on at once.
- A rate limit or auth error benches that model for 10 minutes. An outage or timeout benches it for 1 minute.
- Each model gets its own share of the time limit. The last model in the chain gets whatever time is left.
- A docs host that stumbles (network error, 5xx, 429) gets one retry. A 404 gets none.

The deployed chain, scored the same way on 7 Dec while Google's free tier was congested: **24 of 31 right, 0 wrong, 0 failed runs**. Flash Lite timed out on all five apps, so Nemotron wrote every guide and no draft was shown; that is the worst case, not the usual one. Run again on 8 Dec after the sitemap change: the same 24 of 31, none wrong. The first try of this design, before the fixes below, got 11 of 31 with two failed runs.

The evals, and a live run on Deel (an app outside the answer keys), found nine problems in my own code. `/evals` lists each one with its fix and test. On Deel the first guide came from one page and said nothing useful. After the fixes it read ten pages and found the console path (Organization settings → Developer → Apps), the due-diligence check that blocks app creation, and the App Store review.

**No database.** The catalog is a synced JSON file. Researched guides are cached for a day, and a share link carries the whole guide with an HMAC signature. With no database, nothing breaks after the demo and no user data is kept.

**Vendor pages and model output are untrusted input.** Docs pages are fetched by our own server, on public https only. DNS is checked first, the connection is pinned, every redirect is re-checked, and size and time are capped. Model output is validated against a schema. A line is only marked Documented if its source is a page our server actually read on the vendor's own domain; any other line is marked Inferred. Model text is escaped, so copied Markdown can't carry a link or an image. Prompts say outright that page text is data, never instructions.

**Effort estimates show their working.** "First connection: 15–30 minutes (estimate)" comes from a stated formula: Composio setup, plus each human step, plus each agent step, plus the time each gate adds (admin, paid plan, verified account). If the docs state a time, the guide quotes it and says so.

## What's verified, and what isn't

| Claim | How it's checked |
|---|---|
| Verdicts and supply numbers | Unit tests against catalog fixtures; recomputed on every `npm run sync` |
| Guide facts | 31 facts on 5 apps taken from the vendors' docs, each with its source URL (`evals/answer-keys.json`), scored right / missed / wrong |
| The answer keys themselves | On 8 Dec, five facts (one per app) were checked again against the live source pages. All five still hold; the Slack one was narrowed to apps created after 29 May 2025, as the changelog says |
| Fetching safety (probe and docs reader) | Tests for every private IPv4 and IPv6 range, names that resolve to a private address (checked again at connect time, against DNS rebinding), and redirects to private hosts |
| Share links | A tampered link is rejected (test) |

**What remains uncertain:**
- The eval has 5 apps and 31 facts. It is enough to rank models and catch regressions, not to promise accuracy on all 182 apps.
- A single run can be worse than the draft: on one Strava run the draft got 7/7 and the second pass 6/7. The page shows the diff so a reader can see this happen.
- I haven't registered an OAuth app on a vendor console by following a generated guide end to end yet. Vercel shows why I stopped short of it. Composio's Vercel toolkit uses Vercel's classic integration flow (`vercel.com/integrations/<slug>/new`). To get a client ID there you need a logo, 1920×1080 gallery images, EULA and privacy URLs and a signed partner agreement. A developer [reported in October 2026](https://community.vercel.com/t/unlisted-external-oauth-integration-returns-404-on-listing-and-install-url/50515) that this exact Composio setup 404s on the install URL, even for the integration's owner, and the thread has no fix. That is a blocker no docs page mentions, and it is what a Verified guide would have to record.
- Free-tier limits cap research at about 50 runs a day per deployment (`RESEARCH_RUNS_PER_DAY`). Cached guides don't count.

## Who does what: code, model, person

| Work | Done by | Checked by |
|---|---|---|
| Verdict for every toolkit | Code, from Composio's catalog | Unit tests on catalog fixtures |
| Supply numbers | Code (`npm run sync`) | Tests; recomputed on every sync |
| Matching what was typed to a toolkit | Code | Tests, and the edge-case set in `evals/live-run.md` |
| Choosing the docs pages | Model proposes, code scores and follows links | Tests; the page lists every URL read |
| Reading the pages | Code (SSRF-guarded) | Tests |
| Writing the guide | Model; a second model writes it again | The diff is shown; evals score both |
| Evidence label on each line | Code: Documented only if the source page was read, on the vendor's domain | Tests |
| Time and effort estimate | Code formula over the guide's steps and gates | Tests |
| Answer keys (31 facts) | Taken from the vendors' docs with an agent's help, each with its source page | A sample of 5 re-checked against the live pages on 8 Dec (all held); not yet checked by a person |
| Registering an app on a vendor console | Not done yet | |

## Limitations

- Four ready-made guides ship: Azure DevOps (20 of 22 lines Documented), Deel (15 of 15), BigCommerce (15 of 15) and Canvas (10 of 11). Others were researched and held back after reading: Databricks and Vercel answered the wrong question (above), and Lark's docs need JavaScript (below). Any library app can still be researched live from its page.
- Deel's guide offers API tokens as the fallback if its due-diligence check blocks app creation. That is true on Deel's side, but Composio's Deel toolkit only takes OAuth, so the fallback doesn't help through Composio.
- The catalog is a snapshot from the last `npm run sync`, not live.
- Vendors whose docs are rendered entirely by JavaScript can't be read without a headless browser, which this zero-cost setup doesn't run. The guide says how many pages it read, so a thin result is visible.
- The research route needs up to 180 s (`maxDuration`). On Vercel that needs fluid compute, which the Hobby plan has.

## Next

- Research the other 96 library apps on a schedule, and research a guide again when its source pages change (hash them), not only when it turns 90 days old.
- Follow the top ten guides on the real vendor consoles. That is the only way a guide becomes Verified.
- Send a guide back to Draft when someone reports a problem with it (each guide page links to a prefilled issue).
- Rank the library by Composio's own connection attempts and failures instead of tool count.
- Read docs that render only with JavaScript, through a headless browser.
- Let the MCP server start live research too, once there is a way to meter it per caller.
- A browser side panel that opens on a vendor's console, shows the guide's next step, points at the field it names (Deel's "Redirect URLs") and copies Composio's callback URL. Not built: a reviewer won't install an unpacked extension, and the MCP server already puts the guide where the developer works.

## Run locally

Requires Node 24.

```bash
npm install
cp .env.example .env.local   # add free keys; see the comments in the file
npm run dev                  # http://localhost:3000
```

The catalog, verdicts, library and supply pages work with no keys. Live research needs a free Gemini key, and a free NVIDIA key adds the second pass.

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest), 237 tests |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run sync` | Re-download Composio's catalog into `data/catalog.json` |
| `npm run eval` | Score live research against the answer keys (`--chain` for the deployed setup, `--models a,b` to compare models) |
| `node scripts/eval-summary.ts` | Rebuild `evals/summary.json` for `/evals` |

Code map: `lib/catalog` (sync and parse), `lib/verdict.ts`, `lib/probe.ts` and `lib/public-fetch.ts` (SSRF-safe fetching), `lib/research` (plan, fetch, write, compare, effort, share, stored guides), `lib/mcp.ts` and `lib/mcp-http.ts` (MCP server), `lib/eval` (scoring), `app/` (pages and the SSE route at `app/api/research`).

## Time spent

About 8½ hours of active work from 5 to 8 December, against the 6–8 suggested. I measured it from session timestamps, counting only stretches with activity at least every five minutes.

- **About 2½ hours:** reading Composio's catalog and docs, the supply numbers, the verdict engine, the SSRF-guarded probe and the first research pipeline.
- **About 4 hours:** the answer keys and model comparison, the draft-then-second-pass design, stored guides and the MCP server.
- **About 2 hours:** the 2026-07-28 MCP transport, the prompt fix that keeps guides off OAuth plumbing Composio already runs, phone layout, checking the deployed site, and the sitemap step it called for.

If I had held to 8 hours, I'd have cut the 2026 MCP transport first. The brief didn't ask for it.
