# HomeTwin3D – Add-on-Dokumentation

HomeTwin3D ist eine Weiterentwicklung von 3Dash. Herkunft: [ORIGIN.md](../ORIGIN.md).

## Installation

1. Unter Einstellungen → Add-ons → Add-on Store die Repository-Verwaltung öffnen.
2. `https://github.com/Raza55/HomeTwin3D` hinzufügen.
3. **HomeTwin3D** installieren und starten.
4. `http://<deine-ha-ip>:8099` öffnen.

Das Add-on hat den Slug `hometwin3d`; das Verzeichnis `3dash-addon/` behält seinen historischen Namen. Ein altes 3Dash-Add-on
wird nicht ersetzt. Laufen beide parallel oder ist Port 8099 auf dem Host schon belegt, unter Konfiguration → Netzwerk einen
freien Host-Port eintragen (z. B. 8199). Ist der Port belegt, bleibt der Netzwerk-Eintrag leer und die App ist nicht
erreichbar.

Updates: Home Assistant bietet ein Update an, sobald eine neue Add-on-Version veröffentlicht ist. Es lädt fertige Images
(`ghcr.io/raza55/{arch}-addon-hometwin3d`) für AMD64 und ARM64.

Das Add-on meldet Home Assistant jede Minute, ob seine Oberfläche noch antwortet. Mit dem Schalter **Watchdog** auf der Seite
des Add-ons startet Home Assistant es dann von selbst neu, wenn es hängt. Fehler des Webservers, etwa ein voller Datenträger
beim Veröffentlichen, stehen im Protokoll des Add-ons.

## Einrichtung

Im Assistenten die HA-Adresse und einen langlebigen Zugriffstoken hinterlegen, ein eigenes GLB importieren und Entities
zuordnen. Alternativ zuerst den Demo-Modus oder die Tagesdemo (`…/?daydemo`) ausprobieren. Den ganzen Weg vom Blender-Modell
bis zum fertigen Dashboard beschreibt [Erste Schritte](../docs/GETTING_STARTED.md).

## Gemeinsame Version für alle Browser

Ohne gemeinsame Version speichert jeder Browser Modell und Einstellungen für sich. Mit ihr liegen Zuordnungen, Räume, Lichter,
das Wohnungsmodell und importierte Objekte zentral im Add-on. Jeder Browser im LAN lädt beim Start die neueste Version und
prüft danach jede Minute auf neuere; ein offenes Dashboard lädt neu, sobald 20 Sekunden niemand bedient. Darstellung, Kamera
und die HA-Verbindung bleiben pro Browser; der HA-Token wird nie übertragen.

- In den Add-on-Optionen `write_pin` setzen (4–64 Zeichen: A–Z, a–z, 0–9, `.`, `_`, `-`). Ohne PIN ist die gemeinsame Version
  nur lesbar. Empfohlen sind mindestens 6 Zeichen; kürzere PINs funktionieren weiter, das Add-on warnt dann im Log.
- Prüfungen der PIN sind je Adresse auf etwa 10 pro Minute begrenzt (kurz bis zu 5 zusätzlich), Schreibzugriffe mit richtiger
  oder falscher PIN zusammen auf etwa 60 (kurz bis zu 200 zusätzlich). Danach antwortet das Add-on mit 429, und die App meldet
  „Zu viele Versuche“. Hinter einem vorgeschalteten Proxy teilen sich alle Geräte diese Grenzen. Lesen ist nie begrenzt.
- Auf dem Gerät mit der fertigen Einrichtung: Einstellungen → System → *Gemeinsame Version (LAN)* → PIN eingeben, speichern,
  *Jetzt veröffentlichen*. Danach veröffentlicht dieser Browser Änderungen automatisch.
