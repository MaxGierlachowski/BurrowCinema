# Design Änderungen: netflix-play

Quelle: Doop Canvas „App Design“, Page `feature/netflix-play`, Stand 19.12.2026, im Thread freigegeben.
Ziel: Suchen, Titel ansehen, Abspielen wie bei einem Streamingdienst. Fehlt ein Film in Jellyfin, fragt Abspielen ihn on demand an, wartet und startet den Player.
Nicht im Umfang: Player, Startseite, Ordner, Auslosung, Dateien und Version wählen Sheets selbst.

## Übersicht
| Screen | Art | Code |
|---|---|---|
| Titelseite (Jellyfin) TV und Handy | geändert | `app/src/app/item/[id].tsx` |
| Titelseite (nur Radarr) | geändert | `app/src/app/external/[source]/[id].tsx` |
| Abspielen lädt, Dauert länger | neu | `app/src/components/media/OnDemandPlay.tsx` |
| Optionen | neu | `app/src/components/media/MoreActions.tsx` |
| Suche | geändert | `app/src/app/(tabs)/search.tsx` |

## Verhalten
* Abspielen für einen Radarr Film ohne Jellyfin Eintrag: Anfrage mit automatischem Profil (`autoProfile` in `shared/arr.ts`: TV Ultra HD, sonst 1080p, sonst zuletzt benutzt), ohne Tag `download`. Läuft schon eine Suche oder ein Download, wird nur gewartet.
* Während des Wartens fragt die Seite Jellyfin alle 3 s ab und startet den Player, sobald der Film da ist. Schritte Anfragen, Version suchen, Bereitstellen mit Fortschrittsbalken.
* Nach 90 s: „Das dauert gerade länger“ mit Rückfrage „Stattdessen laden“ (setzt den Tag `download`), „Weiter warten“, „Abbrechen“. Kein automatisches Umschalten.
* Ordner, Profil ändern, Dateien, Trailer, In Jellyfin öffnen und IMDb liegen hinter „Optionen“.
* Über dem Abspielen Button steht Bild und Ton der Version, z. B. „4K HDR · Deutsch 5.1“ (`streamSummary` in `shared/format.ts`).
* Suche: Radarr/Sonarr Treffer heißen „Weitere Filme/Serien“, ohne „Nicht geladen“ Badge.

## Abweichungen vom Entwurf
* Optionen klappt als Zeile unter den Buttons auf (TV und Handy) statt als Panel bzw. Icon Leiste. Qualität und Bereitstellung stecken im bestehenden Anfragen Sheet unter Optionen.
* Serien bleiben vorerst bei „Anfragen“; Abspielen mit Anfrage gilt für Filme.
* „Bescheid geben, wenn bereit“ gibt es noch nicht (keine Benachrichtigungen in der App), stattdessen „Stattdessen laden“.
