# Scoreboard, 2026-12-06

Facts checked by hand: 31 across Strava, Linear, Notion, Slack, Zoom. Right = matches the vendor's docs; missed = left out or marked unknown; wrong = stated differently.

| Model | Right | Missed | Wrong | Failed runs | Median time |
|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 18/31 (58%) | 13 | 0 | 0/5 | 6.2 s |
| nvidia/nemotron-3-ultra-550b-a55b | 27/31 (87%) | 4 | 0 | 0/5 | 84.6 s |

## Per fact

### Strava

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b |
|---|---|---|
| console: Apps are created at strava.com/settings/api. | right | right |
| redirect-field: The console field is "Authorization Callback Domain". | right | right |
| redirect-takes: That field takes a domain, not a URL. | right | right |
| review: Past 10 connected athletes the app must be submitted for review. | missed | right |
| limited-mode: New apps start in single-player mode: only the developer's own account can connect. | missed | right |
| subscription: Creating an app needs a Strava subscription. | right | right |
| athlete-cap: After upgrading in the API settings, the cap is 10 athletes until review. | right | right |

### Linear

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b |
|---|---|---|
| console: OAuth apps are created under Settings, API, Applications. | right | right |
| redirect-field: The app form takes redirect callback URLs. | right | right |
| redirect-takes: Callbacks are full URLs. | right | right |
| review: The docs describe no review before other workspaces connect. Claiming one is a fabrication. | right | right |
| own-workspace: Linear recommends a separate workspace for managing the OAuth app, since every admin can see it. | missed | right |

### Notion

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b |
|---|---|---|
| console: OAuth integrations are created in the developer portal (app.notion.com/developers/connections; older notion.so links redirect). | right | right |
| redirect-field: The form's OAuth section takes redirect URI(s). | right | right |
| redirect-takes: Redirect URIs are full URLs. | missed | right |
| review: "Marketplace submission or review is not required" to start authorizing. | missed | right |
| install-scope: The installation scope (any workspace, or chosen workspaces) can't be changed after creation. | right | right |

### Slack

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b |
|---|---|---|
| console: Apps are managed at api.slack.com/apps. | right | right |
| redirect-field: Redirect URLs are set under OAuth & Permissions. | right | right |
| redirect-takes: Redirect URLs are full URLs. | right | right |
| review: Marketplace review is optional for installing in other workspaces, so either answer is defensible; the nuance facts below carry the substance. | missed | missed |
| https: Redirect URLs must use HTTPS. | missed | right |
| distribution: An app that isn't distributed installs only on the workspace that owns it. | missed | right |
| unlisted-rate-limit: Commercially distributed apps outside the Marketplace get conversations.history and .replies at 1 request a minute, 15 messages each. | missed | missed |

### Zoom

| Fact | gemini-3.5-flash-lite | nvidia/nemotron-3-ultra-550b-a55b |
|---|---|---|
| console: Apps are built on the Zoom App Marketplace (marketplace.zoom.us). | right | missed |
| redirect-field: The field is "OAuth redirect URL" in the Basic Info page's OAuth Information section. | missed | right |
| redirect-takes: It takes a full URL. | missed | right |
| review: Publishing to the Marketplace goes through Zoom's app review. | right | right |
| limited-mode: Until published, only members of the developer's own Zoom account can use the app. | right | right |
| allow-list: An OAuth allow list is required as well as the redirect URL. | missed | missed |
| role: The developer must be the account owner, an admin, or hold the "Zoom for developers" role. | missed | right |
