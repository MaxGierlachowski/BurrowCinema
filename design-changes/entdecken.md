# Design Änderungen: entdecken

Quelle: Doop Canvas „App Design“, Page `feature/entdecken`, Stand 22.12.2026. Freigabe für die Umsetzung kam am 22.12. im Projekt Chat.

## Was sich ändert
* Handy: Der Tab Suche heißt **Entdecken**. Oben Titel und Suchfeld; solange nichts gesucht wird, darunter Alle/Filme/Serien,
  der Wunsch an die KI (wenn eingerichtet), eine Tipp Karte und Reihen (KI Tipps, Für dich ausgesucht, Weil du … mochtest,
  Am besten bewertet: Genre, Gerade im Trend, Neu erschienen, Bald im Kino, Am besten bewertet: Serien). Mit Suchbegriff wie bisher.
* TV (Android und Apple): eigener Eintrag **Entdecken** in der Seitenleiste unter Suche, oben der fokussierte Titel groß,
  darunter dieselben Reihen. Suche bleibt eigener Eintrag.
* Titelseite eines Vorschlags (`/discover/[kind]/[id]`): mit Radarr bzw. Sonarr die bekannte Seite eines fehlenden Titels
  (Abspielen On Demand), dazu **WhyCard**, **Schon gesehen**, **Nicht interessiert** und Ähnliche Titel. Ohne Radarr/Sonarr
  zeigt sie die TMDB Daten und einen Hinweis.
* Einstellungen: neue Karte **Entdecken** (Persönliche Vorschläge, TMDB Key, Seerr, KI Adresse, Key, Modell,
  ausgeblendete Titel zurücksetzen, TMDB Hinweis).
* Web: Entdecken unter dem Suchfeld der Seite Suche (Navigation heißt Entdecken).

## Komponenten
* Neu: ReasonTag, WhyCard (`app/src/components/discover/parts.tsx`), Tipp Karte und KI Fortschritt in `DiscoverFeed.tsx`,
  TV Seite `TvDiscover.tsx`. ModeBadge und AiProgress aus Doop sind vereinfacht umgesetzt (Quelle als Textzeile,
  Schritte als Liste).

## Bewusst anders als im Design
* Der Hauptknopf der Tipp Karte heißt „Ansehen“ und öffnet die Titelseite; Abspielen passiert dort (braucht Radarr/Sonarr).
* Das Sheet beim langen Drücken auf eine Karte ist noch nicht umgesetzt; Nicht interessiert gibt es auf Tipp Karte und Titelseite.
* „Angefragt“ Badges auf Entdecken Karten fehlen in Version 1.
