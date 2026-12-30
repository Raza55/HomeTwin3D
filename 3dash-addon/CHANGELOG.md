<!-- Generated from ../CHANGELOG.md by tools/addon-changelog.mjs. Do not edit. -->
# Änderungsverlauf

Die letzten 10 Versionen, alle weiteren stehen im [vollständigen Verlauf](https://github.com/Raza55/HomeTwin3D/blob/main/CHANGELOG.md).

## 0.5.109

**Weniger Rechenarbeit und klarer bei Störungen** (31.12.2026)

**Leistung**

- Liegt der Kalender oder die Einkaufsliste über dem Board, zeichnet die 3D Ansicht dahinter keine Bilder mehr.
- Fahren Saugroboter oder Rollos, werden die Sonnenschatten höchstens viermal pro Sekunde neu berechnet. Das spart gut 40 % der Zeichenaufrufe. Nach einem Wechsel der Darstellung werden die Schatten wieder zusammengefasst.
- Regen, Schnee und Wind laufen auf Tablets eine Minute nach der letzten Berührung mit 12 statt 30 Bildern pro Sekunde. Regen und Schnee fallen jetzt auch ohne Berührung in der richtigen Geschwindigkeit, vorher waren sie zu langsam.
- Modell und Lampenschatten belegen etwa 45 % weniger Grafikspeicher und 40 % weniger Arbeitsspeicher.

**Bedienung**

- Eine Wischgeste oder ein Zoom darf auf einem Symbol beginnen und bewegt trotzdem den Grundriss.
- Die Einkaufsliste öffnet sich über dem laufenden Board. Weitere Artikel lassen sich sofort eintippen, während der letzte noch gespeichert wird. Die Zurücktaste schließt die Liste, statt das Board zu verlassen.
- Fehlt die Verbindung zu Home Assistant, steht das dauerhaft auf Board, Telefonseite und im Kalender. Fehlgeschlagene Befehle nennen den Grund in einem verständlichen Satz.
- Nicht erreichbare Lampen und Thermostate sind als solche beschriftet und gesperrt. Eine Lampengruppe bleibt bedienbar, wenn eine Lampe fehlt. Eine Farbe ändert die Helligkeit nicht mehr.
- Das Ausschalten eines Hauptschalters verlangt eine Bestätigung, die ein schneller Doppeltipp nicht auslöst.
- Der Weg zurück zur Startansicht nimmt immer die kürzeste Drehung.
- Wer gerade tippt oder ein Formular offen hat, verliert die Eingabe nicht mehr durch ein automatisches Neuladen.
- Größere Flächen für Finger, bessere Bedienung mit der Tastatur in Dialogen, lesbare Schrift auf hellen Akzentfarben und eine Jahresansicht, die auf jede Bildschirmbreite passt.

**Anbindung an Home Assistant**

- Das Board empfängt nur noch geänderte Zustände in kompakter Form. Listen von Geräten und Räumen werden je Verbindung einmal geladen und nach Änderungen erneuert.
- Kommt das Netz zurück, verbindet sich das Board sofort neu. Einen abgelehnten Token versucht es erst nach einer Stunde wieder, danach in wachsenden Abständen bis acht Stunden. So sperrt Home Assistant das Tablet nicht so leicht aus. Ein Verbindungstest in den Einstellungen geht immer sofort.
- Die Energieansicht zeigt fehlende Werte nicht mehr als 0 und aktualisiert sich alle fünf Minuten.

**Datenschutz und Add-on**

- Wetterdienst und gemeinsame Version erhalten den Standort nur noch auf etwa 1 km gerundet. Der gespeicherte Stand wird mit der nächsten Veröffentlichung gerundet.
- Zurücksetzen löscht auch Token, PIN, Kalender, Einkaufsliste und Zwischenspeicher dieses Browsers und meldet, wenn etwas nicht gelöscht werden konnte.
- Das Add-on nimmt als Objekte nur noch 3D Dateien und Bilder an. Schreibversuche mit richtiger und falscher PIN zählen gemeinsam, damit sich die PIN nicht mehr schnell erraten lässt.
- Neues Grundsystem mit Alpine 3.24, eine Prüfung für den Watchdog, Fehler des Webservers im Protokoll sowie deutsche und englische Texte für alle Optionen.
- Die Prüfung vor dem Hochladen erkennt mehr private Angaben, zum Beispiel MAC Adressen, Koordinaten und weitere Entitäten.

## 0.5.108

**Grafikverlust behoben und Pakete aktualisiert** (26.12.2026)

- Verliert der Browser kurz den Zugriff auf die Grafikkarte, fehlten danach Böden und Wände. Das Dashboard lädt sich jetzt von selbst neu, aber nicht während einer Eingabe und nie im Editor.
- Im Testmodus mit WebGPU und Aufzeichnung dreht sich der Lichtschein der Lampen wieder mit der Kamera.
- React Router 7 und aktuelle Bauwerkzeuge schließen die letzten sechs gemeldeten Schwachstellen.

## 0.5.107

**Natürlichere Lichter und viele Korrekturen** (26.12.2026)

**Bild**

- Starke Lampen brennen nicht mehr gelb oder weiß aus. Eine neutrale Tonwertkurve rollt nur die oberen Helligkeiten weich ab, alles darunter bleibt unverändert. Sie ist Teil der Materialien und braucht keinen zusätzlichen Durchgang.
- Nach dem Wechsel der Ansicht konnten zusammengefasste Flächen ohne Lampenlicht bleiben. Der Lichtschein der Lampen sitzt auch bei skalierten Modellen richtig und stört weder Nebel, Spiegel noch die Flugrouten der Vögel.
- Symbole erscheinen nach einem verlorenen Grafikkontext wieder und folgen bewegten Türen schneller. Anzeigen kehren nach einer Animation in ihre Ausgangslage zurück.
- Reine Messwerte lösen weniger Bilder aus.

**Bedienung**

- Auf Tablets im Querformat stehen Uhr und Leiste oben neben dem Logo. Das Energiefeld ist nur so hoch wie sein Inhalt.
- Eine Temperatur wird auch gesendet, wenn der Dialog sofort geschlossen wird.
- Der Kalender aktualisiert sich nach einem Neustart von Home Assistant wieder. Ort und Beschreibung lassen sich löschen. Endet die Wiederholung einer ganzen Serie, ersetzt ein Einzeltermin die Serie.

**Gemeinsame Version und Add-on**

- Zurücksetzen verwirft auch PIN und ausstehende Änderungen und kann keine leere Einrichtung mehr veröffentlichen. Eine Version, die sich nicht übernehmen lässt, wird in wachsenden Abständen erneut versucht.
- Die Schreib PIN unterscheidet Groß- und Kleinschreibung.
- Ungültige Adressen beenden die Dienste nicht mehr, Umlaute bleiben erhalten und die Anmeldung an Home Assistant hat ein Zeitlimit. Der abonnierte Kalender und KALO liefern bei Ausfällen die letzten Daten.
- Kalender Token stehen nicht mehr im Fehlerprotokoll des Webservers.
- Abhängigkeiten mit bekannten Schwachstellen aktualisiert.

## 0.5.106

**Starkes Licht leuchtet kräftiger** (26.12.2026)

- Ab etwa 40 % Helligkeit steigt der Lichtstrom der Lampen steiler als linear: Deckenlampen und Strahler geben bei voller Helligkeit 70 % mehr Licht ab, freie Birnen 35 % mehr. Gedimmtes Licht und Lichtleisten behalten ihren bisherigen Lichtstrom.
- Deckenlampen strahlen nach unten, deshalb war von oben nur ihre dunkle Rückseite zu sehen. Jede Lampe und jeder einzelne Spot einer Mehrfachleuchte hat jetzt einen weichen Lichtschein in der Lampenfarbe, der mit der Helligkeit wächst und von Möbeln und Wänden verdeckt wird. Alle Scheine teilen sich ein Netz und eine kleine Textur.

## 0.5.105

**Keine geraden Lichtkanten mehr am Desktop** (15.12.2026)

- Am Desktop endete das Licht von Lichtleisten, Fernsehbeleuchtung und Mehrfachspots (gebündelt als Clustered Lighting) an geraden, bildschirmparallelen Kanten quer über Wände und Boden. Die Grafikkarte ordnet diese Lampen Bildschirmkacheln nach ihrer Reichweite zu, die PBR Materialien rechneten aber mit der physikalischen Abnahme (1/d²), die an der Reichweite noch deutlich hell ist. Solange Clustering aktiv ist, nutzen die Materialien jetzt die glTF Abnahme: dieselbe Kurve, die bis zur Reichweite weich auf null ausläuft. Einzelne Lampen mit eigenem Schatten behalten ihre physikalische Abnahme und sehen unverändert aus. Tablets nutzen kein Clustering und sind nicht betroffen.

## 0.5.104

**Weichere Schattenkanten der Lampen** (15.12.2026)

- Lampenschatten zeigten an ihren Rändern Treppenstufen, weil jede Kante nur mit einem Abtastpunkt aus der 256 px Schattenkarte gezeichnet wurde. Spots filtern jetzt mit 3×3 PCF (vier hardwaregestützte Abtastungen), die Stufen verschwinden ohne größere Schattenkarten. Punktlampen bleiben bei Poisson Abtastung.
- `?lampshadows=low|medium|high` stellt die Filterung zum Vergleich auf einem Gerät um.

## 0.5.103

**Schnellerer Start, stabilere Verbindung, bessere Bedienung** (15.12.2026)

**Start und Laden**

- Handy Startseite, Einkaufsliste und Kalender laden den Babylon Kern (rund 3 MB) nicht mehr. Der Einstiegschunk schrumpft von 139 kB auf 46 kB, JSZip wird erst für Sicherung und Import geladen. `npm run check:chunks` sichert das nach jedem Build ab.
- Diese Seiten laden auch das gemeinsame Modell nicht mehr vorab. Board und Editor holen ein geändertes Modell beim Öffnen und zeigen dabei eine Fortschrittsanzeige; schlägt das Laden fehl, erscheint eine Fehlerkarte mit Wiederholen statt einer leeren Szene.
- Nach einem Add-on Update lädt eine offene Seite den neuen Stand selbst (Prüfung über `version.json`, nur ohne laufende Bedienung). Fehlende Programmteile nach einem Update führen zu einem einmaligen Neuladen; jeder andere Fehler zeigt eine Seite mit Neuladen statt eines weißen Bildschirms.

**Verbindung zu Home Assistant**

- Beim Aufwecken des Tablets prüft ein Ping die bestehende Verbindung, statt sie zu trennen. Lampen und Rollos werden erst nach drei Sekunden ohne Verbindung als nicht verfügbar gezeigt; kurze Unterbrechungen flackern nicht mehr.
- Befehle gehen erst nach erfolgreicher Anmeldung hinaus. Eine Anmeldung, die nicht innerhalb von 15 Sekunden gelingt, startet neu.
- Ein Neuverbinden schreibt die Konfiguration nicht mehr neu und veröffentlicht keine leere Revision der gemeinsamen Version. Türen und Saugroboter übernehmen den Zustand direkt nach dem Verbinden.
- Verbindungen ohne Zustandsanzeige (Einkaufsliste, Bereichssuche) abonnieren keine Zustandsänderungen mehr. Die Handy Startseite aktualisiert sich höchstens einmal pro Sekunde.

**Bedienung**

- Fehlgeschlagene Gerätebefehle zeigen einen kurzen Hinweis am Board, ohne Verbindung einen eigenen Hinweis. Schieberegler für Helligkeit, Farbe und Lautstärke senden gedrosselt und springen nicht mehr zurück; der Weißkanal verwendet die aktuellen Farbmodi von Home Assistant.
- Sensorverläufe über lange Zeiträume werden ausgedünnt und können die Seite nicht mehr zum Absturz bringen; ohne Daten erscheint ein Hinweis statt einer endlosen Ladeanzeige.
- Popups, Detaildialoge und Energieansicht haben auf Touch Geräten Bedienflächen von mindestens 44 Pixeln und folgen der Bedienelementgröße. Die Energieansicht verdeckt die Ansichtsknöpfe nicht mehr. Eingabefelder lösen auf dem iPhone keinen Zoom mehr aus.
- Akkus von Handys und Tablets der Companion App färben das Haus nicht mehr rot. „Alle schlafen“ lässt sich während der Fahrt anhalten. Die Tour bleibt vollständig im Bild.
- Einkaufsliste: Abhaken wirkt sofort und sperrt nur den angetippten Artikel; Artikel lassen sich entfernen und erledigte gesammelt löschen.
- Kalender: Auf dem Handy zeigt die Monatsansicht Terminbalken, ein Tipp auf den Tag öffnet die Tagesliste. Der Termineditor verwirft ungespeicherte Eingaben nicht mehr ohne Rückfrage. Fehlerhafte oder ausbleibende Kalenderabos werden angezeigt. Ältere Dialoge halten den Fokus, schließen mit Escape und geben den Fokus zurück.
- Kalender API: Wahrheitswerte aus GET Anfragen (`false`, `0`) und Zeitzonen werden korrekt ausgewertet, ungültige Daten abgelehnt.
- Onboarding: Start mit dem Beispielmodell ohne eigene GLB, gespeicherte Zugangsdaten bleiben erhalten, das Portfeld lässt sich leeren.

**Sicherheit und Add-on**

- Die Sicherung enthält den Zugriffstoken für Home Assistant nur noch, wenn „Zugriffstoken einschließen“ eingeschaltet ist. Ältere Sicherungen mit Token lassen sich weiter importieren; ein Import ohne Token behält den gespeicherten Token und ersetzt fehlende Einstellungen nicht mehr.
- Die Schreib PIN der gemeinsamen Version lässt sich nicht mehr unbegrenzt durchprobieren: PIN Prüfungen und Schreibversuche mit falscher PIN sind je Adresse begrenzt, Lesen bleibt unbegrenzt. Die App wartet bei vielen Schreibzugriffen kurz und versucht es erneut.
- Die Immich Statusabfrage lädt das Album ohne Bilderliste und merkt sich das Ergebnis fünf Minuten. Tokenprüfungen der Immich und KALO Brücken werden zwischengespeichert und zählen in Home Assistant nicht mehr wiederholt als Fehlanmeldung.
- Speichern in IndexedDB endet bei vollem Speicher mit einer Fehlermeldung statt zu hängen.
- Die CI prüft die nginx Konfiguration des Add-ons im selben Alpine nginx mit PIN, Schreib und Lesezugriffen.

**Editor**

- Es ist immer nur ein Formular offen. Löschen oder Umsortieren passt die gerade bearbeitete Position an, damit Speichern nicht ein anderes Objekt überschreibt.
- Löschen lässt sich sechs Sekunden lang rückgängig machen. Die Statusanzeige zeigt den echten Stand der gemeinsamen Version statt pauschal „synchronisiert“.
- Doppelte Entity IDs bei Lampen werden verhindert, die Entity Auswahl zeigt passende Domänen zuerst. Zahlenfelder lassen sich leeren und mit Minus beginnen, ohne dass das Objekt springt.
- Ladeanzeige und Fehlerzustand beim Laden des Modells; der Zuordnungsassistent rechnet Vorschläge nicht mehr bei jedem Schritt neu.

**Darstellung**

- Beim Drehen und Zoomen per Touch entfällt die Trefferprüfung des ganzen Modells pro Bild. Die Schattenbündelung und die Erkennung von Szenenänderungen prüfen weniger pro Bild; Wolken halten die Darstellung ohne Wind nicht mehr wach.
- Eine geänderte Auflösung der Sonnenschatten erzeugt keine Schattenkarte mehr, die jedes Bild neu berechnet wird.

## 0.5.102

**Kleineres Bundle und schnellerer Start** (23.11.2026)

- Babylon wird pro Modul statt aus dem Sammelpaket importiert. Der Babylon Kern schrumpft von rund 8 MB auf rund 3 MB; Shader liegen je Grafikschnittstelle in eigenen Dateien (GLSL für WebGL, WGSL für WebGPU) und werden erst beim ersten Material geladen, seltene Teile folgen bei Bedarf.
- Module, die nur Funktionen registrieren (Animationen, Picking, Glow, Kanten, Bounding Boxes und weitere), sind gesammelt in `src/babylon/babylonSideEffects.ts` eingebunden. Die Kartenmarker haben einen eigenen WGSL Shader für WebGPU.
- Das Add-on Image komprimiert Textdateien schon beim Build (`gzip -9`); Nginx liefert sie mit `gzip_static` aus und rechnet nicht mehr bei jeder Anfrage.
- PC Bildschirmhelfer (`tools/pc-screen`): neuer MQTT Schalter **Screenshots** am selben Gerät. Er ist nach der Einrichtung aus, der Zustand bleibt über Neustarts erhalten; die Kamera ist nur verfügbar, solange der Helfer läuft und Bilder liefert.

## 0.5.101

**Rollo per langem Druck fahren** (23.11.2026)

- Ein langer Druck auf ein Rollo im 3D-Modell fährt es direkt: ein geschlossenes Rollo öffnet, ein offenes oder teilweise offenes schließt, ein fahrendes hält an. Das gilt für Maus und Touch; ein kurzer Tipp öffnet weiterhin das Rollo-Popup, Ziehen dreht wie bisher die Kamera.
- Der Marker eines Rollos entscheidet beim langen Druck nach derselben Regel, die jetzt die Position vor dem Zustandstext berücksichtigt. Ein Regressionstest (`test:cover`) sichert die Richtungsentscheidung ab.

## 0.5.100

**Google-Termine sofort sichtbar und bearbeitbar** (23.11.2026)

- Nach dem Speichern, Ändern oder Löschen lädt der Kalender die Termine neu, sofort und nach einigen Sekunden noch einmal. Kalender wie Google melden eigene Änderungen nicht an bestehende Abos, neue Termine erschienen dort erst nach dem Neuladen.
- Termine aus Kalendern ohne Bearbeitungsfunktion in Home Assistant (Google bietet nur Anlegen und Löschen) lassen sich jetzt ändern und löschen. Das Board legt die neue Fassung an und löscht danach die alte. Serientermine solcher Kalender bleiben schreibgeschützt.
- Die Kalender-Einstellungen haben oben einen großen Schließen-Knopf, der beim Scrollen sichtbar bleibt. Tippen neben das Fenster schließt es ebenfalls.
