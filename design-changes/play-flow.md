# Design Änderungen: play-flow

Quelle: Doop Canvas „App Design“, Page `feature/play-flow`, Stand 20.12.2026. Hier folgte das Design dem Code:
Julians PR #11 wurde mit 043 (`netflix-play.md`) zusammengeführt und danach in Doop nachgezogen.

## Was sich ändert
* Titel, die noch nicht in Jellyfin sind (Film und Serie): über den Buttons die Zeile „On Demand · Profil · startet meist
  in unter einer Minute“, darunter nur **Abspielen** und **Optionen**. Hinter Optionen: Andere Wahl, bei Serien Anfragen,
  Zu Ordner hinzufügen, IMDb.
* Nach dem Druck: **PlayStatusBox** (neue Komponente) mit Suchen, Bereitstellen, Jellyfin. Abspielen wird zu Abbrechen.
  Probleme zeigen eine Aktion (andere Version, niedrigere Qualität, herunterladen, Bibliothek aktualisieren).
* Nach 90 s On Demand ohne Fortschritt über Bereitstellen hinaus: Box im Problem Zustand „Das dauert gerade länger“ mit
  Stattdessen laden und Weiter warten (ersetzt die eigene Karte aus 043).
* Neues Sheet **Andere Wahl** (Profil zugeklappt mit „Ändern“, On Demand oder Download, Abspielen oder Herunterladen).
* Neue Karte **Einstellungen › Abspielen**.
* Player: „Nächste Folge · Wird bereitgestellt …“, solange die vorbereitete Folge noch fehlt.

## Komponenten
* Neu: PlayStatusBox (`app/src/components/media/PlayStatusBox.tsx`, Web `src/components/PlayStatusBox.tsx`).
* PlaybackSteps wird nicht mehr verwendet.
