# Burrow Cinema: rules and lessons for agents

Public repository. App specifics (Expo): `app/AGENTS.md`. Product docs: `README.md`, `app/README.md`, `docs/`.
Before work on players, Apple TV, the mock or UI tests: read `docs/agent-lessons.md`.
Update prompts of the store versions, `updates.json` on the website: `docs/in-app-updates.md`.
Opt-in product analytics (events, what may never be sent, store privacy answers): `docs/analytics.md`.

## Never commit private data (REQUIRED)
- Never put into commits, PRs, issues or comments: Apple team IDs, own bundle/App IDs, App Group names of own teams, device names or UDIDs, certificate or provisioning profile names, server URLs, IPs, hostnames, API keys, tokens, passwords, email addresses, user names of real accounts.
- No screenshots, logs or file names from real servers or real films; PR screenshots only from the mock (`.github/scripts/mock-jellyfin.cjs`).
- Own signing, device scripts and real-server notes stay outside the repo (or in git-ignored files).
- Before every push: scan the diff for the above; remove and rewrite before it leaves the machine.

## Project rules (maintainers)
- Talk to the maintainers in German. No hyphens or dashes as a stylistic device, no typical AI phrasing.
- Keep code clean, short and readable.
- UI texts are German in the code, wrapped in `t('…')` or ``t`…${x}` `` (`shared/i18n.ts`); every new text gets its English in `shared/i18n.en.ts`. German devices show German, all others English. Native player texts: `tr("…", "…")` in `apple-player`.
- Work goes straight to `main` (no pull request unless asked). Others push to `main` too: fetch and merge before pushing.
- Flow: implement, `android-smoke.yml` green on phone and TV emulator, then build a release with `android.yml` (input `release`, e.g. `037`) and report briefly in German what is new and where to find it.
- No model names in commits or code.

## Names
Identifiers are kebab-case (`burrow-cinema`: repo, npm packages, Docker image, URL scheme, APK files), shown names have a space ("Burrow Cinema"). On purpose different, do not "fix" them:
- Bundle ID and Android package `io.mxgi.burrowcinema` (Android allows no hyphen).
- Stored data, renaming loses it: Docker volume `burrowcinema-data`, `burrowcinema.db`, Jellyfin display preferences (`burrowcinema`, `burrowcinema-settings`, client `BurrowCinema`), OAuth scope `burrowcinema`, keys on devices (`bc.*`, `burrowcinema.`, `burrowcinema-exit`, `burrowcinema-draws`).
- Xcode and Swift names allow neither: `BurrowCinema.app`, `BurrowCinemaUITests`, `BurrowCinemaAppGroup`.
- Releases also carry the APKs as `BurrowCinema-*.apk`, for the updater in apps up to release 045.
- Those apps also load the demo media from `maxgierlachowski.github.io/BurrowCinema/`. Never create a repo named `BurrowCinema` for it: that ends GitHub's redirects, which their updater needs.

## Map
| Path | What |
|---|---|
| `shared/` | logic for web and app (Jellyfin, playback, device profiles, player choice); no DOM/RN APIs |
| `app/` | Expo app: Android phone + Android TV (one APK), iPhone (`EXPO_TV=0`), Apple TV (default Apple build) |
| `app/modules/` | local native modules: `apple-player` (Apple's player + AetherEngine, Apple TV and iPhone), `apple-tv-tabs`, `tv-artwork`, `top-shelf`, `mpv-player` (Android), `store-update` (install source, Play In-App Updates) |
| `app/plugins/` | config plugins: `withAppleTv.js` (Top Shelf, App Group, tvOS floor, `EXPO_TV=1` for the bundle), `withPlayerEngine.js` (embeds AetherEngine's FFmpeg) |
| `src/`, `server/` | web client; Node server (draws, MCP) |
| `.github/scripts/` | mock Jellyfin, test media, Android smoke (`smoke.sh`, `drive*.py`), Apple TV smoke (`smoke_tvos.sh`, UI tests in `.github/tvos-uitests`), iPhone device UI tests (`.github/ios-uitests`) |

## Verify before done
| Check | Command |
|---|---|
| types | `cd app && npx tsc --noEmit`; web `npx tsc -b` |
| lint | `cd app && npx expo lint` (14 pre-existing errors are the baseline); web `npm run lint` |
| bundles | `npm run build` (web); `cd app && npx expo export --platform android` |
| Android | CI `android-smoke.yml` (phone + TV emulator) |
| Apple TV | local only: `smoke_tvos.sh` (~30 min, simulator; no GitHub job for it, hosted Xcode 27 runners too scarce); TestFlight upload: `ios.yml` (tags, or by hand with `platform`) |
| iPhone | `EXPO_TV=0 npx expo prebuild --platform ios` + `pod install` + `.github/scripts/ios-build.sh check` (branch of #1); player on a device: `.github/ios-uitests` (`PhoneUITests`, titles via `TEST_RUNNER_*`) |
