# Google Play listing

Texts for the Play Console (Grow users → Store presence → Main store listing). Graphics in `graphics/`. The setup
steps are in `docs/google-play.md`.

- Privacy policy: https://maxgierlachowski.github.io/burrow-cinema/privacy.html
- Website: https://github.com/MaxGierlachowski/burrow-cinema
- Contact e-mail: play-store@alias.mxgi.io
- Category: Video Players & Editors. Tags: Entertainment, Video players
- Price: free, no ads, no in-app purchases
- Default language: German (de-DE); the app UI is German only

Review access: no account needed. Reviewers tap „Demo ansehen“ on the sign in screen (TV: „Ohne Server: Demo ansehen“), which shows a made-up library with playable clips. Screenshots can come from the demo too.

Rules for the listing (Google Play policy on intellectual property): describe the app as a Jellyfin client; do not
mention or show indexers, torrents or downloads of releases (the app has a release list since 052), and use screenshots with
media you have the rights to show (for example the Blender open movies), never posters of commercial films.

## Deutsch (de-DE)

Titel (max. 30):

```text
Burrow Cinema für Jellyfin
```

Kurzbeschreibung (max. 80):

```text
Deine Jellyfin Filme und Serien auf Handy und TV, mit Ordnern und Auslosung.
```

Beschreibung (max. 4000):

```text
Burrow Cinema ist ein schlanker Client für deinen eigenen Jellyfin Server. Melde dich mit deinem Jellyfin Konto an und schau deine Filme und Serien auf dem Handy oder dem Fernseher.

DEINE BIBLIOTHEK
• Weiterschauen, nächste Folgen und Neuzugänge auf einen Blick
• Filme und Serien mit Sortierung, Filtern und Bewertung
• Detailseiten mit Infos, Staffeln, Folgen und Besetzung
• Suche mit Spracheingabe

WIEDERGABE
• Direkt in der App, mit Fortsetzen an der letzten Stelle
• Bild-in-Bild und Google Cast
• Einstellbare Bitrate und Spulschritte

ORDNER
• Eigene Sammlungen wie „Filmabend“ oder „Mit den Kids“
• Liegen in deinem Jellyfin Profil und sind auf allen Geräten gleich

AUSLOSUNG
• Gemeinsam mit anderen Jellyfin Benutzern durch Filme und Serien swipen und sehen, worauf alle Lust haben
• Benötigt einen selbst betriebenen Burrow Cinema Server (Open Source)

ANDROID TV
• Eigene Oberfläche für die Fernbedienung
• Anmelden per Quick Connect

OPTIONAL: RADARR UND SONARR
• Wer Radarr oder Sonarr betreibt, kann fehlende Titel aus der eigenen Bibliothek heraus anfragen

DATENSCHUTZ
• Kein Konto beim Entwickler, keine Werbung, kein Tracking
• Die App spricht nur mit den Servern, die du selbst einträgst
• Nutzungsstatistik ohne Titel und Namen nur, wenn du zustimmst

Hinweis: Burrow Cinema enthält keine Inhalte. Du brauchst einen eigenen Jellyfin Server mit Medien, die du nutzen darfst. Burrow Cinema ist ein inoffizielles Open Source Projekt und nicht mit dem Jellyfin Projekt verbunden.
```

Versionshinweise (max. 500):

```text
Die erste Version bei Google Play.
```

## English (en-US)

Title (max 30):

```text
Burrow Cinema for Jellyfin
```

Short description (max 80):

```text
Your Jellyfin movies and shows on phone and TV, with folders and group votes.
```

Full description (max 4000):

```text
Burrow Cinema is a lean client for your own Jellyfin server. Sign in with your Jellyfin account and watch your movies and shows on your phone or TV. The app is in German.

YOUR LIBRARY
• Continue watching, next up and recently added at a glance
• Movies and shows with sorting, filters and ratings
• Detail pages with info, seasons, episodes and cast
• Search with voice input

PLAYBACK
• Right in the app, resuming where you left off
• Picture-in-picture and Google Cast
• Adjustable bitrate and skip steps

FOLDERS
• Your own collections like "Movie night"
• Stored in your Jellyfin profile, the same on every device

GROUP VOTE
• Swipe through movies and shows together with other Jellyfin users and see what everyone wants to watch
• Needs a self-hosted Burrow Cinema server (open source)

ANDROID TV
• A dedicated interface for the remote
• Sign in with Quick Connect

OPTIONAL: RADARR AND SONARR
• If you run Radarr or Sonarr, request missing titles right from your library

PRIVACY
• No developer account, no ads, no tracking
• The app only talks to the servers you enter
• Usage statistics without titles or names only if you agree

Note: Burrow Cinema contains no content. You need your own Jellyfin server with media you are allowed to use. Burrow Cinema is an unofficial open source project and not affiliated with the Jellyfin project.
```

Release notes (max 500):

```text
The first version on Google Play.
```

## App content answers (Policy → App content)

- **Privacy policy:** URL above.
- **Ads:** no ads.
- **App access:** all or some functionality is restricted: Jellyfin sign-in. Instructions: server address, username
  and password of a reviewer account on a Jellyfin server with open-licence media (to be created; see the hand-off
  notes).
- **Content rating (IARC):** category "Entertainment"/streaming client. The app shows only media from the user's own
  server and contains no content of its own; no user-to-user communication with strangers, no location sharing, no
  purchases. Answer the content questions with "no" (the app itself depicts nothing); mark "users can interact" no.
- **Target audience:** 18+ (media from the user's own server).
- **Data safety:** data collected by the developer, all optional, none shared (details in `docs/analytics.md`):
  - App activity → App interactions: collected only after the user agrees in the app, not shared, optional
    (users can choose), purpose Analytics. Own OpenPanel server at analytics.hosting.home.mxgi.io.
  - Device or other IDs → random analytics id: collected only after the user agrees, not shared, optional, Analytics.
  - Messages → Other in-app messages and Device or other IDs (its own random id): only when the user writes in the
    optional support chat, not shared, optional, App functionality (customer support).
  - Encrypted in transit: yes. Users can request deletion: yes (withdrawing consent in Settings deletes the random id;
    the chat and anything else by e-mail). No account creation.

  Transfers to servers the user enters (Jellyfin, optional Burrow Cinema server, Radarr, Sonarr) are not counted:
  Google's guidance excludes data sent to servers the user chooses and controls; Google Cast SDK only when casting. If
  that part is answered conservatively: Personal info → User IDs (Jellyfin user name), App activity → Other actions
  (playback progress), collected, not shared, required, app functionality, not encrypted in transit when a http address
  is used.
- **Foreground services:** none in the Play build (background playback is off, `playInBackground={false}`).
- **News, government, financial, health:** no.
