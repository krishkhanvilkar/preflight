# Preflight

**Before you connect an app through Composio: do you need your own OAuth app, and what do you do next?**

Preflight answers that for every toolkit in Composio's catalog. If Composio has no setup steps for an app, an agent reads the vendor's own developer docs and writes a guide, and every line of the guide shows how it is known.

Live: _not deployed yet_ · Built for the Composio APM, Integrations take-home.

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
3. If it's register-your-own and has no steps, click **Research this app**. A fast model writes a draft from the vendor's docs in seconds. A second, larger model then writes the guide again from the same pages, and the page shows what changed between the two.
4. Every line carries a tag saying how it is known. **Composio data** comes from the catalog. **Documented** means the line comes from a vendor page the agent read, and links to that page. **Inferred** means it doesn't, and **Unknown** is shown as unknown, not guessed. Time estimates carry **From the docs**, **Estimate** (with the working) or **Unknown**.
5. **Share** gives a signed link (`/s?…`) that renders the same guide, and the signature stops anyone editing it and passing it off as Preflight's. **Copy as Markdown** gives the text for a ticket or a doc.

Other pages: `/library` lists the 100 register-your-own apps with no steps, ranked by gap. `/supply` has the numbers above. `/evals` shows how the guides score against hand-checked facts.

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
   4. deepen : Nemotron 3 Ultra writes it again from the same pages ── ~60–90 s
   5. compare: field-by-field diff of draft vs final, shown to the reader
     │          (Gemini 3.8 Flash is last in the chain, used only if both fail)
     ▼
 guide + evidence tags + effort estimate + signed share link
```

## Key decisions

**Facts before models.** The verdict, the redirect URL Composio expects, and whether steps exist all come from Composio's catalog, in tested code with no LLM. The model only does the part that needs reading: what the vendor's console calls things, which scopes exist, whether an app needs review.

**Model choice was measured.** The model order comes from scoring seven free models against 31 hand-checked facts across Strava, Linear, Notion, Slack and Zoom, five runs each (`npm run eval`, results in `evals/runs/`, summary on `/evals`):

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

The deployed chain, scored the same way on 7 Dec while Google's free tier was congested: **24 of 31 right, 0 wrong, 0 failed runs**. Flash Lite timed out on all five apps, so Nemotron wrote every guide and no draft was shown; that is the worst case, not the usual one. The first try of this design, before the fixes below, got 11 of 31 with two failed runs.

The evals, and a live run on Deel (an app outside the answer keys), found nine problems in my own code. `/evals` lists each one with its fix and test. On Deel the first guide came from one page and said nothing useful. After the fixes it read ten pages and found the console path (Organization settings → Developer → Apps), the due-diligence check that blocks app creation, and the App Store review.

**No database.** The catalog is a synced JSON file. Researched guides are cached for a day, and a share link carries the whole guide with an HMAC signature. With no database, nothing breaks after the demo and no user data is kept.

**Vendor pages and model output are untrusted input.** Docs pages are fetched by our own server, on public https only. DNS is checked first, the connection is pinned, every redirect is re-checked, and size and time are capped. Model output is validated against a schema. A line is only marked Documented if its source is a page our server actually read on the vendor's own domain; any other line is marked Inferred. Model text is escaped, so copied Markdown can't carry a link or an image. Prompts say outright that page text is data, never instructions.

**Effort estimates show their working.** "First connection: 15–30 minutes (estimate)" comes from a stated formula: Composio setup, plus each human step, plus each agent step, plus the time each gate adds (admin, paid plan, verified account). If the docs state a time, the guide quotes it and says so.

## What's verified, and what isn't

| Claim | How it's checked |
|---|---|
| Verdicts and supply numbers | Unit tests against catalog fixtures; recomputed on every `npm run sync` |
| Guide facts | 31 hand-checked facts on 5 apps, each with a source URL (`evals/answer-keys.json`), scored right / missed / wrong |
| Fetching safety (probe and docs reader) | Tests for every private IPv4 and IPv6 range, names that resolve to a private address (checked again at connect time, against DNS rebinding), and redirects to private hosts |
| Share links | A tampered link is rejected (test) |

**What remains uncertain:**
- The eval has 5 apps and 31 facts. It is enough to rank models and catch regressions, not to promise accuracy on all 182 apps.
- A single run can be worse than the draft: on one Strava run the draft got 7/7 and the second pass 6/7. The page shows the diff so a reader can see this happen.
- I haven't registered an OAuth app on a vendor console by following a generated guide end to end yet.
- Free-tier limits cap research at about 50 runs a day per deployment (`RESEARCH_RUNS_PER_DAY`). Cached guides don't count.

## Limitations

- The catalog is a snapshot from the last `npm run sync`, not live.
- Vendors whose docs are rendered entirely by JavaScript can't be read without a headless browser, which this zero-cost setup doesn't run. The guide says how many pages it read, so a thin result is visible.
- The research route needs up to 180 s (`maxDuration`). On Vercel that needs fluid compute, which the Hobby plan has.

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
| `npm test` | Unit tests (Vitest), 192 tests |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run sync` | Re-download Composio's catalog into `data/catalog.json` |
| `npm run eval` | Score live research against the answer keys (`--chain` for the deployed setup, `--models a,b` to compare models) |
| `node scripts/eval-summary.ts` | Rebuild `evals/summary.json` for `/evals` |

Code map: `lib/catalog` (sync and parse), `lib/verdict.ts`, `lib/probe.ts` and `lib/public-fetch.ts` (SSRF-safe fetching), `lib/research` (plan, fetch, write, compare, effort, share), `lib/eval` (scoring), `app/` (pages and the SSE route at `app/api/research`).

## Time spent

TODO(Krish): hours, and how they split.
