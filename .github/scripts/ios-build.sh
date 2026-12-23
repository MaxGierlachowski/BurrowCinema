#!/usr/bin/env bash
# Builds the iPhone app, or with PLATFORM=tvos the Apple TV app, from app/ios (run `npx expo prebuild --platform ios`
# first, with EXPO_TV=0 for the iPhone).
#
#   ios-build.sh check    unsigned Release build, only checks that the app compiles
#   ios-build.sh upload   signed archive, uploaded to App Store Connect for TestFlight
#
# upload needs APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8 (content of the .p8 file of an
# App Store Connect team key with the Admin role) and the Apple Distribution certificate in the keychain (ios.yml
# imports IOS_DIST_P12). ios-profile.mjs fetches the App Store profile and switches only the app target (on Apple TV
# also the Top Shelf extension) to manual signing with it, so no development certificate is needed or created.
# BUILD_NUMBER becomes CFBundleVersion and has to grow with every upload.
set -euo pipefail
cd "$(dirname "$0")/../../app/ios"

workspace=$(ls -d *.xcworkspace | head -1)
scheme=${workspace%.xcworkspace}
platform=${PLATFORM:-ios}
targets=("$scheme") destination=iOS
[ "$platform" = tvos ] && targets+=(TopShelf) destination=tvOS
for target in "${targets[@]}"; do
  /usr/libexec/PlistBuddy -c "Set :CFBundleVersion ${BUILD_NUMBER:-1}" "$target/Info.plist"
done
build=(-workspace "$workspace" -scheme "$scheme" -configuration Release -destination "generic/platform=$destination" -quiet)

if [ "${1:-check}" = check ]; then
  xcodebuild "${build[@]}" CODE_SIGNING_ALLOWED=NO build
  exit
fi

key="$RUNNER_TEMP/AuthKey_$ASC_KEY_ID.p8"
printf '%s\n' "$ASC_KEY_P8" > "$key"
auth=(-allowProvisioningUpdates -authenticationKeyPath "$key" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
archive="$RUNNER_TEMP/$scheme.xcarchive"

bundle_id=$(node -p "require('../app.json').expo.ios.bundleIdentifier")
profiles=
for target in "${targets[@]}"; do
  id=$bundle_id
  [ "$target" = "$scheme" ] || id=$bundle_id.$target
  profile=$(node ../../.github/scripts/ios-profile.mjs "$id" "$scheme.xcodeproj" "$target" "$platform")
  profiles+="<key>$id</key><string>$profile</string>"
done

xcodebuild "${build[@]}" -archivePath "$archive" archive

cat > "$RUNNER_TEMP/export.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$APPLE_TEAM_ID</string>
  <key>signingStyle</key><string>manual</string>
  <key>signingCertificate</key><string>Apple Distribution</string>
  <key>provisioningProfiles</key><dict>$profiles</dict>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
EOF

xcodebuild -exportArchive "${auth[@]}" -archivePath "$archive" -exportOptionsPlist "$RUNNER_TEMP/export.plist" -exportPath "$RUNNER_TEMP/export"
echo "Build $BUILD_NUMBER uploaded. It shows up in TestFlight once App Store Connect has processed it."
