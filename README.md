# Stabsportal – Verwaltungsstab Landkreis Altenkirchen (Version 2)

Arbeitsprogramm für den Verwaltungsstab (§§ 38, 39 LBKG RLP). Im Mittelpunkt steht die Erledigung der eigenen Aufgaben: **Was muss ich tun. Was habe ich getan. Was kommt auf mich zu. Wie ist der Stand.**

Das Programm ist eine statische Webanwendung ohne Build-Schritt. Es läuft auf GitHub Pages, auf jedem Webserver oder mit dem mitgelieferten Stabsserver im Kreisnetz.

Empfehlungen des Programms sind Vorschläge an den Stab. Keine einsatztaktischen Anweisungen, keine medizinischen Einzelfallentscheidungen. Bei akuter Gefahr: **112 / 110**.

## Grundsätze der Version 2

- **Jeder sieht alles, jeder schreibt nur für die eigene Einheit.** Beim ersten Start wählt der Arbeitsplatz Name und Stabseinheit (oben rechts, jederzeit änderbar). Aufgaben anlegen, bearbeiten und abschließen kann man nur für die eigene Einheit. Braucht man etwas von einer anderen Einheit, sendet man eine **Anfrage**; die andere Einheit nimmt an (daraus wird ihre Aufgabe) oder lehnt mit Begründung ab.
- **Jede Aufgabe hat einen Ablauf.** Aus der Art der Aufgabe (15 Abläufe, zum Beispiel Verpflegung, Gerät, Hindernis beseitigen, Unterkunft, Transport, Notstrom, Warnung, Räumung) entstehen Schritte wie „bestellt“, „unterwegs“, „geliefert“. Der Stand steht auf der Aufgabenkarte, jede Änderung mit Zeit und Name in der Chronik.
- **Kosten rechnen sich von selbst.** Aus Mengen (Personen, Stunden, Maschinen) und Kostensätzen entsteht je Aufgabe eine Schätzung, je Einheit und für die Lage eine Summe. Die Sätze sind Planungsannahmen und lassen sich anpassen (Anforderungen, Kosten).
- **Abschließen mit Rückfrage.** „Aufgabe abschließen“ fragt nach Ergebnis und tatsächlichen Kosten und lässt sich abbrechen. Abgeschlossene Aufgaben stehen im Lagewissen und im Lagebericht.
- **Auswirkungen auf andere Einheiten.** Das Programm prüft laufend, ob Sperrungen, Gefahrenbereiche oder Ausfälle auf der Lagekarte Aufgaben anderer Einheiten treffen. Beispiel: Verpflegung ist bestellt, auf dem Zufahrtsweg liegen Bäume. Die Versorgung erhält einen roten Hinweis mit Umweg oder „nicht erreichbar“ und kann mit einem Klick die Räumung bei der zuständigen Einheit anfragen. Ist geräumt, wird die Sperrung **aufgehoben** (nicht gelöscht) und die Versorgung erhält „Weg wieder frei“.
- **Zeichnungen auf der Karte werden beschrieben.** Nach jedem Punkt, Kreis, Kasten, jeder Strecke, Fläche oder Ellipse öffnet sich ein Notizfenster. Die Einträge fließen ins Lagewissen, in den Lagebericht und in die Prüfung der Auswirkungen.
- **Übung und Ernstfall sind getrennt.** In der Betriebsart Übung steht ÜBUNG über allem, alle Mess- und Warnwerte sind fiktiv und so gekennzeichnet, und das Programm ruft keine Livedienste ab. Livedaten gibt es nur in Vorsorge, Voralarm, Einsatz und Nachsorge.

## Menü

