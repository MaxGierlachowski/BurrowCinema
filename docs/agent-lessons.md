# Lessons for agents

Background for work on the players, Apple TV and the UI tests; read when a task touches them. Rules and checks: `AGENTS.md`.

## Player model
- `shared/deviceProfile.ts`: `PlayerKind` = `exo` | `mpv` (Android) | `avplayer` | `aether` (Apple); `basePlayer(caps)` plays transcodes; `buildDeviceProfile(caps, bitrate, player)` per player.
- Choice: Android `choosePlayer` (deviceProfile.ts); Apple TV and iPhone `chooseApplePlayer` (`shared/playerChoice.ts`); picked in `app/src/lib/player/usePlaybackSession.ts` (`pickPlayer`).
- Fallback (same file, `fallback`): aether → avplayer (with notice), exo → mpv → server transcode. Making it an ordered list + Android TV test: issue #5.
- One "Player" setting per device (`PlaybackSettings.player`); options per platform in `PlaybackSettingsCard.tsx`.

## Apple TV lessons
- Sizes: tvOS lays out on 1920×1080 pt, Android TV on 960×540 dp. Apple TV bundle uses rem 32 (Uniwind `polyfills.rem`, resolved at bundle time; `EXPO_TV=1` from `ios/.xcode.env`); other numbers via `tvScale` (`app/src/lib/tv.tsx`); no `px` classes.
- Floor tvOS 26 (`tvosDeploymentTarget` in app.json, read by `withAppleTv.js`): AetherEngine's FFmpeg frameworks declare it.
- AetherEngine (Swift package via `spm_dependency` in `ApplePlayer.podspec`, Apple TV and iPhone). Its 9 dynamic FFmpeg frameworks must be embedded (copy phase) or the app crashes at launch; tvOS simulator build excludes x86_64 (libdovi).
- AetherEngine needs a hardware video decoder under AVPlayerViewController; the simulator has none, so the engine goes to its software path and the app falls back to Apple's player. Engine playback (direct play, PGS, DTS→FLAC, HDR) is verifiable on a device only.
- Engine usage: start position with `load(startPosition:)` (seek right after load restarts the stream); engine owns display criteria (`appliesPreferredDisplayCriteriaAutomatically = false`); picture subtitles drawn over the video against `clock.sourceTime`; text subtitles and audio tracks as native renditions; track ids = Jellyfin stream index; no token in URLs, Authorization header via `httpHeaders`.
- Jellyfin HLS for AVPlayer: an SDR re-encode variant is added to every HDR stream; jobs are keyed by User-Agent (warm-up and player share one).
- Licenses: `THIRD-PARTY-NOTICES.md` + `app/src/lib/openSourceLicenses.json` (Einstellungen › Open-Source-Lizenzen); update both on an engine update.

## iPhone lessons
- Floor iOS 26 (`ios.deploymentTarget` in app.json), same reason as tvOS; lowering: issue #6.
- iPhone plays in the same `apple-player` module (AVPlayerViewController, presented full screen). AVKit's hooks for skip, menus, Up Next, chapters and info tabs are tvOS only (`API_UNAVAILABLE(ios)`); `PlayerChrome` hides the difference: `TvChrome` uses AVKit's hooks, `PhoneChrome` draws own controls.
- `contentOverlayView` on iPhone is only the video rectangle and lies under Apple's controls: buttons there get no taps. Own controls go in a pass-through view over `controller.view`.
- iOS reports no controls show/hide and no track pick: the menu button follows picture taps (4 s, stays while paused); track picks come from `AVPlayerItem.mediaSelectionDidChangeNotification`; closing from `willEndFullScreenPresentation`.
- The "…" next to Apple's speed button is Apple's audio/subtitle menu; apps cannot add to it.
- Calls to the native player before it is open are lost (a server stream opens after `warmUpHls`): `ApplePlayerScreen` sends skip and Up Next once `opening` is false.

## UI test lessons (Siri Remote, XCUITest)
- Navigate by focus and label (`focus(text, direction)`), never blind press sequences: slower machines land presses elsewhere (system keyboard has its own Weiter).
- Signed in = sidebar `house` button; hero buttons exist only while the hero has focus.
- Find focus with `.matching(hasFocus).firstMatch`; `element(matching:)` scans the whole tree and times out on slow simulators.
- Focus enters a row on the nearest option, not the first: reach the row, then move left/right.
- Top Shelf appears on tvOS's own fetch timer; a fresh install can exceed the test's wait; reruns pass.
- On a device, attaching XCUITest to a playing app can kill the AVPlayer item; measure playback without a test attached.
- iPhone: `slider.adjust` on Apple's scrubbing bar lands off (its accessibility frame differs from the drawn bar): pause, drag near, step with the 10 s buttons (`PhoneUITests.scrub`). A tap on the picture toggles Apple's controls: tap only once they are gone.
- Mock titles: m0 Dune (trickplay, chapters), m1 Arrival (resume), m2 Her (HLS, slow preferred variant), m3 Drive (no audio), m4 Sicario (broken direct stream), m5 Whiplash (XviD AVI → mpv), m6 Tenet (MKV DTS 5.1 + PGS → AetherEngine; oldest, last in rows). "Zuletzt hinzugefügt" is newest first.

## Workflow lessons
- After merging main, run `npm ci` in `app/` (lockfile changes) before building; a stale `node_modules` breaks the Metro bundle.
- Pushing `.github/workflows` needs a token with `workflow` scope.
- Bugs: reproduce with a failing test first, then fix, then run the full suite.
