# Änderungsverlauf

## 0.5.111 · Fernseher, Zuordnung und Modellimport in der gewählten Sprache (31.12.2026)

- Der Fernseher im 3D Modell zeigt Status, Quelle und Hinweise in der gewählten Sprache und wechselt beim Umstellen sofort.
- Auf Englisch erscheinen jetzt auch die Lichtquellen aus Blender, die Begründungen der Zuordnungsvorschläge, die Steuerung der Waschmaschine im Zuordnungsassistenten und die Fehlermeldungen beim Laden von Modellen und Zuordnungen.
- Einige Fehlermeldungen zu Waschmaschine, Trockner und Türschloss standen auch in der deutschen Ansicht auf Englisch. Sie sind dort jetzt deutsch.

## 0.5.110 · Popups in der gewählten Sprache (31.12.2026)

- Die Popups für Lampen, Lampengruppen, Rollos, Lüfter, Lautsprecher, Kaffeemaschine, Saugroboter, Türen, Haushaltsgeräte, Hue Sync, TV Dial und IT erscheinen auf Englisch, wenn Englisch eingestellt ist. Bisher waren sie immer deutsch. Die deutschen Texte bleiben unverändert.
- Das gilt auch für die Leiste im Rundgang, die Namen der Lampengruppen und die Warnungen bei schwacher Batterie und Wasserleck. Zahlen im IT Popup folgen der Schreibweise der Sprache.
- Die Sprache wählt jeder Browser selbst unter Einstellungen, Darstellung, Sprache.

## 0.5.109 · Weniger Rechenarbeit und klarer bei Störungen (31.12.2026)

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

## 0.5.108 · Grafikverlust behoben und Pakete aktualisiert (26.12.2026)

- Verliert der Browser kurz den Zugriff auf die Grafikkarte, fehlten danach Böden und Wände. Das Dashboard lädt sich jetzt von selbst neu, aber nicht während einer Eingabe und nie im Editor.
- Im Testmodus mit WebGPU und Aufzeichnung dreht sich der Lichtschein der Lampen wieder mit der Kamera.
- React Router 7 und aktuelle Bauwerkzeuge schließen die letzten sechs gemeldeten Schwachstellen.

## 0.5.107 · Natürlichere Lichter und viele Korrekturen (26.12.2026)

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

## 0.5.106 · Starkes Licht leuchtet kräftiger (26.12.2026)

- Ab etwa 40 % Helligkeit steigt der Lichtstrom der Lampen steiler als linear: Deckenlampen und Strahler geben bei voller Helligkeit 70 % mehr Licht ab, freie Birnen 35 % mehr. Gedimmtes Licht und Lichtleisten behalten ihren bisherigen Lichtstrom.
- Deckenlampen strahlen nach unten, deshalb war von oben nur ihre dunkle Rückseite zu sehen. Jede Lampe und jeder einzelne Spot einer Mehrfachleuchte hat jetzt einen weichen Lichtschein in der Lampenfarbe, der mit der Helligkeit wächst und von Möbeln und Wänden verdeckt wird. Alle Scheine teilen sich ein Netz und eine kleine Textur.

## 0.5.105 · Keine geraden Lichtkanten mehr am Desktop (15.12.2026)

- Am Desktop endete das Licht von Lichtleisten, Fernsehbeleuchtung und Mehrfachspots (gebündelt als Clustered Lighting) an geraden, bildschirmparallelen Kanten quer über Wände und Boden. Die Grafikkarte ordnet diese Lampen Bildschirmkacheln nach ihrer Reichweite zu, die PBR Materialien rechneten aber mit der physikalischen Abnahme (1/d²), die an der Reichweite noch deutlich hell ist. Solange Clustering aktiv ist, nutzen die Materialien jetzt die glTF Abnahme: dieselbe Kurve, die bis zur Reichweite weich auf null ausläuft. Einzelne Lampen mit eigenem Schatten behalten ihre physikalische Abnahme und sehen unverändert aus. Tablets nutzen kein Clustering und sind nicht betroffen.

## 0.5.104 · Weichere Schattenkanten der Lampen (15.12.2026)

- Lampenschatten zeigten an ihren Rändern Treppenstufen, weil jede Kante nur mit einem Abtastpunkt aus der 256 px Schattenkarte gezeichnet wurde. Spots filtern jetzt mit 3×3 PCF (vier hardwaregestützte Abtastungen), die Stufen verschwinden ohne größere Schattenkarten. Punktlampen bleiben bei Poisson Abtastung.
- `?lampshadows=low|medium|high` stellt die Filterung zum Vergleich auf einem Gerät um.

## 0.5.103 · Schnellerer Start, stabilere Verbindung, bessere Bedienung (15.12.2026)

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

## 0.5.102 · Kleineres Bundle und schnellerer Start (23.11.2026)

- Babylon wird pro Modul statt aus dem Sammelpaket importiert. Der Babylon Kern schrumpft von rund 8 MB auf rund 3 MB; Shader liegen je Grafikschnittstelle in eigenen Dateien (GLSL für WebGL, WGSL für WebGPU) und werden erst beim ersten Material geladen, seltene Teile folgen bei Bedarf.
- Module, die nur Funktionen registrieren (Animationen, Picking, Glow, Kanten, Bounding Boxes und weitere), sind gesammelt in `src/babylon/babylonSideEffects.ts` eingebunden. Die Kartenmarker haben einen eigenen WGSL Shader für WebGPU.
- Das Add-on Image komprimiert Textdateien schon beim Build (`gzip -9`); Nginx liefert sie mit `gzip_static` aus und rechnet nicht mehr bei jeder Anfrage.
- PC Bildschirmhelfer (`tools/pc-screen`): neuer MQTT Schalter **Screenshots** am selben Gerät. Er ist nach der Einrichtung aus, der Zustand bleibt über Neustarts erhalten; die Kamera ist nur verfügbar, solange der Helfer läuft und Bilder liefert.

## 0.5.101 · Rollo per langem Druck fahren (23.11.2026)

- Ein langer Druck auf ein Rollo im 3D-Modell fährt es direkt: ein geschlossenes Rollo öffnet, ein offenes oder teilweise offenes schließt, ein fahrendes hält an. Das gilt für Maus und Touch; ein kurzer Tipp öffnet weiterhin das Rollo-Popup, Ziehen dreht wie bisher die Kamera.
- Der Marker eines Rollos entscheidet beim langen Druck nach derselben Regel, die jetzt die Position vor dem Zustandstext berücksichtigt. Ein Regressionstest (`test:cover`) sichert die Richtungsentscheidung ab.

## 0.5.100 · Google-Termine sofort sichtbar und bearbeitbar (23.11.2026)

- Nach dem Speichern, Ändern oder Löschen lädt der Kalender die Termine neu, sofort und nach einigen Sekunden noch einmal. Kalender wie Google melden eigene Änderungen nicht an bestehende Abos, neue Termine erschienen dort erst nach dem Neuladen.
- Termine aus Kalendern ohne Bearbeitungsfunktion in Home Assistant (Google bietet nur Anlegen und Löschen) lassen sich jetzt ändern und löschen. Das Board legt die neue Fassung an und löscht danach die alte. Serientermine solcher Kalender bleiben schreibgeschützt.
- Die Kalender-Einstellungen haben oben einen großen Schließen-Knopf, der beim Scrollen sichtbar bleibt. Tippen neben das Fenster schließt es ebenfalls.

## 0.5.99 · Schulstunden während Reflitagen sichtbar (03.11.2026)

- Reflitage blenden reguläre Schulstunden nicht mehr aus, auch bei mehrtägigen oder zeitgebundenen Einträgen. Die Schreibweisen Reflitage, Refli-Tage und Refli Tage werden erkannt.
- Ferien, unterrichtsfreie Tage und andere überschneidende Termine werden weiterhin berücksichtigt. Kalender-Regressionstests sichern die Ausnahme ab.

## 0.5.98 · Rollos während der Fahrt animieren (26.10.2026)

- Beim Öffnen und Schließen bewegt sich das 3D-Rollo auch dann, wenn Home Assistant keine Zwischenpositionen oder weiterhin den alten Positionswert meldet. Die Animation hält den Renderer bis zum Ende der Bewegung aktiv.
- Fehlende Zwischenwerte werden visuell über höchstens 30 Sekunden angenähert und an der Modellbeschriftung mit ≈ gekennzeichnet. Gemeldete Positionen haben Vorrang; Stopps, Richtungswechsel und Nichtverfügbarkeit werden berücksichtigt. Vollständig offen/geschlossen wird erst nach einer Rückmeldung angezeigt.
- Regressionstest prüft sichtbare Zwischengeometrie, wiederholte Zustände, Positionskorrekturen, Stopps, Richtungswechsel und das Ende der Renderanforderungen.

## 0.5.97 · Tassenwärmer schaltet auch bei hängender Entity (25.10.2026)

- Home Connect führt den Tassenwärmer zeitweise als nicht verfügbar, obwohl die Maschine die Einstellung annimmt; Home Assistant ignoriert dann das Schalten der Entity. Das Popup zeigt in diesem Fall die Knöpfe An und Aus und setzt die Einstellung direkt über `home_connect.change_setting` am Gerät.
- Meldet Home Assistant den Zustand, bleibt der Schalter wie bisher. Lehnt die Maschine die Einstellung ab, zeigt das Popup die Fehlermeldung.

## 0.5.96 · Tassenwärmer im Popup der Kaffeemaschine (24.10.2026)

- Das Popup der Kaffeemaschine hat einen Schalter für den Tassenwärmer. Die Home Connect Einstellung wird über den Gerätenamen gefunden (deutsche und englische Entity Namen), eine eigene Zuordnung ist nicht nötig.
- Der Schalter ist gesperrt, solange das Gerät nicht verbunden ist oder lokal bedient wird, und erscheint nur, wenn Home Assistant die Einstellung meldet.

## 0.5.95 · 3D Ansicht kehrt nach Verlust des Grafikkontexts zurück (24.10.2026)

- Verwirft der Browser den WebGL Kontext (etwa Safari auf dem iPad bei knappem Grafikspeicher, nach der Bildschirmsperre oder im Hintergrund), zeichnet das Board nach der Wiederherstellung sofort neu, statt eine leere Fläche zu zeigen.
- Kommt der Kontext innerhalb von vier Sekunden nicht zurück, lädt die sichtbare Seite neu; höchstens dreimal in zehn Minuten, damit ein Gerät nicht dauerhaft neu lädt.
- Das Overlay mit `?perf` zeigt verlorene und wiederhergestellte Kontexte sowie Neuladevorgänge der laufenden Browsersitzung.

## 0.5.94 · Lichtauswahl je Oberfläche erhalten (23.10.2026)

- Die Auswahl der räumlich stärksten Lampen erfolgt wieder für jede ursprüngliche Oberfläche. Die bisherige Auswahl am Mittelpunkt zusammengefasster Geometrie konnte nahe Lichtquellen verdrängen und Teile des Modells zu dunkel darstellen.
- Vor der Lichtauswahl werden die aktuellen Weltpositionen der Oberflächen berechnet, auch vor dem ersten Rendern oder nach einer Transformation im selben Frame.
- Flächen mit identischer Lichtauswahl bleiben zusammengefasst. Unterschiedlich beleuchtete Flächen werden einzeln gezeichnet; das kann mehr Zeichenaufrufe benötigen, erhält aber die Beleuchtung beim Schalten und Dimmen.
- Regressionstest für getrennte Lichtquellen und erneutes Zusammenfassen sowie WebGL-Bildvergleich gegen die Darstellung ohne Geometriezusammenfassung (`npm run test:light-render`).

## 0.5.93 · Kalender-Rückkehr mit Tagesbeginn um 06:00 (23.10.2026)

- Beim automatischen Rücksprung zu heute nach drei Minuten ohne Bedienung beginnt der sichtbare Zeitbereich der Wochenansicht um 06:00 Uhr.