| Gruppe | Seite | Zweck |
|---|---|---|
| Meine Arbeit | **Mein Arbeitsplatz** | Kacheln: Was muss ich tun, Hinweise und Auswirkungen, Was kommt auf mich zu (Vorschau), Anfragen, Was habe ich getan, Stand meiner Einheit (mit Kosten), Lage aktuell, Andere Einheiten. Kacheln lassen sich verschieben, ein- und ausblenden, auf- und zuklappen; die Anordnung merkt sich der Arbeitsplatz. |
| | **Aufgabentafel** | Wahlweise alle Einheiten mit ihren Aufgaben oder nur die eigene Einheit, als Tafel oder Tabelle. Tabellen lassen sich in beide Richtungen verschieben. |
| | **Karte** | Lagekarte über den ganzen Bildschirm: zeichnen und beschreiben, Aufgabenorte, Einrichtungen, Brücken mit Befahrbarkeit, Hochwasser- und Starkregenflächen, Wassertiefe per Klick. |
| Lage | **Lagebild, Meldungen** | Meldung erfassen und auswerten (Erstbewertung, Betroffene, Vorschläge). Vorschläge für die eigene Einheit werden Aufgaben, die übrigen gehen als Anfrage an die zuständige Einheit. Lagestufe, Prognose. |
| | **Lagewissen** | Alles, was der Stab zu dieser Lage weiß, durchsuchbar: Meldungen, Aufgaben mit Ergebnis, Karteneinträge, Entscheidungen, Messwerte. |
| | **Wetter und Pegel** | Im Ernstfall amtliche Livedaten per Knopf oder im Takt, in der Übung fiktive Werte. |
| | **Lagebericht** | Lagebericht mit Fortschreibung, abgeschlossenen Aufgaben mit Ergebnis, Stand je Aufgabe und Kosten je Einheit. |
| | **Stabstagebuch** | Lückenloses Tagebuch, wird automatisch geführt; eigene Einträge, Export. |
| Stab | **Warnung und Presse** | Textentwürfe mit Freigabe. |
| | **Anforderungen, Kosten** | Kräfte und Gerät anfordern, Angebote, Auftrag, Kostenrechner, Kostensätze. |
| | **Stabsbetrieb** | Überblick der Leitung, Besetzung und Schichtübergabe, Unterkünfte, Telefonbuch. |
| Vorbereitung | **Übungen** | 20 Übungsszenarien, siehe unten. |
| | **Was-wäre-wenn** | Hochwasser, Sperrungen und Ausfälle durchrechnen, Resilienz-Kennzahlen. |
| | **Datenbasis**, **Abfragen** | Stand, Lücken, gezielte Abfragen. |
| Programm | **Einstellungen**, **Hilfe** | Arbeitsplatz, Sicherung, Lagen verwalten, Stabsserver, KI; Schritt-für-Schritt-Hilfe (28 Themen). |

**Fenster:** Aufgaben, Karteikarten, der Assistent und jede Seite lassen sich als Fenster öffnen, verschieben, in der Größe ändern, verkleinern und schließen (✕). Menügruppen und Abschnitte lassen sich auf- und zuklappen. Die Schrift wird mit Strg und + größer, mit Strg und − kleiner.

**Assistent** (Knopf oben rechts): beantwortet Fragen zur Bedienung, zu den Aufgaben und zum Lagewissen der laufenden Lage und zur Datenbasis (Einrichtungen, Orte, Betreiber, Störungsnummern, Brücken), nennt Lücken mit Beschaffungsweg und gibt Hinweise zur nächsten sinnvollen Handlung. Das geht ohne KI. Ist ein KI-Zugang eingerichtet, vertieft Claude die Antwort mit Werkzeugen auf denselben Daten und, außerhalb der Übung, mit amtlichen Livedaten und Internetsuche.

## Übungen