- Neue Browser übernehmen die Version beim ersten Öffnen; im Assistenten ist dann nur noch die HA-Verbindung nötig.
- Hat ein Gerät unveröffentlichte Änderungen, während ein anderes eine neuere Version veröffentlicht, wird nichts
  überschrieben. Die Einstellungsseite bietet dann *Jetzt veröffentlichen* (eigene Version gilt) oder *Neueste Version laden*
  (eigene Änderungen verwerfen).
- Als Objekte nimmt das Add-on 3D Dateien (GLB, GLTF, OBJ, STL) und Bilder (JPG, PNG, WebP) an. Andere Dateien lehnt es ab und
  liefert sie auch nicht aus.
- Das Add-on hat keine HA-Anmeldung (kein Ingress): Jeder, der es erreicht, kann die gemeinsame Version lesen. Dazu gehören das
  Modell der Wohnung mit allen Objekten, Räume und Entity-Zuordnungen, die eingetragenen Namen (Personen der Kalender, Name im
  Vorspann) und der Standort mit seiner Bezeichnung (beim Veröffentlichen auf etwa 1 km gerundet). Termine, Fotos und
  Verbrauchswerte gehören nicht dazu, sie brauchen eine HA-Anmeldung oder einen Schlüssel. Die PIN schützt nur vor Änderungen.
  Einen vorgeschalteten Proxy daher nicht ungeschützt ins Internet stellen (nur LAN/VPN oder Zugriffsschutz im Proxy).

Die Daten liegen im Konfigurationsordner des Add-ons: auf dem Host `addon_configs/<slug>/shared`, erreichbar über die
Samba-Freigabe **addon_configs** und in HA-Backups enthalten.

## Kalender und API

Ein Tipp auf Uhrzeit und Datum öffnet den Kalender (Jahr, Monat, Woche). Termine liegen in Kalendern von Home Assistant,
am einfachsten in einem *Lokalen Kalender* (Einstellungen → Geräte und Dienste → Integration hinzufügen). Feiertage und
Schulferien kommen für die beim ersten Öffnen gewählten Bundesländer dazu. Zusätzliche Angaben stehen als Zeilen am Ende der
Terminbeschreibung und sind damit auf allen Geräten gleich:

```text
Für: Anna, Ben
Note: 11 Punkte
Ref: eigener-schluessel
```

`Für` ordnet Termine Personen zu (Filter im Kalender), `Note` ist die Punktzahl einer Klausur, `Ref` ein eigener Schlüssel
für die API.

Die API legt Termine per JSON an, ändert und löscht sie, etwa aus Skripten oder Kurzbefehlen. Sie ist aus, bis in den
Add-on-Optionen `calendar_api_token` gesetzt ist (mindestens 16 Zeichen). `calendar_api_default` bestimmt den Kalender, wenn
eine Anfrage keinen nennt; sonst gilt der erste beschreibbare. Jede Anfrage braucht den Schlüssel im Header
`Authorization: Bearer <token>`.

| Anfrage | Zweck |
| --- | --- |
| `GET /api/calendar` | Kalender und Standardkalender |
| `GET /api/calendar/events?start=2026-10-01&end=2026-12-31` | Termine eines Zeitraums, optional `calendar`, `ref` |
| `POST /api/calendar/events` | Termine anlegen oder ändern (einzeln, als Liste oder `{ "calendar": …, "events": [...] }`) |
| `DELETE /api/calendar/events?ref=…` | Termin löschen (oder `uid=…`) |
| `GET /api/calendar/add?token=…&summary=…&start=…` | Ein Termin nur per Adresse, für Werkzeuge ohne eigene Header |

```bash
curl -X POST http://<ha-host>:8099/api/calendar/events \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"ref": "klausur-m1-1", "summary": "Klausur Mathematik", "start": "2026-10-26T07:50", "end": "2026-10-26T09:20", "persons": ["Anna"]}'
```

Felder eines Termins: `summary` und `start` sind Pflicht. `start` als Datum (`2026-10-26`) ergibt einen ganztägigen Termin,
dann ist `end` der letzte Tag; sonst Datum und Uhrzeit, `end` oder `durationMinutes` (Standard 60). Optional: `description`,
`location`, `persons`, `grade` (0 bis 15), `rrule` (z. B. `FREQ=WEEKLY`), `calendar`, `ref`, `uid`, `delete: true`.