## 0.5.92 · Gezielt aktualisierte Marker und ÜLs auf Stundenplanstunden (22.10.2026)

- ÜLs lassen sich ganztägig oder mit Uhrzeit speichern. Passende geladene Fachstunden des gewählten Tages können direkt mit Beginn und Dauer übernommen werden. Bestehende zeitgebundene ÜLs behalten ihre Zeiten auch bei Notenänderungen.

- Licht-, Rollo-, Geräte-, TV- und Wasserleckanzeigen abonnieren gezielt ihre benötigten HA-Zustände. Gruppensteuerungen und Hue-Sync-Abhängigkeiten bleiben berücksichtigt; Batterieanzeigen erkennen weiterhin auch neu auftauchende Sensoren.
- Lichtmarker verwenden berechnete Gruppen bis zur nächsten Konfigurations- oder Icon-Verfügbarkeitsänderung erneut, auch bei einem Neuaufbau der Meshes im bestehenden Objekt.
- Chromium-Regressionstest für Aktualisierungen, Zuordnungswechsel, Abmeldung, Warnungen und Gruppensteuerungen: `npm run test:markers` (benötigt den begrenzten Chromium-Launcher, optional über `SAFE_BROWSER_MODULE`).

## 0.5.91 · Kalender folgt Tageswechsel und Inaktivität (22.10.2026)

- Nach drei Minuten ohne Bedienung kehrt die Ansicht zu heute zurück; die Wochenansicht zeigt dabei die aktuelle Uhrzeit. Eingaben und Scrollen erneuern die Frist, ein geöffneter Termin-Editor setzt sie aus.
- Die Heute-Markierung aktualisiert sich bei lokaler Mitternacht sowie sofort nach Rückkehr aus einem ausgeblendeten oder ruhenden Browser.
- Steht die Ansicht auf dem aktuellen Tag, wechseln Tagesauswahl, Monat und Jahr automatisch mit. Bewusst ausgewählte andere Tage bleiben erhalten.

## 0.5.90 · Verbrauch in der Steuerleiste, Handy-Einstieg automatisch (21.10.2026)

- Der zusätzliche Handy-Button im 3D-Board entfällt. Smartphones öffnen weiterhin automatisch die Handy-Startseite; dort bleibt die Kachel zum vollständigen 3D-Board verfügbar.
- Das Verbrauchspanel (KALO) öffnet sich jetzt über die rechte Steuerleiste neben der Energieansicht, statt über einen eigenen Knopf oben im Board.

## 0.5.89 · KALO Anmeldung mit Benutzername und Passwort (21.10.2026)

- Das Portal erlaubt für seinen Web-Client keine Offline-Token und nur kurzlebige Sitzungen. Der Add-on-Dienst meldet sich daher für jeden (sechs Stunden zwischengespeicherten) Abruf selbst beim Portal an, genau wie der Browser-Login, und braucht dafür nur Benutzername und Passwort.
- Neue Optionen `kalo_username` und `kalo_password` ersetzen das frühere Token. Die Zugangsdaten sind reine Add-on-Konfiguration und verlassen den Container nicht. Der Login übersteht Neustarts und Sitzungsgrenzen, ein Nachpflegen von Hand entfällt.

## 0.5.88 · KALO Verbrauchsinformation (21.10.2026)

### Verbrauch aus dem KALO Bewohnerportal

- Neues Verbrauchspanel im Board zeigt Heizung und Warmwasser: aktueller Monat, Vergleich mit dem Vorjahr und mit vergleichbaren Haushalten sowie ein Jahresrückblick über die letzten zwölf Monate.
- Ein eigener Add-on-Dienst (`kalo-api.mjs`) ruft die Monatswerte über die geschützte Portal-Schnittstelle ab. Zugangsdaten und Wohnungskennungen sind reine Add-on-Konfiguration und verlassen den Container nicht; der Zugriff ist wie bei Immich mit einer gültigen Home-Assistant-Anmeldung abgesichert.
- Die Anmeldung nutzt ein Offline-Token, das dauerhaft gültig bleibt und bei jeder Erneuerung automatisch im Add-on gespeichert wird. Ein Helfer (`tools/kalo-login.mjs`) erzeugt das Token einmalig lokal.



### Handy-Startseite

- Kleine Bildschirme bis 600 px öffnen automatisch eine Startseite mit Einkaufsliste, Kalender, Hausstatus und 3D-Board. Die Startansicht ist pro Gerät wählbar; die Simulation bleibt beim Board.
- Kalender und Hauswarnungen sind ohne 3D-Szene nutzbar. Verbindung, offene Einkäufe sowie gemeldete Licht- und Kontaktzustände werden angezeigt; fehlende Verbindung wird ausdrücklich kenntlich gemacht.
- Direkte Adressen: `#/mobile`, `#/mobile/calendar`, `#/mobile/status` und `#/board`. Ein Smartphone-Button im Board führt zur Startseite.

### Erweiterte Einkaufsvorschläge

- Über 150 Artikel mit Warengruppen sowie acht prüfbare Einkaufssets. Katalog mit Suche und Gruppenfilter; Artikel werden zunächst in der Eingabe gesammelt, offene oder bereits vorbereitete Produkte auch mit Mengenangaben übersprungen.
- Suche unterstützt Umlaute und alternative Schreibweisen wie „Kaese“. Persönlich häufig hinzugefügte Artikel behalten Vorrang vor Katalogvorschlägen.

### Immich in der Einkaufsliste

- Die Einkaufsliste verwendet das konfigurierte Immich-Album als Bildstreifen, Kopfbereich, Hintergrund oder Kopfbereich und Hintergrund. Bildstärke, Höhe, Ausschnitt und Wechselintervall sind einstellbar.
- Kalenderwerte dienen als Anfangswerte; Änderungen der Einkaufsliste werden danach separat pro Browser gespeichert. Dieselbe geschützte Album-Anbindung wie im Kalender wird wiederverwendet.

## 0.5.86 · Einkaufsliste mit Warengruppen (19.10.2026)

- Automatische Warengruppen mit farbigen Icons und Artikelanzahl; manuelle Korrekturen werden pro Liste und Gerät auch für geänderte Mengen gemerkt.
- Einkaufsmodus mit großen Abhakflächen und ausgeblendeter Eingabe sowie Fortschrittsanzeige für die ausgewählte Liste. Artikelvorschläge tragen passende Warengruppen-Icons.

- Einkaufswagen im Board öffnet eine eigenständige, für Smartphone und Tablet ausgelegte Einkaufsliste unter `#/shopping`, ohne die 3D-Ansicht zu laden.
- Schnelle Mehrfacheingabe, Browser-Diktat mit Tastatur-Diktat als Alternative, große Abhakflächen und erneutes Hinzufügen erledigter Artikel.
- Artikelvorschläge lernen aus erfolgreichen Eingaben pro Gerät und Liste. Offene Doppeleinträge werden vermieden.
- Vorhandene Home-Assistant-Aufgabenlisten können ausgewählt werden; Google-Abgleich über die Google-Tasks-Integration. Alternativ explizite lokale Liste. Gespeicherte Online-Listen bleiben offline lesbar, Änderungen sind dann gesperrt.

## 0.5.85 · Sauberer Wechsel der Kalenderfotos (19.10.2026)

- Beim Diashow-Wechsel wird die vorige Bildebene vollständig entfernt und ihre Bild-URL freigegeben. Bei unterschiedlichen Bildformaten bleiben dadurch keine alten Bildränder sichtbar.
- Neue Fotos werden weiterhin vor der Anzeige vollständig geladen und dekodiert.

## 0.5.84 · Kalenderfotos im Kopfbereich und Hintergrund (19.10.2026)

- Immich-Fotos und lokale Monatsbilder können wie bisher als Bildstreifen, im Kopfbereich, als Kalenderhintergrund oder in beiden Bereichen erscheinen.
- Die Hintergrund-Bildstärke ist einstellbar. Darstellung und Bildstärke werden pro Browser gespeichert; die bisherige Darstellung bleibt Standard.
- Abgedunkelte Fotos und lesbare Kartenflächen unterstützen helle und dunkle Darstellung sowie schmale Bildschirme.

## 0.5.83 · Immich hinter Reverse-Proxys (19.10.2026)

- Der Browser übermittelt den HA-Token für die Bildschnittstelle in einem eigenen Header. Reverse-Proxys, die den Standard-Authorization-Header entfernen oder selbst verwenden, verhindern dadurch nicht mehr die Anmeldung.
- Die serverseitige HA-Validierung bleibt verpflichtend; der bisherige Header bleibt für bestehende Clients unterstützt.

## 0.5.82 · Immich-Verbindungsdiagnose (19.10.2026)

- Die Bildschnittstelle unterscheidet fehlende Anmeldung, abgelehnte Zugangsdaten und eine nicht erreichbare HA-Prüfung. Verbindungsfehler werden nicht mehr als falsche Anmeldung gemeldet.
- Gedrosselte Diagnosemeldungen enthalten ausschließlich HTTP-Status oder festgelegte Fehlercodes, keine Zugangsdaten oder Serveradressen.

## 0.5.81 · Wiederholungsintervalle (19.10.2026)

- Im Termin-Dialog sind tägliche Wiederholungen und frei wählbare Intervalle verfügbar, etwa alle zwei Wochen oder alle drei Monate.
- Bestehende Intervalle werden eingelesen. Beim Ändern des Intervalls bleiben weitere Serienregeln wie Wochentage und Endbedingungen erhalten; unbekannte Frequenzen bleiben benutzerdefiniert bestehen.
- Die Demo berücksichtigt die gewählten Intervalle ebenfalls.

## 0.5.80 · Personen für externe Kalender (19.10.2026)

- Externe Kalender lassen sich über private Installationswerte einer Person zuordnen. Alle Termine erscheinen mit dieser Person, ohne die Beschreibungen beim Anbieter zu ändern.
- Kalenderübergreifende Kopien mit derselben Referenz oder UID und demselben Beginn erscheinen einmal; Personenzuordnungen bleiben erhalten. Ein zugeordneter externer Kalender hat Vorrang.
- Ganztägige Feiertage aus schreibgeschützten Kalendern werden ausgeblendet, wenn derselbe Feiertag bereits als Tagesmarkierung angezeigt wird.
- Dies ist eine Anzeigezuordnung und Dublettenfilterung, kein Hintergrundabgleich zwischen Kalendern. Änderungen und Löschungen beim Anbieter benötigen dessen API-Unterstützung.

## 0.5.79 · ÜL-Termine (18.10.2026)

- Die bisherige LK-Kategorie heißt jetzt ÜL, auch beim Hinzufügen und Speichern. Vorhandene LK-Termine werden weiterhin erkannt und als ÜL angezeigt; Fachauswahl und Noten bleiben erhalten.

## 0.5.78 · Private Immich-Album-Diashow (18.10.2026)

- Kalenderbilder können automatisch aus einem freigegebenen Immich-Album wechseln. Zufällige Auswahl, Überblendung, wählbares Intervall und Monatsbild als Ersatz bei Fehlern.
- Immich-Adresse, API-Key und Album-ID bleiben in der privaten Add-on-Konfiguration. Die Bildschnittstelle verlangt eine HA-Anmeldung und begrenzt alle Abrufe auf das konfigurierte Album.

## 0.5.77 · Kalender, Waschmaschinen-Restzeit und Hue Sync (18.10.2026)

- Kalender: LK (Leistungskontrolle) mit ganztägigem Termin, fester Schülerzuordnung aus den Installationswerten (sonst eindeutiger Stundenplaninhaber), Fachauswahl aus dem Stundenplan und 0–15 Punkten. Klausuren und LK bieten „Clear“ zum dauerhaften Entfernen einer Note.

- Laufende Waschmaschinen zeigen die verbleibende Zeit direkt unter ihrem Symbol.
- Hue-Sync-Lampen bieten im Popup Stoppen, Weiterlaufenlassen und Starten sowie gemeinsame Ein-/Aus-Steuerung, Farben, Licht-Presets und passende HA-Szenen.