- 20 Szenarien: Hochwasser an der Sieg, Starkregen mit Sturzflut, Orkan mit Baumwurf, Hangrutsch an einer Hauptstraße, großflächiger Stromausfall, verunreinigtes Trinkwasser, Hitzewelle, Eisregen und starker Schneefall, Wald- und Vegetationsbrand, Gefahrstoffaustritt, radiologische Lage, spürbares Erdbeben, Tierseuche, Ausfall von Telefon, Mobilfunk und Notruf, Cyberangriff auf die Kreisverwaltung, Ausfall eines Krankenhauses, Brand in einer Pflegeeinrichtung, Kampfmittelfund mit Räumung, Zug- oder Busunglück mit vielen Verletzten, kurzfristige Aufnahme vieler Menschen.
- Jeder Lauf entwickelt sich anders: Ort, Verlauf (günstig, wahrscheinlich, ungünstig), Zeitpunkte und Zusatzereignisse werden aus einer **Laufnummer** bestimmt. Mit derselben Laufnummer lässt sich ein Lauf genau wiederholen.
- Orte, Einrichtungen und Straßen stammen aus der Datenbasis, damit die Übung zum Kreis passt. Ereignisse, Zahlen und Messwerte sind erfunden und als fiktiv gekennzeichnet. Rollen heißen nach Funktion („Wehrleitung“, „Heimleitung“), nicht nach Personen.
- Nicht besetzte Einheiten können simuliert werden; sie arbeiten ihre Aufgaben ab, stellen Anfragen und reagieren auf Sperrungen.
- Tempo Echtzeit, 2-, 5- oder 10-fach, Pause, „Nächste Einlage jetzt“. „Übung beenden und auswerten“ zeigt die Auswertung (gespielte Einlagen, eigene Aufgaben, Fristen, offene Anfragen).
- Die Übung steuert der Arbeitsplatz, der sie gestartet hat.

## Daten und Datenschutz

- **Die Datenbasis wird mit der Seite veröffentlicht** (Entscheidung 18.12.2026), in der öffentlichen Fassung `daten/datenbasis.json`: Mobilfunknummern sind entfernt, ungeprüfte Einträge bleiben enthalten und sind am Feld „Prüfstatus“ erkennbar. Jeder Arbeitsplatz lädt sie beim Öffnen und holt sich neuere Fassungen selbst (`daten/stand.json`).
- **Lagedaten** (Lagen, Meldungen, Aufgaben, Anfragen, Karteneinträge, Tagebuch) liegen nur im Browser des Arbeitsplatzes und, mit Stabsserver, in dessen Datenbank im Kreisnetz. Sie gehen nie an GitHub.
- Die Zuordnung zur Einheit ist eine Einstellung des Arbeitsplatzes, keine Anmeldung mit Kennwort. Sie verhindert Versehen und Durcheinander, ersetzt aber keine Zugriffskontrolle. Wer Zugriffsschutz braucht, betreibt das Programm mit Stabsserver und Kennwort im Kreisnetz.

## Betrieb auf GitHub Pages

1. Upload-Paket (`Stabsportal_GitHub_Upload.zip`) entpacken. Im Repository „Add file › Upload files“ wählen, den gesamten entpackten Inhalt (alle Dateien und Ordner) hineinziehen, dann „Commit changes“.
2. Einstellung einmalig: Settings › Pages › Source „Deploy from a branch“, Zweig `main`, Ordner `/ (root)`.
3. Nach ein bis zwei Minuten ist die neue Fassung unter der Seitenadresse erreichbar. Die Arbeitsplätze laden sie beim nächsten Öffnen; im Zweifel einmal Strg + F5.

Auf GitHub Pages arbeitet jeder Browser für sich (Einzelplatz). Austausch über Einstellungen › Lagestand sichern / einlesen. Pegelvorhersage RLP, Pegel NRW und Warnungen des BBK lassen sich aus dem Browser nicht direkt abrufen; dafür braucht es den Stabsserver. DWD-Warnungen, Karten, Wassertiefen, Strahlung und Erdbeben gehen direkt.

Dateien aus Version 1, die nicht mehr gebraucht werden (`js/chat.js`, `js/view_einheit.js`, `js/demo.js`), dürfen im Repository liegen bleiben; sie werden nicht mehr geladen.

## Betrieb mit Stabsserver (für den Stabsraum)

```
python3 werkzeuge/stabsserver.py --port 8080 --datenbasis /pfad/zur/Datenbasis
```

