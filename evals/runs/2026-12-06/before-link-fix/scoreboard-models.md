# Scoreboard, 2026-12-06

Facts checked by hand: 31 across Strava, Linear, Notion, Slack, Zoom. Right = matches the vendor's docs; missed = left out or marked unknown; wrong = stated differently.

| Model | Right | Missed | Wrong | Failed runs | Median time |
|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 18/31 (58%) | 12 | 1 | 0/5 | 5.6 s |
| gemini-3.8-flash | 0/31 (0%) | 31 | 0 | 5/5 | 120.0 s |
| nvidia/nemotron-3-ultra-550b-a55b | 22/31 (71%) | 9 | 0 | 0/5 | 72.1 s |
| moonshotai/kimi-k3.1-pro | 0/31 (0%) | 31 | 0 | 5/5 | 193.3 s |
| minimaxai/minimax-m3.1-flash | 18/31 (58%) | 13 | 0 | 1/5 | 68.7 s |
| stepfun-ai/step-5-preview | 0/31 (0%) | 31 | 0 | 5/5 | 175.0 s |
| nvidia/nemotron-3.5-lightning-30b-a3b | 10/31 (32%) | 21 | 0 | 1/5 | 84.4 s |

## Per fact

### Strava

| Fact | gemini-3.5-flash-lite | gemini-3.8-flash | nvidia/nemotron-3-ultra-550b-a55b | moonshotai/kimi-k3.1-pro | minimaxai/minimax-m3.1-flash | stepfun-ai/step-5-preview | nvidia/nemotron-3.5-lightning-30b-a3b |
|---|---|---|---|---|---|---|---|
| console: Apps are created at strava.com/settings/api. | right | missed | right | missed | right | missed | right |
| redirect-field: The console field is "Authorization Callback Domain". | right | missed | right | missed | right | missed | right |
| redirect-takes: That field takes a domain, not a URL. | right | missed | right | missed | right | missed | right |
| review: Past 10 connected athletes the app must be submitted for review. | missed | missed | right | missed | right | missed | missed |
| limited-mode: New apps start in single-player mode: only the developer's own account can connect. | right | missed | right | missed | right | missed | right |
| subscription: Creating an app needs a Strava subscription. | right | missed | right | missed | right | missed | right |
| athlete-cap: After upgrading in the API settings, the cap is 10 athletes until review. | right | missed | right | missed | right | missed | right |

gemini-3.8-flash failed after 120.0 s: TimeoutError: The operation was aborted due to timeout

moonshotai/kimi-k3.1-pro failed after 49.1 s: unavailable 503

stepfun-ai/step-5-preview failed after 150.7 s: TimeoutError: The operation was aborted due to timeout

### Linear

| Fact | gemini-3.5-flash-lite | gemini-3.8-flash | nvidia/nemotron-3-ultra-550b-a55b | moonshotai/kimi-k3.1-pro | minimaxai/minimax-m3.1-flash | stepfun-ai/step-5-preview | nvidia/nemotron-3.5-lightning-30b-a3b |
|---|---|---|---|---|---|---|---|
| console: OAuth apps are created under Settings, API, Applications. | right | missed | right | missed | right | missed | missed |
| redirect-field: The app form takes redirect callback URLs. | right | missed | right | missed | missed | missed | missed |
| redirect-takes: Callbacks are full URLs. | right | missed | right | missed | right | missed | missed |
| review: The docs describe no review before other workspaces connect. Claiming one is a fabrication. | right | missed | right | missed | right | missed | missed |
| own-workspace: Linear recommends a separate workspace for managing the OAuth app, since every admin can see it. | missed | missed | missed | missed | right | missed | missed |

gemini-3.8-flash failed after 120.0 s: TimeoutError: The operation was aborted due to timeout

moonshotai/kimi-k3.1-pro failed after 193.3 s: TimeoutError: The operation was aborted due to timeout

stepfun-ai/step-5-preview failed after 189.4 s: TimeoutError: The operation was aborted due to timeout

nvidia/nemotron-3.5-lightning-30b-a3b failed after 12.3 s: ResearchError: The model doesn't know where this app's developer docs are. Check the spelling, or try the vendor's own name.

### Notion

