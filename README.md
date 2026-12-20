# Stabsportal – Verwaltungsstab Landkreis Altenkirchen (Version 2.2)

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
- **Jeder Kasten sieht gleich aus und gehört dem Nutzer.** Auf allen Seiten hat jeder Kasten denselben Kopf mit Überschrift, darunter klar abgesetzt den Inhalt. Jeder Kasten lässt sich am Kopf verschieben, zuklappen (▾), schließen (✕), als Fenster lösen (⧉) und als PDF ausgeben. **Größe:** am rechten Rand breiter oder schmaler ziehen, am unteren Rand höher oder niedriger, an der Ecke unten rechts beides zugleich. Der Knopf ↔ im Kopf bietet feste Breiten, „alles zeigen“ (der Kasten wird so hoch wie sein Inhalt) und „Ganzer Bildschirm“. Ein Doppelklick auf den unteren Rand zeigt ebenfalls den ganzen Inhalt. Tabellen haben unten eine eigene Ziehleiste, die Spalten der Aufgabentafel und die Leiste neben der Karte lassen sich am Rand breiter ziehen. Der Text fließt mit der Breite um, wie in einer Tabellenzelle mit Zeilenumbruch. „⚙ Ansicht“ oben rechts holt geschlossene Kästen zurück. Die Anordnung merkt sich das Programm je Einheit und Seite.
- **Jede Einheit hat ihre Grundansicht.** Der Arbeitsplatz der Leitung beginnt mit dem Gesamtüberblick aller Einheiten, Entscheidungen und Freigaben und der Stabsbesetzung. Die anderen Einheiten sehen zuerst ihre Aufgaben und Hinweise und dazu ihre Fachkästen (zum Beispiel schutzbedürftige Einrichtungen im Gebiet, Versorger mit Störungsnummern, Sperrungen und Brücken, Texte und Freigaben).
- **PDF zu allem.** Einrichtung (Karteikarte), Aufgabe mit Ablaufplan und Chronik, Einheit mit allen Aufgaben, Aufgabenliste, jeder Kasten, jedes Fenster, jede Seite, Antworten des Assistenten, Einsatzpläne, Mitgliederliste, Schichtplan und Personenblatt. Jedes PDF trägt das Kreiswappen, Datum und Uhrzeit der Erstellung, Seitenzahlen und in der Übung den Vermerk ÜBUNG.
- **Datenblatt zu jedem Eintrag.** Überall, wo das Programm eine Einrichtung, einen Betrieb, eine Gemeinde, eine Aufgabe, eine Einheit, einen Einsatzplan oder ein Mitglied des Stabes nennt, ist der Name eine Verknüpfung. Ein Klick öffnet das Datenblatt im Format DIN A4 mit Kreiswappen, Titel und Erstellungsdatum in der Kopfzeile: Stammdaten und Erreichbarkeit (Telefon und E-Mail anklickbar), Lage und Gefährdung, Quelle und Prüfstatus. Das Blatt lässt sich als PDF speichern, als eigenständige HTML-Datei speichern, drucken und in einem eigenen Browserfenster öffnen (Adresse `#blatt/…`, zum Weitergeben innerhalb des Stabes). Namen im Blatt führen zum nächsten Blatt, „Zurück“ zum vorigen. Das Ortsblatt einer Gemeinde listet alle erfassten Einrichtungen, Betriebe und Anlagen des Ortes.
- **Ablaufplan als Baum.** Der Ablauf einer Aufgabe ist wie ein Verzeichnis gegliedert: Phase, Schritt, Unterpunkte zum Abhaken. Jede Ebene lässt sich auf- und zuklappen.
- **Übung und Ernstfall sind getrennt.** In der Betriebsart Übung steht ÜBUNG über allem, alle Mess- und Warnwerte sind fiktiv und so gekennzeichnet, und das Programm ruft keine Livedienste ab. Livedaten gibt es nur in Vorsorge, Voralarm, Einsatz und Nachsorge.

## Menü

