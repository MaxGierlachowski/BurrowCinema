#!/usr/bin/env bash
# Apple TV smoke test in the tvOS simulator: starts the mock Jellyfin with generated media, installs the app fresh
# and runs the Siri Remote UI test (.github/tvos-uitests): Quick Connect login, every tab, an episode in Apple's
# player with intro skip, Up Next and the next episode; then empties the app's Caches as tvOS may and checks the app is
# still signed in; then a server stream whose preferred variant starts slowly; then the Top Shelf on the home screen opens and plays a title;
# then AetherEngine: a Blu-ray remux (Tenet) (the simulator has no hardware decoder, so Apple's player takes over), the Player
# menu, the setting and the licenses page. Then checks the mock's report. Screenshots, the test result
# and the app log land in smoke-tvos/. Exits non zero when a check fails.
#   APP=path/to/BurrowCinema.app bash .github/scripts/smoke_tvos.sh
set -u
APP=${APP:?path to the simulator build of BurrowCinema.app}
DEVICE=${DEVICE:-Apple TV 4K (3rd generation) (at 1080p)}
BUNDLE=io.mxgi.burrowcinema
SCRIPTS=.github/scripts
OUT=$(mkdir -p "${OUT:-smoke-tvos}" && cd "${OUT:-smoke-tvos}" && pwd)
MOCK=http://127.0.0.1:8096
export MEDIA_DIR=${MEDIA_DIR:-/tmp/bc-media}
failed=0
fail() {
  echo "::error::$1"
  failed=1
}

bash "$SCRIPTS/make-media.sh" > /dev/null || fail "test media could not be generated"
# The simulator shares the host network, so the app and the Radarr/Sonarr settings use 127.0.0.1.
MOCK_RADARR_URL=$MOCK/radarr node "$SCRIPTS/mock-jellyfin.cjs" > "$OUT/mock.txt" 2>&1 &
mock_pid=$!
for _ in $(seq 20); do curl -sf "$MOCK/System/Info/Public" > /dev/null && break; sleep 0.5; done

