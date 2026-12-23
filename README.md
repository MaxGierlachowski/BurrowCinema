# Burrow Cinema

Ein schlanker, mobil optimierter Web Client für Jellyfin. Anmelden mit dem eigenen Jellyfin Account, Filme und Serien durchstöbern, Details ansehen, Titel in Ordner sortieren, fehlende Titel über Radarr und Sonarr anfragen und gemeinsam per Swipe auslosen, was geschaut wird.

## Funktionen
* Login direkt gegen die Jellyfin API
* Bibliothek mit Filmen und Serien, Sortierung, Rating und endlosem Scrollen
* Suche über Jellyfin, Radarr und Sonarr gleichzeitig
* Detailseiten mit Backdrop, Infos, Staffeln und Besetzung
* Ordner für eigene Sammlungen, auch mit Titeln, die noch fehlen. Sie liegen im Jellyfin Profil und sind auf allen Geräten gleich
* Fehlende Filme und Serien direkt in Radarr bzw. Sonarr anfragen, mit Auswahl aus allen Qualitätsprofilen
* Auslosung: gemeinsam mit anderen Jellyfin Benutzern durch Filme und Serien swipen und sehen, worauf alle Lust haben
* Lässt sich auf dem Handy zum Home Bildschirm hinzufügen

## Deployment (empfohlen): ein Container für alles

Das `Dockerfile` im Hauptordner baut ein einziges Image mit der App **und** dem Server für die Auslosung. Beides läuft unter derselben Adresse, in der App muss deshalb keine Server Adresse eingetragen werden.

### Mit einer Deploy Plattform (Dokploy, Coolify, CapRover, Railway …)
1. Neuen Service bzw. neue Application anlegen und dieses GitHub Repo verbinden, Branch `main`.
2. Als Build Methode **Dockerfile** wählen (Pfad `Dockerfile`, Kontext `.`). Alternativ kann die Plattform die `docker-compose.yml` nutzen.
3. Umgebungsvariable setzen:

   | Variable | Pflicht | Beispiel | Zweck |
   |---|---|---|---|
   | `JELLYFIN_URL` | ja | `http://jellyfin:8096` | Wie der Container Jellyfin erreicht. Darf eine interne Adresse sein |
   | `ALLOWED_ORIGIN` | nein | `https://maxgierlachowski.github.io` | Nur nötig, wenn zusätzlich die GitHub Pages Version diesen Server nutzt |
   | `PUBLIC_URL` | nein | `https://kino.example.com` | Öffentliche Adresse des Containers für MCP und OAuth. Ohne sie wird sie aus den Proxy Headern (`X-Forwarded-Proto`, `X-Forwarded-Host`) abgeleitet |
   | `TMDB_API_KEY` | nein | | TMDB Key (v3 Key oder v4 Lesetoken) für Entdecken. Ohne ihn kann jeder Nutzer einen eigenen Key oder Seerr in den Einstellungen eintragen |
   | `JELLYFIN_PUBLIC_URL` | nein | `https://jellyfin.example.com` | Wie Geräte Jellyfin erreichen, für Poster von Titeln, die über Claude in Ordner kommen. Nur nötig, solange in den Ordnern noch kein Jellyfin Titel liegt |

4. Persistenten Speicher (Volume) unter **`/data`** einhängen. Dort liegt die SQLite Datenbank der Auslosungen.
5. Domain auf **Port `8787`** zeigen lassen, mit HTTPS.
6. Deploy starten. Der Container meldet sich über einen eingebauten Healthcheck (`/api/health`) als gesund.

### Mit Docker Compose
```bash
cp .env.example .env        # JELLYFIN_URL eintragen
docker compose up -d --build
```
Die App läuft dann auf Port 8787 und muss noch per Reverse Proxy mit HTTPS erreichbar gemacht werden.

### Fertiges Image
Bei jedem Push auf `main` wird das Image zusätzlich unter `ghcr.io/maxgierlachowski/burrow-cinema:latest` veröffentlicht (für amd64 und arm64). Ist das Repo privat, ist auch das Image privat und braucht vorher `docker login ghcr.io`.

## Claude verbinden (MCP)
Der Container bietet unter **`/mcp`** einen MCP Server (Streamable HTTP) an, zum Beispiel für Claude. Die Anmeldung läuft über OAuth mit dem eigenen Jellyfin Account.

1. In Claude unter **Einstellungen, Connectors** einen eigenen Connector hinzufügen.
2. Als Adresse `https://<deine-domain>/mcp` eintragen (steht auch in Burrow Cinema unter Einstellungen, Claude verbinden).
3. Claude öffnet die Anmeldeseite von Burrow Cinema. Dort mit Jellyfin Benutzername und Passwort anmelden und erlauben.

