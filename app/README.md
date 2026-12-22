# Burrow Cinema App (Expo)

Native App zur Web App im Hauptordner. Plan und Begründung: [../docs/expo-plan.md](../docs/expo-plan.md).

## Konventionen

**Geteilter Code.** Alles ohne Oberfläche kommt aus `../shared` und wird mit `@shared/...` importiert: API Clients (`@shared/jellyfin`, `@shared/arr`, `@shared/draws`), Ordner (`@shared/folders`, `@shared/hooks/useFolders`), Anmeldung (`@shared/hooks/useAuth`), Einstellungen (`@shared/userSettings`), Formatierung (`@shared/format`), Farben (`@shared/theme`). Logik gehört nach `shared/`, nicht in Screens, damit Web und App gleich bleiben. `shared/` darf keine Browser oder React Native APIs benutzen.

**Gleiche Oberfläche wie im Web.** Jeder Screen hat ein Gegenstück in `../src/pages`, jede Komponente in `../src/components`. Gleiche Texte (Deutsch), gleiche Reihenfolge, gleiche Tailwind Klassen wo möglich. Vor dem Bauen eines Screens die Web Datei lesen.

**Styling.** Tailwind Klassen über `className` (Uniwind, Tailwind 4). Farben nur über Tokens: `bg-background`, `bg-card`, `text-muted-foreground`, `bg-primary` usw. (siehe `src/global.css`). Wo ein Farbwert als Prop gebraucht wird (Icons, Gradients), `colors` aus `@shared/theme`. Kein `StyleSheet.create` mit eigenen Farben.

**Bausteine** in `src/components`:
* `ui/`: `Text`, `Button` (Varianten wie im Web, `icon` Prop, `loading`, Haptik eingebaut), `Badge`, `Input`, `Label`, `Card`, `Skeleton`, `Icon` (Lucide wie im Web), `Sheet` (Bottom Sheet auf Basis von `Modal`, statt Web Drawer), `SheetInput` (Eingabe innerhalb eines Sheets). Zwei Sheets nie gleichzeitig öffnen: erst schließen, dann nach etwa 300 ms das nächste öffnen
* `Screen` und `PageHeader` für Tab Screens, `EmptyState`, `BurrowMark`, `Logo`
* `PosterCard`, `Poster` (expo-image mit Cache), `PosterGrid` (FlashList, virtualisiert), `PosterGridSkeleton`
* `settings/ArrForm`, `settings/DrawServerForm`

**Native Verhalten.**
* Haptik über `haptic` aus `@/lib/haptics` (`tap`, `select`, `success`, `warning`, `error`). `Button` macht `tap` selbst.
* Hinweise über `toast` aus `sonner-native` (gleiche API wie `sonner` im Web).
* Lange Listen immer virtualisiert (FlashList), Pull to Refresh wo sinnvoll.
* Edge to Edge: Tab Screens in `Screen` (setzt den oberen Abstand), Stack Screens setzen Abstände selbst über `useSafeAreaInsets`.
* Navigation mit `expo-router` (`router.push`, `useLocalSearchParams`). Links aus `itemLink()` mit `as Href` casten.

**Player** (nur nativ, kein Gegenstück im Web): `src/app/player/[id].tsx` mit `components/player/` und `lib/player/`. Die Wiedergabe läuft über react-native-video (Media3) und nur über `VideoSurface`. Was das Gerät abspielen kann, ermittelt `lib/deviceCaps.ts`; daraus baut `@shared/deviceProfile` das Profil für PlaybackInfo, `@shared/playback` wählt Direct Play, Remux oder Transcoding. Der Jellyfin Token geht nur an den eigenen Server, nie an fremde Quellen oder Untertitel.

**Chromecast** (nur Handy): `react-native-google-cast` mit Googles Default Media Receiver. Die Cast Wiedergabe lebt in `CastPlaybackProvider` (`@/lib/castPlayback`, im Root Layout): Aushandeln mit `target: 'cast'` und `buildCastProfile`, Fortschritt an Jellyfin, Audio und Untertitel (WebVTT und Aus schaltet der Receiver selbst, Audio und eingebrannte Untertitel brauchen einen neuen Stream). `useCasting()` schaltet die Player Route auf `CastScreen`, eine reine Fernbedienung auf den Provider. Minimieren verlässt nur den Screen, `CastMiniBar` zeigt dann die Leiste über der App. Die Position wandert über `setHandoff`/`takeHandoff` zwischen lokalem Player und Chromecast. Auf dem TV wird das native Modul nie angesprochen.

**Downloads Tab** (`(tabs)/downloads.tsx`, Web `src/pages/Downloads.tsx`): Warteschlange, laufende Suchen, gesuchte Titel und Verlauf aus Radarr und Sonarr (`@shared/arrDownloads`, `@shared/hooks/useDownloads`). Der Status einzelner Titel (Badges, Status Karte) kommt aus `@shared/arrStatus` und `useArrStatus`. Android erlaubt fünf Tabs, deshalb liegen die Einstellungen auf dem Stack (`settings.tsx`), geöffnet über das Zahnrad in der Bibliothek.

**Bewertungen** (`@shared/ratings`, `@shared/hooks/useRating`, App `components/media/Rating.tsx`, Web `src/components/Rating.tsx`): 1 bis 5 Sterne, gespeichert in Jellyfin als `UserData.Rating` (2 bis 10) pro Benutzer über `POST /UserItems/{id}/UserData`. Filme als Ganzes, Serien pro Staffel. Gesehen und noch nicht bewertet: die Karte fragt nach.