# Newest runtime that has the device.
udid=$(xcrun simctl list devices available -j | python3 -c "
import json, sys
runtimes = json.load(sys.stdin)['devices']
tvos = sorted((r for r in runtimes if 'tvOS' in r), key=lambda r: [int(p) for p in r.rsplit('tvOS-', 1)[1].split('-')])
print(next((d['udid'] for r in reversed(tvos) for d in runtimes[r] if d['name'] == sys.argv[1]), ''))" "$DEVICE")
[ -n "$udid" ] || { fail "no simulator named $DEVICE"; exit 1; }
xcrun simctl boot "$udid" 2> /dev/null
xcrun simctl bootstatus "$udid" -b > /dev/null || fail "simulator did not boot"
xcrun simctl uninstall "$udid" "$BUNDLE" 2> /dev/null
xcrun simctl install "$udid" "$APP" || fail "install failed"

uitest() { # name of the test method, log name
  rm -rf "$OUT/$2.xcresult"
  TEST_RUNNER_SMOKE_OUT=$OUT TEST_RUNNER_MOCK_URL=$MOCK xcodebuild test \
    -project .github/tvos-uitests/BurrowCinemaUITests.xcodeproj -scheme BurrowCinemaUITests \
    -destination "id=$udid" -derivedDataPath "${UITEST_DERIVED_DATA:-/tmp/bc-uitests-dd}" -resultBundlePath "$OUT/$2.xcresult" \
    -only-testing:"BurrowCinemaUITests/RemoteUITests/$1" CODE_SIGNING_ALLOWED=NO > "$OUT/$2.log" 2>&1
  local status=$?
  grep -E "error:|Test Case .*(passed|failed)" "$OUT/$2.log" | tail -20
  return $status
}

echo "===== Siri Remote UI test ====="
uitest testCouchSession uitest || fail "UI test failed"

# tvOS purges Caches when storage runs low; the session must survive that.
echo "===== Signed in after the Caches purge ====="
xcrun simctl terminate "$udid" "$BUNDLE" 2> /dev/null
caches="$(xcrun simctl get_app_container "$udid" "$BUNDLE" data)/Library/Caches"
rm -rf "${caches:?}"/*
uitest testSignedInAfterPurge uitest-purge || fail "signed out after the Caches purge"

echo "===== Server stream (HLS with a slow preferred variant) ====="
uitest testServerStream uitest-stream || fail "server stream test failed"

echo "===== Top Shelf ====="
uitest testTopShelf uitest-topshelf || fail "Top Shelf failed"

# After the Top Shelf: a half watched Tenet would come first in Weiterschauen there.
echo "===== AetherEngine (Blu-ray remux, Player menu, setting) ====="
uitest testSecondPlayer uitest-second-player || fail "AetherEngine test failed"
uitest testPlayerSwitch uitest-player-switch || fail "Player menu test failed"
uitest testAlwaysApplePlayer uitest-always-apple || fail "Immer Apple-Player test failed"
uitest testLicenses uitest-licenses || fail "licenses test failed"

echo "===== Abspielen for a film that is not in Jellyfin yet (On Demand) ====="
uitest testPlayOnDemand uitest-play-on-demand || fail "On Demand play test failed"

curl -sf "$MOCK/__report" > "$OUT/report.json" || fail "no mock report"
python3 - "$OUT/report.json" << 'EOF' || fail "report checks failed"
import json, sys
SECOND = 10_000_000
r = json.load(open(sys.argv[1]))
def of(item, *lists):
    return [e for name in lists for e in r.get(name, []) if e.get('ItemId') == item]
# Progress comes every 10 s: without the skip the first report is around 10 s, with it past the intro's end (20 s).
first = (of('e2', 'progress') or [{}])[0].get('PositionTicks') or 0
# AetherEngine: start positions of the PlaybackInfo requests made for it, per title.
aether = lambda item: [p.get('StartTimeTicks') or 0 for p in r['playbackInfo'] if p['ItemId'] == item and p.get('Profile') == 'Burrow Cinema AetherEngine']
drive = of('m3', 'playing')
remux_file = [e for e in r['streamRequests'] if e['path'].startswith('/Videos/m6/stream')]
checks = {
    'Quick Connect login': r.get('quickConnectLogins', 0) >= 1,
    'e2 negotiated with a device profile': any(p['ItemId'] == 'e2' and p['HasDeviceProfile'] for p in r['playbackInfo']),
    'e2 plays': bool(of('e2', 'playing')),
    'e2 intro skipped (first progress past 15 s)': first >= 15 * SECOND,
    'e2 stopped when e3 starts': bool(of('e2', 'stopped')),
    'e3 started by Up Next': bool(of('e3', 'playing')),
    'e3 stopped on Menu': bool(of('e3', 'stopped')),
    'Arrival played from the Top Shelf': bool(of('m1', 'playing')),
    'Her: the stream the server prefers, not its fallback': r['hlsVariants']['copy'] > 0 and r['hlsVariants']['fallback'] == 0,
    'Her: the player took over the warmed-up job, the server started it once': r['hlsCopyJobs'] == 1,
    'Tenet: Automatisch asks for AetherEngine': aether('m6')[:1] == [0],
    'Tenet: AetherEngine reads the file by header, no token in its address': bool(remux_file) and all(e['header'] and not e['urlToken'] for e in remux_file),
    'Tenet: AetherEngine gave up (no hardware decoder), Apple\'s player plays on': [e.get('PlayMethod') for e in of('m6', 'playing')][:1] == ['Transcode'],
    'Drive: Player menu asks AetherEngine to play on from the position': any(t >= 10 * SECOND for t in aether('m3')),
    'Drive: Apple\'s player plays on from that position': len(drive) >= 2 and (drive[-1].get('PositionTicks') or 0) >= 10 * SECOND,
    'Tenet: Immer Apple-Player does not ask for AetherEngine': len(aether('m6')) == 1 and [p for p in r['playbackInfo'] if p['ItemId'] == 'm6'][-1].get('Profile') == 'Burrow Cinema AVPlayer',
    'Oppenheimer: one press adds it On Demand (no tag) with the 1080p profile and searches': r.get('radarrAdds', [])[:1] == [{'tmdbId': 872585, 'qualityProfileId': 2, 'tags': [], 'search': True}],
    'Oppenheimer: the player starts by itself once Jellyfin has it': bool(of('m7', 'playing')),
}
for name, ok in checks.items():
    print(f"{'ok  ' if ok else 'FAIL'} {name}")
sys.exit(0 if all(checks.values()) else 1)
EOF

xcrun simctl spawn "$udid" log show --last 20m --style compact \
  --predicate 'process == "BurrowCinema" AND (subsystem == "com.facebook.react.log" OR messageType == error OR messageType == fault)' \
  > "$OUT/app-log.txt" 2>&1
ls "$HOME/Library/Logs/DiagnosticReports" 2> /dev/null | grep -i "^BurrowCinema" && fail "crash report written"

kill "$mock_pid" 2> /dev/null
xcrun simctl shutdown "$udid" 2> /dev/null
echo "== tvOS smoke: $([ "$failed" = 0 ] && echo 'all checks passed' || echo 'failed')"
exit "$failed"