Mit `ref` wird ein erneut gesendeter Termin aktualisiert statt doppelt angelegt; ohne Änderung meldet die Antwort
`unchanged`. Eine auf dem Tablet eingetragene Note bleibt erhalten, wenn die Anfrage keine `grade` enthält; ebenso Personen
und Beschreibung. Die Antwort nennt pro Termin `created`, `updated`, `unchanged`, `deleted`, `not_found` oder `error`.

Der Schlüssel erlaubt Lesen und Schreiben aller Kalender. Die API daher nur im LAN/VPN oder hinter einem geschützten Proxy
erreichbar machen und den Schlüssel wie ein Passwort behandeln.

### Kalender abonnieren (Google, Apple, Outlook)

Mit `calendar_feed_token` (mindestens 16 Zeichen, nur Lesen) liefert das Add-on die Termine als Abo im iCalendar Format:

```text
https://<eigene-adresse>/api/calendar/feed.ics?token=<feed-token>
```

Optional `&person=Anna` (nur Termine dieser Person), `&calendar=calendar.xyz` und `&name=…` (Name im Abo). Der Zeitraum reicht
von 90 Tagen zurück bis gut ein Jahr voraus. In Google Kalender: *Weitere Kalender → Per URL*. Google ruft das Abo von seinen
eigenen Servern ab und aktualisiert es nach eigenem Takt, meist innerhalb einiger Stunden; der Link muss dafür über HTTPS aus
dem Internet erreichbar sein. Im Reverse Proxy dafür nur den Pfad `/api/calendar/feed.ics` freigeben, nicht das ganze Add-on.
Der Feed-Schlüssel kann nichts ändern; wer den Link kennt, sieht aber die Termine.

In die andere Richtung zeigt die HA Integration *Google Calendar* die Google Kalender als eigene Kalender an; der Tablet
Kalender listet sie automatisch mit. Neue Termine lassen sich dort anlegen; bestehende Google Termine zeigt er nur an, weil
HA sie nicht ändern kann.

## Bestehende Einrichtung übernehmen

**Aus einem anderen Browser oder einer anderen Adresse:** In der bisherigen App eine ZIP-Sicherung exportieren, in der neuen
App importieren und bei Bedarf die separat gesicherten Gerätezuordnungen wiederherstellen. Eine andere Origin (Host, Port oder
Protokoll) hat getrennte Browserdaten.

**Aus einem lokalen Entwicklungsserver:** Im Browser des Dev-Servers die gemeinsame Version veröffentlichen, dann
`npm run addon:export` ausführen. Es entsteht `.private/addon-export/shared` mit Konfiguration, Modell, Objekten und den
Installationswerten aus `.private/installation.json`. Add-on stoppen, den Ordner `shared` in den HomeTwin3D-Ordner der Freigabe
`addon_configs` kopieren, Add-on starten.

Automatisch geht das mit `npm run addon:sync`: einmalig in `.env.local` `HOMETWIN_ADDON_SHARE=\\<ha-host>\addon_configs\<slug>`
eintragen. Der Befehl schreibt `state.json` zuletzt, das Add-on muss dafür nicht gestoppt werden; offene Browser übernehmen
die Version innerhalb einer Minute.

Öffentliche Builds wie das Add-on enthalten keine privaten Installationswerte; sie kommen mit der gemeinsamen Version.

## HTTPS, Verbindung und Bilder

Standardmäßig liefert Nginx unverschlüsseltes HTTP auf Port 8099. **Für Tablets ist HTTPS praktisch Pflicht:** Auf einem iPad
mit Safari läuft die 3D-Ansicht über HTTP deutlich langsamer und ruckelt, weil Safari unsichere Seiten erheblich langsamer
rendert. So geht es:

