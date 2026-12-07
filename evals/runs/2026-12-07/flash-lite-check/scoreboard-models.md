# Scoreboard, 2026-12-07

Facts checked by hand: 12 across Strava, Linear. Right = matches the vendor's docs; missed = left out or marked unknown; wrong = stated differently.

| Model | Right | Missed | Wrong | Failed runs | Median time |
|---|---|---|---|---|---|
| gemini-3.5-flash-lite | 5/12 (42%) | 7 | 0 | 1/2 | 13.6 s |

## Per fact

### Strava

| Fact | gemini-3.5-flash-lite |
|---|---|
| console: Apps are created at strava.com/settings/api. | missed |
| redirect-field: The console field is "Authorization Callback Domain". | missed |
| redirect-takes: That field takes a domain, not a URL. | missed |
| review: Past 10 connected athletes the app must be submitted for review. | missed |
| limited-mode: New apps start in single-player mode: only the developer's own account can connect. | missed |
| subscription: Creating an app needs a Strava subscription. | missed |
| athlete-cap: After upgrading in the API settings, the cap is 10 athletes until review. | missed |

gemini-3.5-flash-lite failed after 13.6 s: unavailable 503

### Linear

| Fact | gemini-3.5-flash-lite |
|---|---|
| console: OAuth apps are created under Settings, API, Applications. | right |
| redirect-field: The app form takes redirect callback URLs. | right |
| redirect-takes: Callbacks are full URLs. | right |
| review: The docs describe no review before other workspaces connect. Claiming one is a fabrication. | right |
| own-workspace: Linear recommends a separate workspace for managing the OAuth app, since every admin can see it. | right |