- Gemeinsamer Lagestand aller Arbeitsplätze (SQLite `lagedaten.sqlite`, Abgleich alle 3 Sekunden). Erst damit sehen alle Einheiten die Aufgaben, Anfragen und Karteneinträge der anderen.
- Liefert die Datenbasis an alle Arbeitsplätze (mit `--datenbasis` die interne Fassung, sonst die mit der Seite gepackte öffentliche Fassung) und holt die Quellen, die der Browser nicht direkt abrufen darf, über eine feste Liste erlaubter Server.
- Legen zwei Plätze im selben Augenblick eine Aufgabe oder Anfrage an, bekommt die spätere nach wenigen Sekunden die nächste freie Nummer (Vermerk in der Chronik). Nummern im Stabstagebuch vergibt jeder Platz selbst; bei gleichzeitigen Einträgen kann dort eine Nummer doppelt vorkommen, maßgeblich ist die Zeit.
- Die Lage wählt jeder Platz oben links selbst; eine neu angelegte Lage erscheint an den anderen Plätzen nach wenigen Sekunden in der Auswahl.
- KI-Zugang zentral: `ANTHROPIC_API_KEY` als Umgebungsvariable setzen; der Schlüssel bleibt auf dem Server.
- Optional Kennwort: `STABSPORTAL_KENNWORT=...`.
- Nur Python 3 Standardbibliothek nötig.

## KI

Standardmodell Claude Fable 5.2, wählbar Opus 5.5 und Sonnet 5.5 (Einstellungen). Die KI arbeitet mit Werkzeugen auf der Datenbasis, dem Lagewissen und den Aufgaben und optional mit Websuche. Inhalte gehen dabei an Anthropic. In der Betriebsart Übung ist die Websuche der KI abgeschaltet, und statt Livedaten erhält sie die fiktiven Übungswerte. Ohne KI funktionieren Auswertung nach Regelwerk, Aufgaben, Abläufe, Kosten, Auswirkungen, Lagebericht und Assistent vollständig.

## Aufbau des Programms (für die Pflege)

- Rechenkern und Daten (aus Version 1 übernommen): `store.js` (IndexedDB, Abgleich), `datenbasis.js`, `analyse.js` (Regelwerk, Stabseinheiten), `netz.js` (Straßennetz, Umwege), `live.js`, `prognose.js`, `lagestufe.js`, `lagekarte.js`, `kaskaden.js`, `kosten.js`.
- Neu in Version 2: `app.js` und `css/shell.css` (Grundgerüst, Menü, Kopf), `fenster.js` (verschiebbare Fenster), `arbeitsplatz.js` (Kacheln), `aufgabe.js` (Regeln: wer darf was, Anfragen, Abschluss), `vorlagen.js` (Abläufe, Mengen, Kosten), `aufgabe_fenster.js`, `view_aufgaben.js` (Tafel, Tabelle), `auswirkungen.js` (Wechselwirkungen zwischen Einheiten), `lagewissen.js`, `empfehlung.js` (Vorschau und Hinweise), `assistent.js`, `hilfe.js`, `uebung.js` und `uebung_szenarien.js`.
- Datensätze tragen `typ` und `lageId`. Wichtige Typen: `aufgabe` (mit `einheit`, `schritte`, `chronik`, `kosten`, `ort`), `anfrage`, `karteneintrag` (mit `aufgehoben`), `meldung`, `bericht`, `lagedaten`.

## Werkzeuge

- `werkzeuge/datenbasis_packen.py <Datenbasis-Ordner> <ziel.json> [--oeffentlich]`: packt die Datenbasis in eine Datei; mit `--oeffentlich` ohne Mobilnummern für die Seite.
- `werkzeuge/szenarien_vorberechnen.py <Datenbasis-Ordner>`: Straßengraph mit Hochwasser-Kennzeichen und Einwohnerschätzung je Gemeinde (braucht `shapely`).
- `werkzeuge/bruecken_packen.py`, `werkzeuge/strassen_packen.py`: Brücken und Straßen für die Karte.
- `werkzeuge/wassertiefen_abfragen.py`, `werkzeuge/gebaeude_hochwasser.py`: Wassertiefen an Einrichtungen, Gebäude in Hochwasserflächen.
- `werkzeuge/koordinaten_ergaenzen.py`, `werkzeuge/einrichtungen_ergaenzen.py`, `werkzeuge/anschrift_aus_overture.py`: Anschriften und Koordinaten ergänzen.
- `werkzeuge/live_abruf.py <zielordner>`: schreibt `aktuell.json` mit Pegeln RLP/NRW und BBK-Warnungen.

