#!/usr/bin/env bash
# Store screenshots in demo mode, once per store language: store_shots.sh tv|phone APK
# The app follows its per app language (Android 13+), so the emulator itself stays as it is.
set -u
MODE=$1 APK=$2
CATEGORY=android.intent.category.LAUNCHER
[ "$MODE" = tv ] && CATEGORY=android.intent.category.LEANBACK_LAUNCHER
cd "$(dirname "$0")"
adb install -r "$APK"
for LOCALE in de-DE en-US; do
  adb shell pm clear io.mxgi.burrowcinema
  adb shell cmd locale set-app-locales io.mxgi.burrowcinema --locales "$LOCALE"
  adb shell monkey -p io.mxgi.burrowcinema -c "$CATEGORY" 1
  sleep 20
  SHOT_LANG=${LOCALE%-*} python3 "${MODE}_store_shots.py"
  OUT=../../store/graphics/$MODE/$LOCALE
  mkdir -p "$OUT"
  for f in smoke-shot-"$MODE"-*.png; do mv "$f" "$OUT/${f#smoke-shot-}"; done
done