## 0.5.76 · Rollos schlafen und aufwachen (15.10.2026)

- Alle Rollo-Popups bieten „Alle schlafen“ (Mond) zum Schließen und bei geschlossenen Rollos „Alle aufwachen“ (Sonne) zum Öffnen. Das Wohnzimmer-Balkonrollo bleibt in beiden Richtungen ausgenommen. Gemischte Stellungen bieten Schließen; während der Fahrt wartet der Button auf die Rückmeldung. Die Ausnahme folgt der privaten Installationszuordnung; fehlt sie im Modell, bleibt der Sammelbefehl gesperrt.

## 0.5.75 · Touch-Eingaben neben der Filterleiste (12.10.2026)

- Freie Flächen neben der vertikalen Filterleiste lassen Berührungen wieder zum 3D-Plan durch. Darunter liegende Rollo- und andere Marker bleiben anklickbar; sichtbare Bedienelemente behalten ihre Eingaben.

## 0.5.74 · Vertikale Filter und QNAP-Warnungen (12.10.2026)

- Die Markierungsfilter stehen wieder senkrecht am rechten Rand; die eingestellte Bediengröße bleibt erhalten.
- Allgemeine QNAP-Statusmeldungen `warning` lösen keinen roten Hausrahmen und keinen Eintrag in der Warnliste mehr aus. Die Erkennung erfolgt über die HA-Registry; explizite Fehler und separate Problemsensoren bleiben sichtbar.

## 0.5.73 · Tabletbedienung, Warnungsdetails und Waschmaschine (12.10.2026)

- Automatische Größe für Touch-Geräte und manueller Regler von 100–180 % unter Einstellungen → Darstellung, pro Browser gespeichert.
- Ein Klick auf das Haus zeigt die Ursachen des Warnrahmens, einschließlich HA-Geräten außerhalb des 3D-Plans und Verbindungsfehlern.
- Waschmaschinen-Popup mit Programmauswahl, Start und Stopp/Reset; eindeutige Steuerungen werden am zugeordneten HA-Gerät erkannt oder explizit zugeordnet.
- Erfolgreich gesendete Startbefehle bestimmen die lokale Häufigkeitssortierung der Programme. Offline- und laufende Zustände sperren unpassende Befehle; Fehler werden im Popup angezeigt.

## 0.5.72 · Kioskbedienung und Hausstatus (11.10.2026)

- Langes Drücken markiert im Kioskmodus nicht mehr die Oberfläche; Eingabefelder bleiben auswählbar und bearbeitbar.
- Das Haus-Icon erhält einen grünen Rahmen bei Anwesenheit, einen grauen bei Abwesenheit oder unbekannter Anwesenheit und einen roten bei aktiven Warnungen oder Verbindungsfehlern. Rot hat Vorrang.
- Anwesenheit nutzt Personen und die Home-Zone; Warnungen berücksichtigen unter anderem Problemsensoren, Rauch, Gas, Wasser, schwache Batterien und gemeldete Gerätefehler.

## 0.5.71 · Kalendergestaltung (11.10.2026)

- Ruhigere Kalenderflächen, klarer hervorgehobener heutiger Tag, vereinfachte Navigation und gut lesbare Schrift.
- Tagesübersicht mit nächstem/laufendem Termin und einklappbarem Stundenplan.
- Monatsfelder passen die Terminanzahl an den Platz an; „weitere“ öffnet eine vollständige Tagesübersicht.
- Sieben-Tage-Liste mit Suche nach Titel, Ort und Person innerhalb des angezeigten Zeitraums.
- Monatsbilder mit gespeicherter Bildhöhe und wählbarer Darstellung (ganzes Bild oder flächenfüllend).

## 0.5.70 · Eigene Monatsbilder im Kalender (08.10.2026)

- Kalender: eigene Monatsbilder hochladen, ersetzen und entfernen. Anzeige über der Monats- und Wochenansicht, lokal im Browser gespeichert und jedes Jahr wiederverwendet.

## 0.5.69 · Kalenderzugang und freie Bedienelemente im Kioskmodus (08.10.2026)

- Im Kioskmodus bleibt das Datum als eigener Kalenderbutton mit mindestens 44 Pixeln Touchfläche sichtbar; nur die Uhrzeit wird ausgeblendet.
- Wetter, Ansichtsbuttons und Markierungsfilter ordnen sich nach ihrer tatsächlichen Größe an. Auf schmalen Tablets und Smartphones umbrechen die Bedienelemente unterhalb des Logos, ohne sich gegenseitig zu verdecken. Die Ansichtsbuttons im Kioskmodus sind ebenfalls mindestens 44 Pixel groß.

## 0.5.68 · Weniger Rechenarbeit für Marker und Saugroboter (08.10.2026)

- Leistung: Markierungen verwenden unveränderte Sortierung, Texturkoordinaten und Farbwerte weiter; ihre Positionen und Trefferprüfung bleiben pro Bild aktuell. Die Saugroboteranimation verwendet Rechenobjekte erneut, statt pro Bild und Modellteil neue anzulegen. Darstellung, Bewegung und Bedienung bleiben erhalten.

## 0.5.67 · Saugroboter im Board steuern (08.10.2026)

- Über dem Saugroboter steht ein eigener Marker, der mit ihm mitfährt. Ein Tipp darauf oder auf den Roboter selbst öffnet die Steuerung; der Roboter startet dabei nicht mehr sofort.
- Räume auswählen und gezielt reinigen lassen (`vacuum.clean_area`), oder die ganze Wohnung. Die Räume kommen aus Home Assistant: die Kartenräume des Roboters, soweit sie dort einem Bereich zugeordnet sind, in der Reihenfolge des Roboters.
- Während er arbeitet: Pause, Fortsetzen, Zur Station und Stopp. Saugkraft wählbar, wenn eine Integration des Roboters Stufen meldet.

## 0.5.66 · Saugroboter: Start schon beim Moppwaschen erkannt (08.10.2026)

- Ist ein Roboter über zwei Integrationen eingebunden, zählt der aktivere Zustand. Eine Integration meldete das Reinigen erst Minuten später, während die Station noch den Mopp wusch.
- Steht der Roboter auf seinem Ladepunkt, bleibt er im Modell genau an seinem Platz an der Station.

## 0.5.65 · Saugroboter fährt im Modell mit (08.10.2026)

- Ein Saugroboter im Modell kann seiner echten Position folgen. Während er reinigt oder zur Station fährt, fragt HomeTwin3D alle 2,5 Sekunden `ecovacs.raw_get_positions` ab und bewegt die Robotermeshes samt Fahrtrichtung weich über den Boden. Angedockt steht er wieder an seinem Platz im Modell, dann ruht die Abfrage.
- Die Zuordnung von Roboterkarte zu Modell ist eine 2D Transformation (Drehung, Spiegelung, Maßstab, Versatz) am Planobjekt (`vacuum.mapTransform`) und bleibt bei neuem Modellimport und in Zuordnungsdateien erhalten. Bestimmen lässt sie sich, indem man die Raumumrisse der Roboterkarte an die Wände des Modells anlegt und mit der aufgezeichneten Fahrspur gegenprüft.

## 0.5.64 · Kalender: Heute deutlicher, Monatsbilder und Jahresdaten (07.10.2026)

- Heute ist im Monat als ganze Zelle hervorgehoben (Akzentrahmen, leichte Fläche, Hinweis „Heute“), in der Woche mit Kopf, Unterstreichung und kräftiger getönter Spalte, im Jahr mit zusätzlichem Ring.
- Oben in der Tagesspalte steht ein gezeichnetes Bild zum gewählten Monat, wie auf einem Wandkalender (Winter mit Schnee, Frühlingsblumen, Sommer am See, Herbstwald, Winternacht). Reine SVG Grafik ohne Bilddateien, in hellem und dunklem Theme gleich.
- Neue Jahresdaten, getrennt von Feiertagen gestrichelt und violett dargestellt: Zeitumstellung, Beginn der Jahreszeiten mit Uhrzeit, Voll und Neumond sowie Bräuche (Valentinstag, Weiberfastnacht, Rosenmontag, Aschermittwoch, Muttertag, Vatertag, Erntedank, Halloween, Sankt Martin, Adventssonntage, Nikolaus, Heiligabend, Silvester). Alles wird berechnet, ohne Internet. In den Kalender Einstellungen abschaltbar.

## 0.5.63 · Wochenansicht mit Blick nach vorn (07.10.2026)

- Die Wochenansicht zeigt standardmäßig gestern als Kontext, heute und fünf Tage voraus, statt der Kalenderwoche. Am Samstag sieht man so schon die nächste Schulwoche. Blättern springt um sieben Tage, ein angetippter Tag verschiebt die Spalten nicht.
- Vergangene Tage sind abgedunkelt, Wochenenden grau; der Kopf nennt beide Kalenderwochen.
- In den Kalendereinstellungen wählbar: *Ab gestern*, *Ab heute (7 Tage)* oder *Montag bis Sonntag*.

## 0.5.62 · Stundenplan auch in der Wochenansicht (07.10.2026)

- Die Stunden des Stundenplans stehen jetzt auch in der Wochenansicht, als gestrichelte Blöcke hinter den Terminen in der Farbe der Person. Ein Tipp öffnet die Stunde zum Bearbeiten.
- Termine haben Vorrang: Jeder eigene Termin der Person (nicht nur eine Klausur) blendet die Stunden aus, mit denen er sich überschneidet, in der Woche wie in der Tagesliste. Termine anderer Personen und allgemeine Schultermine tun das nicht.

## 0.5.61 · Stundenplan und Symbole im Kalender (07.10.2026)

- Stundenplan: Wöchentliche Termine mit der Zeile `Art: Stundenplan` (im Termin-Dialog per Knopf *Stundenplan*) erscheinen nicht als Termine, sondern nur in der Tagesliste, und nur an Schultagen. Sie fallen weg an Wochenenden, Feiertagen, in den Ferien und an unterrichtsfreien Tagen, solange die Person auf Fahrt oder im Praktikum ist und während ihrer Klausuren. Maßgeblich ist das zuerst gewählte Bundesland. Schalter in den Kalendereinstellungen; im Abo und in der Zahl am Datum zählen sie nicht.
- Symbole: Termine zeigen ein Symbol nach ihrer Art (Klausur, Arzt, Geburtstag, Elternabend, Sport, Fahrt, Theater, Praktikum, Zeugnis, Frist, unterrichtsfrei und weitere), erkannt am Titel oder im Dialog gewählt (`Symbol:`).
- Eine Wiederholung behält beim Bearbeiten ihre Regel (Anzahl, Enddatum).

## 0.5.60 · Klausuren und Feiertage im Kalender farbig (06.10.2026)

- Tage mit Klausur werden im Kalender als ganze Zelle eingefärbt, die Klausur selbst kräftiger dargestellt (Monat, Woche, Tagesliste, Jahresübersicht). Schalter und Farbe in den Kalendereinstellungen unter *Klausuren*, Standard Orange.
- Feiertage färben ebenfalls die ganze Zelle (rot); Schulferien bleiben grün hinterlegt, eine Klausur oder ein Feiertag in den Ferien bleibt erkennbar.

## 0.5.59 · Kalender als Abo für Google, Apple und Outlook (06.10.2026)

- Mit der neuen Add-on-Option `calendar_feed_token` liefert das Add-on die Termine aus Home Assistant als iCalendar Abo (`/api/calendar/feed.ics`). In Google Kalender per URL abonniert, erscheinen sie dort und auf dem Handy. Optional nur die Termine einer Person (`&person=…`) oder eines Kalenders.
- Der Feed-Schlüssel kann nur lesen. Personen und Noten stehen in der Beschreibung, interne API Schlüssel nicht.
- Dokumentation: Freigabe nur dieses Pfads im Reverse Proxy und Anzeige der Google Kalender im Tablet über die HA Integration *Google Calendar*.