## Datenquellen

Pegel: LfU RLP, Hochwasserportal NRW. Warnungen: DWD, BBK. Vorhersage: DWD MOSMIX über Bright Sky (nicht amtlicher Vermittler, gekennzeichnet). Karten: basemap.de (BKG), LfU RLP Geodienste (Hochwasser- und Sturzflutgefahrenkarten), LVermGeo, DWD GeoServer. Gebäude und Anschriften: Hausumringe und Hauskoordinaten RLP, © GeoBasis-DE / LVermGeo RLP, Datenlizenz Deutschland – Namensnennung 2.0. Straßen und Brücken: ATKIS Basis-DLM. Schulen: Schulverzeichnis des Kreises (Abruf 18.12.2026). HydroZwilling RLP ist nur verlinkt, weil die Nutzungsbedingungen Skripte und eigene Programme verbieten. Schwellen (Meldehöhe Betzdorf 200/270 cm, HQ-Werte) aus der Rollenbeschreibung.

Funktionsabgleich mit anderer Stabssoftware und rechtlicher Rahmen (nur Funktionsideen, keine Übernahme von Code, Texten, Bildern oder Marken): `docs/Abgleich_Fremdsysteme.md`.

## Rechenannahmen

- Eine Straße gilt als unpassierbar, wenn mindestens 25 m ihrer Achse in der Überflutungsfläche liegen oder wenn auf der Lagekarte eine gültige Sperrung auf ihr liegt.
- Fahrzeiten mit Regelgeschwindigkeit nach Widmung (Autobahn 100, Bundesstraße 70, Landesstraße 60, Kreisstraße 50, Gemeindestraße 30, sonst 20 km/h), ohne Sonderrechte.
- Ein Ort, den das Programm nur aus dem Text einer Aufgabe erkennt, wird als Ortsmitte der Gemeinde geführt und als „aus dem Text erkannt“ gekennzeichnet. Genauer wird es, wenn der Ort in der Aufgabe gewählt wird.
- Das vorgeschlagene Schutzziel einer Aufgabe stammt aus Stichworten im Text und ist ein Vorschlag; maßgeblich ist die Wahl des Bearbeiters.
- Kosten sind Schätzungen aus Planungsannahmen (Tarif- und Mietsätze, Zuschläge, Verpflegung je Person und Tag). Verbindlich sind Angebot und Rechnung.
- Einwohner und Gebäude in Gefahrenflächen sind Obergrenzen nach den Gefahrenkarten, keine Vorhersage für ein laufendes Ereignis.
- Alle Ergebnisse sind Planungsnäherungen, keine Lagemeldungen.

## Geprüft und nicht geprüft (Stand 18.12.2026)

Geprüft im Browser (Chrome, 1920, 1366 und 1024 Pixel Breite) mit automatischen Durchläufen: Aufgabe anlegen, Schritte, Kosten, Abschluss mit Rückfrage, Anfrage an andere Einheit, Schreibschutz fremder Aufgaben, versperrte Zufahrt mit Räumung und Aufhebung der Sperrung, Lagewissen, Lagebericht, Assistent ohne KI, zwei Übungsszenarien mit Auswertung, alle 17 Seiten ohne Fehlanzeigen, Altbestand aus Version 1, Mehrplatzbetrieb mit Stabsserver an zwei Plätzen (Aufgaben, Anfragen und Karteneinträge des anderen Platzes, gleichzeitiges Anlegen).

Nicht geprüft: KI-Vertiefung (kein Schlüssel in der Testumgebung), Mehrplatzbetrieb mit mehr als zwei Plätzen und im echten Kreisnetz, Übung im Mehrplatzbetrieb, Verhalten ohne Netz, andere Browser als Chrome.