1. Einen Reverse Proxy mit Zertifikat einrichten, zum Beispiel Nginx Proxy Manager oder ein vorhandener Proxy im Heimnetz.
2. Als Ziel `http://<ha-ip>:8099` eintragen (bzw. den geänderten Host-Port).
3. **WebSocket-Unterstützung** einschalten.
4. Das Board auf allen Tablets nur noch über die `https://` Adresse öffnen und dort als Lesezeichen oder Home-Bildschirm-App
   speichern. Mit `?perf` an der Adresse lässt sich die Bildrate prüfen.

Den Proxy nicht ungeschützt ins Internet stellen (siehe gemeinsame Version oben).

Auf einer HTTPS-Seite verbindet sich die App über `/ha-ws` des
Add-ons mit Home Assistant (fester Upstream `homeassistant:8123`, Anmeldung weiterhin per Token); in der App wird die
HA-Adresse wie gewohnt eingetragen.

Für Bilder auf Modellflächen leitet das Add-on zwei Routen an `http://homeassistant:8123` weiter, entfernt dabei
Authorization/Cookies und verwendet nur den bildbezogenen URL-Token:

- `/ha-media/media_player.…` – Cover und Screenshots für den Fernseher im Modell (Screenshots erfordern eine HA-ADB-Integration).
- `/ha-camera/camera.…` – Kamerabilder für PC-Monitore und den Fernseher am PC-Eingang, höchstens alle 10 Sekunden.

Einzelheiten zu Geräten, Medien und Warnungen: [Geräte und Warnungen](../docs/DEVICES_AND_ALERTS.md).

## Weitere Informationen

