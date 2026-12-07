# Scoreboard, 2026-12-07 (deployed chain)

Facts checked by hand: 31 across Strava, Linear, Notion, Slack, Zoom. Right = matches the vendor's docs; missed = left out or marked unknown; wrong = stated differently.

| Model | Right | Missed | Wrong | Failed runs | Median time |
|---|---|---|---|---|---|
| chain | 24/31 (77%) | 7 | 0 | 0/5 | 139.8 s |

## Per fact

### Strava

| Fact | chain |
|---|---|
| console: Apps are created at strava.com/settings/api. | right |
| redirect-field: The console field is "Authorization Callback Domain". | right |
| redirect-takes: That field takes a domain, not a URL. | right |
| review: Past 10 connected athletes the app must be submitted for review. | right |
| limited-mode: New apps start in single-player mode: only the developer's own account can connect. | right |
| subscription: Creating an app needs a Strava subscription. | right |
| athlete-cap: After upgrading in the API settings, the cap is 10 athletes until review. | right |

chain: answered by nvidia/nemotron-3-ultra-550b-a55b after gemini-3.5-flash-lite timeout

### Linear

| Fact | chain |
|---|---|
| console: OAuth apps are created under Settings, API, Applications. | right |
| redirect-field: The app form takes redirect callback URLs. | right |
| redirect-takes: Callbacks are full URLs. | right |
| review: The docs describe no review before other workspaces connect. Claiming one is a fabrication. | right |
| own-workspace: Linear recommends a separate workspace for managing the OAuth app, since every admin can see it. | missed |

chain: answered by nvidia/nemotron-3-ultra-550b-a55b after gemini-3.5-flash-lite timeout

### Notion

| Fact | chain |
|---|---|
| console: OAuth integrations are created in the developer portal (app.notion.com/developers/connections; older notion.so links redirect). | right |
| redirect-field: The form's OAuth section takes redirect URI(s). | right |
| redirect-takes: Redirect URIs are full URLs. | right |
| review: "Marketplace submission or review is not required" to start authorizing. | missed |
| install-scope: The installation scope (any workspace, or chosen workspaces) can't be changed after creation. | right |

chain: answered by nvidia/nemotron-3-ultra-550b-a55b after gemini-3.5-flash-lite timeout

### Slack

| Fact | chain |
|---|---|
| console: Apps are managed at api.slack.com/apps. | right |
| redirect-field: Redirect URLs are set under OAuth & Permissions. | right |
| redirect-takes: Redirect URLs are full URLs. | right |
| review: Marketplace review is optional for installing in other workspaces, so either answer is defensible; the nuance facts below carry the substance. | missed |
| https: Redirect URLs must use HTTPS. | right |
| distribution: An app that isn't distributed installs only on the workspace that owns it. | right |
| unlisted-rate-limit: Commercially distributed apps outside the Marketplace get conversations.history and .replies at 1 request a minute, 15 messages each. | missed |

chain: answered by nvidia/nemotron-3-ultra-550b-a55b after gemini-3.5-flash-lite unavailable

### Zoom

| Fact | chain |
|---|---|
| console: Apps are built on the Zoom App Marketplace (marketplace.zoom.us). | missed |
| redirect-field: The field is "OAuth redirect URL" in the Basic Info page's OAuth Information section. | right |
| redirect-takes: It takes a full URL. | right |
| review: Publishing to the Marketplace goes through Zoom's app review. | right |
| limited-mode: Until published, only members of the developer's own Zoom account can use the app. | right |
| allow-list: An OAuth allow list is required as well as the redirect URL. | missed |
| role: The developer must be the account owner, an admin, or hold the "Zoom for developers" role. | missed |

chain: answered by nvidia/nemotron-3-ultra-550b-a55b after gemini-3.5-flash-lite timeout