Danach kann Claude im Namen dieses Benutzers:
* die Bibliothek durchsuchen und nach Genre stöbern
* Details zu Titeln und Staffeln abrufen, ebenso Weiterschauen, nächste Folgen und Neuzugänge
* Filme und Staffeln bewerten und die eigenen Bewertungen lesen, zum Beispiel für Empfehlungen
* als gesehen markieren
* Ordner lesen und Titel hinzufügen
* den Radarr/Sonarr Download Status abfragen
* Titel suchen und anfragen
* Auslosungen anlegen (aus der Bibliothek, auf Wunsch nur ein Genre oder nur ungesehene Titel, oder aus einem Ordner), Benutzer einladen, Start und Ende festlegen
* Auslosungen vorzeitig starten, beenden oder löschen, wenn man sie angelegt hat
* Auslosungen auswerten (Gewinner, Matches, Rangliste) und eine Statistik über alle Auslosungen abrufen

Alles geschieht mit den Rechten des angemeldeten Jellyfin Benutzers. Für Auslosungen gelten dieselben Regeln wie in der App: Man sieht nur die, an denen man teilnimmt, und die Stimmen bleiben verborgen, bis eine Auslosung vorbei ist.

Technisch: OAuth 2.1 mit Discovery (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), dynamischer Client Registrierung, PKCE (S256), Access Tokens für eine Stunde und rotierenden Refresh Tokens für 90 Tage. Die Verbindung erscheint in Jellyfin unter **Geräte** als *Burrow Cinema MCP* und lässt sich dort trennen.

## Android App
Im Ordner `app/` liegt eine native App (Expo), die genauso aussieht und funktioniert wie die Web App und dieselbe Logik aus `shared/` nutzt. Dazu kommen native Extras: Haptik, Benachrichtigungen zu Auslosungen, Hintergrundprüfung auf neue Einladungen, Offline Cache und HTTP Zugriff im Heimnetz.

Das APK zum Installieren liegt bei den [Releases](https://github.com/MaxGierlachowski/burrow-cinema/releases). Der Workflow `android.yml` baut es bei jeder Änderung an `app/` oder `shared/` und veröffentlicht es bei jedem Tag wie `001` als Release. Details in [app/README.md](app/README.md) und [docs/expo-plan.md](docs/expo-plan.md).

## Wichtig: HTTPS für Jellyfin, Radarr und Sonarr
Die App spricht Jellyfin, Radarr und Sonarr direkt aus dem Browser an. Weil die App per HTTPS läuft, blockiert der Browser Aufrufe an `http://` Adressen. Alle drei müssen deshalb im Browser per **HTTPS** erreichbar sein, zum Beispiel über denselben Reverse Proxy. Ihre CORS Einstellungen erlauben das bereits standardmäßig.

Radarr und Sonarr werden in der App unter **Einstellungen** verbunden. Den API Key findet man dort jeweils unter **Settings, General, Security**. Adresse und Key werden im Jellyfin Profil gespeichert und sind danach auf jedem Gerät verfügbar, auf dem man sich mit demselben Jellyfin Account anmeldet.

## Wo welche Daten liegen
| Daten | Ort |
|---|---|
| Ordner | Im Jellyfin Profil des Benutzers, plus Zwischenspeicher im Browser |
| Radarr, Sonarr, Auslosung Server, letzte Qualitätsprofile | Im Jellyfin Profil des Benutzers, plus Zwischenspeicher im Browser |
| Jellyfin Login | Nur im Browser des jeweiligen Geräts |
| Auslosungen und Swipes | SQLite Datei im Container unter `/data` |
| Antworten beim Swipen auf Entdecken und der daraus gelernte Geschmack | Je Benutzer in derselben SQLite Datei, ohne Server nur auf dem Gerät |
| MCP Verbindungen (Claude) | SQLite Datei im Container unter `/data`: registrierte Clients, Tokens nur als SHA 256 Hash, dazu der Jellyfin Token der jeweiligen Anmeldung |

Der Server speichert keine Passwörter. Für die Auslosung prüft er bei jeder Anfrage den Jellyfin Login direkt bei Jellyfin. Für MCP hebt er den Jellyfin Token der Anmeldung auf, damit Claude im Namen des Benutzers handeln kann. Das Volume unter `/data` sollte deshalb nicht öffentlich zugänglich sein.

## Alternative: GitHub Pages
Ohne eigenen Container läuft die App auch unter `https://maxgierlachowski.github.io/burrow-cinema/` (Workflow `deploy.yml`, Pages Source „GitHub Actions“). Die Auslosung braucht dann trotzdem den Container, dessen Adresse in der App unter **Einstellungen, Auslosung** eingetragen wird.

## Entwicklung
```bash
npm install
npm run dev      # App auf http://localhost:5173
npm run build    # statischer Build nach dist/

# Server lokal (Node 22.18 oder neuer)
cd server && npm install
JELLYFIN_URL=https://jellyfin.example.com ALLOWED_ORIGIN=http://localhost:5173 npm start
```

Technik: Vite, React, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, React Router. App: Expo, Expo Router, Uniwind, FlashList, Reanimated. Server: Node, Hono, SQLite. Gemeinsame Logik in `shared/`. Planung in [PLAN.md](PLAN.md) und [docs/auslosung-plan.md](docs/auslosung-plan.md).
