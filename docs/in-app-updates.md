# In-app update prompts (store versions)

The store versions ask "Update verfügbar" when there is a newer version for the way this copy was installed. GitHub APKs
keep their own updater (`app/src/lib/appUpdate.ts`); a copy never gets both.

| Installed from | Newer version comes from | Prompt | "Aktualisieren" |
| --- | --- | --- | --- |
| Google Play, phone and tablet | Play In-App Updates (`com.google.android.play:app-update`) | Google's own dialog (flexible) | Play loads it in the background, then the app offers "Neu starten" |
| Google Play, Android TV | `updates.json`, `play` against the versionCode | own dialog | opens the Play Store page |
| TestFlight | `updates.json`, `testflight.ios` or `.tvos` against the build number | own dialog | opens TestFlight; where no link works (Apple TV), a text says to open it there |
| App Store | `https://itunes.apple.com/lookup` (Apple TV: `entity=tvSoftware`), country of the device, then the default | own dialog | opens the App Store page |
| anything else (GitHub APK, sideloaded, Xcode, simulator) | | none | |

Google supports in-app updates on phones, tablets and ChromeOS only
([docs](https://developer.android.com/guide/playcore/in-app-updates)), hence the own dialog on Android TV.

## Parts

- [app-kit](https://github.com/MaxGierlachowski/app-kit), shared with our other apps: how the copy was installed, version
  comparison, Play In-App Updates, "Später", and the self update of the GitHub APKs.
- `app/src/lib/storeUpdate.ts`: the dialogs and the moment. Looks at the start and on every return to the app, asks on
  the start screen only (never over the player, a form or the sign in) and after the question about usage data. A version
  asks at most once a day, a newer one at once. Offline or on an error nothing shows.

## updates.json

`https://maxgierlachowski.github.io/burrow-cinema/updates.json`, for example
`{"id":"io.mxgi.burrowcinema","appId":"…","testflight":{"ios":{"version":"1.0.0","build":"45"},"tvos":{…}},"play":"48"}`. It is not in the repository: `deploy.yml` asks App Store
Connect and Google Play on every deploy (action `update-feed` of app-kit, read only) and puts it next to the
website. A store that cannot be read keeps its last numbers.

- After a TestFlight upload the job `announce` in `ios.yml` waits until testers can install the build and then starts
  `deploy.yml`. That one builds no app and starts nothing, so there is no loop. When one of two platforms fails, the
  next deploy publishes the other.
- After a Play upload with `completed`, `play.yml` starts `deploy.yml` too.
- `play` is the production version once there is one, before that the internal test. After releasing to production in the
  Play Console, start `deploy.yml` by hand (or push to `main`), otherwise Android TV hears of it with the next deploy.
- `testflight` counts builds for internal testers. External testers see the prompt too, maybe before Apple's beta review
  lets them install the build; the app cannot tell the two apart.

## Testing

The unit tests are in app-kit. The prompts need real store installs:

1. **Play, phone**: install the internal test version from Play, upload a higher release, open the app. If nothing shows,
   open the Play Store page of the app once: Play caches what is available.
2. **Play, Android TV**: the same; check `updates.json` first. The dialog must work with the remote.
3. **TestFlight** on iPhone and Apple TV: install an older build in TestFlight (Previous Builds), open the app.
4. **App Store**: only after the first release.

To be asked again within a day, reinstall the app. "Später" is stored under `bc.update.asked`.