## 0.5.58 · Kalender für das Tablet und Kalender API (06.10.2026)

- Ein Tipp auf Uhrzeit und Datum oben rechts öffnet einen Kalender mit Jahres, Monats und Wochenansicht, groß genug für die Bedienung mit dem Finger. Wischen blättert, die Tagesliste steht neben oder unter dem Raster. Ein Kalendersymbol am Datum zeigt die Zahl der heutigen Termine.
- Termine liegen in Kalendern von Home Assistant (zum Beispiel einem Lokalen Kalender) und sind damit auf allen Geräten gleich; Änderungen anderer Geräte erscheinen sofort.
- Feiertage und Schulferien: Beim ersten Öffnen werden die Bundesländer gewählt, auch mehrere; später über das Zahnrad. Feiertage werden berechnet, Schulferien kommen von der OpenHolidays API (Rheinland Pfalz auch offline).
- Neue Termine: Sätze wie „Zahnarzt morgen 15 Uhr“ werden erkannt, auch per Spracheingabe. Beim Tippen schlägt der Kalender frühere Termine mit ihrer üblichen Zeit, Dauer und ihrem Ort vor. Wiederholungen wöchentlich, monatlich oder jährlich.
- Personen: Termine lassen sich einer oder mehreren Personen zuordnen; Kürzel am Termin, Filter im Kopf.
- Klausuren erhalten eine Notenauswahl von 0 bis 15 Punkten, ein Tipp speichert.
- Kalender API im Add-on: Termine per JSON anlegen, ändern und löschen, mit eigenem Schlüssel (`ref`) ohne Doppelungen. Aus, bis `calendar_api_token` gesetzt ist. Das Add-on erhält dafür Zugriff auf die HA API. Beschreibung in der Add-on-Dokumentation.

## 0.5.57 · Energieansicht der Tagesdemo zeigt den spielenden PC (06.10.2026)

- In den Energiekapiteln der Tagesdemo steht der PC jetzt für den Rechner, auf dem in der Gaming Session gespielt wird (der PC mit Bildschirm). Bisher nahm die Demo das erste Objekt im Modell, dessen Name nach PC aussah; Verbrauch und Raum konnten so zu einem anderen Rechner gehören.

## 0.5.56 · Fertig-Anzeige für Waschmaschine und Trockner (04.10.2026)

- Waschmaschine und Trockner können eine Fertig-Entity erhalten (Zuordnungsassistent, Abschnitt Betriebsanzeige). Meldet sie `on`, wird der Gerätemarker rot, leuchtet langsam pulsierend und zeigt „Fertig“. Die Anzeige verschwindet, sobald HA die Entity zurücksetzt (z. B. Tür geöffnet oder Gerät ausgeschaltet).
- Ist ein Helfer (`input_boolean`) zugeordnet, beendet „Ausgeräumt, Anzeige beenden“ im Popup die Anzeige von Hand.

## 0.5.55 · Dritte Lüftungsbank näher an den Bänken (03.10.2026)

- Außenanlage: Die dritte Lüftungsbank am Südweg steht 2 m weiter vorn entlang des Wegs, also näher an den beiden ausgerichteten Bänken (Mitte zu Mitte jetzt 10,4 m statt 12,4 m zur zweiten Bank). Wegseite, Abstand zur Wegmitte und Drehung entlang der Kurve bleiben gleich.

## 0.5.54 · Neuer Rundgang, kein Seitenpanel mehr (03.10.2026)

- Der Rundgang erklärt in sechs kurzen Schritten die aktuelle Bedienung: Bewegen, Markierungen (Tippen öffnet die Steuerung, Halten bis der Ring sich schließt schaltet direkt, ? heißt noch nicht zugeordnet), Filterleiste, Ansichtsleiste oben rechts und das Zahnrad mit Einstellungen und Editor. Er hebt dabei jeweils das passende Bedienelement hervor und startet erst, wenn die 3D Ansicht geladen ist. In der Energieansicht ohne Filterleiste entfällt der Filterschritt.
- Das Kartenpanel ist entfernt, samt *Karten anordnen*: Der Plan nutzt immer die ganze Breite. Bereits angelegte Karten bleiben in der gespeicherten Konfiguration, werden aber nicht mehr angezeigt.
- Simulation: keine Demokarten mehr; *Simulation verlassen* steht jetzt in den Einstellungen.

## 0.5.53 · Finger der Tagesdemo trifft die Symbole (03.10.2026)

- Der Finger der Tagesdemo zielt bei Lampen, Rollos und Fernseher auf das gezeichnete Symbol der Markierung, so wie beim PC schon zuvor. Bisher steuerte er die Glühbirne, die Mitte des Rollos oder eine geschätzte Stelle über dem Fernseher an und tippte deshalb oft neben das Symbol. Geräte ohne Symbol werden weiter an ihrer Position im Modell angetippt.
- Während die Kamera weiterfährt, folgt der Finger dem Symbol bis zum Tippen bzw. über die ganze Dauer des langen Drucks.

## 0.5.52 · Dritte Lüftungsbank am Südweg (03.10.2026)

- Außenanlage: Eine dritte Lüftungsbank steht dort, wo der Weg hinter den beiden Bänken in die Kurve geht. Sie steht auf derselben Wegseite, mit demselben Abstand zur Wegmitte, und ist entlang der Kurve gedreht. Position und Drehung folgen aus dem Wegverlauf.
- Die Hofkatze umgeht die neue Bank und nutzt sie als Sitzplatz; das Springen zwischen den beiden ausgerichteten Bänken bleibt unverändert.

## 0.5.51 – Katze: Kopf, Hals und Beine überarbeitet (03.10.2026)

- Kopf nach den Proportionen eines echten Katzenmodells: schmaler als der Körper, tiefer angesetzt, breite Wangen, flachere Stirn, schmales Kinn, Schnurrhaarpolster; Ohren außen an den Ecken des Oberkopfs. Die Rückenlinie steigt vorne fließend in einen kurzen, schräg gestellten Hals an (kein „Schneemann“ aus zwei Kugeln mehr).
- Alle vier Beine in Fellfarbe mit hellen Socken (vorher nur die Vorderbeine hell); Beinansätze sitzen tiefer im Körper, die Schwanzspitze ist abgerundet.

## 0.5.50 – Demo: Filter seltener umschalten (03.10.2026)

- Die Tagesdemo stellt die Markierungsfilter nur noch an vier Wendepunkten um (Haus verlassen, Feierabend, Gaming, Nacht) statt in fast jedem Kapitel: morgens und abends Licht, Rollos und Medien, tagsüber Geräte und Rollos, beim Gaming Geräte und Licht, nachts nur Licht. Die Energiekapitel lassen die Auswahl unverändert.

## 0.5.49 – Zahnrad statt Seitenpanel, TV-Quelle und PC-Start in der Demo, Vögel auf geprüften Routen (03.10.2026)

- Das linke Panel entfällt: Ein Zahnrad neben dem Logo öffnet die Einstellungen, dort startet *Editor öffnen* den Editor. Das Kartenpanel erscheint nur noch, wenn Karten angelegt sind (oder beim Anordnen).
- Tagesdemo: Morgens und abends wählt der Finger im TV-Dial-Popup die Quelle SHIELD, bevor Nachrichten bzw. Film starten. Die Gaming-Session beginnt mit einem langen Druck auf die PC-Markierung (Haltering). Interaktionen warten, bis der Schleier nach der Energieansicht weg ist. Demotag 206 s.
- Vögel: fliegen nur noch auf Routen, die einmal beim Start gegen die echte Geometrie geprüft werden (Himmelspunkte, Verbindungen, Anflugpunkte je Landeplatz), zwischengespeichert pro Browser. Gemessen: von rund 100 auf 0–3 Durchquerungen von Baumkronen und Fassaden je 2 000 Flugabschnitte; im Flug keine Hindernisprüfungen mehr pro Bild.

## 0.5.48 – Demo: Finger an Filter und Küchenlicht, reale Leistung; Dokumentation (03.10.2026)

- Tagesdemo: Der Finger schaltet die Markierungskategorien je Kapitel sichtbar in der Filterleiste um. Vor dem Kochen stellt er im Popup der Küchenspots kaltweißes Licht bei voller Helligkeit ein (Reiter „Weiß“, Temperaturregler); die Kamera fährt erst danach an die Küchenzeile. Interaktionen laufen nacheinander. Demotag 183 s.
- Energiefluss in der Demo: Leistungswerte folgen dem Geschehen (Waschmaschine mit Heizphasen bis ~2 kW, Trockner ~800 W, Kaffeemaschine beim Brühen ~1,4 kW, Fernseher ~100 W, PC beim Spielen ~280 W, Kühlschrank im Kompressortakt) und Standby (0,3–1,5 W) sonst.
- Dokumentation: neue Einstiegsanleitung [Erste Schritte](docs/GETTING_STARTED.md) (Installation, Demo, eigenes Blender-Modell, Zuordnen, Anpassen) und [Energie, Demo, Tiere und Filter](docs/ENERGY_DEMO_WILDLIFE.md); README, Add-on-Dokumentation, Projektstand und Agentenübergabe auf 0.5.48.

## 0.5.47 – Markierungsfilter (03.10.2026)

- Neue schmale Leiste rechts unter der Werkzeugleiste: Licht, Rollos, Lüftung, Türen & Fenster, Geräte und Medien lassen sich einzeln aus- und einblenden; die Auswahl bleibt gespeichert. Warnungen (Wasser, Batterie) bleiben immer sichtbar.
- Tagesdemo: Jedes Kapitel zeigt nur die Markierungen, um die es geht (z. B. Bad: Licht und Lüftung, Kochen: Licht und Lüftung, Videoabend: Medien und Licht); Wetter-, Hof- und Energiekapitel zeigen keine. Die Leiste zeigt dabei die Auswahl der Demo, die eigene Einstellung gilt danach wieder.

## 0.5.46 – Demo: Hue-Sync-Stimmung beim Videoabend wieder da (03.10.2026)

- Der Videoabend zeigt wieder das atmosphärische Hue-Sync-Licht rund um den Fernseher. Ursache war die mit 0.5.43 eingeführte Vorbereitung der Skizzenansicht vor dem Demostart: Das Umschalten bei dunklen Lampen ließ sie danach weniger Flächen beleuchten. Die Vorbereitung entfällt; der Wechsel zur Energieansicht liegt weiter hinter dem Schleier.
- Der Schleier beim Wechsel zur Energieansicht hebt sich spätestens nach 3 s auch dann, wenn keine Bilder gerendert werden (z. B. pausierte Demo).
- Modell v111 (Schreibtisch: Monitor aus dem Standfuß, Kopfhörer auf der Erhöhung, Studiomikrofon) ist im Add-on-Stand; die Skripte liegen unter `tools/desk-v111.*`.

## 0.5.45 – Demo: Küche zum Schluss aus etwas Abstand (02.10.2026)

- Kochen: Nach dem Blick zu den Spots geht die Kamera langsam Richtung Esstisch zurück – Spots, ihr rötliches Licht und die ganze Küchenzeile in einem Bild.

## 0.5.44 – Demo: Kamera nie in Nachbarhäusern, ganzer PC beim Gaming, Lichtfarbe beim Kochen (02.10.2026)

- Die Rundflug-Kamera der Demo steigt über Nachbarhäuser, statt hineinzufahren oder hinter einer Fassade zu landen (Umrisse und Dachhöhen, 2 m Abstand); greift bei jeder Startansicht, z. B. beim Schneeschauer am Ende.
- Gaming: Die Kamera sitzt vor dem Schreibtisch auf Tischhöhe und zeigt das ganze beleuchtete PC-Gehäuse statt nur einem Ausschnitt von oben.
- Kochen: Das Küchenlicht wechselt sichtbar von kaltweiß über warmweiß zu einem rötlichen Ton; zum Schluss schaut die Kamera zu den Spots hoch.