**Android TV.** Eine APK für Handy und TV (react-native-tvos, `@react-native-tvos/config-tv`).
* Alles, was man antippen kann, ist auf dem TV ein `Focusable` aus `@/lib/tv` (gleiche Props wie `Pressable`, zeigt den Fokusrahmen). Ein normales `Pressable` ist mit der Fernbedienung nicht erreichbar.
* Vollflächige Hintergründe (Sheet Backdrop, Overlays) bekommen `focusable={false}`, sonst fangen sie den Fokus.
* Auf dem TV `FlatList` statt FlashList, Navigation über `TvSidebar`, Abstände für Overscan beachten.
* Anmeldung am TV per Quick Connect.

**Apple TV.** Der Apple Build ist die Apple TV App (`isTV` in config-tv), `EXPO_TV=0` baut die iPhone App. Sie braucht tvOS 26 (`tvosDeploymentTarget` in app.json; die FFmpeg Frameworks des zweiten Players verlangen es). Auf Apple TV gilt das System statt der eigenen TV Oberfläche (`isAppleTV` aus `@/lib/tv`):
* Navigation: die tvOS Seitenleiste (`modules/apple-tv-tabs`, SwiftUI `TabView` im Stil `sidebarAdaptable`, als Navigator `components/tv/AppleTvTabs.tsx`). Der Tab Suche nutzt das Suchfeld und die Tastatur von tvOS (`useSystemSearchText`). Den sicheren Bereich (Overscan und Seitenleiste) bekommen die Tabs über `useSafeAreaInsets`.
* Karten: `FocusFrame artwork` zeichnet das Bild nativ mit dem Fokuseffekt von tvOS (`modules/tv-artwork`), Abzeichen und Fortschritt schweben mit. Play/Pause auf einer Karte spielt sie ab (`onPlayPause`, `@/lib/quickPlay`).
* Player: Apples eigener Player (`modules/apple-player`, `components/player/ApplePlayerKind.tsx`).
* Top Shelf: Weiterschauen und Nächste Folgen auf dem Home Bildschirm (`targets/top-shelf`, `modules/top-shelf`, `components/home/useTopShelf.ts`).
* `plugins/withAppleTv.js` legt die Top Shelf Erweiterung, die App Group und User Management (jeder tvOS Benutzer hat seine eigene Anmeldung) an. Geräte Builds brauchen App Group und User Management im Provisioning der App und von `io.mxgi.burrowcinema.TopShelf`.
* Gespeichert wird in NSUserDefaults (`@/lib/platform`): tvOS darf alles andere löschen, wenn der Speicher knapp wird.
* Größen: Apple TV legt auf 1920 × 1080 Punkten an, Android TV auf 960 × 540 dp. Das Apple TV Bundle rechnet deshalb mit rem 32 statt 16 (`metro.config.js`, `EXPO_TV=1` aus `ios/.xcode.env`), andere Zahlen laufen über `tvScale` aus `@/lib/tv`. Für den Dev Server auf Apple TV: `EXPO_TV=1 npx expo start`.

**Demo Modus** (`@shared/demo`, Inhalte in `@shared/demoCatalog`): „Demo ansehen“ auf dem Login (Handy, TV, Web) meldet eine Demo Sitzung an, deren Anfragen `request()` lokal beantwortet, ohne Jellyfin. Bilder, Clips, Trickplay und Untertitel liegen als statische Dateien auf GitHub Pages (`public/demo/`, erzeugt mit `.github/scripts/make-demo-media.mjs`). Gedacht für die Prüfung in App Store und Play Store. Radarr, Sonarr und die Auslosung sind in der Demo nicht eingerichtet.

**Smoke Test.** `.github/workflows/android-smoke.yml` baut eine x86_64 APK und steuert sie auf einem Handy und einem TV Emulator gegen einen Mock Jellyfin (`.github/scripts/`). `.github/scripts/smoke_tvos.sh` steuert die Apple TV App im Simulator mit der Siri Remote (`.github/tvos-uitests`): Anmeldung, Seitenleiste, Suche, Player mit Intro und Up Next, Anmeldung nach geleertem Cache, Top Shelf.

**Prüfen vor dem Abschluss**
```bash
npx tsc --noEmit
npx expo export --platform android --output-dir /tmp/<eigener-ordner>
```
Pakete nur mit `npx expo install` hinzufügen.

**Patches** (über `patch-package` beim Installieren; bei einem Update der Bibliothek prüfen, ob sie noch nötig sind):
* `react-native-video+6.19.3.patch`: ohne ihn lädt react-native-video externe Untertitel nicht.
* `react-native-google-cast+4.9.1.patch`: die nativen Listener (Cast Status, Session, Media Status) wurden nur bei einem Lifecycle Resume angemeldet und als angemeldet markiert, auch wenn der Cast Kontext noch fehlte. Dadurch kam die erste Verbindung nicht in JS an. Jetzt wird erst nach erfolgreicher Anmeldung markiert und bei jedem JS Listener erneut versucht. `useCasting` fragt den Status zusätzlich jede Sekunde ab.

## Starten
```bash
npm install
npx expo run:android   # Development Build auf Gerät oder Emulator
```

Apple TV (Simulator):
```bash
EXPO_TV=1 npx expo prebuild --platform ios --no-install && (cd ios && pod install)
xcodebuild -workspace ios/BurrowCinema.xcworkspace -scheme BurrowCinema -configuration Release -sdk appletvsimulator \
  -destination 'generic/platform=tvOS Simulator' -derivedDataPath /tmp/bc-tvos build
# aus dem Hauptordner:
APP=/tmp/bc-tvos/Build/Products/Release-appletvsimulator/BurrowCinema.app bash .github/scripts/smoke_tvos.sh
```