| Gruppe | Seite | Zweck |
|---|---|---|
| Meine Arbeit | **Mein Arbeitsplatz** | Grundansicht der eigenen Einheit. Allgemeine Kästen: Was muss ich tun, Hinweise und Auswirkungen, Was kommt auf mich zu (Vorschau), Anfragen, Was habe ich getan, Stand meiner Einheit (mit Kosten), Lage aktuell, Andere Einheiten. Dazu 18 Fachkästen, je Einheit vorbelegt, alle zuschaltbar. |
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
| | **Stabspersonal** | Mitgliederdatenbank des Verwaltungsstabes, Schichtplan der Lage mit Vorschlag und Prüfung, Einsätze je Person, siehe unten. |
| Vorbereitung | **Einsatzpläne** | 92 Musterszenarien je Ort mit Aufgaben, Versorgungspunkten, Kräften, Bedarf, Kontakten und PDF, siehe unten. |
| | **Übungen** | 20 Übungsszenarien, siehe unten. |
| | **Was-wäre-wenn** | Hochwasser, Sperrungen und Ausfälle durchrechnen, Resilienz-Kennzahlen. |
| | **Datenbasis**, **Abfragen** | Stand, Lücken, gezielte Abfragen. |
| System | **Einstellungen**, **Hilfe** | Arbeitsplatz, Sicherung, Lagen verwalten, Stabsserver, KI; Schritt-für-Schritt-Hilfe (37 Themen). |

**Fenster:** Aufgaben, Karteikarten, der Assistent und jede Seite lassen sich als Fenster öffnen, verschieben, an allen vier Rändern und Ecken in der Größe ändern, verkleinern und schließen (✕). Menügruppen und Abschnitte lassen sich auf- und zuklappen. Die Schrift wird mit Strg und + größer, mit Strg und − kleiner.

**Assistent** (Knopf oben rechts): beantwortet Fragen aus allen Daten des Programms, ohne KI nach festen Regeln:

- eigene Aufgaben, Hinweise, Vorschau, Stand und Kosten der Lage, überfällige Aufgaben, offene Schritte einer Aufgabe („Was fehlt noch bei Aufgabe #3?“),
- Datenbasis: Einrichtungen und Betriebe nach Art, Ort, Verbandsgemeinde und Umkreis („Wer hat Bagger in Daaden und 10 km Umkreis?“), Ortsprofile, Amtsträger, Störungsnummern, Betriebe mit Gerät und Material rund um einen Ort,
- Hochwassergefahr je Ort und je Einrichtung mit Wassertiefen aus den Gefahrenkarten,
- Musterszenarien („Einsatzplan Hochwasser Sieg in Betzdorf“, „Was ist bei einem langen Stromausfall in Wissen zu tun?“) mit Nachfragen zu Aufgaben, Betreuungsstellen, Bedarf, Kräften und Kontakten,
- Versorgungsbedarf für eine Zahl von Personen und Tagen mit Rechenweg,
- Stabspersonal: wer hat Dienst, wer ist verfügbar, wo hat der Schichtplan Lücken (private Rufnummern nennt der Assistent nie),
- Zuständigkeit der Einheiten und Bedienung des Programms,
- Versorger und Störungsnummern für einen Ort („Wer ist der Netzbetreiber?“), Betroffene (Einwohner, schutzbedürftige Einrichtungen) in den Orten der Lage, Brücken einer Gemeinde mit Straße, Gewässer und bekanntem Befund, die nächste Einrichtung einer Art („Wo ist das nächste Pflegeheim?“), Einwohner je Gemeinde, Verbandsgemeinde und Kreis, hinterlegte Kostensätze und Planungswerte.

**Befehle an den Assistenten:** „Zeige die Grundschule Daaden auf der Karte“, „Datenblatt Weitefeld“, „Neue Aufgabe: Notstrom für das Pflegeheim klären“, „Öffne Aufgabe 2“, „Öffne den Lagebericht“. Der Assistent öffnet die Seite, das Blatt oder den Dialog; gespeichert wird erst, wenn der Nutzer bestätigt.

**Ort der Lage als Vorgabe:** Nennt die Frage keinen Ort, bezieht der Assistent sie auf die Orte der laufenden Lage (aus Meldungen, Aufgaben und dem Titel der Lage) und sagt das dazu. **Tippfehler** gleicht er gegen die Namen der Datenbasis ab und nennt, wie er die Frage verstanden hat („Verstanden als: …“). Namen in den Antworten sind Verknüpfungen auf das Datenblatt, Telefonnummern und E-Mail-Adressen sind anklickbar. Findet er nichts, sagt er das und schlägt Formulierungen vor; er rät nicht.

Mehrere Fragen in einer Nachricht werden nacheinander beantwortet. Der Assistent merkt sich Ort und Thema („und Kitas?“, „und im Umkreis von 10 km?“). Nach jeder Antwort schlägt er Ergänzungsfragen vor, die bei der Aufgabe weiterhelfen. Jede Antwort lässt sich als PDF ausgeben. Was in den Daten nicht steht, nennt er als Lücke. Ist ein KI-Zugang eingerichtet, vertieft Claude die Antwort mit Werkzeugen auf denselben Daten und, außerhalb der Übung, mit amtlichen Livedaten und Internetsuche.

## Einsatzpläne (Musterszenarien)

- 92 Szenarien, aus der Datenbasis berechnet: Hochwasser je Gewässer (Wied, Sieg, Daadenbach, Elbbach, Heller, Wisserbach, Asdorfer Bach, Holzbach; Gewässernamen nur aus festgesetzten Überschwemmungsgebieten) für den gesamten Verlauf und je Ort, Hochwasser an weiteren Gewässern je Ort, Starkregen und Sturzflut, langer Stromausfall, Ausfall der Trinkwasserversorgung, Ausfall von Telefon und Mobilfunk, Hitzewelle und Sturm je Verbandsgemeinde, zum Teil auch für den ganzen Kreis.
- Jeder Plan enthält: Überblick mit Zahlen, Lage in den einzelnen Orten (Einwohner und Gebäude in der Gefahrenfläche, betroffene Einrichtungen mit Wassertiefe, abgeschnittene Ortsteile, Brücken), voraussichtliche Aufgaben je Stabseinheit mit Zeitfenster, Vorschläge für Betreuungsstellen, Versorgungspunkte, Bereitstellungsräume und Anlaufstellen außerhalb der Gefahrenfläche, anzufordernde Kräfte (Feuerwehr, THW, Hilfsorganisationen) und Betriebe mit Gerät, Versorgungsbedarf mit Rechenweg getrennt nach Betroffenen und Einsatzkräften, zu beteiligende Stellen, Rufnummern und E-Mail-Adressen, Annahmen und Lücken.
- Stufe (häufiges, mittleres, extremes Hochwasser), Dauer und Zahl der Einsatzkräfte sind einstellbar. „PDF dieses Plans“ erzeugt das vollständige Dokument (15 bis 35 Seiten), „Alle PDFs der Gruppe“ alle Pläne einer Gruppe. In einer Lage legt „Aufgaben in die laufende Lage übernehmen“ die Aufgaben der eigenen Einheit an und sendet die übrigen als Vorschlag an die zuständigen Einheiten.
- Musterpläne sind Vorschläge zur Vorbereitung, keine Lagemeldung und keine Einsatzanweisung. Vorgeschlagene Betreuungsstellen und Betriebe sind nicht vertraglich gebunden und vor Ort zu prüfen. Die Idee, Auswirkungen je Ort vorab durchzurechnen und daraus Handlungsvorschläge abzuleiten, folgt dem Fraunhofer-Bericht zu RegioGuard-PRO (Forschung Kompakt, 2. November 2026); übernommen wurde nur der Ansatz, kein Programmteil.

## Stabspersonal und Einsatzplanung

- **Mitgliederdatenbank:** je Person Stabseinheit und Funktion, Einsetzbarkeit in weiteren Einheiten, Leitungsbefähigung, Dienststelle, dienstliche und private Erreichbarkeit, Qualifikationen, Anfahrtszeit, Verfügbarkeit, Abwesenheiten, Bemerkung. Eingabe über eine Maske oder durch Einlesen einer Liste (CSV, Vorlage im Programm). Das Programm enthält keine Personen; die Liste pflegt der Kreis.
- **Schichtplan der Lage:** Raster aus Einheiten und Schichten. „Vorschlag erstellen“ füllt leere Felder zuerst mit eigenen Mitgliedern der Einheit, dann mit Aushilfen, und verteilt die Stunden gleichmäßig. Die Prüfung meldet unbesetzte Schichten, Doppelbelegung, Abwesenheit und unterschrittene Ruhezeit. Je Einteilung Status (geplant, bestätigt, im Dienst, beendet, ausgefallen), Zeiten und Bemerkung.
- **Rechte:** Leitung und Innerer Dienst pflegen alle Personen und den ganzen Plan, jede andere Einheit ihre eigenen Mitglieder und ihre Zeile. Das ist eine Arbeitsregel wie bei den Aufgaben, kein Zugriffsschutz.
- **Ausgaben:** Mitgliederliste, Schichtplan mit Prüfung und Einsätzen je Person, Personenblatt, jeweils als PDF; Liste als CSV ohne private Nummern.
- Schichtlänge (8 Stunden) und Ruhezeit (11 Stunden) sind einstellbare Planungswerte, keine Rechtsauskunft. Maßgeblich sind Dienstanweisung und Arbeitszeitrecht.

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
- **Stabspersonal und Schichtpläne** sind personenbezogene Daten. Sie liegen wie die Lagedaten nur im Browser des Arbeitsplatzes und, mit Stabsserver, in dessen Datenbank im Kreisnetz. Sie werden nie mit der Seite veröffentlicht und gehören nicht in das Repository. Private Rufnummern stehen nur im Personenblatt, nicht in Listen, nicht in der CSV-Ausgabe und nicht in Antworten des Assistenten. „Lagestand sichern“ schreibt alle gespeicherten Datensätze in eine Datei, auch das Stabspersonal; diese Datei ist entsprechend zu schützen.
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
- Neu in Version 2.1: `kasten.js` und `css/kasten.css` (einheitliche Kästen auf allen Seiten), `pdf.js` (PDF mit Wappen, Datum, Seitenzahlen; Bibliothek pdfmake in `vendor/pdfmake/`), `dokumente.js` (Dokumente für Einrichtung, Aufgabe, Einheit, Aufgabenliste), `ablaufplan.js` (Ablaufbaum), `fachkacheln.js` (Fachkästen und Grundansicht je Einheit), `planungswerte.js`, `einsatzplan.js` und `view_einsatzplan.js` (Musterszenarien), `personal.js` und `view_personal.js` (Stabspersonal, Schichtplan), `assistent_wissen.js` (Wissensquellen und Ergänzungsfragen des Assistenten).
- Neu in Version 2.2: `ziehen.js` (Größe von Kästen, Fenstern, Tabellen und Spalten mit der Maus und über das Größenmenü), `datenblatt.js` (Datenblatt DIN A4 als Fenster, eigene Seite, PDF, HTML-Datei, Druck; Verknüpfungen `a.blattlink`, Verweise `e/<Kennung>`, `g/<AGS>`, `a/<Aufgabe>`, `u/<Einheit>`, `p/<Einsatzplan>`, `m/<Mitglied>`), `assistent_lage.js` (Befehle, Tippfehler, Ort der Lage, Versorger, Betroffene, Brücken, Sätze). In `util.js` die Helfer für Verknüpfungen (`eintragLink`, `blattLink`, `eintragWert` und weitere), in `pdf.js` Werte mit Verknüpfung (`{ text, blatt }`, `{ text, url }`, `{ text, tel }`, `{ text, mail }`), in `datenbasis.js` `hqLage` (in der Fläche oder nur daneben).
- Datensätze tragen `typ` und `lageId`. Wichtige Typen: `aufgabe` (mit `einheit`, `schritte`, `chronik`, `kosten`, `ort`), `anfrage`, `karteneintrag` (mit `aufgehoben`), `meldung`, `bericht`, `lagedaten`, `mitglied` (ohne `lageId`), `schicht`.

## Werkzeuge

- `werkzeuge/datenbasis_packen.py <Datenbasis-Ordner> <ziel.json> [--oeffentlich]`: packt die Datenbasis in eine Datei; mit `--oeffentlich` ohne Mobilnummern für die Seite.
- `werkzeuge/szenarien_vorberechnen.py <Datenbasis-Ordner>`: Straßengraph mit Hochwasser-Kennzeichen und Einwohnerschätzung je Gemeinde (braucht `shapely`).
- `werkzeuge/bruecken_packen.py`, `werkzeuge/strassen_packen.py`: Brücken und Straßen für die Karte.
- `werkzeuge/wassertiefen_abfragen.py`, `werkzeuge/gebaeude_hochwasser.py`: Wassertiefen an Einrichtungen, Gebäude in Hochwasserflächen.
- `werkzeuge/koordinaten_ergaenzen.py`, `werkzeuge/einrichtungen_ergaenzen.py`, `werkzeuge/anschrift_aus_overture.py`: Anschriften und Koordinaten ergänzen.
- `werkzeuge/live_abruf.py <zielordner>`: schreibt `aktuell.json` mit Pegeln RLP/NRW und BBK-Warnungen.

## Datenquellen

Pegel: LfU RLP, Hochwasserportal NRW. Warnungen: DWD, BBK. Vorhersage: DWD MOSMIX über Bright Sky (nicht amtlicher Vermittler, gekennzeichnet). Karten: basemap.de (BKG), LfU RLP Geodienste (Hochwasser- und Sturzflutgefahrenkarten), LVermGeo, DWD GeoServer. Gebäude und Anschriften: Hausumringe und Hauskoordinaten RLP, © GeoBasis-DE / LVermGeo RLP, Datenlizenz Deutschland – Namensnennung 2.0. Straßen und Brücken: ATKIS Basis-DLM. Schulen: Schulverzeichnis des Kreises (Abruf 18.12.2026). HydroZwilling RLP ist nur verlinkt, weil die Nutzungsbedingungen Skripte und eigene Programme verbieten. Schwellen (Meldehöhe Betzdorf 200/270 cm, HQ-Werte) aus der Rollenbeschreibung.

Kreiswappen: `img/wappen.svg`, von der Kreisverwaltung am 19.12.2026 bereitgestellt. Die Führung des Wappens ist dem Landkreis vorbehalten. PDF-Erzeugung: pdfmake 0.2.20 (MIT-Lizenz) mit der Schrift Roboto (Apache-Lizenz 2.0), Lizenztext in `vendor/pdfmake/`.

Funktionsabgleich mit anderer Stabssoftware und rechtlicher Rahmen (nur Funktionsideen, keine Übernahme von Code, Texten, Bildern oder Marken): `docs/Abgleich_Fremdsysteme.md`.

## Rechenannahmen

- Eine Straße gilt als unpassierbar, wenn mindestens 25 m ihrer Achse in der Überflutungsfläche liegen oder wenn auf der Lagekarte eine gültige Sperrung auf ihr liegt.
- Fahrzeiten mit Regelgeschwindigkeit nach Widmung (Autobahn 100, Bundesstraße 70, Landesstraße 60, Kreisstraße 50, Gemeindestraße 30, sonst 20 km/h), ohne Sonderrechte.
- Ein Ort, den das Programm nur aus dem Text einer Aufgabe erkennt, wird als Ortsmitte der Gemeinde geführt und als „aus dem Text erkannt“ gekennzeichnet. Genauer wird es, wenn der Ort in der Aufgabe gewählt wird.
- Das vorgeschlagene Schutzziel einer Aufgabe stammt aus Stichworten im Text und ist ein Vorschlag; maßgeblich ist die Wahl des Bearbeiters.
- Kosten sind Schätzungen aus Planungsannahmen (Tarif- und Mietsätze, Zuschläge, Verpflegung je Person und Tag). Verbindlich sind Angebot und Rechnung.
- Einwohner und Gebäude in Gefahrenflächen sind Obergrenzen nach den Gefahrenkarten, keine Vorhersage für ein laufendes Ereignis.
- Eine Einrichtung gilt nur dann als „in der Hochwassergefahrenfläche“, wenn die Auswertung sie in der Fläche HQ10, HQ100 oder HQextrem führt. Einrichtungen, die bis etwa 50 m neben der Fläche HQextrem liegen, werden getrennt als „daneben“ ausgewiesen (Karteikarte, Datenblatt, Assistent, Wetter und Pegel).
- Der Assistent unterscheidet Pflegeheime und stationäre Betreuung von ambulanten Diensten, Tagespflege und Beratung nach Name und Unterkategorie des Eintrags; das ist eine Zuordnung des Programms, keine amtliche Einstufung. „Kraftstoff“ meint Tankstellen und den erfassten Mineralölhandel. Notstromversorgung ist für keine Einrichtung erfasst und wird als Lücke genannt.
- **Planungswerte für den Versorgungsbedarf:** Gesetzt ist nur die Trinkwassernotversorgung mit 15 Litern je Person und Tag (§ 2 Erste Wassersicherstellungsverordnung, laut Rollenbeschreibung). Alle anderen Werte sind als **Annahme** gekennzeichnet und auf der Seite Einsatzpläne änderbar: Getränke 2 Liter je Person und Tag, 3 Mahlzeiten je Tag, 20 % der Betroffenen brauchen eine öffentliche Notunterkunft, 1 % der Einwohner bei flächigem Stromausfall, 4,5 m² je untergebrachter Person, 20 Personen je Toilette, 50 Plätze je Bus, 20 % ohne eigene Fahrmöglichkeit. Sobald der Katastrophenschutz des Kreises Werte vorgibt, werden sie dort eingetragen und als bestätigt geführt. Jede Rechnung zeigt den Rechenweg und den Status des Wertes.
- **Betroffene in Musterszenarien:** bei Hochwasser die geschätzten Einwohner in der Gefahrenfläche der gewählten Stufe (Obergrenze), bei Ausfall von Strom, Wasser oder Telekommunikation alle Einwohner des Gebiets. Betreuungsstellen werden aus den erfassten Hallen, Bürgerhäusern und Gemeindehäusern außerhalb der Gefahrenfläche vorgeschlagen, nach Entfernung und Plätzen; Eignung, Schlüsselgewalt und Notstrom sind nicht erfasst.
- Der Ablauf einer Aufgabe wird aus ihrem Titel erkannt. Aufgaben, die nur klären, ermitteln oder jemanden verständigen sollen, erhalten keinen Ablauf mit Bestellung und Kostenschätzung. Der Ablauf lässt sich im Aufgabenfenster ändern.
- Alle Ergebnisse sind Planungsnäherungen, keine Lagemeldungen.

## Geprüft und nicht geprüft (Stand 19.12.2026, Version 2.2)

Geprüft im Browser (Chrome, 1700 und 1366 Pixel Breite) mit automatischen Durchläufen, alle ohne Fehlanzeige in der Konsole:

- alle 19 Seiten für die Einheiten Versorgung und Leitung;
- Größe ändern mit der Maus: Kasten am rechten Rand, am unteren Rand und an der Ecke, Größenmenü, Tabellen, Spalten der Aufgabentafel, Leiste neben der Karte, Fenster an allen Rändern; die Größe bleibt nach dem Neuladen erhalten;
- Karte: Einrichtungen, Straßen und Markierung werden gezeichnet, ein Klick auf einen Punkt öffnet die Karteikarte, die Liste einer Gemeinde und die Karteikarte führen zum Datenblatt;
- Datenblatt: Format DIN A4, Wappen, Erstellungsdatum, ÜBUNG-Vermerk, PDF, HTML-Datei, Druckansicht, eigene Seite mit Zurück des Browsers; Verknüpfungen in Lagebild, Karte, Einsatzplan, Was-wäre-wenn, Aufgabenfenster, Telefonbuch, Stabspersonal und Datenbasis führen alle auf ein vorhandenes Blatt; das Personenblatt zeigt keine private Rufnummer;
- Assistent: 106 unterschiedlich formulierte Fragen einzeln gelesen (darunter Tippfehler, Befehle, Anschlussfragen, Fragen ohne Ort), dazu 58 ältere Fragen mit allen vorgeschlagenen Ergänzungsfragen und 24 Prüfungen im Fenster (Befehle, Verknüpfungen, PDF der Antwort);
- PDF für Einrichtung, Aufgabe, Einheit, Aufgabenliste, Kasten, Antwort des Assistenten, Mitgliederliste, Schichtplan, Personenblatt und einen Einsatzplan;
- aus den Vorversionen erneut geprüft: Aufgabe anlegen, Schritte, Kosten, Abschluss mit Rückfrage, Anfrage an andere Einheit, versperrte Zufahrt mit Räumung und Aufhebung der Sperrung, Lagewissen, Lagebericht, Übungsszenario mit Auswertung, Stabspersonal (Einlesen einer Liste, Vorschlag, Prüfung, Rechte je Einheit).

Aus Version 2.1 unverändert übernommen und nicht erneut erzeugt: die 92 Musterszenarien als PDF. Aus Version 2 (18.12.2026): Mehrplatzbetrieb mit Stabsserver an zwei Plätzen.

Nicht geprüft: Microsoft Edge, Firefox und Safari (alle Prüfungen liefen in Chrome), KI-Vertiefung (kein Schlüssel in der Testumgebung), Stabspersonal, Datenblätter und Schichtplan im Mehrplatzbetrieb, Mehrplatzbetrieb mit mehr als zwei Plätzen und im echten Kreisnetz, Übung im Mehrplatzbetrieb, Verhalten ohne Netz, Bedienung mit dem Finger auf Tablets, Ausdruck auf Papier.