## 0.5.43 – Performance-Pass, freundliches Kochlicht (02.10.2026)

- Demo: Beim Kochen geht freundliches warmweißes Licht in der Küche an (3000 K, sanft eingeblendet).
- Energieansicht: Das durchsichtige Skizzenmodell schreibt die Tiefe im selben Durchgang statt mit eigenem Tiefen-Vorlauf – gleiche Optik, aber Babylon prüft nicht mehr jedes Teilnetz zweimal pro Bild (Woche: 9 → 60 FPS im Demo-Benchmark).
- Schattenkarten der Lampen werden nach Tür-, Fenster- und Rollobewegungen verteilt neu berechnet (höchstens 4 pro Bild, Tablet 2); dunkle Lampen warten, bis sie leuchten. Größtes Einzelbild im Demo: 45 000 → 9 000 Draw-Calls (Tablet).
- Spiegel nehmen ihre Umgebung über sechs Bilder auf (eine Würfelseite pro Bild); auf Tablets ohne Kleinteile.
- Verdeckungsbäume der Marker hängen am Geometrie-Inhalt: Umschalten der Texturen baut sie nicht neu (vorher ~0,5 s).
- Demo: Skizzen-Shader der Energiekapitel werden vorab vorbereitet; der Wechsel Textur ↔ Skizze passiert hinter einem kurzen Schleier, „Jetzt“ → „Woche“ ohne erneuten Wechsel.
- Demo-Benchmark (Desktop): Score 2187 → 3514, 1 %-Lows 5,8 → 15,8 FPS, CPU je Bild 13,7 → 9,1 ms.

## 0.5.42 – Vögel mit Gestalt, nichts mehr durch Gebäude und Bänke (02.10.2026)

- Vögel: richtiger kleiner Singvogel mit Kopf, Schnabel, Augen, Schwanzfächer und zweiteiligen Flügeln, die beim Schlagen abknicken; brauner Rücken, heller Bauch.
- Vögel fliegen über oder um Gebäude herum statt hindurch (Umrisse und Dachhöhen aller Häuser); Sitzplätze in Baumkronen, die in ein Haus ragen, entfallen.
- Katze: läuft um alle Hindernisse im Hof (Lüftungsbänke als ein Block, Balken, Spielplatzbank, Mülleimer, Pfosten, Netz, Sträucher, junge Bäume); ein Wegfehler, der sie quer durch eine Bank führen konnte, ist behoben. Hals ohne harte Farbkante, heller Latz und Bauch gehen weich ins Fell über.
- Katze auf den großen Lüftungsbänken vor der Wohnung: springt irgendwo auf die Fläche, läuft darauf entlang, sitzt und liegt, springt auch zur anderen Bank hinüber.

## 0.5.41 – Katze mit Augen, mehr Vögel, Demo mit Hofbesuch und Energiefluss (02.10.2026)

- Katze: Augen mit Pupillen, Nase, Innenohren, Pfoten, Tigerstreifen; springt öfter auf Lüftungsbänke, Bänke und Spielplatzpfosten und liegt dort zum Chillen. Wege führen jetzt über Umwegpunkte um Bänke und Stämme (kein Hängenbleiben mehr); Ein- und Ausgänge liegen auf der Hofachse, weg vom Gebäude.
- Vögel: zwölf statt sieben (Tablet sechs), größer, öfter über der Wohnung, manche picken auf dem Rasen vor den Fenstern.
- Tagesdemo: neues Kapitel „Besuch im Hof“ (die Katze legt sich auf die Bank, Vögel im Gras) und „Energiefluss“ – erst „Jetzt“, dann die Woche, mit typischen Verbrauchswerten einer Wohnung und Lampengruppen, die dem Licht der Demo folgen. Der Demotag dauert dafür 175 s.

## 0.5.40 – Demo: Kochen an der Küchenzeile (02.10.2026)

- Tagesdemo: Beim Kochen steht die Kamera am Esstisch und schwenkt langsam an der beleuchteten Küchenzeile entlang (Spüle, Kochfeld, Messer); die Szene läuft dafür etwas langsamer (Tag 153 s statt 145 s).

## 0.5.39 – Tiere draußen, Energieansicht ohne leeren Skizzenmodus (02.10.2026)

- Neu (optional, Einstellungen → Qualität → „Tiere draußen“): Eine Katze besucht ab und zu den Hof – läuft, rennt, springt auf Bänke, versteckt sich hinter Bäumen und sucht bei Regen oder Schnee Schutz unter einem großen Baum. Vögel fliegen über Hof und Wohnung und landen in den Baumkronen; nachts und bei schlechtem Wetter bleiben sie sitzen. Alles im Code erzeugt (keine Assets), drei Draw-Calls, Bewegung im Shader; der Render-Loop ruht, solange nichts Sichtbares sich bewegt. `?wildlife` lässt die Katze sofort erscheinen.
- Energieansicht: Ohne Texturen ist immer die Energieansicht offen; Blitz und Schließen kehren zu den Texturen zurück. Kurze Verbindungsabbrüche zu Home Assistant schließen die Ansicht nicht mehr.

## 0.5.38 – Energiefluss: 3D-Ansicht folgt dem Zeitraum (02.10.2026)

- Bei Heute, Woche, Monat usw. zeigen auch Kugeln, Stromlinien und Beschriftungen im 3D-Modell den Verbrauch des Zeitraums (kWh und Anteil) statt der aktuellen Leistung; die Zuleitung zeigt die Summe des Zeitraums. „Jetzt“ zeigt weiterhin die Live-Leistung.

## 0.5.37 – Energiefluss: rollierende Zeiträume, Leistung sofort (02.10.2026)

- Quartal, Halbjahr und Jahr zählen jetzt die letzten 3, 6 bzw. 12 Monate bis heute statt des Kalenderzeitraums; der angebrochene erste Monat wird tageweise gezählt.
- Die aktuelle Leistung der Steckdosen erscheint nach dem Neuladen sofort: Der Leistungssensor des Geräts wird auch erkannt, bevor sein Zustand angekommen ist.

## 0.5.36 – Energiefluss: Ebenen und einzelne Lampen (02.10.2026)

- Ebenen im Energiepanel: Geräte, Rollos und Licht lassen sich ein- und ausblenden (Rollos standardmäßig aus); die Auswahl bleibt auf dem Gerät gespeichert.
- „Lampen einzeln“: Statt der Licht-Gruppen pro Raum erscheint jede Lampe mit eigenem (z. B. PowerCalc-)Sensor an ihrer Position im Modell – ohne Doppelzählung; Beschriftungen nur, solange eine Lampe an ist.
- Nach dem Neuladen zeigt die Energieansicht nicht mehr 0 W: Leistungssensoren werden erkannt, sobald Home Assistant die Zustände geliefert hat.
- Stromlinien und Verbrauchspunkte werden nach dem durchsichtigen Modell gezeichnet und bleiben voll sichtbar.

## 0.5.35 – Energiefluss: Bereiche ohne Objekte (02.10.2026)

- Verbraucher in Home-Assistant-Bereichen ohne zugeordnete Objekte landen nicht mehr neben dem Gebäude: Der Bereich wird über gleichnamige Objekte, Raumbezeichnungen oder Rollos gefunden (z. B. „Kaffeezone“ an der Kaffeemaschine, „Balkon“ am Balkon).

## 0.5.34 – Energiefluss: Quartal, Halbjahr, Jahr (02.10.2026)

- Der Verbrauch lässt sich zusätzlich nach Quartal, Halbjahr und Jahr anzeigen (Liste, Anteile und Raumbalken folgen dem Zeitraum); längere Zeiträume nutzen Monatsstatistiken.

## 0.5.33 – Energiefluss: Zeiträume, durchsichtiges Modell (02.10.2026)

- Panel mit „Jetzt | Heute | Woche | Monat“: Bei einem Zeitraum sortiert die Liste nach dessen kWh, Anteile und Raumbalken folgen dem Zeitraumverbrauch; die aktuelle Leistung steht als Hinweis daneben.
- Schreibtisch-Steckdosen erscheinen am PC ihres Bereichs.
- In der Energieansicht ist das Skizzenmodell halbtransparent, Kugeln und Stromlinien sind durch Wände sichtbar.
- Oben rechts immer dieselben vier Knöpfe: Texturen, Energiefluss, Navigationsmodus, Zentrieren. Der Blitz wechselt aus der Texturansicht direkt in die Energieansicht.

## 0.5.32 – Energiefluss: Gerätetypen, Hauptschalter, Zeitraum (02.10.2026)

- Verbraucher werden nach Gerätetyp platziert (Fernseher, PC, Waschmaschine, Trockner, Kaffeemaschine, Kühlschrank, NAS) – auch bei abweichender Schreibweise und nur innerhalb ihres Bereichs; mehrere Steckdosen an einem Gerät liegen nebeneinander.
- Die Zuleitung beginnt am Verbraucher „Main Switch“ / Hauptschalter / Zähler, sonst an der Haustür.
- Im Panel lässt sich der Verbrauch zwischen Heute, Diese Woche und Dieser Monat umschalten.

## 0.5.31 – Energiefluss im Skizzenmodus (02.10.2026)

- Neue Energieansicht im Skizzenmodus (Texturen aus, Blitz-Knopf oben rechts): Alle Verbraucher aus dem Energie-Dashboard von Home Assistant erscheinen im 3D-Plan als leuchtende Kugeln in Raumfarben, mit animierten Stromlinien von der Zuleitung (Haustür). Größe, Linienstärke und Tempo folgen der aktuellen Leistung; Beschriftungen zeigen Watt und Anteil.
- Seitenpanel „Energiefluss“: Leistung jetzt, Verbrauch heute (kWh), Anteile je Raum und eine Liste aller Verbraucher mit Watt, Anteil und Tagesverbrauch.
- Leistungssensoren, Namen und Räume werden aus Home Assistant gelesen; Rollo-Motoren erscheinen an ihrem Rollo, Steckdosen an passenden Objekten oder Modellteilen, sonst in ihrem Bereich. Positionen lassen sich über `energyPlacement` in der privaten Konfiguration korrigieren.
- Tests für Tagesdemo und Energiefluss laufen jetzt auch in der CI.

## 0.5.30 – Tagesdemo: Intro und Spiegel bei Nacht (02.10.2026)

- Vor dem Start zeigt die Tagesdemo 16 Sekunden lang eine Intro-Karte: HomeTwin3D als App (Add-on) in Home Assistant, 3D-Frontend für aktuelle Apple- und Samsung-Tablets sowie Windows-PCs, Steuerung und Status im 3D-Plan, Basis als Open Source auf GitHub. Mit Countdown, „Jetzt starten“ und Beenden. Ein Autorenname kann über die privaten Installationswerte (`installation.author`) ergänzt werden.
- Spiegel werden in der Abenddämmerung und nachts dunkler: Ihre Reflexion folgt dem Tageslicht seit der letzten Aufnahme; in der Tagesdemo nehmen sie den Raum bei jedem Kameraschnitt (hinter der Abblende) und nach Sprüngen neu auf.

## 0.5.29 – Tagesdemo: stimmige Rollo-Abfolge (02.10.2026)

- Board-Szene: „Alle Rollos im Raum schließen“ im Rollo-Popup schließt jetzt wirklich (die Demo-Rollos melden ihre unterstützten Befehle); Rollos derselben Story-Räume, die in Home Assistant einem anderen Bereich zugeordnet sind, folgen kurz danach.
- Morgens fährt das Wohnzimmer-Rollo nach der Eingangsszene nicht mehr herunter, wenn der Sonnenaufgang es bereits geöffnet hat.
- Kinoabend: Die Kamera bleibt drinnen, die Rollos bleiben vom Sonnenuntergang bis zum Morgen unten.
- Texte: Das Intro nennt aktuelle Apple- und Android-Tablets, das Bad-Kapitel das morgendliche Stoßlüften.