| Fact | gemini-3.5-flash-lite | gemini-3.8-flash | nvidia/nemotron-3-ultra-550b-a55b | moonshotai/kimi-k3.1-pro | minimaxai/minimax-m3.1-flash | stepfun-ai/step-5-preview | nvidia/nemotron-3.5-lightning-30b-a3b |
|---|---|---|---|---|---|---|---|
| console: OAuth integrations are created in the developer portal (app.notion.com/developers/connections; older notion.so links redirect). | **wrong** (https://developers.notion.com) | missed | missed | missed | missed | missed | missed |
| redirect-field: The form's OAuth section takes redirect URI(s). | right | missed | right | missed | missed | missed | missed |
| redirect-takes: Redirect URIs are full URLs. | missed | missed | right | missed | missed | missed | missed |
| review: "Marketplace submission or review is not required" to start authorizing. | missed | missed | right | missed | missed | missed | missed |
| install-scope: The installation scope (any workspace, or chosen workspaces) can't be changed after creation. | right | missed | right | missed | missed | missed | missed |

gemini-3.8-flash failed after 120.0 s: TimeoutError: The operation was aborted due to timeout

moonshotai/kimi-k3.1-pro failed after 196.7 s: TimeoutError: The operation was aborted due to timeout

minimaxai/minimax-m3.1-flash failed after 2.3 s: ResearchError: Couldn't read any developer docs on notion.so. The site may need JavaScript or block automated readers.

stepfun-ai/step-5-preview failed after 175.0 s: TimeoutError: The operation was aborted due to timeout

### Slack

| Fact | gemini-3.5-flash-lite | gemini-3.8-flash | nvidia/nemotron-3-ultra-550b-a55b | moonshotai/kimi-k3.1-pro | minimaxai/minimax-m3.1-flash | stepfun-ai/step-5-preview | nvidia/nemotron-3.5-lightning-30b-a3b |
|---|---|---|---|---|---|---|---|
| console: Apps are managed at api.slack.com/apps. | missed | missed | missed | missed | missed | missed | missed |
| redirect-field: Redirect URLs are set under OAuth & Permissions. | right | missed | right | missed | right | missed | right |
| redirect-takes: Redirect URLs are full URLs. | right | missed | right | missed | right | missed | right |
| review: Marketplace review is optional for installing in other workspaces, so either answer is defensible; the nuance facts below carry the substance. | missed | missed | missed | missed | missed | missed | missed |
| https: Redirect URLs must use HTTPS. | missed | missed | right | missed | right | missed | right |
| distribution: An app that isn't distributed installs only on the workspace that owns it. | missed | missed | missed | missed | right | missed | missed |
| unlisted-rate-limit: Commercially distributed apps outside the Marketplace get conversations.history and .replies at 1 request a minute, 15 messages each. | missed | missed | missed | missed | missed | missed | missed |

gemini-3.8-flash failed after 60.3 s: unavailable 503

moonshotai/kimi-k3.1-pro failed after 189.8 s: TimeoutError: The operation was aborted due to timeout

stepfun-ai/step-5-preview failed after 207.3 s: TimeoutError: The operation was aborted due to timeout

### Zoom

| Fact | gemini-3.5-flash-lite | gemini-3.8-flash | nvidia/nemotron-3-ultra-550b-a55b | moonshotai/kimi-k3.1-pro | minimaxai/minimax-m3.1-flash | stepfun-ai/step-5-preview | nvidia/nemotron-3.5-lightning-30b-a3b |
|---|---|---|---|---|---|---|---|
| console: Apps are built on the Zoom App Marketplace (marketplace.zoom.us). | right | missed | missed | missed | missed | missed | missed |
| redirect-field: The field is "OAuth redirect URL" in the Basic Info page's OAuth Information section. | right | missed | right | missed | right | missed | missed |
| redirect-takes: It takes a full URL. | missed | missed | right | missed | right | missed | missed |
| review: Publishing to the Marketplace goes through Zoom's app review. | right | missed | right | missed | missed | missed | right |
| limited-mode: Until published, only members of the developer's own Zoom account can use the app. | right | missed | right | missed | right | missed | missed |
| allow-list: An OAuth allow list is required as well as the redirect URL. | missed | missed | missed | missed | missed | missed | missed |
| role: The developer must be the account owner, an admin, or hold the "Zoom for developers" role. | missed | missed | missed | missed | missed | missed | missed |

gemini-3.8-flash failed after 116.5 s: rate_limited 429

moonshotai/kimi-k3.1-pro failed after 215.0 s: TimeoutError: The operation was aborted due to timeout

stepfun-ai/step-5-preview failed after 151.9 s: TimeoutError: The operation was aborted due to timeout
