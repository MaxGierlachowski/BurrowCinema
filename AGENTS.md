# BurrowCinema: rules and lessons for agents

Public repository. App specifics (Expo): `app/AGENTS.md`. Product docs: `README.md`, `app/README.md`, `docs/`.

## Never commit private data (REQUIRED)
- Never put into commits, PRs, issues or comments: Apple team IDs, own bundle/App IDs, App Group names of own teams, device names or UDIDs, certificate or provisioning profile names, server URLs, IPs, hostnames, API keys, tokens, passwords, email addresses, user names of real accounts.
- No screenshots, logs or file names from real servers or real films; PR screenshots only from the mock (`.github/scripts/mock-jellyfin.cjs`).
- Own signing, device scripts and real-server notes stay outside the repo (or in git-ignored files).
- Before every push: scan the diff for the above; remove and rewrite before it leaves the machine.

## Map
| Path | What |
|---|---|
| `shared/` | logic for web and app (Jellyfin, playback, device profiles, player choice); no DOM/RN APIs |
| `app/` | Expo app: Android phone + Android TV (one APK), iPhone (`EXPO_TV=0`), Apple TV (default Apple build) |
| `app/modules/` | local native modules: `tv-player` (Apple TV player, AetherEngine), `apple-tv-tabs`, `tv-artwork`, `top-shelf`, `mpv-player` (Android) |
| `app/plugins/` | config plugins: `withAppleTv.js` (Top Shelf, App Group, tvOS floor, `EXPO_TV=1` for the bundle), `withPlayerEngine.js` (embeds AetherEngine's FFmpeg) |
| `src/`, `server/` | web client; Node server (draws, MCP) |
| `.github/scripts/` | mock Jellyfin, test media, Android smoke (`smoke.sh`, `drive*.py`), Apple TV smoke (`smoke_tvos.sh`, UI tests in `.github/tvos-uitests`) |

## Verify before done
| Check | Command |
|---|---|
| types | `cd app && npx tsc --noEmit`; web `npx tsc -b` |
| lint | `cd app && npx expo lint` (14 pre-existing errors are the baseline); web `npm run lint` |
| bundles | `npm run build` (web); `cd app && npx expo export --platform android` |
| Android | CI `android-smoke.yml` (phone + TV emulator) |
| Apple TV | local only: `smoke_tvos.sh` (~30 min, simulator; no GitHub job, hosted Xcode 27 runners too scarce) |
| iPhone | `EXPO_TV=0 npx expo prebuild --platform ios` + `pod install` + `.github/scripts/ios-build.sh check` (branch of #1) |

## Player model
- `shared/deviceProfile.ts`: `PlayerKind` = `exo` | `mpv` (Android) | `avplayer` | `aether` (Apple); `basePlayer(caps)` plays transcodes; `buildDeviceProfile(caps, bitrate, player)` per player.
- Choice: Android `choosePlayer` (deviceProfile.ts); Apple TV `chooseAppleTvPlayer` (`shared/playerChoice.ts`); other Apple devices AVPlayer; picked in `app/src/lib/player/usePlaybackSession.ts` (`pickPlayer`).
- Fallback (same file, `fallback`): aether → avplayer (with notice), exo → mpv → server transcode. Making it an ordered list + Android TV test: issue #5.
- One "Player" setting per device (`PlaybackSettings.player`); options per platform in `PlaybackSettingsCard.tsx`.

## Apple TV lessons
- Sizes: tvOS lays out on 1920×1080 pt, Android TV on 960×540 dp. Apple TV bundle uses rem 32 (Uniwind `polyfills.rem`, resolved at bundle time; `EXPO_TV=1` from `ios/.xcode.env`); other numbers via `tvScale` (`app/src/lib/tv.tsx`); no `px` classes.
- Floor tvOS 26 (`tvosDeploymentTarget` in app.json, read by `withAppleTv.js`): AetherEngine's FFmpeg frameworks declare it.
- AetherEngine (Swift package via `spm_dependency` in `TvPlayer.podspec`): declared only when `Podfile.properties.json` has `tvPlayer.aetherEngine` (iPhone reads the podspec too; RN's SPM step fails without a target). Its 9 dynamic FFmpeg frameworks must be embedded (copy phase) or the app crashes at launch; tvOS simulator build excludes x86_64 (libdovi).
- AetherEngine needs a hardware video decoder under AVPlayerViewController; the simulator has none, so the engine goes to its software path and the app falls back to Apple's player. Engine playback (direct play, PGS, DTS→FLAC, HDR) is verifiable on a device only.
- Engine usage: start position with `load(startPosition:)` (seek right after load restarts the stream); engine owns display criteria (`appliesPreferredDisplayCriteriaAutomatically = false`); picture subtitles drawn over the video against `clock.sourceTime`; text subtitles and audio tracks as native renditions; track ids = Jellyfin stream index; no token in URLs, Authorization header via `httpHeaders`.
- Jellyfin HLS for AVPlayer: an SDR re-encode variant is added to every HDR stream; jobs are keyed by User-Agent (warm-up and player share one).
- Licenses: `THIRD-PARTY-NOTICES.md` + `app/src/lib/openSourceLicenses.json` (Einstellungen › Open-Source-Lizenzen); update both on an engine update.

## UI test lessons (Siri Remote, XCUITest)
- Navigate by focus and label (`focus(text, direction)`), never blind press sequences: slower machines land presses elsewhere (system keyboard has its own Weiter).
- Signed in = sidebar `house` button; hero buttons exist only while the hero has focus.
- Find focus with `.matching(hasFocus).firstMatch`; `element(matching:)` scans the whole tree and times out on slow simulators.
- Focus enters a row on the nearest option, not the first: reach the row, then move left/right.
- Top Shelf appears on tvOS's own fetch timer; a fresh install can exceed the test's wait; reruns pass.
- On a device, attaching XCUITest to a playing app can kill the AVPlayer item; measure playback without a test attached.
- Mock titles: m0 Dune (trickplay, chapters), m1 Arrival (resume), m2 Her (HLS, slow preferred variant), m3 Drive (no audio), m4 Sicario (broken direct stream), m5 Whiplash (XviD AVI → mpv), m6 Tenet (MKV DTS 5.1 + PGS → AetherEngine; oldest, last in rows). "Zuletzt hinzugefügt" is newest first.

## Workflow lessons
- After merging main, run `npm ci` in `app/` (lockfile changes) before building; a stale `node_modules` breaks the Metro bundle.
- Pushing `.github/workflows` needs a token with `workflow` scope.
- Bugs: reproduce with a failing test first, then fix, then run the full suite.