## 0.5.28 – Fenster, die nur gekippt werden können (02.10.2026)

- Türen und Fenster können als „nur kippbar“ markiert werden (`door.tiltOnly`, z. B. wenn Möbel davor stehen): Ein offener Kontakt zeigt sie sofort gekippt, der Status lautet „Gekippt“, ein Klick kippt statt zu öffnen.
- Tagesdemo: Beim Lüften kippt ein solches Fenster nur, die übrigen Fenstertüren öffnen weiter ganz.

## 0.5.27 – Türen per Klick öffnen, Flurschrank an der Haustür (02.10.2026)

- Türen mit Türkontakt (Haustür, Balkon- und Fenstertüren) lassen sich per Klick auf das Türblatt öffnen und wieder schließen, in der normalen Ansicht und im Laufmodus. Das ist nur Darstellung: Es wird nichts geschaltet, und sobald der Türkontakt in Home Assistant seinen Zustand ändert, gilt wieder der echte Zustand.
- Modellwerkzeuge v107–v110: Der Flurschrank neben der Haustür steht jetzt an der Ecke und ist 28 cm schmaler, die Haustür schwenkt nicht mehr in den Schrank und öffnet bis 75°.

## 0.5.26 – Tagesdemo: Das Board als Fernbedienung (01.10.2026)

- Neue Szene zur Dämmerung: Ein sichtbarer Finger tippt im 3D-Plan aufs Rollo, im Rollo-Popup auf „Alle Rollos im Raum schließen“ – die Rollos fahren gemeinsam herunter. Danach tippt er eine Lampe an, wählt im Licht-Popup Violett und zieht die Helligkeit auf 45 %. Alles läuft über die echten Popups und Service-Aufrufe.
- Neues Kapitel „Das Board als Fernbedienung“ (inkl. Hinweis, dass das Board auch auf einem aktuellen iPad als Wandpanel flüssig läuft); ein Tag dauert dafür rund 2:25 Minuten.
- Demo-Modus: Eine gewählte RGB-Farbe ersetzt das Weißlicht (wie in Home Assistant); Rollo-Befehle aus dem Popup fahren in der Tagesdemo mit Motorgeschwindigkeit.

## 0.5.25 – Tagesdemo: Esstisch, Küchenmesser und Regenblick (01.10.2026)

- Frühstück: Die Kamera sitzt jetzt wirklich am Esstisch (im Modell am Tischnamen erkannt) und schaut über den Tisch zum Fernseher.
- Einstieg: Vor dem Wechsel zur Kaffeemaschine tritt die Kamera näher Richtung Esstisch und schwenkt weiter an der Küchenzeile entlang bis zu Messerleiste und Messerblock.
- Nach der Waschmaschine fährt die Ansicht Richtung Wohnzimmer, das Symbol der Waschmaschine bleibt im Bild.
- Gewitter: Der Blick aus dem Schlafzimmerfenster beginnt weiter hinten im Raum (Möbel begrenzen den Abstand nicht mehr, nur Wände).

## 0.5.24 – LED-Ziffern und kompaktes Demo-Panel (01.10.2026)

- Info-Displays können Werte als rote Sieben-Segment-LED-Ziffern in einem dunklen Fenster zeigen (`segment: true`, z. B. für Trockner-Displays).
- Tagesdemo: Hat ein Gerät keinen Restzeit-Sensor, zählt die Demo die Laufzeit auf seinem Panel-Display herunter.
- Das Demo-Panel ist nur noch etwa halb so hoch: Uhrzeit, Wetter, Kapiteltitel und Bedienknöpfe in einer Zeile, darunter höchstens zwei Zeilen Text und die letzten zwei Ereignisse, schmalere Zeitleiste.

## 0.5.23 – Türen, Lüften und Gaming-Blick (01.10.2026)

- Türen und Schlösser: Statusänderungen von Türkontakten und Schlössern bewegen das Türblatt und wechseln das Türsymbol jetzt sofort (vorher erst beim nächsten anderen Update).
- Tagesdemo: Beim Verlassen wird die Haustür entriegelt, öffnet und schließt sichtbar (das Türblatt schwenkt weich) und wird wieder verriegelt – das Symbol wechselt mit. Auch beim Heimkommen bleibt die Tür kurz offen.
- Lüften: morgens und nach dem Kochen öffnen die Fenstertüren (abends auch die Balkontür), solange die Rollos oben sind; neues Kapitel „Lüften nach dem Kochen“.
- Einstieg: Der Blick schwenkt weiter an der Küchenzeile entlang, bevor er zur Kaffeemaschine wechselt; Kopfdrehungen laufen jetzt über den kürzesten Winkel ohne Kippen zum Boden.
- Gaming: tiefer und steiler Blick auf den PC unter dem Schreibtisch, die Einstellung hält kurz an; die RGB-Beleuchtung wechselt schneller die Farben.

## 0.5.22 – Tagesdemo: feste Kamera und eigenes Nachrichtenbild (01.10.2026)

- Während der Tagesdemo gehört die Kamera dem Drehbuch: Drehen, Zoomen und Verschieben (auch Mausblick und Tasten in der Ich-Perspektive) sind gesperrt; Startansicht und Navigationsmodus-Knopf reagieren erst nach der Demo wieder.
- Das Seitenpanel links klappt beim Start der Demo automatisch zu und kehrt danach in den vorherigen Zustand zurück.
- Liegt im gemeinsamen Speicher ein Bild unter `objects/demo-news.jpg`, zeigt der Fernseher es beim Frühstück als Nachrichtenbild; sonst bleibt die gezeichnete Nachrichtensendung.

## 0.5.21 – Tagesdemo: Nachrichten, Waschtag und Gaming-Blick (01.10.2026)

- Frühstück: Blick vom Esstisch zum Fernseher; die Nachrichten erscheinen als eigenes Bild im Abendnachrichten-Stil (Studio, Sprecher, Wetterkarte, Bauchbinde) und – wie alle Demo-Bildschirminhalte – vollflächig ohne Player-Einblendung.
- Waschtag: kurze Einstellungen in der Kammer – die laufende Waschmaschine mit Restzeit, später der Schwenk hoch zum Trockner.
- Gaming: vom Monitor zurück und von oben auf den Schreibtisch; die RGB-Beleuchtung des PCs läuft während der Demo als schneller Regenbogen.
- Weniger Ruckler: Der Einstieg in die Ich-Perspektive überspringt bei Kameraeinstellungen die Suche nach einem Startpunkt (vorher 150–350 ms).

## 0.5.20 – Schnellere Tagesdemo mit Raumfokus (01.10.2026)

- Ein Tag dauert jetzt rund zwei Minuten (statt fünf); die Tempo-Auswahl entfällt. Die Außenansicht fährt pro Kapitel zum Raum, in dem etwas passiert (Bad, Küche, Schlafzimmer, Kammer …), zoomt nah heran und dreht sich langsam weiter; Wetterkapitel zeigen das ganze Gelände.
- Neuer Einstieg in Ich-Perspektive: vom Wohnungseingang durchs Wohnzimmer zu den Fenstern – die Dämmerung wird heller, Bäume und Büsche biegen sich im Morgenwind –, dann Schwenk zur Küche und zur vorheizenden Kaffeemaschine. Die Kamera plant ihren Weg mit freier Sicht und hält eine natürliche Kopfneigung.
- Saugroboter und Solar-Hinweise entfernt; das Kapitel heißt jetzt „Waschtag“ (Waschmaschine, danach Trockner).
- Zum Schluss nur noch eine kompakte Zeile: Ø Bilder pro Sekunde (min/max), Lichtschaltungen, Rollofahrten und Updates.
- Kamerastandpunkte und Fensterblicke werden in der Vorbereitung berechnet; der Kameramittelpunkt springt nach der Ich-Perspektive nicht mehr.

## 0.5.19 – App-Hintergrund auf dem Wohnzimmer-TV (01.10.2026)

- Gibt die SHIELD kein Vorschaubild und kein Cover her (z. B. Netflix-Wiedergabe), zeigt das Fernsehermodell einen Hintergrund mit dem Schriftzug der laufenden App (Netflix, YouTube, Plex, Prime Video, Disney+, Spotify) statt der neutralen Grafik.
- Ohne Medientitel steht der App-Name als Titel; Titel, Serie/Interpret und Fortschritt werden angezeigt, sobald Home Assistant sie liefert.

## 0.5.18 – Tagesdemo mit Kameramomenten (01.10.2026)

- Ich-Perspektive in der Tagesdemo (bei aktiver Kamerafahrt): nachts ans Wohnzimmerfenster mit Blick in den nebligen Park, im Gewitter vom Schlafzimmer in den Starkregen, beim Kinoabend vom Sofa auf den Fernseher und danach hinaus, beim Gaming der leuchtende PC und der Blick aus dem Fenster. Fenster, PC und TV werden im Modell erkannt; Wände, Möbel und Vorhänge werden berücksichtigt. Das Rollo am jeweiligen Fenster fährt hoch, solange man davorsteht. Kurze Abblende bei Schnitten, Plan-Marker sind währenddessen ausgeblendet; Maus oder Tastatur übernehmen die Kamera.
- Ruhigere Abendlichter: Ambilight und Gaming-RGB arbeiten vor allem mit langsamem Dimmen und leichten Blautönen statt schneller, kräftiger Farbwechsel.
- Homeoffice-Szene entfernt; der PC erscheint abends beim Gaming. Bewegungsmelder schaltet nachts zwei Lichter sanft ein.
- Das Popup der Kaffeemaschine öffnet sich automatisch, während sie Kaffee zubereitet.
- Zum Schluss eine Tagesbilanz (Automationen, Lampenstunden, Regen, Temperatur, stärkste Böe); die Benchmark-Werte sind aufklappbar.

## 0.5.17 – Wind ohne Dauer-Rendering (01.10.2026)

- Baumkronen wiegen sich erst bei spürbarem Wind (ab 15 km/h, auf Tablets ab 25 km/h, Böen anteilig). Zuvor hielt schon leichter Wind das Board dauerhaft auf 30 Bildern pro Sekunde statt der Ruhe-Bildrate (~2 pro Sekunde) – mehr Akku- und Wärmelast auf dem Wand-iPad. In der Tagesdemo bewegen sich die Bäume weiterhin bei jedem Wind.

## 0.5.16 – Flüssige Tagesdemo und weniger Schattenarbeit (01.10.2026)

- Tagesdemo ohne Kompilier-Ruckler: Lampen bleiben während der Demo technisch aktiv (aus = Helligkeit 0), sodass Schalten und Dimmen keine neuen Shader-Varianten mehr erzeugen. Eine einmalige Vorbereitung (~7 s, mit Fortschrittsanzeige) kompiliert Shader, rendert Lampenschatten und initialisiert die Bildschirminhalte vor dem Start.
- Spiegelreflexionen werden während der Demo nicht bei jeder Tageslichtänderung neu berechnet, Lampenschatten nicht bei jeder Rollofahrt; beides wird beim Beenden einmal nachgeholt. Sonnenschatten aktualisieren sich höchstens etwa dreimal pro Sekunde.
- Auch im Normalbetrieb: Lampen sind nach Typ sortiert, sodass Flächen mit gleich vielen Spot- und Punktlampen dieselben Shader teilen (deutlich weniger Kompilierungen beim Schalten). Rüttelnde Waschmaschinen/Trockner lösen kein Neuzeichnen der Sonnenschatten in jedem Frame mehr aus.
- Rollo-Fahrten berechnen Lampenschatten erst an der Endposition neu.
- Messung (echtes Modell, ganzer Tag bei 2×): Ø 57,5 statt 43 FPS, p99 29 statt 165 ms, Shader-Kompilierungen während der Wiedergabe 69 statt 3184.

## 0.5.15 – Tagesdemo, sichtbares Wetter und weniger Hintergrundarbeit (01.10.2026)

