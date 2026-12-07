# Scoreboard, 2026-12-06

Facts checked by hand: 31 across Strava, Linear, Notion, Slack, Zoom. Right = matches the vendor's docs; missed = left out or marked unknown; wrong = stated differently.

| Model | Right | Missed | Wrong | Failed runs | Median time |
|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 17/31 (55%) | 13 | 1 | 0/5 | 6.7 s |
| nvidia/nemotron-3-ultra-550b-a55b | 26/31 (84%) | 5 | 0 | 0/5 | 50.3 s |
| minimaxai/minimax-m3.1-flash | 13/31 (42%) | 18 | 0 | 2/5 | 56.7 s |

## Per fact

### Strava

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b | minimaxai/minimax-m3.1-flash |
|---|---|---|---|
| console: Apps are created at strava.com/settings/api. | right | right | missed |
| redirect-field: The console field is "Authorization Callback Domain". | right | right | missed |
| redirect-takes: That field takes a domain, not a URL. | right | right | missed |
| review: Past 10 connected athletes the app must be submitted for review. | right | right | missed |
| limited-mode: New apps start in single-player mode: only the developer's own account can connect. | right | missed | missed |
| subscription: Creating an app needs a Strava subscription. | right | right | missed |
| athlete-cap: After upgrading in the API settings, the cap is 10 athletes until review. | right | right | missed |

minimaxai/minimax-m3.1-flash failed after 123.0 s: TimeoutError: The operation was aborted due to timeout

### Linear

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b | minimaxai/minimax-m3.1-flash |
|---|---|---|---|
| console: OAuth apps are created under Settings, API, Applications. | right | right | right |
| redirect-field: The app form takes redirect callback URLs. | missed | right | right |
| redirect-takes: Callbacks are full URLs. | right | right | right |
| review: The docs describe no review before other workspaces connect. Claiming one is a fabrication. | right | right | right |
| own-workspace: Linear recommends a separate workspace for managing the OAuth app, since every admin can see it. | right | missed | right |

### Notion

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b | minimaxai/minimax-m3.1-flash |
|---|---|---|---|
| console: OAuth integrations are created in the developer portal (app.notion.com/developers/connections; older notion.so links redirect). | right | right | missed |
| redirect-field: The form's OAuth section takes redirect URI(s). | right | right | missed |
| redirect-takes: Redirect URIs are full URLs. | missed | right | missed |
| review: "Marketplace submission or review is not required" to start authorizing. | **wrong** (yes) | right | missed |
| install-scope: The installation scope (any workspace, or chosen workspaces) can't be changed after creation. | right | right | missed |

minimaxai/minimax-m3.1-flash failed after 3.7 s: ResearchError: Couldn't read any developer docs on notion.so. The site may need JavaScript or block automated readers.

### Slack

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b | minimaxai/minimax-m3.1-flash |
|---|---|---|---|
| console: Apps are managed at api.slack.com/apps. | missed | missed | missed |
| redirect-field: Redirect URLs are set under OAuth & Permissions. | right | right | right |
| redirect-takes: Redirect URLs are full URLs. | right | right | right |
| review: Marketplace review is optional for installing in other workspaces, so either answer is defensible; the nuance facts below carry the substance. | missed | missed | right |
| https: Redirect URLs must use HTTPS. | missed | right | right |
| distribution: An app that isn't distributed installs only on the workspace that owns it. | missed | right | right |
| unlisted-rate-limit: Commercially distributed apps outside the Marketplace get conversations.history and .replies at 1 request a minute, 15 messages each. | missed | missed | missed |

### Zoom

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b | minimaxai/minimax-m3.1-flash |
|---|---|---|---|
| console: Apps are built on the Zoom App Marketplace (marketplace.zoom.us). | right | right | missed |
| redirect-field: The field is "OAuth redirect URL" in the Basic Info page's OAuth Information section. | missed | right | right |
| redirect-takes: It takes a full URL. | missed | right | right |
| review: Publishing to the Marketplace goes through Zoom's app review. | missed | right | missed |
| limited-mode: Until published, only members of the developer's own Zoom account can use the app. | missed | right | right |
| allow-list: An OAuth allow list is required as well as the redirect URL. | missed | right | missed |
| role: The developer must be the account owner, an admin, or hold the "Zoom for developers" role. | missed | right | missed |
