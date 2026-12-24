# Product analytics (OpenPanel)

The store apps (iPhone, iPad, Apple TV, Android phone and TV from Google Play and the GitHub APK) send opt-in usage data
to the shared OpenPanel of all apps: dashboard https://analytics.hosting.home.mxgi.io, API
https://analytics.hosting.home.mxgi.io/api. OpenPanel runs in Dokploy and is not part of this repository. Burrow Cinema
has its own project "Burrow Cinema" there with a write client:

| Client | Id | Used by |
| --- | --- | --- |
| App | `b6b9ca2e-d035-4be8-8367-c5c293667119` | `app/src/lib/analytics.ts`; may only send events. Its secret goes into the store builds (see below), never into the repository. |

## How it works

- **Queue and consent** ([app-kit](https://github.com/MaxGierlachowski/app-kit), with its tests): `track(name, props)` queues an
  event and sends it to `POST /track`. Opt-in: before a yes nothing leaves the device and the queue lives only in
  memory, a no drops it. With a yes the app makes a random id (never the Jellyfin user id) and keeps unsent events
  across restarts (at most 100, Apple TV keeps settings in its small NSUserDefaults). Withdrawing deletes the id.
- **App** (`app/src/lib/analytics.ts`): device properties, `app_installed`, `app_opened`, `screen_view`.
- **Question and switch** (`app/src/components/AnalyticsConsent.tsx`): the question comes once after the first sign in
  (not in the player), with two equal buttons that work with the TV remote; closing it counts as no. The switch is in
  Einstellungen → Datenschutz → Nutzungsdaten teilen (on Apple TV in the Einstellungen tab). TVs show the address of the
  privacy policy instead of a link.
- **Never send** titles, Jellyfin or TMDB ids, search terms, folder or draw names, user names, server addresses or other
  free text. A new kind of data needs an update of `public/privacy.html` and the store answers below.
- **Build time config:** only builds with `EXPO_PUBLIC_ANALYTICS_URL` and `EXPO_PUBLIC_ANALYTICS_SECRET` track.
  `ios.yml`, `play.yml` and `android.yml` take the repository variable `ANALYTICS_URL` (default
  `https://analytics.hosting.home.mxgi.io/api`) and the secret `ANALYTICS_CLIENT_SECRET`. Development builds, the smoke
  tests, forks and the web app send nothing.

## Events

| Event | Properties | When |
| --- | --- | --- |
| `app_installed` | | First start on a device that never signed in |
| `app_opened` | `signed_in` | Start, or back after 5 minutes |
| `screen_view` | `__path` (route pattern such as `/item/[id]`) | Every screen |
| `login_step` | `step` (server, quick, password) | TV sign in step shown |
| `signed_in` | `method` (password, quick_connect, demo) | Signed in |
| `playback_started` | `type` (movie, episode, other), `player` (exo, mpv, avplayer, aether), `method` (DirectPlay, DirectStream, Transcode) | Player started a title (not on retries) |
| `request_made` | `service` (radarr, sonarr), `scope` (movie, series, season, episode), `download`, `change` (other quality profile), `from_player` | Title requested in Radarr or Sonarr |
| `download_started` | `service` | A release picked under "Version wählen" goes to Radarr or Sonarr |
| `draw_created` | `type` (movie, series, mixed), `source` (folder, library), `titles`, `invited` (counts) | Draw created |
| `draw_completed` | | Draw ended by hand |

Every event also has `release`, `country` (device setting), `tv`, system and device model (on Apple devices only
iPhone, iPad or Apple TV, iOS does not tell apps the model). `__ip` is fixed to `127.0.0.1`, so OpenPanel does not look
up a city.

## Store privacy answers

### App Store Connect, App Privacy

Tracking: no. Data not linked to the user's identity (random id that exists only for analytics), used only for
Analytics, collected only after the user agrees in the app (own OpenPanel server, nothing shared or combined with other
companies' data, no App Tracking Transparency prompt needed):

- Usage Data: Product Interaction
- Identifiers: Device ID (random analytics id)

The optional support chat (not part of analytics) adds User Content: Customer Support and Identifiers: Device ID
(its own random id), not linked to the identity, used for App Functionality. Not collected: contact info, location,
contacts, browsing or search history, diagnostics, purchases, advertising data. Data sent to servers the user enters
(Jellyfin, Burrow Cinema server, Radarr, Sonarr, Seerr, AI service) does not reach the developer and is not declared.

### Google Play, Data safety

The answers are in `store/listing.md` (App content answers): App activity → App interactions and Device or other IDs
(random analytics id), collected only after the user agrees, optional, not shared, purpose Analytics, encrypted in
transit, deletion by withdrawing consent in the settings or by e-mail.