- **Tagesdemo & Benchmark** (Einstellungen → „Tagesdemo & Benchmark“ oder `?daydemo`): ein Spätsommertag von 05:30 bis 05:30 in rund fünf Minuten. 23 Kapitel mit Lichtwecker, Kaffeemaschine, Nachrichten im TV, Abwesenheitsmodus mit Saugroboter und Solar-Waschgang, Hitzeschutz, Homeoffice-PC, Unwetterwarnung, Gewitter mit Lichtautomatik, Kochen, Kinoabend mit Ambilight, Gaming mit RGB, Gute-Nacht-Routine, Nachtlicht und Schneeschauer. Die Rollen werden automatisch den vorhandenen Geräten zugeordnet (Raumnamen, Labels, Raumzonen); fehlende Geräte werden übersprungen.
- Die Demo läuft vollständig über den Demo-Adapter: Es wird kein Home-Assistant-Gerät geschaltet, gespeicherte Demo-Zustände bleiben unverändert. TV und PC-Monitor zeigen im Browser gezeichnete Bildinhalte (keine externen Bilder).
- Overlay mit Uhr, Wetter, Kapiteltext, Automations-Protokoll, Zeitleiste zum Springen, Tempo ½×–4× und optionaler Kamerafahrt. Am Ende eine Benchmark-Auswertung (Ø FPS, 1 % Low, p95, CPU, Draw Calls, je Kapitel). URL-Parameter: `speed`, `from=HH:MM`.
- **Wetter auch im Normalbetrieb deutlich sichtbar:** dichterer, heller Schrägregen um das Gebäude mit Aufprall-Ringen am Boden, größere Schneeflocken, ziehende Wolkenschatten im Park, Wolken am Horizont, Sonnenscheibe, Blitze mit Blitzstrahl und Aufhellung bei Gewitter, Gewitter und Starkregen dunkeln die Szene stärker ab.
- **Wind:** Open-Meteo liefert jetzt auch Windgeschwindigkeit, Böen und Richtung. Baumkronen im Park wiegen sich (Shader, WebGL), Regen und Schnee wehen mit. Bei Wind rendert die Szene mit der Leerlauf-Bildrate statt der Ruhe-Bildrate.
- TV- und PC-Bildschirme pausieren ihre sekündlichen Aktualisierungen in ausgeblendeten Tabs und zeigen beim Zurückkehren sofort den aktuellen Stand.
- Die Markerliste wird nur bei Änderungen neu aufgebaut; pro Frame entstehen keine neuen Arrays mehr für sichtbare Marker.

## 0.5.14 – Weniger identische Render- und Popup-Updates (01.10.2026)

- Marker übertragen ihre Positions-, UV- und Farbpuffer nur bei geänderten Daten zur GPU. Projektion, Verdeckung und Klickprüfung laufen weiterhin pro Frame; Darstellung und Kamerabewegung bleiben erhalten.
- Geöffnete Display- und Rohr-Popups übernehmen gezielt ihre benötigten HA-Entities. Nachträglich eintreffende Sensoren und Anfangszustände nach einer Wiederverbindung werden weiterhin angezeigt.
- PC-RGB-Materialien überspringen identische Animationsschritte. Farben, Ablauf und Reaktionen auf Ein-/Ausschalten bleiben erhalten.

## 0.5.13 – Weniger Hintergrundarbeit (01.10.2026)

- Tür-, Kaffee-, Lüfter-, Echo- und PC-Anzeigen reagieren gezielt auf ihre konfigurierten Entities einschließlich verschachtelter Sensoren und automatischer Kaffee-Warnsensoren. Gebündelte Zustandsereignisse bleiben vollständig erhalten.
- Türgeometrie und Marker benötigen keine sekündliche Dauerprüfung mehr: Zustandsereignisse und ein Timer zum nächsten Kippzeitpunkt reichen. Ein geöffnetes Türpopup aktualisiert seine Dauer weiterhin jede Sekunde.
- Die HUD-Uhr aktualisiert sich zum Minutenwechsel statt jede Sekunde. Bildqualität und Render-Einstellungen bleiben erhalten.

## 0.5.12 – Kaffeemaschine: Tropfschale, Wasser, Bohnen (01.10.2026)

- Meldet die Kaffeemaschine „Tropfschale voll“, „Wassertank leer“ oder „Bohnenbehälter leer“ (Home-Connect-Sensoren), wird das Symbol im Plan orange mit Ausrufezeichen und zeigt die Meldung darunter; das Popup listet sie oben auf. Die Sensoren werden automatisch neben dem Betriebszustand gefunden, ein neuer Modellexport ist nicht nötig. Ist die Maschine offline, erscheinen keine veralteten Meldungen.

## 0.5.11 – Kiosk-Abstand (01.10.2026)

- Im Kiosk-Modus sitzen Logo, Wetter, Werkzeugleiste und Seitenpanel etwas tiefer, damit die Unschärfe der iPad-Statusleiste nicht mehr über die Bedienelemente reicht.

## 0.5.10 – Kiosk-Modus für Wand-Tablets (01.10.2026)

- Neue Einstellung unter Darstellung: „Kiosk-Modus (Wand-Tablet)“ mit Automatisch / Ein / Aus. Automatisch erkennt, ob die App als Home-Bildschirm-App (iPad/iPhone) oder als installierte bzw. Vollbild-App läuft.
- Im Kiosk-Modus rücken Logo, Wetter, Werkzeugleiste, Seitenpanel und Dialoge unter die Apple-Statusleiste und weg vom Home-Balken (sichere Bildschirmränder). Die eigene Uhr entfällt, weil die Statusleiste die Zeit zeigt; Sonne/Wetter und die Werkzeugleiste teilen sich eine Zeile, so bleibt mehr Platz für das Modell.

## 0.5.9 – Stabilere Synchronisierung und weniger CPU-Arbeit (01.10.2026)

- Übertragungen desselben Browsers laufen nacheinander; auf unterstützten sicheren Origins gilt das auch für mehrere Tabs. Änderungen während eines Uploads bleiben für die nächste Übertragung vorgemerkt.
- Gemeinsame Modelle und Objekte werden erst nach vollständigem Download und erneuter Versionsprüfung zusammen gespeichert. Abgebrochene Downloads und Speicherfehler erhalten den vorherigen lokalen Stand.
- Große Übertragungen besitzen eine Zeitbegrenzung; beim Start und beim Laden von Seiten erscheint eine Ladeanzeige.
- Geräte werden bei HA-Updates über einen Entity-Index gefunden. Nicht zugeordnete Lampen, Rollos und Mediengeräte lösen keinen zusätzlichen Renderauftrag mehr aus.
- Die Performance-Anzeige zeigt zusätzlich die CPU-Framezeit des 95. Perzentils; geplante Renderpausen werden als Frameabstand bezeichnet.
- Add-on-Image-Build, WebGL-/Apple-Einstellungen und bestehende Datenformate bleiben kompatibel.

## 0.5.8 – Schnellere Bildschirmvorschau (30.09.2026)

- Modellmonitor und Wohnzimmer-TV laden das PC-Kamerabild alle 10 statt 30 Sekunden.
- Der Screenshot-Helfer (`tools/pc-screen`) sendet standardmäßig alle 10 Sekunden; das Intervall ist im Setup und als `interval` in `config.json` einstellbar (2–300 Sekunden).

## 0.5.7 – PC-Desktop auf dem Wohnzimmer-TV (30.09.2026)

- Steht der Receiver auf dem Eingang PC, zeigt das Fernsehermodell den Desktop der PC-Bildschirmkamera als Hintergrund (mit Beschriftung und HDMI-Badge darüber) statt der bisherigen Grafik. Ohne verfügbares Kamerabild bleibt die Grafik.
- Der Windows-Screenshot-Helfer (`tools/pc-screen`) nimmt den Fernseher auf, solange Windows ihn anzeigt (Gerätekennung `tv_monitor` im Setup), und sonst wie bisher den festen Screen. Die Aufnahmequelle steht im Protokoll.

## 0.5.6 – Kamera-Empfindlichkeit (30.09.2026)

- Neue Regler unter Einstellungen → 3D-Ansicht → Kamerasteuerung → Empfindlichkeit: Drehen (seitlich ziehen), Kippen (hoch/runter ziehen), Zoomen (Mausrad und Pinch) und Verschieben, jeweils 25–300 %. Die Werte gelten pro Gerät; „Empfindlichkeit zurücksetzen“ stellt 100 % wieder her.
- Einheitliche Bezeichnung „Verschieben“ statt „Schwenken“.

## 0.5.5 – Mindesthelligkeit für den Außenbereich (30.09.2026)

- Neuer Regler unter Einstellungen → 3D-Ansicht → Qualität: „Mindesthelligkeit Außenbereich“ (Aus bis 100 %). Er hellt Park, Gelände, Nachbargebäude und Himmel in Dämmerung und Nacht auf; tagsüber bleibt alles wie gehabt. Die Wohnung selbst wird nicht aufgehellt, damit Lampen nachts weiter sichtbar wirken. Der Wert gilt pro Gerät (z. B. heller auf dem iPad).

## 0.5.4 – Neue Geräte schneller eingerichtet (30.09.2026)

- Ein neues Gerät (z. B. ein Tablet), das die gemeinsame Version des Zuhauses geladen hat, startet direkt beim Schritt „Home Assistant verbinden“ mit einem kurzen Hinweis statt bei der Begrüßung.
- Hat der Browser bereits eine gespeicherte Home-Assistant-Verbindung, entfällt der Einrichtungsassistent ganz.

## 0.5.3 – Hellere Dämmerung (30.09.2026)

- Nach Sonnenuntergang fällt das Umgebungslicht nicht mehr schlagartig auf Nachtniveau, sondern geht über die Dämmerung (bis 10° unter dem Horizont) mit bläulichem Ton allmählich zurück. Auch der Himmel bleibt länger hell.
- Bei tiefer Sonne ist die Szene etwas heller, und Bewölkung dunkelt das Umgebungslicht nur noch halb so stark ab wie das direkte Sonnenlicht.

## 0.5.2 – Lesbare Uhr im hellen Theme (30.09.2026)

- Uhr, Sonne und Wetter oben rechts (sowie der Demo-/Simulationshinweis oben links) liegen auf einer halbtransparenten Fläche in Panelfarbe und sind so in beiden Themes über jedem Teil des Modells lesbar – ohne Unschärfe-Effekt, der auf Tablets Leistung kosten würde.

## 0.5.1 – Feinschliff (30.09.2026)

- **Zuordnungs-Assistent** folgt jetzt Theme und Akzentfarbe (auch im hellen Modus lesbar), zeigt das Symbol des jeweiligen Geräts, einen Fortschrittszähler und kurze Hinweise statt langer Absätze (Details zu Türen unter „Mehr zum Verhalten“). Alle Texte sind übersetzbar; im Demo-Modus erscheint eine verständliche Meldung statt eines technischen Fehlers.
- **Geräte-Popups** (Licht, Fernbedienung, Anzeigen, Sensorkarten) haben einen einheitlichen Kopf mit Gerätesymbol, Statuszeile (z. B. „An · 80 %“) und großem Schließen-Knopf; die Entity-ID steht nur noch im Tooltip.
- **Karten:** Löschen fragt einmal nach („Löschen?“), „Abbrechen“ im Karteneditor verwirft die Vorschau, Bearbeiten-/Löschen-Knöpfe sind größer.
- **Leistung:** Zustandsänderungen von Lampen, Lüftern, Rollos, Batterie- und Wassersensoren aktualisieren nur noch die betroffenen Symbole im Plan statt das ganze Dashboard neu aufzubauen.

## 0.5.0 – Aufgeräumte Oberfläche (30.09.2026)