- [Erste Schritte](../docs/GETTING_STARTED.md)
- [Eigenes Modell mit Blender einbinden](../BLENDER_WORKFLOW.md)
- [Energiefluss, Tagesdemo, Tiere und Markierungsfilter](../docs/ENERGY_DEMO_WILDLIFE.md)
- [Funktionen, Grenzen und Technik](../PROJECT_STATUS.md)
- [Fehler und Vorschläge](https://github.com/Raza55/HomeTwin3D/issues)


## Private Immich-Album-Diashow

Ab 0.5.78 kann die Bildfläche im Kalender zufällige Fotos aus genau einem freigegebenen Immich-Album anzeigen.

1. In Immich ein Album für den Kalender anlegen und die gewünschten Fotos hinzufügen.
2. In den Immich-Kontoeinstellungen einen API-Key mit `album.read`, `asset.read` und `asset.view` anlegen. Schreib-, Lösch- und Adminrechte werden nicht benötigt. Der Key muss Zugriff auf das gewünschte Album haben. Für eine zusätzliche Begrenzung kann ein eigener Immich-Nutzer verwendet werden, mit dem nur dieses Album geteilt wird.
3. Unter **Home Assistant → Einstellungen → Add-ons → HomeTwin3D → Konfiguration** die optionalen Felder einblenden und setzen:
   - `immich_url`: die Immich-Adresse, z. B. `https://photos.example.com` (mit oder ohne `/api`).
   - `immich_api_key`: den Key im Passwortfeld eintragen.
   - `immich_album_id`: die UUID aus der Albumadresse `/albums/<UUID>`; nicht den Albumtitel oder einen öffentlichen Freigabelink.
4. Speichern und das Add-on neu starten.
5. Im Kalender unter Einstellungen → **Immich → Album-Diashow verwenden** einschalten. Bildwechsel: 10, 30, 60 oder 300 Sekunden. Bildgröße und Einpassen/Ausfüllen gelten auch für die Diashow. Unter **Fotodarstellung** lässt sich zwischen Bildstreifen, Kopfbereich, Kalenderhintergrund und beidem wählen. Für den Hintergrund gibt es einen Regler für die Bildstärke; die Auswahl gilt pro Browser.

Der Browser muss wie gewohnt mit Home Assistant verbunden sein. Die Bildschnittstelle prüft seinen vorhandenen HA-Token; der Immich-Key bleibt im Add-on. Ohne Anmeldung werden weder Albuminformationen noch Bilder geliefert. Alle angemeldeten Nutzer dieser HA-Instanz können das konfigurierte Album sehen.

Die Bridge verwendet ausschließlich das konfigurierte Album und Immich-Vorschaubilder. Sie bietet keine freie URL-/Asset-Abfrage, folgt keinen Weiterleitungen und sendet keine Immich-Fehlertexte, EXIF-Datensätze oder Originaldateinamen an den Browser. Die Fotos werden nur im Arbeitsspeicher gehalten und mit `no-store` ausgeliefert; sie werden nicht in gemeinsame Modell-Exporte oder Git übernommen. Die Add-on-Konfiguration mit dem Key ist Teil privater Home-Assistant-Backups.

Bei leerem Album, fehlender Freigabe oder Netzwerkfehler bleibt das lokale Monatsbild als Ersatz. Bei nicht eingerichteter Verbindung oder ungültiger HA-Anmeldung endet die automatische Wiederholung; nach der Korrektur **Neu laden / nächstes Bild** wählen. In versteckten Browser-Tabs pausiert die Diashow. Videos werden übersprungen.

Die Bridge verwendet `GET /albums/{id}`, `POST /search/random` mit festem `albumIds`-Filter und `GET /assets/{id}/thumbnail?size=preview` aus der [Immich-API](https://api.immich.app/). Die echte Albumfreigabe lässt sich erst mit dem privat eingetragenen Schlüssel prüfen.

## Verbrauch aus dem KALO Bewohnerportal

Rechnet dein Vermieter mit KALO ab, zeigt das Board Heizung und Warmwasser: den aktuellen Monat, den Vergleich mit dem Vorjahr
und mit ähnlichen Haushalten sowie die letzten zwölf Monate. Das Panel öffnet sich über das Flammensymbol in der rechten
Leiste, direkt neben der Energieansicht.

1. Du brauchst einen Zugang zum Portal `https://meine.kalo.de` mit Benutzername und Passwort.
2. Die Kennungen deiner Wohnung stehen in den Adressen, die das Portal abruft: im Browser anmelden, mit F12 die
   Entwicklerwerkzeuge öffnen, **Netzwerk** wählen, nach `api.kalo.de` filtern und die Seite neu laden. Eine passende Adresse
   sieht so aus:

   ```text
   https://api.kalo.de/…/residents/<BEWOHNER>/billing-units/<ABRECHNUNG>/residential-units/<WOHNEINHEIT>/occupancies/<NUTZUNG>/…
   ```

3. In der Konfiguration des Add-ons die optionalen Felder einblenden und setzen:
   - `kalo_username` und `kalo_password`: die Anmeldung am Portal.
   - `kalo_resident_id`: `<BEWOHNER>`, eine UUID.
   - `kalo_billing_unit`: `<ABRECHNUNG>`, eine Nummer.
   - `kalo_occupancy_id`: `<NUTZUNG>`, eine UUID.
   - `kalo_residential_unit`: `<WOHNEINHEIT>`, eine Nummer. Ohne Angabe gilt 8.
4. Speichern und das Add-on neu starten. Im Protokoll steht dann `KALO API: enabled`.

KALO liefert neue Werte einmal im Monat. Das Add-on fragt höchstens alle sechs Stunden nach und wartet nach einem Fehler
15 Minuten, bevor es sich wieder anmeldet. Benutzername, Passwort und Kennungen bleiben im Add-on, sind aber Teil deiner Backups
von Home Assistant. Der Browser bekommt nur die Verbrauchswerte, und auch die nur mit einer gültigen HA-Anmeldung. Ein * am Wert
heißt, dass KALO ihn geschätzt hat.

Meldet das Panel, dass keine Daten abrufbar sind: Benutzername und Passwort direkt im Portal prüfen, dann die Kennungen.
