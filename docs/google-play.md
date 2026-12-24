# Google Play: interner Test

Die Play Version ist ein App Bundle aus demselben Code wie die GitHub APK, mit zwei Unterschieden:
`EXPO_PUBLIC_STORE=play` schaltet den eigenen Updater und die Berechtigung `REQUEST_INSTALL_PACKAGES` ab
(Play erlaubt keine Selbstaktualisierung; stattdessen fragt Googles eigener Dialog, siehe `docs/in-app-updates.md`), und das Bundle ist mit dem Upload Schlüssel signiert statt mit dem Debug
Schlüssel. Die Versionsnummer (versionCode) ist die Release Nummer, also `028` → 28.

Gebaut wird mit dem Workflow **Google Play** (`.github/workflows/play.yml`, von Hand unter Actions starten).

## Einmalig einrichten

1. **App anlegen** in der [Play Console](https://play.google.com/console): App erstellen, Name `Burrow Cinema`,
   Standardsprache Deutsch, App, kostenlos. Play App Signing bleibt an (Standard).
2. **Secrets** in GitHub unter Settings → Secrets and variables → Actions:
   - `ANDROID_KEYSTORE_BASE64`: der gemeinsame Upload Schlüssel (PKCS12) als Base64
   - `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`upload`), `ANDROID_KEY_PASSWORD`
   - `PLAY_SERVICE_ACCOUNT_JSON`: Service Account für den Upload in den internen Test
3. **Erstes Bundle bauen**: Actions → Google Play → Run workflow, Release z. B. `028`. Das `.aab` liegt danach als
   Artefakt am Lauf.
4. **Erster Upload von Hand**: Play Console → Testen → Interner Test → Neuen Release erstellen → `.aab` hochladen →
   Testerliste anlegen (eure Google Konten) → Release einführen. Den Link zur Teilnahme aus „Tester“ auf Handy und
   TV öffnen.
5. **Automatischer Upload (optional)**: In der Google Cloud Console ein Projekt und einen Service Account anlegen,
   die „Google Play Android Developer API“ aktivieren, einen JSON Schlüssel erzeugen. In der Play Console unter
   Nutzer und Berechtigungen den Service Account einladen und ihm für Burrow Cinema „Releases für Test-Tracks
   verwalten“ geben. Den JSON Inhalt als Secret `PLAY_SERVICE_ACCOUNT_JSON` speichern. Ab dann lädt der Workflow
   selbst in den internen Test hoch: `status` auf `draft` lassen, bis die App einmal einen Release hatte, danach
   `completed`.

Den Upload Schlüssel sicher aufbewahren. Geht er verloren, kann er über Play App Signing beim Google Support
zurückgesetzt werden.

## Angaben in der Play Console

- **Datenschutzerklärung**: https://maxgierlachowski.github.io/burrow-cinema/privacy.html
- **App Zugriff**: Anmeldung nötig, aber ohne Zugangsdaten prüfbar. Hinweis für die Prüfung: „Auf dem Anmeldebildschirm
  auf ‚Demo ansehen‘ tippen (auf dem TV: ‚Ohne Server: Demo ansehen‘). Die App startet dann mit ausgedachten Filmen und
  Serien und zeigt alles, was ein angemeldeter Nutzer sieht. Beenden unter Einstellungen, Demo beenden.“
- **Werbung**: keine.
- **Datensicherheit**: An den Entwickler gehen nur Nachrichten aus dem Support Chat: Nachrichten → „Andere In App
  Nachrichten“ und „Geräte- oder andere IDs“ (zufällige Kennung), erhoben, nicht geteilt, optional, Zweck App Funktionen,
  verschlüsselt übertragen, Löschung auf Anfrage. Alles andere geht nur an Server, die der Nutzer selbst einträgt (Jellyfin, optional Burrow Cinema Server, Radarr, Sonarr). Je nach Auslegung von Google dazu Konto Infos (Benutzername) und App Aktivität (Wiedergabe) als erhoben, nicht geteilt, verschlüsselt
  übertragen, wenn der Server HTTPS nutzt.
  Die Bibliothek für In-App Updates überträgt laut Google Gerätedaten und App Version an Google Play, siehe
  [Data safety](https://developer.android.com/guide/playcore/in-app-updates#data-safety).
- **Altersfreigabe**: Fragebogen ausfüllen; die App zeigt Inhalte des eigenen Servers, keine eigenen Inhalte.
- **Zielgruppe**: ab 18 (Medieninhalte des eigenen Servers).
- **Android TV**: Unter Einstellungen → Erweiterte Einstellungen → Formfaktoren Android TV hinzufügen. Banner
  (`app/assets/images/tv-banner.png`) und Leanback sind im Bundle. Für den internen Test reicht das; die TV Prüfung
  von Google betrifft erst Produktion.

## Bekannt

- Die Play Version hat eine andere Signatur als die GitHub APK. Wer von der APK wechselt, deinstalliert sie einmal;
  danach neu anmelden. Ordner und Einstellungen liegen in Jellyfin und bleiben.
- Neue private Entwicklerkonten brauchen vor einer öffentlichen Version einen geschlossenen Test mit 12 Testern über
  14 Tage. Für den internen Test gilt das nicht.