- **Einstellungen neu gegliedert:** vier Bereiche statt acht (Verbindung, Darstellung, 3D-Ansicht, Einrichtung) mit kurzer Beschreibung und Verbindungsstatus. Einheitliche Schalter, Segmente und Knöpfe in Tablet-Größe (mind. 40 px), Hinweise direkt an den Optionen.
- **Entfernt:** wirkungslose Standortfelder, doppelte Texturen-/Zentrieren-Schalter, Debug-Eintrag, Statuschips, Panel-Punkte, Rahmen-, Ecken- und Hintergrund-Optionen sowie die separate Statusfarbe (jetzt ein einheitlicher Look).
- **Schatten:** eine Stufe (Aus/Niedrig/Mittel/Hoch) statt zweier Pixelwerte. Kamerasteuerung als beschriftete Tabelle (Maus/Touch).
- **Seitenpanel:** „Lampen visuell zuordnen“ ist aus dem Panel in Einstellungen → Einrichtung gewandert. Editor und Einstellungen stehen fest unten; ohne Karten gibt es einen Hinweis mit „Karte hinzufügen“. Der eingeklappte Zustand bleibt nach dem Neuladen erhalten.
- **Rundgang:** fünf kurze Schritte statt zwölf, erneut startbar in den Einstellungen. „Überspringen“ öffnet nicht mehr ungefragt den Editor; der defekte Editor-Rundgang ist entfernt.
- **Begrüßung** mit dem neuen HomeTwin3D-Logo statt des alten animierten Logos. Fehler beim Backup-Import werden angezeigt.
- **Texte:** echte Umlaute statt „ae/oe/ue“, bisher fest verdrahtete deutsche Texte übersetzt, Ansichtsmodi auf Deutsch (Übersicht/Gehen/Fliegen).
- **Bedienung:** größere Werkzeugleiste oben rechts und größere Schließen-Knöpfe in den Geräte-Popups. Skript-Karten reagieren ohne 300-ms-Verzögerung, wenn kein Doppeltipp belegt ist. Die Tasten „C“ und „G“ lösen nichts mehr versehentlich aus.
- **Leistung:** Das Dashboard rendert nicht mehr bei jeder Lichtänderung komplett neu (Lampenzähler entfernt), das Debug-Panel wird nur noch bei Bedarf geladen, Karten-Layouts werden nur im Bearbeitungsmodus gespeichert, die Panelbreite wird beim Ziehen nicht mehr bei jeder Bewegung gespeichert, und Tablets verzichten auf den Unschärfe-Hintergrund hinter Dialogen.

## 0.4.7 – Kompakte Wetteranzeige (30.09.2026)

- Sonne und Wetter oben rechts deutlich schmaler: keine Beschriftungen mehr, der Zustand steckt im Symbol, Bewölkung und Niederschlag mit kleinen Symbolen (z. B. „29° ☁ 78%“). Der volle Text bleibt als Tooltip erhalten.

## 0.4.6 – Wetter neben der Uhr (30.09.2026)

- Sonne und Wetter stehen oben rechts in einer Reihe neben Uhrzeit und Datum statt darunter. Die Ansichtsumschaltung rückt entsprechend nach oben.

## 0.4.5 – Neues Logo im Dashboard (30.09.2026)

- Oben links im Dashboard steht jetzt nur noch das neue HomeTwin3D-Logo statt „///3DASH · Live“. Demo- und Simulationsmodus bleiben als Hinweis neben dem Logo sichtbar.

## 0.4.4 – Neues App-Icon (30.09.2026)

- Eigenes HomeTwin3D-Icon statt des alten 3Dash-Logos: isometrisches Haus mit leuchtenden Kanten, beleuchtetem Fenster und Bodenraster (der digitale Zwilling). Für Browser-Tab, iPad-Home-Bildschirm, PWA (inkl. maskable) und die Add-on-Seite in Home Assistant.
- Quelle `branding/*.svg` aus `tools/app-icon.py`, alle Größen per `node tools/render-icons.mjs`.

## 0.4.3 – Wartung (30.09.2026)

- Inhaltlich wie 0.4.2. Die neue Version lässt Home Assistant das vorgebaute Image herunterladen, falls eine Installation nach einem lokalen „Neu bauen“ ohne Image dasteht.

## 0.4.2 – Gemeinsame Startansicht und Texturen (30.09.2026)

- Die Startansicht (Zentrieren-Knopf) gilt für die ganze Installation: „Startansicht ändern“ speichert sie zusätzlich in der gemeinsamen Version; eine eigene Startansicht eines Browsers hat Vorrang.
- Texturierte Darstellung ist Standard; bestehende Browser wechseln einmalig dorthin, danach bleibt die Wahl frei.
- Render-QA-Helfer im Browser (`?qa`): Pixelvergleich der zusammengefassten Meshes und Leerlauf-Prüfung.

## 0.4.1 – Vorgebaute Add-on-Images (30.09.2026)

- Das Add-on wird nicht mehr auf dem Home-Assistant-Gerät gebaut: GitHub baut bei jeder Versionserhöhung Images für amd64 und aarch64 (ghcr.io), Home Assistant lädt sie nur noch herunter (Sekunden statt 20–30 Minuten auf einem Raspberry Pi). Die Web-App wird dabei einmal nativ gebaut und ist für alle Architekturen gleich.
- nginx-Konfiguration: Regex der gemeinsamen Version korrekt gequotet (nginx startete sonst nicht).
- „Web-UI öffnen“ in Home Assistant; armv7 entfernt (von HA abgekündigt); Build-Parameter im Dockerfile statt build.yaml.
- `npm run addon:sync` überträgt die gemeinsame Version per Samba in das Add-on.

## 0.4.0 – Tablet-Performance und Add-on-Betrieb (30.09.2026)

- Tablets (auch iPads mit Tastatur/Trackpad) erhalten eine leichtere Render-Stufe: keine Cluster-Beleuchtung, zwei Lampen pro Fläche, begrenzte Pixeldichte und Texturen, einfachere Sonnenschatten und Glow. iPad Safari: von ~5 auf ~45–50 FPS.
- Weniger Draw Calls: Lampenauswahl pro Batch, Zusammenfassen über Metallic/Roughness per Vertex (pixelgleich), Touch-Zonen als ein Mesh (897 → 537 auf dem Tablet).
- Karten-Icons werden per WebGL im selben Frame wie das Modell gezeichnet; Long-Press führt die Hauptaktion aus (Licht, Rollo, TV, PC, Lüfter, Echo, Kaffee); auf Tablets größere Icons.
- Leerlauf: Die Render-Schleife schläft, solange sich nichts ändert; Diagnose im `?perf`-Overlay (Startphasen, Weckgründe).
- Add-on: HA-WebSocket über `/ha-ws` für HTTPS hinter einem Reverse Proxy, gemeinsame Version im Add-on-Konfigurationsordner (Samba `addon_configs`, Backups), Installationswerte (Entity-Zuordnung, Standort) kommen mit der gemeinsamen Version statt aus dem Build; `npm run addon:export` bereitet den Umzug vor. Kein Service Worker mehr.
- WebGPU mit Snapshot-Rendering bleibt optional (`?engine=webgpu&snapshot=1`).

## 0.2.1 – Datenschutz (28.09.2026)

- Öffentliche Beispiele, Dateinamen und Dokumentation von persönlichen Rechner-/Gerätenamen, LAN-Adressen, Wohnadresse und Standortkoordinaten bereinigt.
- Zentrale private Defaults in eine ignorierte lokale Installationseinstellung ausgelagert; öffentliche Builds verwenden neutrale Werte. Echte HA-Entities und Browserzuordnungen bleiben unverändert.
- PC-Screenshot mit persönlicher UI-Beschriftung entfernt; zwei neutrale QA-Beispielbilder bleiben erhalten.
- Veröffentlichungsregeln in AGENTS.md und Datenschutz-Dokumentation ergänzt; lokale Pre-Push-Prüfung und CI-Prüfung eingeführt.
- Beide öffentlichen Git-Historien einschließlich der Restore-Tags bereinigt und mit abgesicherten Force-Pushes ersetzt. Alte CI-Ausgaben lokal gesichert und entfernt. Externe Kopien und GitHub-Caches können weiterhin alte Daten enthalten.

Validierung: 114 JS-/TS-Tests, 5 Python-Tests, Typprüfung und beide öffentlichen Builds erfolgreich. Lokale Installationswerte bleiben im Entwicklungsmodus verfügbar und sind aus den öffentlichen Builds ausgeschlossen.


## 0.2.0 – 28.09.2026

- Lüfter-/Dyson-Steuerung, Balkon-Rauchstatus, Echo-Geräte und Kaffeeprogramme ergänzt.
- IT-Gruppen mit eigenem Zuordnungseditor, Status/Messwerten, bestätigten Systemaktionen und zustandsabhängigen PC-Materialien integriert.
- Optionale HA-Kamera auf Modellmonitoren, Kamera-Proxy und separaten Windows-/MQTT-Screenshot-Helfer hinzugefügt.
- TV Dial als Event-Anforderung an die bestehende HA-Schaltlogik ergänzt.
- Räumliche Wasserleck- und gerätebezogene Batteriewarnungen hinzugefügt.
- Marker-Verdeckung budgetiert, Marker-Vektoren wiederverwendet, unnötige Schattenkarten- und IT-Materialupdates reduziert; Sonnenschatten nachts deaktiviert.
- Blender-/Importwerkzeuge für Modellstände v94–v100 aufgenommen; lokale Modelle bleiben außerhalb des Repositories.
- Dokumentation um Gerätebedienung, Integrationsgrenzen und zwei QA-Beispielbilder erweitert.
- Neue Testgruppen in npm/CI aufgenommen; Python-Helfertests laufen zusätzlich auf einem Windows-Runner.

Validierung: 112 JS-/TS-Tests, 5 Python-Tests und TypeScript-Prüfung erfolgreich. Normaler Build und Add-on-Build erfolgreich. Verbleibende Hinweise: große Vite-Chunks und veraltete Browserslist-Daten. Keine echte Gerätesteuerung, Desktop-Aufnahme oder Add-on-Bereitstellung in diesem Synchronisierungslauf.

## 0.1.0 – 27.09.2026

Erster eigenständiger HomeTwin3D-Entwicklungsstand, basierend auf dem bisher unter `Raza55/3Dash_webapp`, Branch `featureaddon`, entwickelten Stand `afacdcc` (nach Datenschutzbereinigung).

- Vollständige erreichbare Git-Historie und unveränderte Apache-2.0-Lizenz erhalten.
- Eigene README, Herkunftsdokumentation und NOTICE ergänzt.
- Eigenes Repository, Hauptbranch `main` und Paket-/Add-on-Version `0.1.0` eingerichtet.
- Add-on baut jetzt aus `Raza55/HomeTwin3D`, Branch `main`; eigenständiger Slug `hometwin3d`.
- Seitentitel, Begrüßung, Projektlink, PWA-Identität und Hosting-Pfad auf HomeTwin3D umgestellt.
- PWA-Manifestpfade relativ gestaltet, damit sie sowohl unter `/HomeTwin3D/` als auch im Add-on funktionieren.
- CI für Typprüfung, fünf Testgruppen und beide Frontend-Builds ergänzt; Pages-Veröffentlichung bleibt manuell.
- Bestehende Speicher- und Blender-Manifestkennungen für Kompatibilität beibehalten.

Funktionen und bisherige Messergebnisse: [PROJECT_STATUS.md](PROJECT_STATUS.md). Frühere Änderungen stehen in der Git-Historie und in [FORK_CHANGES.md](FORK_CHANGES.md).

Validierung der Umstellung: TypeScript-Prüfung, alle 82 Tests und beide Frontend-Builds erfolgreich. Nach der letzten Proxy-/Linkkorrektur wurden Typprüfung, Medientests und beide Builds erneut erfolgreich ausgeführt. Dokumentationslinks, PWA-Pfade für Unterpfad und Root sowie die gebaute Seitenidentität wurden zusätzlich geprüft. Vite weist weiterhin auf große Chunks und Browserslist auf ältere Browserdaten hin. Ein Docker-/Supervisor-Deployment ist nicht Bestandteil der Repository-Erstellung.
