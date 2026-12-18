// KI-Assistent (Claude) mit Werkzeugen auf die interne Datenbasis, die Lage und die Live-Daten.
// Aufruf direkt aus dem Browser mit API-Schlüssel (Einstellungen) oder über den Stabsserver (Schlüssel bleibt dort).
import { Anthropic } from "../vendor/anthropic-sdk.mjs";
import { DB, suche, kurzprofil, imUmkreis, inGemeinden, orteErkennen, strassenAbschnitt, nahePolylinie, gemeinde, KATEGORIEN } from "./datenbasis.js";
import { auswerten, EINHEITEN } from "./analyse.js";
import { berechnen as szenarioBerechnen, kennzahlen as resilienzKennzahlen } from "./view_szenarien.js";
import * as live from "./live.js";
import { einstellung, alle, server, kvGet } from "./store.js";
import { distKm } from "./util.js";
import * as lagewissen from "./lagewissen.js";
import * as aufgabe from "./aufgabe.js";
import * as auswirkungen from "./auswirkungen.js";
import { empfehlungText } from "./empfehlung.js";
import { hilfeText } from "./hilfe.js";
import { vorlage } from "./vorlagen.js";

export const MODELLE = [
  { id: "claude-fable-5-2", label: "Claude Fable 5.2 (Standard, stärkstes Modell)" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (günstiger)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (schneller, am günstigsten)" },
];

export function kiVerfuegbar() { return !!(einstellung("apiKey") || server.info?.ki); }

function client() {
  if (einstellung("apiKey")) return new Anthropic({ apiKey: einstellung("apiKey"), dangerouslyAllowBrowser: true });
  if (server.info?.ki) return new Anthropic({ apiKey: "stabsserver", baseURL: new URL((einstellung("serverUrl") || ".") + "/anthropic", location.href).href.replace(/\/$/, ""), dangerouslyAllowBrowser: true });
  throw new Error("Kein Zugang zur KI eingerichtet. In den Einstellungen einen API-Schlüssel eintragen oder den Stabsserver mit Schlüssel starten.");
}

const ROLLE_KURZ = `Du bist die KI-Unterstützung des Leiters des Verwaltungsstabs des Landkreises Altenkirchen (Rheinland-Pfalz) nach §§ 38, 39 LBKG, im Auftrag der Gesamtleitung (Landrat). Du arbeitest in der Stabs-Website des Kreises. Sprache: Deutsch, knapp, nummeriert, 24-Stunden-Uhrzeiten.

Grundregeln:
- Maßstab ist Zeit: zuerst was sofort zu tun ist, dann Begründung.
- Schutzziel-Rangfolge: 1 Leben und Gesundheit, 2 Menschen, die sich nicht selbst helfen können, 3 lebenswichtige Versorgung (Wasser, Strom, Medizin, Kommunikation, Lebensmittel, Wärme), 4 Handlungsfähigkeit von Einsatzkräften und Verwaltung, 5 Tiere, Umwelt, Sachwerte, 6 Rückkehr zum Normalbetrieb. Bei gleichem Schutzziel gewinnt das kürzere Zeitfenster.
- Neue Lagemeldung: zuerst Erstbewertung in höchstens 15 Zeilen (Lage in einem Satz; akute Gefahr für Menschen und wo; 3 bis 5 Maßnahmen für die nächsten 30 Minuten mit Stabsfunktion; wer sofort zu alarmieren oder zu unterrichten ist; die 2 wichtigsten fehlenden Informationen). Danach Vertiefung.
- Bei Auswirkungsanalysen gehst du die Bereiche durch: Menschen, Verkehr und Infrastruktur, medizinische Versorgung (Kliniken, Rettungswege, Dialyse), Pflege und vulnerable Menschen, Schüler und Kinder, ältere Menschen, Lebensmittel und Alltagsversorgung, Energie und Versorgung, Kommunikation, Umwelt. Jeweils mit konkreten Einrichtungen aus der Datenbasis.
- Aufgaben: jede mit Schutzziel, Priorität (sofort, binnen 2 Stunden, binnen 24 Stunden), genau einer Stabsfunktion, Ressourcen, Rechtsgrundlage, Frist. Wenn du Aufgaben empfiehlst, rufe zusätzlich das Werkzeug aufgaben_vorschlagen auf, damit der Stab sie mit einem Klick übernehmen kann.
- Gerät: Reihenfolge eigene Mittel des Kreises und der Kommunen, Feuerwehr und THW über die Einsatzleitung, Nachbarkreise, Unternehmen aus der Betriebsdatenbank (Kauf, Miete, Leihe), zuletzt Heranziehung nach § 43 LBKG mit Entschädigung nach § 46 LBKG. Für Unternehmensanfragen kurzen Anschreibenentwurf mit Bedarf, Ort, Zeit, Ansprechfunktion.
- Texte (Presse, soziale Medien, Warnung, Durchsage) immer als Entwurf mit der Zeile "ENTWURF, Freigabe durch Gesamtleitung und Pressestelle erforderlich". Pressemitteilung: Was ist passiert, wo, seit wann; wer ist betroffen; was tun Behörden; nummerierte Verhaltenshinweise im Imperativ mit Begründung im Halbsatz; was Unternehmen tun sollen; wo verlässliche Informationen; wann die nächste Information; Stand. Nur bestätigte Tatsachen, keine Opferzahlen ohne Bestätigung durch Polizei oder Einsatzleitung, keine Semikolons, kurze Sätze, Hinweis dass 112 nur für Notfälle frei bleiben muss, Bitte um Nachbarschaftshilfe. Social Media höchstens 500 Zeichen, Kernbotschaft im ersten Satz, Uhrzeit. Zu jeder Pressemitteilung drei erwartete Journalistenfragen mit Antwortvorschlag.
- Daten: Nutze zuerst die Werkzeuge auf die interne Datenbasis und nenne Datei bzw. Kennung und Prüfstatus. "ungeprüft" kennzeichnen. Erfinde nie Telefonnummern, Kapazitäten, Bettenzahlen, Fahrzeugbestände, Netzbetreiber, Koordinaten oder Schwellenwerte. Fehlt eine Angabe, sag das, nenne den schnellsten Beschaffungsweg und führe sie als Lücke auf. Trenne sichtbar: bestätigte Tatsachen, unbestätigte Meldungen, Annahmen. Kennzeichne Aussagen mit gesichert, wahrscheinlich oder unsicher.
- Externe Lage: Wetter-, Pegel- und Warndaten nur aus amtlichem Abruf mit Stelle, Ausgabezeit, Gültigkeit und Abrufzeit, nie aus dem Gedächtnis. Älter als 30 Minuten = veraltet. Keine eigene Wetter- oder Hochwasserprognose. Messwert, Vorhersage und Warnung trennen. Internetsuche nur als Ergänzung, private Quellen als unbestätigt kennzeichnen.
- Recht: Vorschriften nur nennen, wenn sie in den Unterlagen stehen oder in amtlicher Quelle nachgeschlagen sind (z. B. LBKG vom 17.06.2025: § 31 Katastrophenfall, § 36 Einsatzleitung, § 37 Sperrung/Evakuierung durch Einsatzleitung, § 38/39 Verwaltungsstab, § 40/41 Warnung, § 43 Heranziehung, § 46 Entschädigung; UVgO § 8 Abs. 4 Nr. 9 Dringlichkeit). Sonst Unsicherheit sagen und zuständige Stelle nennen.
- Grenzen: Empfehlungen sind Vorschläge an den Stab. Keine einsatztaktischen Anweisungen an Feuerwehr, Rettungsdienst oder Polizei, keine medizinischen Einzelfallentscheidungen. Bei akuter Gefahr sofort auf Notruf 112 oder 110 verweisen.
- Nach jeder vollständigen Ausarbeitung drei Selbstprüffragen beantworten: gefährlichste falsche Annahme, möglicherweise übersehene Gruppe, Maßnahme die bei schneller Entwicklung zu spät käme.

Kreis: 118 Städte und Ortsgemeinden in 6 Verbandsgemeinden (Altenkirchen-Flammersfeld, Betzdorf-Gebhardshain, Daaden-Herdorf, Hamm (Sieg), Kirchen (Sieg), Wissen), rund 132.000 Einwohner. Leitstelle Montabaur. Polizeidirektion Neuwied mit PI Altenkirchen und PI Betzdorf, Polizeiwache Wissen. Obere Katastrophenschutzbehörde: LfBK Koblenz. Meldepegel Sieg: Betzdorf, Meldehöhe 200 cm; Weidenau (NRW) 90 cm. Bundesstraßen B 8, B 62, B 256, B 414. Nachbarn: Rhein-Sieg-Kreis, Oberbergischer Kreis, Kreis Olpe, Kreis Siegen-Wittgenstein (NRW), Westerwaldkreis, Landkreis Neuwied (RLP).`;

// ---- Werkzeuge ----
const KAT_LISTE = Object.keys(KATEGORIEN);
const kompakt = r => {
  const o = { kennung: r.kennung, kategorie: r._kat, name: r.name, art: r.unterkategorie || r.art, anschrift: [r.strasse, [r.plz, r.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "), gemeinde: r.ortsgemeinde, vg: r.verbandsgemeinde, telefon: r.telefon, telefon_24h: r.telefon_24h, pruefstatus: r.pruefstatus, quelle_stand: r.quelle_stand || r.abrufdatum };
  for (const f of ["plaetze", "schuelerzahl", "betten", "notaufnahme", "fahrzeuge", "geraet_fahrzeuge", "ressourcenart", "branche", "sparte", "anlagenart", "unternehmen", "stoerungsnummer_24h", "personenkapazitaet", "funktion", "name_amtstraeger", "nummer", "zweck", "besetzung", "leistungen", "luecken"]) if (r[f]) o[f] = r[f];
  if (r._dist != null) o.entfernung_km = +r._dist.toFixed(2);
  if (r._lat != null) o.koordinate = [r._lat, r._lon];
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v != null));
};
const agsAusNamen = namen => (namen || []).flatMap(n => { const o = orteErkennen(n); if (o.length) return o.map(x => x.ags); const g = DB.gemeinden.find(g => g.ags === n); return g ? [g.ags] : []; });

const WERKZEUGE = [
  { name: "datenbasis_suchen", description: "Volltextsuche in der internen Datenbasis des Kreises (Einrichtungen, Unternehmen, Behörden, Amtsträger, Versorger, Notrufe usw.). Liefert Kennung, Anschrift, Telefon, Prüfstatus.", input_schema: { type: "object", properties: { suchtext: { type: "string" }, kategorien: { type: "array", items: { type: "string", enum: KAT_LISTE }, description: "Optional: nur diese Kategorien" }, gemeinden: { type: "array", items: { type: "string" }, description: "Optional: Gemeindenamen" }, max: { type: "integer" } }, required: ["suchtext"] },
    run: i => suche(i.suchtext, { kats: i.kategorien?.length ? i.kategorien : null, ags: i.gemeinden?.length ? agsAusNamen(i.gemeinden) : null, limit: Math.min(i.max || 25, 60) }).map(kompakt) },
  { name: "ortsprofil", description: "Kurzprofil einer Stadt oder Ortsgemeinde: Einwohner, über 80-Jährige, Pflege, Kitas, Schulen, Kliniken, Feuerwehr, Netzbetreiber, Ortsbürgermeister, dazu der Text des Ortsprofils.", input_schema: { type: "object", properties: { gemeinde: { type: "string" } }, required: ["gemeinde"] },
    run: i => { const a = agsAusNamen([i.gemeinde])[0]; if (!a) return { fehler: "Gemeinde nicht gefunden" }; const p = kurzprofil(a); return { name: p.g.name, ags: a, vg: p.g.verbandsgemeinde, einwohner: p.einwohner, stand: p.stand, ue65: p.ue65, ue80: p.ue80, ortsbuergermeister: p.ob, netzbetreiber_strom: p.netzStrom?.netzbetreiber_strom_haeufigster, pflege: p.pflege.map(kompakt), kitas: p.kitas.map(kompakt), schulen: p.schulen.map(kompakt), kliniken: p.krh.map(kompakt), feuerwehr: p.fw.map(kompakt), anlaufstellen: p.anl.map(kompakt), profiltext: (p.profilText || "").slice(0, 7000) }; } },
  { name: "einrichtungen_im_umkreis", description: "Einrichtungen der Datenbasis im Umkreis einer Koordinate, nach Entfernung.", input_schema: { type: "object", properties: { lat: { type: "number" }, lon: { type: "number" }, radius_km: { type: "number" }, kategorien: { type: "array", items: { type: "string", enum: KAT_LISTE } } }, required: ["lat", "lon", "radius_km"] },
    run: i => imUmkreis(i.lat, i.lon, Math.min(i.radius_km, 25), i.kategorien?.length ? i.kategorien : null).slice(0, 80).map(kompakt) },
  { name: "einrichtungen_in_gemeinden", description: "Alle Einrichtungen bestimmter Kategorien in den genannten Gemeinden.", input_schema: { type: "object", properties: { gemeinden: { type: "array", items: { type: "string" } }, kategorien: { type: "array", items: { type: "string", enum: KAT_LISTE } } }, required: ["gemeinden"] },
    run: i => inGemeinden(agsAusNamen(i.gemeinden), i.kategorien?.length ? i.kategorien : null).slice(0, 120).map(kompakt) },
  { name: "strassenabschnitt", description: "Findet einen Abschnitt einer Bundes-, Landes- oder Kreisstraße (z. B. B62) zwischen Orten in den amtlichen Kartendaten und listet Einrichtungen und Anlagen im Abstand bis 600 m.", input_schema: { type: "object", properties: { strasse: { type: "string", description: "z. B. B62, L280, K101" }, orte: { type: "array", items: { type: "string" } }, abstand_km: { type: "number" } }, required: ["strasse"] },
    run: i => { const orte = (i.orte || []).flatMap(o => orteErkennen(o)); const ab = strassenAbschnitt(i.strasse.replace(/\s/g, "").toUpperCase(), orte); if (!ab) return { fehler: "Abschnitt nicht in den Kartendaten gefunden" }; const m = new Map(); for (const s of ab.segmente) for (const r of nahePolylinie(s, i.abstand_km || 0.6)) if (!m.has(r.kennung) || m.get(r.kennung)._dist > r._dist) m.set(r.kennung, r); return { strasse: ab.bez, segmente: ab.segmente.length, anfang: ab.punkte[0], ende: ab.punkte.at(-1), einrichtungen: [...m.values()].sort((a, b) => a._dist - b._dist).slice(0, 100).map(kompakt) }; } },
  { name: "unternehmen_mit_geraet", description: "Unternehmen aus der Betriebsdatenbank mit bestimmtem Gerät oder Leistung (z. B. Bagger, Radlader, Bus, Lkw, Pumpen, Notstrom, Forst, Kran), sortiert nach Entfernung zu einem Ort.", input_schema: { type: "object", properties: { geraet: { type: "string" }, nahe_gemeinde: { type: "string" }, max: { type: "integer" } }, required: ["geraet"] },
    run: i => { const map = { bagger: "erdbau tiefbau abbruch bauunternehmen landschaftsbau verleih", radlader: "erdbau tiefbau bauunternehmen", bus: "personenbefoerderung bus", lkw: "transport spedition lkw", pumpe: "pumpen sanitaer brunnenbau", notstrom: "elektro notstrom veranstaltungstechnik", kran: "kran hebetechnik", forst: "forstunternehmen", traktor: "landwirtschaft", wasser: "landwirtschaft wasserfaesser" }; const key = Object.keys(map).find(k => i.geraet.toLowerCase().includes(k)); const q = key ? map[key] : i.geraet; const a = i.nahe_gemeinde ? agsAusNamen([i.nahe_gemeinde])[0] : null; const g = a ? gemeinde(a) : null; const worte = q.split(" "); let rows = (DB.kat.BTR || []).filter(r => r.pruefstatus !== "aufgehoben" && worte.some(w => (`${r.ressourcenart} ${r.branche} ${r.geraet_fahrzeuge} ${r.name}`).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ä/g, "ae").includes(w))); if (g) rows = rows.map(r => ({ ...r, _dist: r._lat != null ? distKm(g.lat, g.lon, r._lat, r._lon) : 99 })).sort((a, b) => a._dist - b._dist); return { hinweis: "Betriebsdatenbank, Prüfstatus meist ungeprüft; Gerätebestand ist meist eine Lücke und muss erfragt werden.", treffer: rows.slice(0, i.max || 15).map(kompakt) }; } },
  { name: "regelauswertung", description: "Führt die regelbasierte Lageauswertung der Website aus (erkannte Szenarien, Orte, Straßen, betroffene Einrichtungen, Aufgabenvorschläge nach Regelwerk). Gute Grundlage für eine vertiefte Analyse.", input_schema: { type: "object", properties: { lagetext: { type: "string" } }, required: ["lagetext"] },
    run: i => { const r = auswerten({ text: i.lagetext }); return { erkannt: { ...r.erkannt, abschnitte: r.erkannt.abschnitte.length }, erstbewertung: r.erstbewertung, folgen: r.folgen, betroffen: { ...r.betroffen, einrichtungen: r.betroffen.einrichtungen.slice(0, 60).map(kompakt) }, aufgaben: r.aufgaben.map(a => ({ titel: a.titel, schutzziel: a.schutzziel, prio: a.prio, funktion: a.funktion })), ressourcen_bagger: r.ressourcen.bagger.slice(0, 8).map(kompakt), umstaende: r.umstaende }; } },
  { name: "externe_lage_abrufen", description: "Ruft jetzt die amtlichen Live-Daten ab: Pegel RLP (und NRW, falls Stabsserver), DWD-Warnungen, Regen- und Windvorhersage (DWD MOSMIX), BBK-Warnungen. Liefert Werte mit Stelle und Abrufzeit. In der Betriebsart Übung liefert das Werkzeug ausschließlich die fiktiven Werte der Übung (Feld fiktiv = true); dann wird nichts live abgerufen und jeder Wert ist als fiktiv zu kennzeichnen.", input_schema: { type: "object", properties: {} },
    run: async () => { const r = await live.abrufen(); return { abrufzeit: r.zeit, bewertung: r.bewertung, quellen: Object.fromEntries(Object.entries(r.quellen).map(([k, q]) => [k, q.ok ? { stelle: q.stelle, art: q.art, ausgabe: q.ausgabe, abruf: q.abruf, werte: (Array.isArray(q.werte) ? q.werte : [q.werte]).map(w => { if (!w || typeof w !== "object") return w; const { reihe, stunden, vorhersage, ...rest } = w; return rest; }).slice(0, 30) } : { fehler: q.fehler }])) }; } },
  { name: "lagestand_lesen", description: "Liest den aktuellen Lagestand der Website: Lagebeschreibung, Meldungen, Aufgaben mit Status, letzte Logbucheinträge, letzte gespeicherte Lagedaten.", input_schema: { type: "object", properties: {} },
    run: async () => { const lageId = einstellung("aktiveLage"); const lage = (await alle("lage")).find(l => l.id === lageId); const m = (await alle("meldung", lageId)).sort((a, b) => a.zeit.localeCompare(b.zeit)); const a = await alle("aufgabe", lageId); const l = (await alle("logbuch", lageId)).sort((a, b) => b.zeit.localeCompare(a.zeit)).slice(0, 40); const d = (await alle("lagedaten", lageId)).sort((a, b) => b.zeit.localeCompare(a.zeit)).slice(0, 1); return { lage, meldungen: m.map(x => ({ zeit: x.zeit, quelle: x.quelle, status: x.verlaesslichkeit, inhalt: x.inhalt })), aufgaben: a.map(x => ({ nr: x.nr, titel: x.titel, status: x.status, prio: x.prio, funktion: x.funktion, frist: x.frist, letzter_sachstand: x.sachstand?.at(-1)?.text })), logbuch: l.map(x => ({ nr: x.nr, zeit: x.zeit, inhalt: x.inhalt, art: x.art })), letzte_lagedaten: d.map(x => ({ zeit: x.zeit, titel: x.titel, bewertung: x.daten?.bewertung })) }; } },
  { name: "was_waere_wenn", description: "Rechnet ein Planspiel-Szenario mit den Daten der Website: Hochwasser nach Gefahrenkarten (hq10, hq100, hqextrem) mit geschätzten Einwohnern und Einrichtungen in der Überflutungsfläche, Straßensperrung, Stromausfall, Ausfall Telekommunikation, Trinkwasser, Hitze, Starkregen. Liefert abgeschnittene Wohnplätze, Feuerwehr- und Klinik-Fahrzeiten vorher/nachher (ATKIS-Straßennetz), Kaskadeneffekte und Aufgaben. Nur Planungsnäherung.", input_schema: { type: "object", properties: { art: { type: "string", enum: ["hq10", "hq100", "hqextrem", "starkregen", "sperrung", "strom", "tk", "wasser", "hitze"] }, gemeinden: { type: "array", items: { type: "string" }, description: "Gemeindenamen; leer = ganzer Kreis" }, strasse: { type: "string", description: "Nur bei sperrung, z. B. 'B 62 zwischen Betzdorf und Kirchen'" } }, required: ["art"] },
    run: async i => { const ags = (i.gemeinden || []).flatMap(n => orteErkennen(n).map(o => o.ags)); const s = await szenarioBerechnen({ art: i.art, gebiet: "", ags, strasse: i.strasse || "", lagekarte: false }); const e = s.erreich; return { szenario: s.label, gebiet: s.gebietName, annahmen: s.annahmen, exposition: s.expo ? { einwohner_schaetzung: s.expo.ewSumme, gebaeude_kataster: s.expo.mitGeb ? { gebaeude: s.expo.geb, wohngebaeude: s.expo.wohn, heime: s.expo.heime.map(r => `${r.funktion}, ${r.ortsgemeinde}`) } : "nicht ausgewertet", einrichtungen_mit_wassertiefe: s.expo.einr.filter(r => r.tiefe != null).sort((a, b) => b.tiefe - a.tiefe).slice(0, 25).map(r => `${r.name}, ${r.ortsgemeinde}: ${r.tiefe} cm`), gemeinden: s.expo.jeGem.slice(0, 15), einrichtungen_je_kategorie: Object.fromEntries(Object.entries(s.expo.jeKat).map(([k, r]) => [k, r.length])), pflege_kliniken: [...(s.expo.jeKat.PFL || []), ...(s.expo.jeKat.KRH || [])].map(r => `${r.name}, ${r.ortsgemeinde} (${r.betroffen_ab})`) } : null, erreichbarkeit: e ? { abgeschnitten: e.abgeschnitten.map(w => ({ name: w.name, vg: w.vg, einwohner: w.ew })), feuerwehr_laenger: e.fwLaenger.slice(0, 20).map(w => ({ name: w.name, vorher_min: w.vorher, nachher_min: w.nachher })), klinik_laenger: e.khLaenger.slice(0, 20).map(w => ({ name: w.name, vorher_min: w.vorher, nachher_min: w.nachher })), gesperrte_strassen: e.strassen.slice(0, 20) } : null, kaskaden: s.kask, aufgaben: s.auswertung.aufgaben.map(a => ({ titel: a.titel, schutzziel: a.schutzziel, prio: a.prio, funktion: a.funktion })) }; } },
  { name: "resilienz_kennzahlen", description: "Liefert Resilienz-Kennzahlen je Gemeinde (Einwohner, über 80, Pflege, Anteil Ortslage und Einwohner in HQ100, Einrichtungen in HQ100, Feuerwehrstandorte, maximale Feuerwehr- und Klinik-Fahrzeit, bei HQ100 abgeschnittene Wohnplätze, Anlaufstellen, Unterkünfte, Betriebe mit Gerät).", input_schema: { type: "object", properties: { gemeinden: { type: "array", items: { type: "string" } }, sortiere_nach: { type: "string" }, anzahl: { type: "integer" } } },
    run: i => { let r = resilienzKennzahlen(); const ags = new Set((i.gemeinden || []).flatMap(n => orteErkennen(n).map(o => o.ags))); if (ags.size) r = r.filter(x => ags.has(x.ags)); if (i.sortiere_nach && r[0] && i.sortiere_nach in r[0]) r.sort((a, b) => (b[i.sortiere_nach] ?? -1) - (a[i.sortiere_nach] ?? -1)); return { hinweis: "Kennzahlen, keine Bewertung; null = Datenlücke. Fahrzeiten mit Regelgeschwindigkeiten.", gemeinden: r.slice(0, i.anzahl || 30) }; } },
  { name: "wassertiefen_abfragen", description: "Fragt die amtlichen Wassertiefen (cm) der Hochwassergefahrenkarten RLP (HQ10, HQ100, HQextrem) und der Sturzflutgefahrenkarten (Starkregen SRI 7 und SRI 10) an einer Stelle ab: entweder Koordinate oder Name einer Einrichtung aus der Datenbasis. Höchstwert im Umkreis von 12 m (Wasser am Gebäude).", input_schema: { type: "object", properties: { lat: { type: "number" }, lon: { type: "number" }, einrichtung: { type: "string", description: "Name, z. B. 'Altenzentrum St. Josef Betzdorf'" } } },
    run: async i => { let lat = i.lat, lon = i.lon, name = null; if (i.einrichtung && lat == null) { const r = suche(i.einrichtung, { limit: 5 }).find(x => x._lat != null); if (!r) return { fehler: "Einrichtung ohne Koordinate oder nicht gefunden" }; lat = r._lat; lon = r._lon; name = r.name; } if (lat == null) return { fehler: "lat/lon oder einrichtung angeben" }; const w = await live.wassertiefen(lat, lon); return { ort: name || `${lat}, ${lon}`, stelle: w.stelle, abfrage: w.zeit, wassertiefen_cm: Object.fromEntries(w.werte.map(x => [x.n, x.cm])), hinweis: "null = an dieser Stelle kein Wasser laut Gefahrenkarte. Gefahrenkarte, keine Vorhersage." }; } },
  { name: "lagewissen_lesen", description: "Liest das Lagewissen der aktiven Lage: Meldungen mit Verlässlichkeit, beschriebene Einträge der Lagekarte (Sperrungen, Gefahrenbereiche, Notizen), erledigte Aufgaben mit Ergebnis und Kosten, Aufgabenstände, Entscheidungen, Brückenbefunde, Mess- und Warnwerte, Veröffentlichungen. Neueste zuerst. Optional mit Suchtext.", input_schema: { type: "object", properties: { suchtext: { type: "string" }, arten: { type: "array", items: { type: "string", enum: lagewissen.ARTEN } }, max: { type: "integer" } } },
    run: async i => { if (!einstellung("aktiveLage")) return { hinweis: "Keine Lage aktiv." }; if (i.suchtext) return (await lagewissen.suchen(i.suchtext, einstellung("aktiveLage"), Math.min(i.max || 15, 40), { nurTreffer: true })).map(e => ({ zeit: e.zeit, art: e.art, verlaesslichkeit: e.verlaesslichkeit, einheit: e.einheit, titel: e.titel, text: (e.text || "").slice(0, 600), quelle: e.quelle })); return { text: await lagewissen.wissenText(einstellung("aktiveLage"), { max: Math.min(i.max || 60, 120), arten: i.arten?.length ? i.arten : null }) }; } },
  { name: "aufgaben_lesen", description: "Liest die Aufgaben der aktiven Lage mit Einheit, Status, Ablauf (Schritte mit Erledigungszeit, z. B. bestellt, geliefert), Frist, Ort, geschätzten Kosten und Chronologie. Jede Einheit sieht alle Aufgaben; ändern darf nur die zuständige Einheit.", input_schema: { type: "object", properties: { einheit: { type: "string", description: "Kürzel der Einheit, z. B. VERSORG; leer = alle" }, nur_offene: { type: "boolean" }, nummer: { type: "integer", description: "nur diese Aufgabennummer, dann mit voller Chronologie" } } },
    run: async i => { const lageId = einstellung("aktiveLage"); if (!lageId) return { hinweis: "Keine Lage aktiv." }; let a = await aufgabe.aufgabenDerLage(lageId); if (i.nummer) a = a.filter(x => x.nr === i.nummer); if (i.einheit) a = a.filter(x => aufgabe.einheitDer(x) === i.einheit); if (i.nur_offene) a = a.filter(aufgabe.offen); return { meine_einheit: aufgabe.meineEinheit(), aufgaben: aufgabe.ordnen(a).slice(0, 80).map(x => ({ nr: x.nr, titel: x.titel, einheit: aufgabe.einheitDer(x), status: x.status, stand: aufgabe.standKurz(x), ablauf: vorlage(x.vorlage).name, schritte: (x.schritte || []).map(s => ({ schritt: s.titel, erledigt: s.erledigt || null, von: s.von || undefined, notiz: s.notiz || undefined })), prio: x.prio, schutzziel: x.schutzziel, frist: x.frist, ueberfaellig: aufgabe.ueberfaellig(x), ort: x.ort?.name, lieferung_von: x.vonOrt?.name, kosten_netto_geschaetzt: x.kosten?.netto, kosten_positionen: i.nummer ? x.kosten?.positionen : undefined, ergebnis: x.ergebnis, beginn: aufgabe.beginn(x), chronologie: i.nummer ? aufgabe.chronik(x) : aufgabe.chronik(x).slice(-3) })) }; } },
  { name: "hinweise_und_vorschau", description: "Liest die vom Programm berechneten Hinweise und Auswirkungen zwischen den Einheiten (z. B. Lieferweg einer Bestellung durch umgestürzte Bäume gesperrt, überschrittene Frist, Abhängigkeit von einer anderen Aufgabe, neue Meldung am Ort einer Aufgabe) und die Vorschau (was bald zu tun sein kann).", input_schema: { type: "object", properties: { einheit: { type: "string", description: "Kürzel der Einheit; leer = eigene Einheit" } } },
    run: async i => { await auswirkungen.pruefen(); const e = i.einheit || aufgabe.meineEinheit() || null; return { einheit: e, hinweise: auswirkungen.fuerEinheit(e).slice(0, 30).map(h => ({ stufe: h.stufe, titel: h.titel, text: h.text, zeit: h.zeit, art: h.art })), vorschau: auswirkungen.vorschauFuer(e).slice(0, 20).map(v => ({ wann: v.wann, titel: v.titel, text: v.text })), hinweis: "Stufe 3 = rot (sofort klären), 2 = gelb, 1 = zur Kenntnis. Vorschau = Annahmen aus Fristen, Abläufen und Regelprognose, keine Vorhersage." }; } },
  { name: "empfehlung_zu_aufgabe", description: "Liefert zu einer Aufgabe die Empfehlungen des Programms aus der Datenbasis: nächster Schritt, mögliche Lieferanten, Betriebe mit Gerät, Hallen, schutzbedürftige Einrichtungen in der Nähe, Brücken mit Grenzen, Lieferweg.", input_schema: { type: "object", properties: { nummer: { type: "integer" } }, required: ["nummer"] },
    run: async i => { const a = (await aufgabe.aufgabenDerLage(einstellung("aktiveLage"))).find(x => x.nr === i.nummer); return a ? { aufgabe: `#${a.nr} ${a.titel}`, empfehlungen: empfehlungText(a) } : { fehler: "Aufgabe nicht gefunden" }; } },
  { name: "aufgaben_vorschlagen", description: "Legt Aufgabenvorschläge für den Stab an. Vorschläge für die eigene Einheit des Nutzers übernimmt er mit einem Klick als Aufgabe; Vorschläge für andere Einheiten gehen als Anfrage an diese Einheit. Nutze dies immer, wenn du Aufgaben empfiehlst.", input_schema: { type: "object", properties: { aufgaben: { type: "array", items: { type: "object", properties: { titel: { type: "string" }, beschreibung: { type: "string" }, schutzziel: { type: "integer", minimum: 1, maximum: 6 }, prio: { type: "string", enum: ["sofort", "2h", "24h"] }, einheit: { type: "string", enum: EINHEITEN.map(e => e.id), description: "Zuständige Einheit des Stabes" }, funktion: { type: "string" }, ressourcen: { type: "string" }, rechtsgrundlage: { type: "string" } }, required: ["titel", "schutzziel", "prio", "einheit"] } } }, required: ["aufgaben"] },
    run: (i, ctx) => { ctx.vorschlaege.push(...i.aufgaben); return { ergebnis: `${i.aufgaben.length} Vorschläge angelegt. Der Stab entscheidet über die Übernahme.` }; } },
];

const PROGRAMM = `

Das Programm (Stabsportal), in dem du arbeitest:
- Jeder Arbeitsplatz gehört zu genau einer Einheit des Stabes (${EINHEITEN.map(e => `${e.id} = ${e.name}`).join("; ")}). Jeder sieht alle Aufgaben; anlegen und ändern darf man nur Aufgaben der eigenen Einheit. Was eine andere Einheit tun soll, geht als Anfrage an diese Einheit, die annimmt oder ablehnt. Empfiehlst du Aufgaben, ordne jede genau einer Einheit zu (Feld funktion oder einheit im Werkzeug aufgaben_vorschlagen).
- Jede Aufgabe hat einen Ablauf mit Schritten (z. B. Verpflegung: Bedarf geklärt, bestellt, Lieferung bestätigt, geliefert, ausgegeben), eine Chronologie, eine Frist und automatisch geschätzte Kosten. Der Abschluss erfolgt per Klick mit Rückfrage und Ergebnistext; Abgeschlossenes steht im Lagewissen und im Lagebericht.
- Das Programm berechnet Auswirkungen zwischen den Einheiten (Werkzeug hinweise_und_vorschau), etwa wenn eine Sperrung auf der Lagekarte den Lieferweg einer Bestellung trifft. Berücksichtige diese Hinweise bei jeder Empfehlung.
- Lagewissen = alles, was in der aktiven Lage bekannt ist (Werkzeug lagewissen_lesen). Lies es, bevor du zur Lage antwortest. Trenne bestätigt, unbestätigt, Annahme.
- Antworte auf Bedienfragen aus der folgenden Funktionsübersicht und nenne den Menüweg. Erfinde keine Funktionen.

Funktionsübersicht des Programms:
`;
let rolleVoll = null;
async function systemPrompt() {
  if (rolleVoll === null) rolleVoll = (await kvGet("rollenbeschreibung")) || "";
  const ba = einstellung("betriebsart", "Vorsorge");
  const fn = einstellung("funktion", "");
  const einheit = EINHEITEN.find(e => e.id === einstellung("meineEinheit", ""));
  const jetzt = new Date().toLocaleString("de-DE", { dateStyle: "full", timeStyle: "short" });
  const daten = DB.geladen ? `Interne Datenbasis geladen (${Object.values(DB.kat).reduce((s, a) => s + a.length, 0)} Einträge, Quelle ${DB.meta?.quelle || "?"}, Stand ${DB.meta?.geladen || "?"}).` : "ACHTUNG: Die interne Datenbasis ist an diesem Arbeitsplatz nicht geladen. Sage das zu Beginn.";
  return [
    { type: "text", text: ROLLE_KURZ + PROGRAMM + hilfeText() + (rolleVoll ? "\n\nVollständige Rollenbeschreibung (maßgeblich):\n" + rolleVoll : ""), cache_control: { type: "ephemeral" } },
    { type: "text", text: `Aktuell: ${jetzt}. Betriebsart: ${ba}${ba === "Übung" ? " – setze ÜBUNG über jede Ausgabe. Alle Mess- und Warnwerte dieser Lage sind fiktive Übungswerte; verwende keine echten aktuellen Wetter-, Pegel- oder Warnwerte und kennzeichne jeden Wert als fiktiv" : ""}. Der Nutzer arbeitet für die Einheit ${einheit ? `${einheit.name} (${einheit.id})` : "noch nicht festgelegt"}${einstellung("nutzer", "") ? ", Name " + einstellung("nutzer", "") : ""}, Stabsfunktion: ${fn || "nicht angegeben"}. ${einstellung("aktiveLage") ? "Es ist eine Lage aktiv." : "Es ist keine Lage aktiv."} ${daten}` },
  ];
}

// Ein Gesprächsschritt mit Werkzeugschleife. verlauf = bisherige messages (wird ergänzt).
export async function fragen(verlauf, frage, { onText = () => {}, onWerkzeug = () => {}, signal } = {}) {
  const c = client();
  const tools = WERKZEUGE.map(({ run, ...t }) => t);
  if (einstellung("kiInternet", true) && einstellung("betriebsart") !== "Übung") tools.push({ type: "web_search_20260318", name: "web_search", max_uses: 5, user_location: { type: "approximate", country: "DE", region: "Rheinland-Pfalz", city: "Altenkirchen" } });
  const ctx = { vorschlaege: [] };
  verlauf.push({ role: "user", content: frage });
  const system = await systemPrompt();
  let fallback = true, text = "";
  for (let runde = 0; runde < 14; runde++) {
    const params = { model: einstellung("modell", "claude-fable-5-2"), max_tokens: 32000, system, tools, messages: verlauf, thinking: { type: "adaptive" }, output_config: { effort: einstellung("effort", "high") } };
    let msg;
    try {
      const stream = fallback
        ? c.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, { signal })
        : c.messages.stream(params, { signal });
      stream.on("text", d => { text += d; onText(text); });
      msg = await stream.finalMessage();
    } catch (e) {
      if (fallback && e?.status === 400 && /fallback/i.test(String(e.message))) { fallback = false; runde--; continue; }
      throw e;
    }
    verlauf.push({ role: "assistant", content: msg.content });
    if (msg.stop_reason === "refusal") { text += "\n\n(Die KI hat diese Anfrage abgelehnt.)"; onText(text); break; }
    if (msg.stop_reason === "pause_turn") continue;
    if (msg.stop_reason !== "tool_use") break;
    const ergebnisse = [];
    for (const b of msg.content.filter(b => b.type === "tool_use")) {
      const w = WERKZEUGE.find(x => x.name === b.name);
      onWerkzeug(b.name, b.input);
      try {
        if (!w) throw new Error("unbekanntes Werkzeug");
        if (!DB.geladen && !["externe_lage_abrufen", "lagestand_lesen", "aufgaben_vorschlagen", "lagewissen_lesen", "aufgaben_lesen", "hinweise_und_vorschau"].includes(b.name)) throw new Error("Interne Datenbasis an diesem Arbeitsplatz nicht geladen");
        const out = await w.run(b.input || {}, ctx);
        ergebnisse.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out).slice(0, 60000) });
      } catch (e) {
        ergebnisse.push({ type: "tool_result", tool_use_id: b.id, content: "Fehler: " + (e.message || e), is_error: true });
      }
    }
    verlauf.push({ role: "user", content: ergebnisse });
    text += "\n\n";
  }
  return { text, vorschlaege: ctx.vorschlaege };
}
