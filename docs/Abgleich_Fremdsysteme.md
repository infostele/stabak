# Abgleich mit anderen Stabs- und Krisensoftware (Stand 18.12.2026)

Auftrag WF vom 18.12.2026: vier Angebote auswerten und wichtige Funktionen in das Stabsportal übernehmen, ohne Rechte Dritter zu verletzen.

## Rechtlicher Rahmen der Übernahme

- Übernommen wurden nur **Funktionsideen** (was ein Werkzeug leisten soll). Ideen und Funktionen sind urheberrechtlich nicht geschützt; geschützt sind Quelltext, Texte, Bilder, Oberflächengestaltung, Marken und Datenbanken.
- Es wurde **kein Quelltext, kein Text, kein Bild, keine Oberfläche und keine Datei** der Anbieter verwendet. Ausgewertet wurden nur öffentlich zugängliche Produktbeschreibungen. Alle Funktionen sind im Stabsportal eigenständig programmiert, in eigener Gestaltung und mit eigenen Begriffen.
- Produktnamen stehen hier nur zur Quellenangabe. Das Stabsportal behauptet keine Verbindung zu den Anbietern und keine Schnittstellenkompatibilität.
- Keine Software der Anbieter wurde installiert, getestet oder zurückentwickelt.

## Quellen

| Angebot | ausgewertete Seiten |
|---|---|
| Eurocommand CommandX (KRITIS) | eurocommand.com/kritis, /produkte/commandx, /produkte/commandxtrainer |
| DISMA (Land M-V, TÜV Rheinland) | brand-kats-mv.de/Katastrophenschutz/DISMA/ (Seite „wird überarbeitet“, ohne Inhalt); tuv.com/germany/de/disma-disaster-management.html; Landtag M-V Drucksache 7/3262 |
| Notfall- und Krisenmanager (NKM) | nkm-software.de, /erweiterungsmodule, /produkteinblick |
| Einsatzstellenverwaltung (ESV) | einsatzstellenverwaltung.de, /esv2 |

## Ergebnis

| Funktion bei anderen | Stabsportal vorher | Jetzt |
|---|---|---|
| Einsatz-/Stabstagebuch mit Zeitstempel (alle) | vorhanden (Logbuch, unveränderbar) | unverändert |
| Lagekarte, Pegel in der Karte (CommandX, ESV) | vorhanden | unverändert |
| Aufgabenmanagement mit Status (NKM) | Liste | **neu: Tafel (Kanban) mit Ziehen und Ablegen** |
| Cockpit „alles auf einer Seite“ (CommandX) | – | **neu: Reiter Stab, Cockpit** |
| Automatische Lageberichte (DISMA, CommandX) | nur über KI | **neu: Lagebericht ohne KI aus den erfassten Daten, nummeriert, gespeichert** |
| Bedarfsanmeldung / Ressourcen (ESV, CommandX, NKM) | Aufgaben mit Feld Ressourcen | **neu: Anforderungen mit Status, Verlauf, Anbietersuche in der Datenbasis, Kostenvermerk, CSV** |
| Crew-Ressourcen-Management, Abwesenheit, Vertretung (CommandX) | – | **neu: Stabsbesetzung mit Vertretung und Schichtübergabe** |
| Kapazitäten Notunterkünfte (CommandX) | Datenbasis Unterkünfte | **neu: Belegung je Einrichtung mit Verlauf** |
| Telefonbuch mit Kategorien (ESV, NKM) | Suche in der Datenbasis | **neu: Telefonbuch aus Datenbasis plus eigene Kontakte** |
| Übungstool mit Regiebuch und Zeitstrahl (CommandX.TRAINER) | Betriebsart Übung | **neu: Übungs-Drehbuch mit T+Minuten, Verschieben, Einspielen als Meldung, Laden/Speichern** |
| Erinnerungsmanagement (NKM) | Frühwarnung Pegel | **neu: Wiedervorlage überfälliger Aufgaben, fälliger Einlagen, Lagebesprechung, unbeantworteter Anforderungen, alter Datenbasis** |
| Offline-Betrieb (ESV) | Stabsserver im lokalen Netz | **neu: Offline-Speicher der Seite im Browser** |
| Gefährdete Objekte, KRITIS, georeferenzierte Datenbasis (DISMA) | vorhanden (Datenbasis, Hochwasser, Gebäude) | unverändert |
| Szenarien, Kaskaden, Erreichbarkeit | vorhanden | unverändert |

## Bewusst nicht übernommen

- **Alarmierungsschnittstellen** (DIVERA 24/7, Groupalarm u. a.): brauchen Verträge und Zugangsdaten der Kreisverwaltung. Nachrüstbar über den Stabsserver, sobald ein Dienst festgelegt ist.
- **Patienten- und Betroffenendokumentation**: Aufgabe der Technischen Einsatzleitung und des Rettungsdienstes, nicht des Verwaltungsstabs; besondere Gesundheitsdaten.
- **Ausbreitungsrechnung für Gefahrstoffe** (DISMA): braucht geprüfte Modelle; Ergebnisse ohne Prüfung wären gefährlich. Fachberatung über Feuerwehr (ABC-Zug) und Landesamt.
- **Chat**: Kommunikation läuft über bestehende Wege; das Logbuch dokumentiert.
- **Video, Fahrzeugortung (FMS/Telematik), ArcGIS-Kopplung**: Technik nicht vorhanden.
- **E-Learning und Beratung**: keine Softwarefunktion.
