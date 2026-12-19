// Regelbasierte Lageauswertung nach Rollenbeschreibung (Abschnitte 2, 13 bis 21, 25).
// Arbeitet ohne KI und ohne Internet allein mit der internen Datenbasis.
import { DB, gemeindeVonPunkt, orteErkennen, strassenErkennen, strassenAbschnitt, inGemeinden, imUmkreis, nahePolylinie, kurzprofil, gemeinde, eintragText } from "./datenbasis.js";
import { norm, distKm, datumZeit, zeit as uhr } from "./util.js";
import { kaskaden } from "./kaskaden.js";
import { netzVerfuegbar, sperrKanten, erreichbarkeit } from "./netz.js";

export const SCHUTZZIELE = {
  1: "Leben retten und Gesundheit schützen",
  2: "Menschen schützen, die sich nicht selbst helfen können",
  3: "Lebenswichtige Versorgung sichern",
  4: "Handlungsfähigkeit erhalten",
  5: "Tiere, Umwelt, Sachwerte schützen",
  6: "Rückkehr in den Normalbetrieb",
};
export const PRIO = { sofort: { label: "sofort", min: 30, rang: 0 }, "2h": { label: "binnen 2 Stunden", min: 120, rang: 1 }, "24h": { label: "binnen 24 Stunden", min: 1440, rang: 2 } };
export const STATUS = ["Offen", "In Bearbeitung", "In Klärung", "Wartet auf Rückmeldung", "Abgeschlossen", "Verworfen"];
export const FUNKTIONEN = [
  "Leitung Verwaltungsstab", "Gesamtleitung (Landrat)", "Koordinierungsgruppe: Innerer Dienst", "Koordinierungsgruppe: Lage und Dokumentation",
  "Bevölkerungsinformation und Medienarbeit", "Ordnung und Katastrophenschutz", "Gesundheit", "Soziales und Jugend", "Umwelt und Wasser", "Schulen",
  "Zentrale Dienste (Personal, IT, Finanzen)", "Verbindungsperson Technische Einsatzleitung", "Verbindungsperson Verbandsgemeinde", "Verbindungsperson Polizei",
  "Versorger (ereignisspezifisch)", "Straßenbaulastträger / LBM", "Forstamt", "Wirtschaftsförderung (Betriebsdatenbank)", "Veterinäramt", "noch nicht zugewiesen",
];

// Stabseinheiten (eigene, bewusst schlanke Gliederung nach dem Muster der Verwaltungsstäbe in RLP:
// Leitung, Koordinierungsgruppe mit Lage/Dokumentation, Bevölkerungsinformation, Innerer Dienst,
// dazu ereignisspezifische Fachbereiche und Verbindungspersonen). Jede Stabsfunktion gehört genau einer Einheit.
export const EINHEITEN = [
  { id: "LTG", kurz: "Leitung", name: "Leitung", farbe: "#001b28", zweck: "Gesamtleitung (Landrat) und Leitung Verwaltungsstab: Entscheidungen, Prioritäten, Freigaben", funktionen: ["Gesamtleitung (Landrat)", "Leitung Verwaltungsstab"] },
  { id: "LAGE", kurz: "Lage", name: "Lage und Dokumentation", farbe: "#455a64", zweck: "Lagebild, Lagekarte, Lagebericht, Stabstagebuch, Meldungseingang", funktionen: ["Koordinierungsgruppe: Lage und Dokumentation"] },
  { id: "PRESSE", kurz: "Presse", name: "Bevölkerungsinformation und Presse", farbe: "#7b1fa2", zweck: "Warnung, Pressemitteilungen, soziale Medien, Bürgertelefon", funktionen: ["Bevölkerungsinformation und Medienarbeit"] },
  { id: "INNEN", kurz: "Innerer Dienst", name: "Innerer Dienst, Personal, Finanzen", farbe: "#5d4037", zweck: "Stabsbetrieb, Personal, IT, Beschaffung, Verträge, Kosten", funktionen: ["Koordinierungsgruppe: Innerer Dienst", "Zentrale Dienste (Personal, IT, Finanzen)"] },
  { id: "ORDNUNG", kurz: "Ordnung", name: "Ordnung und Sicherheit", farbe: "#b71c1c", zweck: "Katastrophenschutz, Ordnungsrecht, Straßen und Verkehr", funktionen: ["Ordnung und Katastrophenschutz", "Straßenbaulastträger / LBM"] },
  { id: "GESUND", kurz: "Gesundheit", name: "Gesundheit, Soziales, Betreuung", farbe: "#ad1457", zweck: "Gesundheitsamt, Pflege, Menschen mit Behinderungen, Schulen, Kitas, Unterbringung und Verpflegung", funktionen: ["Gesundheit", "Soziales und Jugend", "Schulen"] },
  { id: "VERSORG", kurz: "Versorgung", name: "Versorgung, Infrastruktur, Logistik", farbe: "#00838f", zweck: "Strom, Wasser, Telekommunikation, Kraftstoff, Gerät und Unternehmen", funktionen: ["Versorger (ereignisspezifisch)", "Wirtschaftsförderung (Betriebsdatenbank)", "Forstamt"] },
  { id: "UMWELT", kurz: "Umwelt", name: "Umwelt, Wasser, Veterinär", farbe: "#2e7d32", zweck: "Gewässer, Gefahrstoffe, Tierseuchen, Landwirtschaft", funktionen: ["Umwelt und Wasser", "Veterinäramt"] },
  { id: "VERB", kurz: "Verbindung", name: "Verbindungspersonen", farbe: "#1565c0", zweck: "Technische Einsatzleitung, Verbandsgemeinden, Polizei, Bundeswehr", funktionen: ["Verbindungsperson Technische Einsatzleitung", "Verbindungsperson Verbandsgemeinde", "Verbindungsperson Polizei"] },
];
export function einheitVon(x) {
  if (!x) return null;
  return EINHEITEN.find(e => e.id === x || e.name === x) || EINHEITEN.find(e => e.funktionen.includes(x)) || null;
}
export const AUFTRAGSART = {
  Aufgabe: "Aufgabe: Ziel vorgegeben, Weg frei",
  Auftrag: "Auftrag: konkrete Arbeit mit Rückmeldung",
  Anweisung: "Anweisung der Leitung: verbindlich, Empfang bestätigen",
  Information: "Information: zur Kenntnis, keine Handlung",
};

const SZENARIEN = [
  { id: "hochwasser", label: "Hochwasser", re: /hochwasser|ueberflut|ueberschwemm|pegel|ueber die ufer|ausufer|sieg steigt|wasser steigt|land unter/ },
  { id: "starkregen", label: "Starkregen / Sturzflut", re: /starkregen|unwetter|wolkenbruch|sturzflut|heftige[rn]? regen|regenfaelle|gewitter/ },
  { id: "hangrutsch", label: "Hangrutsch / Erdfall", re: /hang|rutsch|mure|erdfall|tagesbruch|abgerutscht|absack|unterspuel|boeschung|gesteinsbrocken|felssturz|steinschlag/ },
  { id: "sperrung", label: "Straßensperrung / Verkehr", re: /gesperrt|sperrung|versperrt|blockiert|unpassierbar|nicht (mehr )?befahrbar|verschuettet|umleitung|vollsperr/ },
  { id: "strom", label: "Stromausfall", re: /strom|blackout|netzausfall|trafo|umspann|energieversorgung/ },
  { id: "wasser", label: "Trinkwasser", re: /trinkwasser|wasserversorgung|verunreinig|keime|abkoch|wasserrohrbruch|hochbehaelter/ },
  { id: "brand", label: "Brand / Vegetationsbrand", re: /brand|feuer|rauch|flammen|waldbrand|vegetationsbrand|flaechenbrand/ },
  { id: "gefahrstoff", label: "Gefahrstoff", re: /gefahrstoff|chemie|chemikal|austritt|gasaustritt|leck|ammoniak|chlor|oel ?spur|heizoel|abc/ },
  { id: "manv", label: "Viele Verletzte (MANV)", re: /verletzt|manv|massenanfall|tote |todesopfer|verschuettete personen/ },
  { id: "hitze", label: "Hitze", re: /hitze|tropennacht|hitzewelle|grad celsius|ueber 3\d ?grad|35 ?grad/ },
  { id: "sturm", label: "Sturm / Schnee / Eis", re: /sturm|orkan|boeen|umgestuerzt|baeume|schnee|glatteis|eisregen|glaette/ },
  { id: "tk", label: "Ausfall Telekommunikation / IT", re: /mobilfunk|telefon(netz)?.*ausf|festnetz|internet|it-ausfall|cyber|notruf.*(nicht|ausfall)/ },
  { id: "evakuierung", label: "Evakuierung / Räumung", re: /evaku|raeumung|raeumen|in sicherheit bringen/ },
  { id: "polizei", label: "Polizeiliche Lage", re: /amok|bedroh|geisel|gewalttat|schuesse|anschlag|terror/ },
  { id: "bahn", label: "Bahn", re: /bahn|zug|gleis|stellwerk|siegstrecke/ },
  { id: "einsturz", label: "Gebäudeeinsturz", re: /einsturz|eingestuerzt|statik|gebaeudeschaden/ },
  { id: "tierseuche", label: "Tierseuche / Pandemie", re: /seuche|schweinepest|gefluegelpest|pandemie|infektion/ },
];

const BAGGER_RE = /erdbau|tiefbau|abbruch|bauunternehmen|garten- und landschaftsbau|kran|hebetechnik|geraeteverleih|abschlepp/;
const BUS_RE = /personenbefoerderung|bus/;
const TRANSPORT_RE = /transport|spedition|lkw/;
const FORST_RE = /forstunternehmen/;
const LANDW_RE = /landwirtschaft/;
const PUMPE_RE = /sanitaer|pumpe|brunnenbau/;
const ELEKTRO_RE = /elektro|notstrom|veranstaltungstechnik/;

function stationaer(r) { return /heim|stationär|behinderung|hospiz|wohn/i.test(`${r.unterkategorie} ${r.art}`) && !/ambulant|pflegedienst|stützpunkt/i.test(`${r.unterkategorie} ${r.art}`); }
function ambulant(r) { return /ambulant|pflegedienst/i.test(`${r.unterkategorie} ${r.art}`); }
const zahl = v => parseInt(String(v || "").replace(/\D/g, "")) || 0;
const kurz = r => `${r.name}${r.ortsgemeinde ? " (" + r.ortsgemeinde + ")" : ""}`;
const liste = (rows, n = 6) => rows.length ? rows.slice(0, n).map(kurz).join("; ") + (rows.length > n ? ` und ${rows.length - n} weitere` : "") : "";

function umstaende(t) {
  const d = new Date(t), hh = d.getHours(), wt = d.getDay(), m = d.getMonth() + 1;
  const u = [];
  const nacht = hh >= 22 || hh < 6;
  const schulzeit = wt >= 1 && wt <= 5 && hh >= 7 && hh < 16;
  if (nacht) u.push("Nacht: Menschen schlafen und lesen keine Warn-App. Sirenen, Cell Broadcast und Lautsprecherfahrzeuge erwägen. Evakuierungen bei Dunkelheit sind riskanter.");
  if (schulzeit) u.push("Schul- und Arbeitszeit: Kinder sind in Schulen und Kitas, Eltern am Arbeitsplatz. Schülerverkehr und Zusammenführung von Familien mitplanen.");
  if (wt === 0 || wt === 6) u.push("Wochenende: Verwaltung und Betriebe schwerer erreichbar, Campingplätze und Veranstaltungen voller.");
  if (m === 12 || m <= 2) u.push("Winter: Unterkünfte müssen beheizt sein, Stromausfall wird schneller lebensbedrohlich, Straßen schlechter befahrbar, früh dunkel.");
  if (m >= 6 && m <= 8) u.push("Sommer: Hitze, Trinkwasserbedarf, Waldbrandgefahr.");
  return { liste: u, nacht, schulzeit, wochenende: wt === 0 || wt === 6, winter: m === 12 || m <= 2 };
}

let aufgNr = 0;
function A(titel, { sz = 4, prio = "2h", funktion = "noch nicht zugewiesen", text = "", res = "", recht = "", bezug = [], kat = "" } = {}) {
  return { titel, beschreibung: text, schutzziel: sz, prio, funktion, einheit: einheitVon(funktion)?.id || null, ressourcen: res, rechtsgrundlage: recht, bezug, kategorie: kat, _n: aufgNr++ };
}

export function auswerten({ text, agsManuell = [], punkt = null, radiusKm = 2, zeitpunkt = new Date().toISOString(), betriebsart = "Einsatz", live = null }) {
  agsManuell = [].concat(agsManuell || []);   // auch ein einzelner Schlüssel oder ein leerer Wert ist zulässig
  aufgNr = 0;
  const t = norm(text);
  const sz = SZENARIEN.filter(s => s.re.test(t));
  const szIds = new Set(sz.map(s => s.id));
  const strassen = strassenErkennen(text);
  if (strassen.length && !szIds.has("sperrung") && /sperr|blockier|unpassier|befahr/.test(t)) szIds.add("sperrung");

  // Orte
  let orte = orteErkennen(text);
  for (const a of agsManuell) if (!orte.some(o => o.ags === a)) { const g = gemeinde(a); if (g) orte.push({ ags: a, name: g.name, art: "manuell" }); }
  const ags = [...new Set(orte.map(o => o.ags))];
  const profile = ags.map(kurzprofil).filter(Boolean);

  // Räumlicher Bezug: Straßenabschnitt, Punkt oder Ortsmitten
  const abschnitte = strassen.map(b => strassenAbschnitt(b, orte)).filter(Boolean);
  const umfeld = new Map();
  const add = rows => rows.forEach(r => { const k = r.kennung || r.name; if (!umfeld.has(k) || (r._dist ?? 99) < (umfeld.get(k)._dist ?? 99)) umfeld.set(k, r); });
  for (const ab of abschnitte) for (const s of ab.segmente) add(nahePolylinie(s, 0.6));
  if (punkt) add(imUmkreis(punkt.lat, punkt.lon, radiusKm));
  add(inGemeinden(ags));
  const alle = [...umfeld.values()];
  const kat = k => alle.filter(r => r._kat === k);
  const naheStrasse = abschnitte.length ? new Set(abschnitte.flatMap(ab => ab.segmente.flatMap(s => nahePolylinie(s, 0.6).map(r => r.kennung)))) : new Set();

  const krh = kat("KRH"), pflS = kat("PFL").filter(stationaer), pflA = kat("PFL").filter(ambulant);
  const dialyse = kat("GES").filter(r => /dialyse/i.test(`${r.name} ${r.art} ${r.fachrichtung} ${r.unterkategorie}`));
  const apotheken = kat("GES").filter(r => /apothek/i.test(`${r.name} ${r.unterkategorie}`));
  const aerzte = kat("GES").filter(r => /arzt|praxis|medizin/i.test(`${r.unterkategorie} ${r.art}`));
  const schulen = kat("SCH"), kitas = kat("KIT"), unt = kat("UNT"), anl = kat("ANL"), tnk = kat("TNK"), ris = kat("RIS"), fw = kat("FW");
  const lebensm = kat("ALL").filter(r => /lebensmittel|markt|supermarkt|discount|baeck|bäck|metzg/i.test(`${r.unterkategorie} ${r.art} ${r.name}`));
  const ver = kat("VER");
  const verNah = abschnitte.length ? ver.filter(r => naheStrasse.has(r.kennung)) : punkt ? ver.filter(r => r._dist != null && r._dist < Math.min(radiusKm, 1)) : [];
  const versorgerWerke = (DB.kat.VER || []).filter(r => !r.lat && ags.some(a => (r.netzgebiet_ags || "").includes(a) || r.ags === a || (r.verbandsgemeinde && profile.some(p => p.g.verbandsgemeinde === r.verbandsgemeinde))));
  const einwohner = profile.reduce((s, p) => s + (p.einwohner || 0), 0);
  const ue80 = profile.reduce((s, p) => s + (parseInt(p.ue80) || 0), 0);
  const pflPlaetze = pflS.reduce((s, r) => s + zahl(r.plaetze), 0);
  const schueler = schulen.reduce((s, r) => s + zahl(r.schuelerzahl), 0);
  const kitaPl = kitas.reduce((s, r) => s + zahl(r.plaetze), 0);
  const u = umstaende(zeitpunkt);
  const vgs = [...new Set(profile.map(p => p.g.verbandsgemeinde))];
  const netz = [...new Set(profile.map(p => p.netzStrom && String(p.netzStrom.netzbetreiber_strom_haeufigster || '').replace(/ \(SNB\d+\)/, '')).filter(Boolean))];

  // Ressourcen aus der Betriebsdatenbank, nach Entfernung
  const ref = punkt || (abschnitte[0] ? { lat: abschnitte[0].punkte[0][0], lon: abschnitte[0].punkte[0][1] } : profile[0] ? { lat: profile[0].g.lat, lon: profile[0].g.lon } : null);
  const btr = (re) => (DB.kat.BTR || []).filter(r => r.pruefstatus !== "aufgehoben" && re.test(norm(`${r.ressourcenart} ${r.branche} ${r.geraet_fahrzeuge}`)))
    .map(r => ({ ...r, _dist: ref && r._lat != null ? distKm(ref.lat, ref.lon, r._lat, r._lon) : 99 })).sort((a, b) => a._dist - b._dist);
  const ressourcen = {
    bagger: btr(BAGGER_RE).slice(0, 15), busse: btr(BUS_RE).slice(0, 10), transport: btr(TRANSPORT_RE).slice(0, 8),
    forst: btr(FORST_RE).slice(0, 8), landwirtschaft: btr(LANDW_RE).slice(0, 8), pumpen: btr(PUMPE_RE).slice(0, 8), notstrom: btr(ELEKTRO_RE).slice(0, 8),
  };
  const thw = [...(DB.kat.HIO || []).filter(r => /thw/i.test(r.name + r.organisation)), ...(DB.extra?.HIO_thw_einheitenkatalog ? [] : [])];

  // --- Aufgaben ---
  const auf = [];
  const VG = vgs.length ? vgs.join(", ") : "betroffene Verbandsgemeinde";
  auf.push(A(`Verbandsgemeinde ${VG} einbinden, Ortsbürgermeister über die VG unterrichten`, { sz: 4, prio: "sofort", funktion: "Verbindungsperson Verbandsgemeinde", text: `Rolle 4.2: Die VG ist als Erste einzubinden (Einsatzleitung nach § 36 LBKG bei der Wehrleitung der VG). Ortsbürgermeister: ${profile.map(p => p.ob ? p.g.name + ": " + p.ob : p.g.name + ": siehe Amtsträger-Datei").join("; ") || "Ort noch nicht bestimmt"}.`, recht: "§ 36 LBKG" }));
  auf.push(A("Lage mit der Technischen Einsatzleitung abgleichen: Schadensgebiet, Gefahrenbereich, verletzte oder eingeschlossene Personen", { sz: 1, prio: "sofort", funktion: "Verbindungsperson Technische Einsatzleitung", text: "Bestätigte Tatsachen von unbestätigten Meldungen trennen. Fragen: Sind Menschen verschüttet, eingeschlossen oder abgeschnitten? Wo liegt der Gefahrenbereich? Was ist schon veranlasst?", recht: "§§ 36, 37 LBKG" }));
  auf.push(A("Erstes Pressestatement in drei Sätzen freigeben (Was wir wissen. Was wir tun. Wann wir wieder informieren.)", { sz: 1, prio: "sofort", funktion: "Bevölkerungsinformation und Medienarbeit", text: "Entwurf liegt im Bereich Texte. Freigabe durch Gesamtleitung und Pressestelle.", recht: "§§ 40, 41 LBKG" }));
  auf.push(A("Stabstagebuch und Lagekarte führen, nächste Lagebesprechung ansetzen (spätestens 30 Minuten nach Arbeitsaufnahme)", { sz: 4, prio: "sofort", funktion: "Koordinierungsgruppe: Lage und Dokumentation" }));

  // Zeitkritische Gruppen zuerst (Rolle 15.2)
  if (krh.length) auf.push(A(`Erreichbarkeit und Betrieb der Klinik(en) sichern: ${liste(krh)}`, { sz: 1, prio: "sofort", funktion: "Gesundheit", text: `Leitstelle Montabaur über Sperrungen und Umfahrungen informieren lassen, Anfahrtszeiten des Rettungsdienstes prüfen. Klinik fragen: Personalanfahrt, Lieferungen (Sauerstoff, Medikamente, Blutkonserven), Notstrom. Ausweichkliniken außerhalb des Kreises mitdenken.${krh.some(r => naheStrasse.has(r.kennung)) ? " Klinik liegt unmittelbar am betroffenen Straßenabschnitt." : ""}`, bezug: krh.map(r => r.kennung), kat: "KRH" }));
  else if (szIds.has("sperrung") || szIds.has("hochwasser")) auf.push(A("Auswirkung auf Rettungswege und Klinikanfahrten prüfen (Leitstelle Montabaur)", { sz: 1, prio: "sofort", funktion: "Gesundheit", text: "Rettungsdienst-Anfahrtszeiten für die abgeschnittenen oder umgeleiteten Ortslagen abfragen, ggf. Vorhaltung umsetzen lassen (Entscheidung Rettungsdienst)." }));
  if (pflS.length) auf.push(A(`Stationäre Einrichtungen informieren und Versorgung prüfen: ${liste(pflS)}`, { sz: 2, prio: szIds.has("hochwasser") || szIds.has("hangrutsch") || szIds.has("evakuierung") ? "sofort" : "2h", funktion: "Soziales und Jugend", text: `Plätze laut Datenbasis zusammen: ${pflPlaetze || "unbekannt"}. Fragen: nicht gehfähige Bewohner, Beatmung, Notstrom, Personalanfahrt trotz Sperrung, Lieferungen. Bei Räumungsbedarf: Transportart je Bewohner (gehfähig, sitzend, liegend).`, bezug: pflS.map(r => r.kennung), kat: "PFL" }));
  if (pflA.length) auf.push(A(`Ambulante Pflegedienste: Touren über Umleitungen, Klienten hinter der Sperrung ermitteln (${pflA.length} Dienste)`, { sz: 2, prio: "2h", funktion: "Soziales und Jugend", text: liste(pflA, 10) + ". Klienten mit Beatmung, Heimdialyse oder täglicher Insulingabe zuerst.", bezug: pflA.map(r => r.kennung), kat: "PFL" }));
  if (dialyse.length) auf.push(A(`Dialyse-Patienten: Fahrten zu ${liste(dialyse)} sichern`, { sz: 2, prio: "2h", funktion: "Gesundheit", text: "Dialysetermine dulden keinen Ausfall. Fahrdienste über Umleitungen informieren lassen.", bezug: dialyse.map(r => r.kennung) }));
  else if (ags.length) auf.push(A("Dialyse- und Heimbeatmungspatienten im Gebiet ermitteln (über Pflegedienste, Dialysezentren außerhalb)", { sz: 2, prio: "2h", funktion: "Gesundheit", text: "In der Datenbasis ist für die betroffenen Gemeinden kein Dialysezentrum erfasst. Lücke." }));
  if (schulen.length || kitas.length) auf.push(A(`Schulen und Kitas: ${u.schulzeit ? "laufenden Betrieb und Heimweg" : "Schülerbeförderung des nächsten Schultags"} abstimmen`, { sz: 2, prio: u.schulzeit ? "sofort" : "24h", funktion: "Schulen", text: `${schulen.length} Schulen (${schueler || "?"} Schüler laut Datenbasis), ${kitas.length} Kitas (${kitaPl || "?"} Plätze). Schulträger, Schulaufsicht (ADD) und Busunternehmen einbinden. Schulen: ${liste(schulen)}.`, bezug: [...schulen, ...kitas].map(r => r.kennung), kat: "SCH" }));
  if (ue80) auf.push(A(`Ältere und hilfsbedürftige Menschen erreichen (rund ${ue80} Personen über 80 Jahre in den betroffenen Gemeinden, geschätzt)`, { sz: 2, prio: "2h", funktion: "Soziales und Jugend", text: "Über Ortsbürgermeister, Pflegedienste und Nachbarschaftshilfe. In Warn- und Pressetexten um Nachbarschaftshilfe bitten." }));

  // Szenario-Aufgaben
  if (szIds.has("hangrutsch")) {
    auf.push(A("Gefahrenbereich am Hang räumen lassen und Betretungsverbot vorbereiten (Entscheidung Einsatzleitung)", { sz: 1, prio: "sofort", funktion: "Ordnung und Katastrophenschutz", text: "Prüfen: Wohnhäuser oberhalb und unterhalb der Rutschung, Fahrzeuge oder Personen unter Erdmassen, weitere Bewegung des Hangs bei anhaltendem Regen.", recht: "§ 37 LBKG (Sperrung, Platzverweis, Evakuierung durch Einsatzleitung)" }));
    auf.push(A("Landesamt für Geologie und Bergbau (LGB) und Statiker hinzuziehen, Hang beurteilen lassen", { sz: 1, prio: "sofort", funktion: "Umwelt und Wasser", text: "Rolle 19 (Erdfall, Hangrutsch). Fragen: Ist mit Nachrutschen zu rechnen? Welche Sicherung ist nötig? Ab wann ist eine Räumung der Straße gefahrlos? Altbergbau im Raum Herdorf, Daaden, Kirchen beachten." }));
    auf.push(A("Versorgungsleitungen im Rutschbereich bei den Netzbetreibern abfragen (Strom, Gas, Wasser, Telekommunikation)", { sz: 3, prio: "sofort", funktion: "Versorger (ereignisspezifisch)", text: `Betreiber laut Datenbasis: ${netz.join(", ") || "Lücke, siehe Versorger-Datei"}. Anlagen am Abschnitt: ${liste(verNah) || "keine erfasst"}. Gasleitung beschädigt = Gefahr für Leben.`, bezug: verNah.map(r => r.kennung) }));
    auf.push(A("Räumgerät anfragen: Bagger, Radlader, Lkw zum Abtransport (Reihenfolge Rolle 20)", { sz: 4, prio: "2h", funktion: "Wirtschaftsförderung (Betriebsdatenbank)", text: `Zuerst eigene Mittel (Bauhöfe, Straßenmeisterei), dann THW über die Einsatzleitung, dann Unternehmen. Nächste Unternehmen mit passendem Gerät laut Betriebsdatenbank: ${ressourcen.bagger.slice(0, 6).map(r => `${r.name} (${r.ortsgemeinde}, ${r._dist < 90 ? r._dist.toFixed(1) + " km" : "Entfernung unbekannt"})`).join("; ") || "keine Treffer"}. Anschreiben im Bereich Texte. Gerät erst nach Freigabe durch Geologen einsetzen.`, recht: "Freiwillig per Auftrag; Dringlichkeitsvergabe § 8 Abs. 4 Nr. 9 UVgO; notfalls Heranziehung § 43 LBKG mit Entschädigung § 46 LBKG", bezug: ressourcen.bagger.slice(0, 6).map(r => r.kennung) }));
  }
  if (szIds.has("sperrung")) {
    const str = strassen.join(", ") || "betroffene Straße";
    auf.push(A(`Umleitung für ${str} mit Straßenbaulastträger (LBM) und Polizei festlegen und ausschildern`, { sz: 4, prio: "sofort", funktion: "Straßenbaulastträger / LBM", text: "Ausweichstrecken über die Höhen prüfen (Rolle 4.4). Tragfähigkeit und Engstellen der Umleitung für Lkw, Busse und Rettungsdienst. Verkehrsfunk und Navigationsdienste über die Polizei informieren.", recht: "Straßenverkehrsrecht (Polizei, Straßenverkehrsbehörde)" }));
    auf.push(A("Abgeschnittene oder nur über Umwege erreichbare Ortsteile ermitteln", { sz: 1, prio: "sofort", funktion: "Koordinierungsgruppe: Lage und Dokumentation", text: "Ortsprofile prüfen: Zahl der Zufahrten. Für Ortsteile mit nur einer Zufahrt: Rettungsdienst-Vorhaltung, Feuerwehr vor Ort, Versorgung." }));
    auf.push(A("Öffentlichen Nahverkehr und Schülerverkehr umplanen lassen", { sz: 3, prio: "2h", funktion: "Schulen", text: `Busunternehmen laut Betriebsdatenbank: ${liste(ressourcen.busse, 5) || "keine"}. Fahrplanauskunft und Haltestellenaushänge.` }));
    auf.push(A("Lieferverkehr: Lebensmittelhandel, Apotheken und Tankstellen im Gebiet über Umleitung informieren", { sz: 3, prio: "24h", funktion: "Wirtschaftsförderung (Betriebsdatenbank)", text: `Märkte: ${liste(lebensm, 5) || "keine erfasst"}. Apotheken: ${liste(apotheken, 4) || "keine erfasst"}. Tankstellen: ${liste(tnk, 4) || "keine erfasst"}.` }));
    auf.push(A("Pendler und Betriebe im Gewerbegebiet informieren (Wirtschaftsförderung)", { sz: 6, prio: "24h", funktion: "Wirtschaftsförderung (Betriebsdatenbank)", text: "Dauer der Sperrung, Umleitung, Ansprechstelle. Betriebe mit Gefahrstoffen gesondert (Rolle 4.7)." }));
  }
  if (szIds.has("hochwasser") || szIds.has("starkregen")) {
    auf.push(A("Amtliche Lage abrufen: Pegel RLP und NRW, Vorhersage, DWD-Warnungen, Sturzflutgefahrenkarten", { sz: 1, prio: "sofort", funktion: "Umwelt und Wasser", text: "Im Bereich Externe Lage auf \"Jetzt abrufen\" drücken. Werte älter als 30 Minuten gelten als veraltet (Rolle 18.1). Sieg: Weidenau und Niederschelden beobachten." }));
    const hw = (DB.auswertungen.Einrichtungen_in_Hochwassergefahrenflaechen || []).filter(r => !ags.length || profile.some(p => p.g.name === r.ortsgemeinde));
    const hwSchutz = hw.filter(r => /PFL|KRH|KIT|SCH/.test(r.kategorie));
    auf.push(A(`Einrichtungen in Hochwassergefahrenflächen warnen lassen (${hw.length} im Gebiet, davon ${hwSchutz.length} mit besonderem Schutzbedarf)`, { sz: 2, prio: "sofort", funktion: "Soziales und Jugend", text: `Zuerst: ${liste(hwSchutz, 8) || "keine Einrichtung mit Schutzbedarf erfasst"}. Danach Campingplätze, Stellplätze, Kleingärten (stehen in keiner Einwohnerstatistik).`, bezug: hwSchutz.map(r => r.kennung) }));
    auf.push(A("Sandsäcke, Pumpen und schweres Gerät über Bauhöfe, THW und Betriebsdatenbank ermitteln", { sz: 4, prio: "2h", funktion: "Wirtschaftsförderung (Betriebsdatenbank)", text: `Pumpen/Sanitär: ${liste(ressourcen.pumpen, 5)}. Transport: ${liste(ressourcen.transport, 4)}.` }));
    auf.push(A("Ober- und Unterlieger an der Sieg unterrichten (Kreis Siegen-Wittgenstein, Rhein-Sieg-Kreis)", { sz: 4, prio: "2h", funktion: "Leitung Verwaltungsstab", text: "Rolle 7.2: Bei Hochwasser beide unterrichten, auch wenn sie noch nicht betroffen sind." }));
    auf.push(A("Gefährdung von Trafostationen, Kläranlagen, Wassergewinnung und Funkmasten bei den Betreibern abfragen lassen", { sz: 3, prio: "2h", funktion: "Versorger (ereignisspezifisch)", bezug: ver.slice(0, 20).map(r => r.kennung) }));
    if (szIds.has("starkregen")) auf.push(A("Bei Starkregen ohne Vorwarnzeit: Warnung der Bevölkerung vorschlagen (Bachnähe, Keller, Unterführungen)", { sz: 1, prio: "sofort", funktion: "Bevölkerungsinformation und Medienarbeit", text: "Rolle 18.5: In engen Tälern ist schon eine Unwetterwarnung Starkregen eine Lage mit möglicher Gefahr für Menschen. Entwurf Cell Broadcast im Bereich Texte.", recht: "§ 40 LBKG" }));
  }
  if (szIds.has("strom")) {
    auf.push(A("Netzbetreiber: Dauerprognose, betroffenes Gebiet, Anzahl Anschlüsse anfordern. Bis dahin mit langer Dauer planen", { sz: 3, prio: "sofort", funktion: "Versorger (ereignisspezifisch)", text: `Strom-Netzbetreiber laut MaStR-Ableitung: ${netz.join(", ") || "Lücke"} (vor Verwendung beim Betreiber bestätigen).` }));
    auf.push(A("Einrichtungen ohne oder mit kurzer Notstromdauer auflisten und dem Netzbetreiber als vorrangig melden", { sz: 2, prio: "sofort", funktion: "Gesundheit", text: "Krankenhäuser, Pflegeheime, Dialyse, Wasserwerke, Leitstelle, Stabsraum, Anlaufstellen (Rolle 9.3)." }));
    auf.push(A("Notfall-Infostellen besetzen lassen (Notruf, Information)", { sz: 1, prio: "2h", funktion: "Ordnung und Katastrophenschutz", text: liste(anl.length ? anl : DB.kat.ANL || [], 9) }));
    auf.push(A("Kraftstoff für Aggregate und Einsatzfahrzeuge sichern, notstromfähige Tankstellen benennen", { sz: 4, prio: "2h", funktion: "Ordnung und Katastrophenschutz", text: `Tankstellen: ${liste(tnk.length ? tnk : DB.kat.TNK || [], 5)}. Notstromfähigkeit ist meist eine Lücke.` }));
  }
  if (szIds.has("wasser")) auf.push(A("Gesundheitsamt und Wasserversorger zusammenführen, Versorgungsgebiet abgrenzen, Ersatzversorgung (15 l je Person und Tag) planen", { sz: 3, prio: "sofort", funktion: "Gesundheit", text: `Werke: ${liste(versorgerWerke, 4)}. Abkochgebot oder Nutzungsverbot ist Sache des Gesundheitsamts. Rechenwert: ${einwohner} Einwohner × 15 l = ${(einwohner * 15 / 1000).toFixed(1)} m³ je Tag (1. WasSV § 2).`, recht: "§ 2 1. WasSV; Infektionsschutz: Gesundheitsamt" }));
  if (szIds.has("brand")) auf.push(A("Forstamt Altenkirchen einbinden, Waldbrandgefahr und Wind abrufen, Ortslagen in Windrichtung auflisten", { sz: 1, prio: "sofort", funktion: "Forstamt", text: "Rauchwarnung mit Verhaltenshinweis (Fenster und Türen schließen, Lüftung aus) vorschlagen. Landwirte mit Wasserfässern über Einsatzleitung." }));
  if (szIds.has("gefahrstoff")) auf.push(A("Warnung mit klarer Verhaltensanweisung vorschlagen; Gefahrenbereich und Ausbreitungsrichtung von der Einsatzleitung übernehmen", { sz: 1, prio: "sofort", funktion: "Bevölkerungsinformation und Medienarbeit", text: "Keine eigene Ausbreitungsprognose. Schulen, Kitas, Heime im Gefahrenbereich direkt verständigen. Untere Wasserbehörde für Gewässer und Kanal.", recht: "§ 40 LBKG" }));
  if (szIds.has("manv")) auf.push(A("Betreuungsstelle für Unverletzte und Angehörige, Notfallseelsorge, Auskunftsstelle einrichten lassen", { sz: 1, prio: "sofort", funktion: "Soziales und Jugend", text: "Krankenhauskapazitäten über die Leitstelle. Pressestelle verstärken." }));
  if (szIds.has("sturm")) auf.push(A("Forstamt, Bauhöfe, Straßenbaulastträger und Netzbetreiber vorwarnen", { sz: 4, prio: "2h", funktion: "Ordnung und Katastrophenschutz", text: `Motorsägen, Kräne: Forstunternehmen ${liste(ressourcen.forst, 4)}.` }));
  if (szIds.has("evakuierung") || szIds.has("hangrutsch") || szIds.has("hochwasser")) auf.push(A("Unterbringung vorbereiten: geeignete Unterkünfte außerhalb des Gefahrenbereichs auswählen, Betreuung und Registrierung planen", { sz: 2, prio: "2h", funktion: "Soziales und Jugend", text: `Kandidaten im Gebiet: ${liste(unt.filter(r => !naheStrasse.has(r.kennung)), 6) || "keine"}. Kapazitäten sind meist Lücken: Belegung nur mit Werten aus der Datei Planungswerte rechnen.`, recht: "§ 43 LBKG (Anforderung durch Einsatzleitung bei großflächiger Evakuierung)" }));
  if (szIds.has("hitze")) {
    auf.push(A("Pflegeheime, ambulante Dienste, Kitas und Kliniken auf die DWD-Hitzewarnung hinweisen; Trinkpläne und Kühlung abfragen", { sz: 2, prio: "2h", funktion: "Gesundheit", text: `Stationäre Einrichtungen im Gebiet: ${pflS.length}; ambulante Dienste: ${pflA.length}; über 80-Jährige (Schätzung): ${ue80 || "?"}.` }));
    auf.push(A("Kühle Orte für die Bevölkerung benennen (öffentliche Gebäude, Kirchen, klimatisierte Räume) und Wege dorthin bekanntgeben", { sz: 2, prio: "24h", funktion: "Soziales und Jugend", text: "Kühlorte sind in der Datenbasis nicht erfasst (Lücke): bei den Verbandsgemeinden abfragen. Anlaufstellen: " + liste(anl.length ? anl : DB.kat.ANL || [], 5) }));
    auf.push(A("Nachbarschaftshilfe für allein lebende Ältere anstoßen (Aufruf über Presse und Soziale Medien)", { sz: 2, prio: "24h", funktion: "Bevölkerungsinformation und Medienarbeit" }));
    auf.push(A("Wasserversorger nach Verbrauchsspitzen und Druck in Hochzonen fragen; Waldbrandgefahr mit Forstamt bewerten", { sz: 3, prio: "24h", funktion: "Versorger (ereignisspezifisch)" }));
  }
  if (szIds.has("tk")) auf.push(A("Erreichbarkeit des Notrufs klären, bei Ausfall besetzte Anlaufstellen und Ersatzweg der Stabskommunikation festlegen", { sz: 1, prio: "sofort", funktion: "Koordinierungsgruppe: Innerer Dienst" }));
  if (szIds.has("bahn")) auf.push(A("Notfallmanagement der Deutschen Bahn einbinden", { sz: 4, prio: "sofort", funktion: "Ordnung und Katastrophenschutz" }));
  if (szIds.has("polizei")) auf.push(A("Polizei führt: Kommunikation nur in Abstimmung mit der Polizei, Betreuungsstelle außerhalb des Gefahrenbereichs", { sz: 1, prio: "sofort", funktion: "Verbindungsperson Polizei" }));
  if (ris.length) auf.push(A(`Betriebe mit besonderen Risiken im Gebiet informieren: ${liste(ris, 5)}`, { sz: 5, prio: "2h", funktion: "Ordnung und Katastrophenschutz", text: "Gefahrstoffe, externe Notfallpläne (§§ 27, 28 LBKG), Campingplätze, Veranstaltungen.", bezug: ris.map(r => r.kennung) }));
  if (szIds.size && !szIds.has("polizei")) {
    auf.push(A("Warnung und Information der Bevölkerung entscheiden (Dringlichkeit, Warnmittel)", { sz: 1, prio: szIds.has("hochwasser") || szIds.has("starkregen") || szIds.has("gefahrstoff") ? "sofort" : "2h", funktion: "Gesamtleitung (Landrat)", text: "Entwürfe (Pressemitteilung, Social Media, Cell Broadcast, Durchsage) im Bereich Texte. Immer einen Weg ohne Strom und Mobilfunk einplanen.", recht: "§§ 40, 41 LBKG" }));
    auf.push(A("Bürgertelefon und Internetseite des Kreises aktivieren, Fragen und Antworten bereitstellen", { sz: 4, prio: "2h", funktion: "Bevölkerungsinformation und Medienarbeit" }));
  }
  auf.push(A("Prüfen: Voraussetzungen Katastrophenfall, Unterrichtung obere Katastrophenschutzbehörde (LfBK), Nachbarkreise betroffen", { sz: 4, prio: "2h", funktion: "Leitung Verwaltungsstab", text: "Rolle 15.4. Entwurf der Sofortmeldung an das LfBK im Bereich Texte.", recht: "§ 31 LBKG" }));
  auf.push(A("Kostenübersicht ab der ersten Stunde führen (Auftrag, Auftragnehmer, Leistung, Betrag, Rechtsgrundlage)", { sz: 6, prio: "24h", funktion: "Zentrale Dienste (Personal, IT, Finanzen)", recht: "§ 46 LBKG; UVgO" }));
  auf.push(A("Schichtplanung beginnen, falls die Lage länger als acht Stunden dauert", { sz: 4, prio: "24h", funktion: "Koordinierungsgruppe: Innerer Dienst" }));

  // --- Örtliche Gegebenheiten, Brücken und Infrastruktur (Auftrag 18.12.) ---
  const oert = oertlicheLage({ ags, profile, abschnitte, punkt, radiusKm, szIds, strassen, fw, krh, ref });
  const hwLage = szIds.has("hochwasser") || szIds.has("starkregen");
  const brB = oert.bruecken, brHq = brB.filter(b => b.hq), brGrenze = brB.filter(b => b.gewicht || b.hoehe);
  const brText = (rows, n = 8) => { const u = [...new Set(rows.map(brueckeKurz))]; return u.slice(0, n).join("; ") + (u.length > n ? ` und ${u.length - n} weitere` : ""); };
  if (hwLage && brHq.length) {
    const wichtig = brHq.filter(b => /^[ABLK]$/.test(b.traegt?.klasse || "")), rest = brHq.filter(b => !wichtig.includes(b));
    auf.push(A(`Brücken im Hochwasserbereich kontrollieren lassen (${brHq.length}, davon ${wichtig.length} an Bundes-, Landes- oder Kreisstraßen)`, { sz: 1, prio: "sofort", funktion: "Straßenbaulastträger / LBM", text: `Zuerst: ${brText(wichtig.length ? wichtig : rest)}. Prüfen lassen: Wasserstand an der Brücke, Verklausung (Treibgut), Unterspülung der Widerlager. Befahrbarkeit in der Karte je Brücke festhalten (befahrbar, eingeschränkt, gesperrt). Sperrung entscheidet der Baulastträger mit der Polizei. Amtliche Tragfähigkeit und Zustand stehen im Brückenbuch (Lücke).`, recht: "Straßenverkehrsrecht; Verkehrssicherungspflicht des Baulastträgers", kat: "BRUECKE" }));
  }
  if (szIds.has("sperrung") && brB.length) {
    auf.push(A(`Brücken an der Sperrstrecke und der Umleitung auf Gewichts- und Höhengrenzen prüfen (${brB.length} im Bereich, ${brGrenze.length} mit bekannter Grenze)`, { sz: 4, prio: "sofort", funktion: "Straßenbaulastträger / LBM", text: `${brGrenze.length ? "Mit Grenze laut OpenStreetMap (ungeprüft): " + brText(brGrenze) + ". " : "Für die Brücken im Bereich ist keine Gewichts- oder Höhengrenze erfasst (Lücke, beim LBM abfragen). "}Umleitung für Lkw, Busse, Drehleiter und Rüstwagen nur über tragfähige Brücken führen.`, kat: "BRUECKE" }));
  }
  if (oert.infra.length && (hwLage || szIds.has("strom") || szIds.has("hangrutsch") || szIds.has("sperrung") || szIds.has("tk") || szIds.has("wasser") || szIds.has("gefahrstoff") || szIds.has("brand"))) {
    const kritisch = oert.infra.filter(r => r._hq || r._dist != null && r._dist < 0.5);
    const betreiber = [...new Set(oert.infra.map(r => r.traeger_betreiber || r.unternehmen).filter(Boolean))];
    auf.push(A(`Betreiber kritischer Anlagen im Gebiet anrufen: ${oert.infra.length} Anlagen (${oert.infraArten})`, { sz: 3, prio: hwLage || szIds.has("strom") ? "sofort" : "2h", funktion: "Versorger (ereignisspezifisch)", text: `${kritisch.length ? "Zuerst (in Hochwasserfläche oder näher als 500 m): " + kritisch.slice(0, 6).map(infraKurz).join("; ") + ". " : ""}Fragen: Betrieb gesichert? Notstrom und Dauer? Zufahrt frei? Folgen für Wasser, Abwasser, Strom, Telefon? Betreiber: ${betreiber.slice(0, 6).join(", ") || "Lücke"}. 24-h-Störungsnummern: ${oert.stoerung.join("; ") || "Lücke, siehe Versorger-Datei"}.`, bezug: oert.infra.slice(0, 30).map(r => r.kennung), kat: "VER" }));
  }
  if (hwLage && oert.hqGebaeude.hq100 > 0) {
    auf.push(A(`Bewohner gefährdeter Gebäude warnen lassen: rund ${oert.hqGebaeude.hq100_wohn} Wohngebäude in der HQ100-Fläche (${oert.hqGebaeude.orte})`, { sz: 1, prio: "sofort", funktion: "Verbindungsperson Verbandsgemeinde", text: `Grundlage Hausumrisse LVermGeo und Hochwassergefahrenkarten (Obergrenze, Umriss berührt Fläche). HQ10: ${oert.hqGebaeude.hq10} Gebäude, HQextrem: ${oert.hqGebaeude.hqextrem}. Warnung über VG, Feuerwehr (Lautsprecher) und Warn-App. Keller und Erdgeschosse räumen lassen.`, recht: "§ 40 LBKG" }));
  }
  if (oert.engeTaeler.length && (hwLage || szIds.has("hangrutsch"))) {
    auf.push(A(`Enge Bachtäler im Gebiet beobachten lassen: ${oert.engeTaeler.slice(0, 5).join(", ")}`, { sz: 1, prio: "2h", funktion: "Umwelt und Wasser", text: "In diesen Gemeinden liegen Brücken und Gebäude unmittelbar an kleinen Gewässern. Dort steigt das Wasser bei Starkregen ohne Vorwarnzeit. Feuerwehr vor Ort um Rückmeldung zu Wasserständen bitten." }));
  }

  // Sortierung: Schutzziel, dann Zeitfenster
  auf.sort((a, b) => a.schutzziel - b.schutzziel || PRIO[a.prio].rang - PRIO[b.prio].rang || a._n - b._n);
  const fristBasis = new Date(zeitpunkt).getTime();
  auf.forEach(a => a.frist = new Date(fristBasis + PRIO[a.prio].min * 60000).toISOString());

  // --- Folgen nach Bereichen (Antwort auf "welche Auswirkungen") ---
  const folgen = [];
  const sperr = szIds.has("sperrung") || strassen.length;
  folgen.push({ bereich: "Menschen", text: `${einwohner ? einwohner.toLocaleString("de-DE") + " Einwohner in " + profile.map(p => p.g.name).join(", ") : "Betroffene Gemeinden noch nicht bestimmt"}${ue80 ? ", davon rund " + ue80 + " über 80 Jahre (Schätzung GeoPortal 2023)" : ""}. ${szIds.has("hangrutsch") ? "Unmittelbare Gefahr für Personen im Rutschbereich, in Fahrzeugen auf der Straße und in Häusern am Hang klären." : ""}` });
  if (sperr) folgen.push({ bereich: "Verkehr und Infrastruktur", text: `${strassen.join(", ") || "Straße"} gesperrt. Umwege über Landes- und Kreisstraßen verlängern Fahrzeiten für Rettungsdienst, Pendler, Busse und Lieferverkehr. ${abschnitte.length ? `Am Abschnitt liegen laut Datenbasis ${naheStrasse.size} erfasste Einrichtungen und Anlagen (bis 600 m).` : "Straßenabschnitt nicht in den Kartendaten gefunden."}` });
  folgen.push({ bereich: "Medizinische Versorgung", text: `${krh.length ? "Kliniken: " + liste(krh) + ". " : ""}${dialyse.length ? "Dialyse: " + liste(dialyse) + ". " : ""}${aerzte.length} Praxen, ${apotheken.length} Apotheken im Gebiet. Rettungswege und Anfahrtszeiten über Leitstelle Montabaur prüfen.` });
  folgen.push({ bereich: "Pflege und vulnerable Menschen", text: `${pflS.length} stationäre Einrichtungen${pflPlaetze ? " mit " + pflPlaetze + " Plätzen" : ""}, ${pflA.length} ambulante Dienste. Menschen mit Beatmung, Dialyse, kühlpflichtigen Medikamenten, Gehörlose, Blinde und Menschen ohne Deutschkenntnisse bei der Warnung mitdenken.` });
  folgen.push({ bereich: "Schüler und Kinder", text: `${schulen.length} Schulen${schueler ? " (" + schueler + " Schüler)" : ""}, ${kitas.length} Kitas. ${u.schulzeit ? "Jetzt Betreuungszeit: Heimweg und Abholung klären." : "Schülerverkehr des nächsten Schultags klären."}` });
  folgen.push({ bereich: "Lebensmittel und Alltagsversorgung", text: `${lebensm.length} Lebensmittelgeschäfte, ${tnk.length} Tankstellen im Gebiet. ${sperr ? "Belieferung über Umwege, bei langer Sperrung Engpässe in abgeschnittenen Ortsteilen möglich." : ""}` });
  folgen.push({ bereich: "Energie und Versorgung", text: `${netz.length ? "Strom-Netzbetreiber: " + netz.join(", ") + " (MaStR-Ableitung, bestätigen). " : ""}${verNah.length ? "Anlagen im Nahbereich: " + liste(verNah, 6) + ". " : ""}${szIds.has("hangrutsch") ? "Leitungen im Hang (Strom, Gas, Wasser, Glasfaser) können beschädigt sein." : ""}` });
  folgen.push({ bereich: "Örtliche Gegebenheiten", text: oert.text });
  if (oert.bruecken.length) folgen.push({ bereich: "Brücken", text: `${oert.bruecken.length} Brücken im Bereich, ${oert.bruecken.filter(b => b.hq).length} davon in Hochwassergefahrenflächen, ${oert.bruecken.filter(b => b.gewicht || b.hoehe).length} mit bekannter Gewichts- oder Höhengrenze (OpenStreetMap, ungeprüft). Wichtigste: ${[...new Set(oert.bruecken.map(brueckeKurz))].slice(0, 5).join("; ")}. In der Karte einblenden und Befahrbarkeit festhalten.` });
  folgen.push({ bereich: "Information der Bevölkerung", text: "Sperrung und Umleitung, Verhaltenshinweise, Bürgertelefon, Anlaufstellen. Gerüchte sachlich richtigstellen." });

  // --- Erstbewertung (max. 15 Zeilen, Rolle 13.1) ---
  const lagesatz = `${sz.map(s => s.label).join(", ") || "Lage"}${profile.length ? " im Bereich " + profile.map(p => p.g.name).join(" / ") : ""}${strassen.length ? ", betroffen " + strassen.join(", ") : ""}.`;
  const gefahr = szIds.has("hangrutsch") || szIds.has("manv") || szIds.has("gefahrstoff") || szIds.has("brand") || szIds.has("hochwasser") || szIds.has("starkregen") || szIds.has("polizei") || szIds.has("einsturz");
  const sofort = auf.filter(a => a.prio === "sofort").slice(0, 5);
  const alarmieren = [`Verbandsgemeinde ${VG} (Bürgermeister, Wehrleitung)`, "Technische Einsatzleitung / BKI", "Leitstelle Montabaur"];
  if (szIds.has("sperrung")) alarmieren.push("Polizei (PI " + (vgs.some(v => /betzdorf|kirchen|daaden/i.test(v)) ? "Betzdorf" : "Altenkirchen") + ")", "LBM (Straßenmeisterei)");
  if (szIds.has("hangrutsch")) alarmieren.push("Landesamt für Geologie und Bergbau", "Netzbetreiber (Leitungen)");
  if (szIds.has("hochwasser") || szIds.has("starkregen")) alarmieren.push("Hochwassermeldedienst LfU", "Nachbarkreise an der Sieg");
  if (krh.length) alarmieren.push("Klinikleitung " + krh.map(r => r.ortsgemeinde).join(", "));
  const fehlend = [];
  if (!profile.length) fehlend.push("Genauer Ort (Gemeinde, Ortsteil, Straße, Kilometer)");
  fehlend.push(szIds.has("hangrutsch") ? "Sind Personen oder Fahrzeuge verschüttet? Gefahr weiterer Rutschung?" : "Sind Menschen verletzt, eingeschlossen oder abgeschnitten?");
  fehlend.push(sperr ? "Voraussichtliche Dauer der Sperrung und Umleitungsstrecke" : "Ausdehnung und Entwicklung des Schadens");
  const erstbewertung = [
    `Lage: ${lagesatz}`,
    `Akute Gefahr für Menschen: ${gefahr ? "möglich" + (szIds.has("hangrutsch") ? " im Rutschbereich und auf der Straße" : "") + " (nicht bestätigt, bei Einsatzleitung abfragen)" : "nicht erkennbar, bestätigen lassen"}. Bei akuter Gefahr Notruf 112 / 110.`,
    "Sofortmaßnahmen (30 Minuten):",
    ...sofort.map((a, i) => `  ${i + 1}. ${a.titel} [${a.funktion}]`),
    `Alarmieren/unterrichten: ${[...new Set(alarmieren)].join("; ")}`,
    `Fehlende Informationen: 1) ${fehlend[0]} 2) ${fehlend[1]}`,
  ].slice(0, 15);

  // Auslöseschwellen zum Beobachten
  const schwellen = [];
  if (szIds.has("hochwasser") || szIds.has("starkregen") || szIds.has("hangrutsch")) schwellen.push("Pegel Betzdorf ≥ 200 cm (Meldehöhe), Weidenau ≥ 90 cm", "DWD Starkregen Stufe 3 (25 l/m² in 1 h) oder Dauerregen", "Neue Rutschungen oder Wasseraustritte am Hang");
  if (sperr) schwellen.push("Sperrdauer über 24 h: Versorgungs- und Schülerverkehrsplanung ausweiten");
  schwellen.push("Lage dauert über 8 h: Schichtbetrieb");

  // Kaskadeneffekte und Erreichbarkeit im Straßennetz (Was-wäre-wenn für die gemeldete Sperrung)
  const kask = kaskaden({ szIds: [...szIds], ags });
  let erreich = null;
  if (abschnitte.length && (sperr || szIds.has("hangrutsch")) && netzVerfuegbar()) {
    try { const e = erreichbarkeit(sperrKanten({ abschnitte })); erreich = { annahme: `Angenommen: ${abschnitte.map(a => a.bez).join(", ")} im erkannten Abschnitt vollständig gesperrt.`, ...e, fwLaenger: e.fwLaenger.slice(0, 25), khLaenger: e.khLaenger.slice(0, 25), fwMax: undefined }; } catch (err) { console.warn(err); }
  }
  if (erreich) {
    folgen.push({ bereich: "Erreichbarkeit (Straßennetz)", text: `${erreich.annahme} Abgeschnitten: ${erreich.abgeschnitten.length ? erreich.abgeschnitten.map(w => w.name).join(", ") : "kein Wohnplatz"}. Längere Feuerwehr-Anfahrt (≥ 3 min) für ${erreich.fwLaenger.length} Wohnplätze, längerer Weg zur nächsten Klinik (≥ 5 min) für ${erreich.khLaenger.length}. Berechnung: ATKIS-Straßennetz, Regelgeschwindigkeiten, Planungsnäherung.` });
    if (erreich.abgeschnitten.length) auf.push(A(`Versorgung der abgeschnittenen Wohnplätze sichern: ${erreich.abgeschnitten.map(w => w.name).join(", ")}`, { sz: 1, prio: "sofort", funktion: "Verbindungsperson Technische Einsatzleitung", text: "Rettungsdienst und Feuerwehr innerhalb der abgeschnittenen Bereiche vorhalten lassen (Entscheidung Einsatzleitung), Hubschrauberlandeplatz, Pflegebedürftige erfassen." }));
    if (erreich.fwLaenger.length || erreich.khLaenger.length) auf.push(A("Leitstelle über verlängerte Anfahrtszeiten informieren, Alarmierung benachbarter Wehren und Rettungswachen prüfen lassen", { sz: 1, prio: "sofort", funktion: "Verbindungsperson Technische Einsatzleitung", text: `Am stärksten betroffen: ${erreich.fwLaenger.slice(0, 5).map(w => `${w.name} ${w.vorher}→${w.nachher ?? "∞"} min`).join("; ")}` }));
    auf.sort((a, b) => a.schutzziel - b.schutzziel || PRIO[a.prio].rang - PRIO[b.prio].rang || a._n - b._n);
  }

  const texte = texteErzeugen({ lagesatz, sz, strassen, profile, zeitpunkt, anl: anl.length ? anl : (DB.kat.ANL || []).filter(r => vgs.includes(r.verbandsgemeinde)), ressourcen, netz, szIds, u, verNah, text });

  return {
    zeit: zeitpunkt, betriebsart, eingabe: text,
    erkannt: { szenarien: sz.map(s => s.label), szIds: [...szIds], orte, strassen, abschnitte: abschnitte.map(a => ({ bez: a.bez, segmente: a.segmente })) },
    lagesatz, erstbewertung, umstaende: u.liste, folgen,
    betroffen: { einwohner, ue80, gemeinden: profile.map(p => ({ ags: p.g.ags, name: p.g.name, vg: p.g.verbandsgemeinde, einwohner: p.einwohner, ue80: p.ue80, ob: p.ob, netz: p.netzStrom?.netzbetreiber_strom_haeufigster })), anzahl: Object.fromEntries(Object.keys(DB.kat).map(k => [k, kat(k).length]).filter(([, n]) => n)), einrichtungen: alle.filter(r => ["KRH", "PFL", "KIT", "SCH", "GES", "ANL", "UNT", "VER", "RIS", "FW", "TNK"].includes(r._kat)).slice(0, 400) },
    oertlich: { text: oert.text, bruecken: oert.bruecken.slice(0, 60), infrastruktur: oert.infra.slice(0, 60).map(r => ({ kennung: r.kennung, name: r.name, art: r.unterkategorie, ort: r.ortsgemeinde, betreiber: r.traeger_betreiber || r.unternehmen, stoerung: r.stoerungsnummer_24h || r.telefon_24h || "", hq: r._hq || "" })), fwNah: oert.fwNah, krhNah: oert.krhNah },
    aufgaben: auf, ressourcen, schwellen, kaskaden: kask, erreichbarkeit: erreich, alarmieren: [...new Set(alarmieren)], fehlend,
    notrufe: (DB.kat.NOT || []).map(r => ({ name: r.name, nummer: r.nummer || r.telefon, zweck: r.zweck, pruefstatus: r.pruefstatus })),
    anlaufstellen: (anl.length ? anl : (DB.kat.ANL || [])).map(r => ({ name: r.name, ort: r.ortsgemeinde, strasse: r.strasse, besetzung: r.besetzung })),
    texte,
    selbstpruefung: [
      `Gefährlichste Annahme: ${szIds.has("hangrutsch") ? "dass niemand verschüttet ist und der Hang ruht" : "dass die gemeldete Ausdehnung vollständig ist"}.`,
      "Möglicherweise übersehen: Einzelgehöfte, Campingplätze, Menschen mit Heimbeatmung, Pendler aus NRW, Tiere in Ställen hinter der Sperrung.",
      "Käme zu spät, wenn sich die Lage beschleunigt: Warnung der Anwohner, Unterbringung, Anforderung überörtlicher Kräfte (Vorlauf).",
    ],
    hinweis: "Regelbasierte Auswertung aus der internen Datenbasis. Alle Einträge mit Prüfstatus „ungeprüft“ vor Verwendung bestätigen. Empfehlungen sind Vorschläge an den Stab.",
  };
}

// Örtliche Gegebenheiten: Brücken (daten/bruecken.json), Infrastruktur (VER), Gebäude in HQ-Flächen,
// nächste Feuerwehr und Klinik. Nur vorhandene Daten, nichts geschätzt außer den gekennzeichneten Obergrenzen.
const KLASSE = { A: 0, B: 1, L: 2, K: 3, G: 4, W: 6, Bahn: 5 };
function brueckeKurz(b) {
  const t = b.traegt || {}; const was = t.bez || (t.klasse === "Bahn" ? "Bahn" : t.nam || "Weg");
  return `${b.art} ${was}${b.quert?.length ? " über " + b.quert[0] : ""}${b._ort ? " (" + b._ort + ")" : ""}${b.gewicht ? ", max. " + b.gewicht : ""}${b.hoehe ? ", Höhe max. " + b.hoehe : ""}${b.hq ? ", " + b.hq.toUpperCase() : ""}`;
}
function infraKurz(r) { return `${r.unterkategorie || r.sparte || "Anlage"} ${r.name}${r.ortsgemeinde ? " (" + r.ortsgemeinde + ")" : ""}${r._hq ? ", " + r._hq.toUpperCase() : ""}`; }
function distLinie(lat, lon, pts) { let d = Infinity; for (const p of pts) d = Math.min(d, distKm(lat, lon, p[0], p[1])); return d; }
function oertlicheLage({ ags, profile, abschnitte, punkt, radiusKm, szIds, strassen, fw, krh, ref }) {
  const agsSet = new Set(ags);
  // Brücken: am Straßenabschnitt (300 m), im Umkreis des Punktes oder in den betroffenen Gemeinden
  const br = [];
  for (const b of DB.bruecken || []) {
    if (!b.im_kreis) continue;
    let rein = false;
    for (const ab of abschnitte) for (const s of ab.segmente) if (!rein && distLinie(b.lat, b.lon, s) < 0.3) rein = true;
    if (!rein && punkt && distKm(punkt.lat, punkt.lon, b.lat, b.lon) <= Math.max(radiusKm, 0.5)) rein = true;
    if (!rein && agsSet.size) { if (b._ags === undefined) { const g = gemeindeVonPunkt(b.lat, b.lon); b._ags = g?.ags || null; b._ort = g?.name || ""; } rein = agsSet.has(b._ags); }
    if (!rein && strassen.length && strassen.includes(b.traegt?.bez) && agsSet.size === 0) rein = true;
    if (rein) { if (b._ags === undefined) { const g = gemeindeVonPunkt(b.lat, b.lon); b._ags = g?.ags || null; b._ort = g?.name || ""; } br.push(b); }
  }
  const hqRang = { hq10: 0, hq100: 1, hqextrem: 2 };
  br.sort((a, b) => (KLASSE[a.traegt?.klasse] ?? 7) - (KLASSE[b.traegt?.klasse] ?? 7) || (hqRang[a.hq] ?? 3) - (hqRang[b.hq] ?? 3) || (b.l || 0) - (a.l || 0));
  // Infrastruktur mit Koordinaten (VER-Anlagen) im Gebiet
  const hwE = new Map((DB.auswertungen.Einrichtungen_in_Hochwassergefahrenflaechen || []).map(r => [r.kennung, /HQ10 /.test(r.betroffen_ab) ? "hq10" : /HQ100/.test(r.betroffen_ab) ? "hq100" : /^HQextrem$/.test(r.betroffen_ab) ? "hqextrem" : ""]).filter(x => x[1]));
  const infraRe = /wasser|abwasser|klär|strom|umspann|gas|telekom|wärme|pump|hochbeh|brunnen/i;
  const infra = (DB.kat.VER || []).filter(r => r._lat != null && infraRe.test(`${r.unterkategorie} ${r.sparte} ${r.anlagenart} ${r.name}`)).map(r => {
    let d = null;
    for (const ab of abschnitte) for (const s of ab.segmente) d = Math.min(d ?? Infinity, distLinie(r._lat, r._lon, s));
    if (punkt) d = Math.min(d ?? Infinity, distKm(punkt.lat, punkt.lon, r._lat, r._lon));
    return { ...r, _dist: d, _hq: hwE.get(r.kennung) || "" };
  }).filter(r => agsSet.has(r.ags) || (r._dist != null && r._dist <= Math.max(radiusKm, 1)))
    .sort((a, b) => (a._hq ? 0 : 1) - (b._hq ? 0 : 1) || (a._dist ?? 9) - (b._dist ?? 9));
  const arten = {}; for (const r of infra) { const k = (r.unterkategorie || "Anlage").replace(/^Anlage /, ""); arten[k] = (arten[k] || 0) + 1; }
  const infraArten = Object.entries(arten).map(([k, n]) => `${n} ${k}`).join(", ");
  const betr = new Set(infra.map(r => r.traeger_betreiber || r.unternehmen));
  const stoerung = [...new Map((DB.kat.VER || []).filter(r => r.stoerungsnummer_24h && (betr.has(r.unternehmen) || betr.has(r.traeger_betreiber) || agsSet.has(r.ags) || profile.some(p => p.g.verbandsgemeinde && r.verbandsgemeinde === p.g.verbandsgemeinde))).map(r => [r.stoerungsnummer_24h, `${r.unternehmen || r.name}: ${r.stoerungsnummer_24h}`])).values()].slice(0, 6);
  // Gebäude in Hochwassergefahrenflächen je Gemeinde
  const geb = (DB.auswertungen.Gebaeude_Hochwasser_je_Gemeinde || []).filter(r => agsSet.has(r.ags));
  const summe = f => geb.reduce((s, r) => s + (parseInt(r[f]) || 0), 0);
  const hqGebaeude = { hq10: summe("hq10_gebaeude"), hq100: summe("hq100_gebaeude"), hq100_wohn: summe("hq100_wohngebaeude"), hqextrem: summe("hqextrem_gebaeude"), orte: geb.filter(r => parseInt(r.hq100_gebaeude) > 0).sort((a, b) => b.hq100_gebaeude - a.hq100_gebaeude).slice(0, 4).map(r => `${r.ortsgemeinde} ${r.hq100_gebaeude}`).join(", ") };
  // Enge Täler: Gemeinden mit mehreren Brücken über Bäche in HQ-Fläche
  const proOrt = {}; for (const b of br) if (b.hq && b.quert?.length && !/sieg|wied|nister/i.test(b.quert[0])) proOrt[b._ort] = (proOrt[b._ort] || 0) + 1;
  const engeTaeler = Object.entries(proOrt).filter(([o, n]) => o && n >= 3).sort((a, b) => b[1] - a[1]).map(([o]) => o);
  // Nächste Feuerwehr und Klinik vom Bezugspunkt
  const naechste = (rows, n) => ref ? rows.filter(r => r._lat != null).map(r => ({ r, d: distKm(ref.lat, ref.lon, r._lat, r._lon) })).sort((a, b) => a.d - b.d).slice(0, n).map(x => `${x.r.name} (${x.d.toFixed(1)} km Luftlinie)`) : [];
  const fwNah = naechste(fw.length ? fw : DB.kat.FW || [], 3), krhNah = naechste(DB.kat.KRH || [], 2);
  const teile = [];
  for (const p of profile) {
    const g = geb.find(r => r.ags === p.g.ags);
    teile.push(`${p.g.name} (VG ${p.g.verbandsgemeinde}, ${p.einwohner ? p.einwohner.toLocaleString("de-DE") + " EW" : "EW ?"}${g ? `, Gebäude in HQ100-Fläche: ${g.hq100_gebaeude}` : ""})`);
  }
  const text = [
    teile.length ? "Gemeinden: " + teile.join("; ") + "." : "Gemeinde noch nicht bestimmt: Ort nennen, dann werden Brücken, Anlagen und Gebäude im Hochwasserbereich ausgewertet.",
    br.length ? `Brücken: ${br.length} (${br.filter(b => /^[ABLK]$/.test(b.traegt?.klasse || "")).length} an klassifizierten Straßen, ${br.filter(b => b.hq).length} in HQ-Flächen).` : "",
    infra.length ? `Versorgungsanlagen: ${infraArten}.` : "",
    fwNah.length ? `Nächste Feuerwehrhäuser: ${fwNah.join("; ")}.` : "",
    krhNah.length ? `Nächste Kliniken: ${krhNah.join("; ")}.` : "",
  ].filter(Boolean).join(" ");
  return { bruecken: br, infra, infraArten, stoerung, hqGebaeude, engeTaeler, fwNah, krhNah, text };
}

function texteErzeugen({ lagesatz, sz, strassen, profile, zeitpunkt, anl, ressourcen, netz, szIds, u, verNah, text }) {
  const stand = datumZeit(zeitpunkt);
  const orte = profile.map(p => p.g.name).join(", ") || "[Ort]";
  const str = strassen.join(", ");
  const kopf = "ENTWURF, Freigabe durch Gesamtleitung und Pressestelle erforderlich. Aussagen mit Einsatzleitung und Polizei abgestimmt: [ja/nein]";
  const was = szIds.has("hangrutsch") && str ? `ist ein Hang abgerutscht. Die ${str} ist dort gesperrt` : szIds.has("sperrung") && str ? `ist die ${str} gesperrt` : `besteht eine Lage: ${sz.map(s => s.label).join(", ") || "[Art der Lage]"}`;
  const anlText = anl.slice(0, 4).map(a => `${a.name}${a.strasse ? ", " + a.strasse : ""}`).join("; ");
  const presse = `${kopf}

PRESSEMITTEILUNG Kreisverwaltung Altenkirchen
Stand: ${stand} Uhr

${szIds.has("hangrutsch") ? "Hangrutsch" : sz[0]?.label || "Lage"}${str ? `: ${str} ` : " "}im Bereich ${orte}${szIds.has("sperrung") ? " gesperrt" : ""}

1. Was ist passiert: Im Bereich ${orte} ${was}. Seit: [Uhrzeit]. ${szIds.has("starkregen") ? "Ursache war nach bisherigen Erkenntnissen Starkregen. " : ""}
2. Wer ist betroffen: Betroffen sind ${orte}. [Zahl Verletzte nur nach Bestätigung durch Polizei oder Einsatzleitung.]
3. Was Behörden und Einsatzkräfte tun: Feuerwehr, Polizei und Straßenmeisterei sind vor Ort. ${szIds.has("hangrutsch") ? "Fachleute prüfen, ob der Hang weiter in Bewegung ist. " : ""}Der Verwaltungsstab des Kreises koordiniert die weiteren Maßnahmen.${str ? " Eine Umleitung ist ausgeschildert: [Umleitungsstrecke]." : ""}
4. Was Bürgerinnen und Bürger jetzt tun sollen:
   1. Meiden Sie den Bereich${str ? " und folgen Sie der Umleitung" : ""}. So halten Sie die Wege für Einsatzkräfte frei.
   2. Betreten Sie den abgesperrten Bereich nicht. Es besteht Lebensgefahr.
   3. Planen Sie mehr Zeit ein, wenn Sie pendeln oder Kinder zur Schule bringen.
   4. Achten Sie auf ältere und hilfsbedürftige Nachbarn und fragen Sie, ob sie Hilfe brauchen.
   5. Wählen Sie den Notruf 112 nur im Notfall. So bleibt er für Notfälle frei.
5. Was Unternehmen jetzt tun sollen: Lieferungen und Fahrten über die Umleitung planen. Betriebe, die Hilfe brauchen oder Gerät anbieten können, melden sich bei [Ansprechstelle].
6. Verlässliche Informationen: Bürgertelefon [Nummer, Zeiten], www.kreis-altenkirchen.de, Warn-App NINA, Rundfunk.
7. Nächste Information: [Uhrzeit].

Rückfragen Presse: Pressestelle Kreisverwaltung Altenkirchen [Erreichbarkeit]

Erwartete Fragen der Presse:
- Wie lange bleibt die Straße gesperrt? Vorschlag: "Das hängt von der Prüfung des Hangs ab. Wir informieren um [Uhrzeit] erneut."
- Gibt es Verletzte? Vorschlag: nur Angaben der Polizei oder Einsatzleitung weitergeben, sonst: "Dazu liegen uns noch keine bestätigten Angaben vor."
- Hätte man das verhindern können? Vorschlag: "Jetzt hat die Sicherheit der Menschen Vorrang. Die Ursachen werden später untersucht."`;

  const social = `${kopf}

${szIds.has("hangrutsch") ? "Hangrutsch" : sz[0]?.label || "Lage"}: ${str ? str + " " : ""}${orte}${szIds.has("sperrung") ? " gesperrt" : ""}. Bitte meiden Sie den Bereich${str ? " und folgen Sie der Umleitung" : ""}. Betreten Sie die Absperrung nicht, es besteht Lebensgefahr. Notruf 112 nur im Notfall. Infos: www.kreis-altenkirchen.de. Stand ${uhr(zeitpunkt)} Uhr. Update folgt.`;

  const cb = `${kopf}

[Cell Broadcast, Kurzfassung] ${szIds.has("hangrutsch") ? "Hangrutsch" : sz[0]?.label || "Gefahr"} ${orte}. Bereich meiden, Absperrung nicht betreten. Infos: Radio, NINA, kreis-altenkirchen.de`;

  const durchsage = `${kopf}

[Lautsprecherdurchsage, höchstens drei Sätze] Achtung, hier spricht die Feuerwehr. ${szIds.has("hangrutsch") ? "Am Hang besteht Rutschgefahr, verlassen Sie sofort den abgesperrten Bereich." : "Meiden Sie den Gefahrenbereich und folgen Sie den Anweisungen der Einsatzkräfte."} Informationen erhalten Sie im Radio und unter kreis-altenkirchen.de.`;

  const buergertelefon = `Bürgertelefon: Fragen und Antworten (Stand ${stand})
- Wo ist gesperrt? ${str || "[Straße]"} im Bereich ${orte}. Umleitung: [Strecke].
- Wie lange? Noch offen. Nächste Information um [Uhrzeit].
- Komme ich zu meiner Wohnung / meinem Betrieb? [Regelung der Einsatzleitung]. Absperrung nicht eigenmächtig passieren.
- Ich brauche Medikamente oder Pflege hinter der Sperrung: Kontakt aufnehmen [Stelle], Pflegedienste sind informiert.
- Busse und Schülerverkehr: [Auskunft Verkehrsunternehmen].
- Ich kann helfen (Gerät, Personal): bitte melden bei [Annahmestelle]. Bitte nicht selbst zur Einsatzstelle fahren.
- Notfall: 112. Polizei: 110. Ärztlicher Bereitschaftsdienst: 116 117.
- Anlaufstellen: ${anlText || "[keine in Datenbasis für dieses Gebiet]"}`;

  const unternehmen = `${kopf.replace("Gesamtleitung und Pressestelle", "Stabsleitung")}

Anfrage an Unternehmen mit Gerät (Rolle 20, Reihenfolge: eigene Mittel, Feuerwehr/THW, Nachbarkreise, Unternehmen)

Betreff: Dringende Anfrage Verwaltungsstab Kreis Altenkirchen: ${szIds.has("hangrutsch") ? "Räumgerät nach Hangrutsch" : "Gerät und Fahrzeuge"} ${str}

Sehr geehrte Damen und Herren,
der Verwaltungsstab des Landkreises Altenkirchen fragt kurzfristig an:
- Bedarf: ${szIds.has("hangrutsch") ? "Kettenbagger oder Mobilbagger mit Fahrer, Radlader, Lkw/Kipper zum Abtransport von Erdmaterial" : "[Gerät, Anzahl, mit Bedienpersonal]"}
- Ort: ${str ? str + ", " : ""}${orte} [genaue Stelle, Bereitstellungsraum]
- Beginn: [Datum, Uhrzeit], voraussichtliche Dauer: [Stunden/Tage]
- Einsatz erst nach Freigabe durch Fachleute (Standsicherheit)
- Ansprechfunktion vor Ort: [Funktion, Erreichbarkeit]
Bitte teilen Sie bis [Uhrzeit] mit, ob und ab wann Sie Gerät stellen können, und Ihre Konditionen (Kauf, Miete, Leihe). Die Beauftragung erfolgt im Dringlichkeitsverfahren (§ 8 Abs. 4 Nr. 9 UVgO).
Mit freundlichen Grüßen
[Funktion], Verwaltungsstab Kreis Altenkirchen

Unternehmen laut Betriebsdatenbank (ungeprüft, nach Entfernung):
${ressourcen.bagger.slice(0, 12).map(r => `- ${r.name}, ${r.strasse || ""} ${r.ort || ""}, Tel. ${r.telefon || "fehlt"}${r.funktions_email ? ", E-Mail " + r.funktions_email : ""}, ${r.ressourcenart || r.branche}${r._dist < 90 ? ", ca. " + r._dist.toFixed(1) + " km" : ""}`).join("\n") || "- keine Treffer"}`;

  const versorger = `${kopf.replace("Gesamtleitung und Pressestelle", "Stabsleitung")}

Anfrage an Krisenkontakt Netzbetreiber (Rolle 9.3)
Betreiber: ${netz.join(", ") || "[Betreiber laut Versorger-Datei]"}
Lage: ${lagesatz}
Bitte um Auskunft:
1. Betroffenes Gebiet und Zahl der betroffenen Anschlüsse
2. Sind Leitungen oder Anlagen im Schadensbereich gefährdet oder beschädigt? ${verNah.length ? "Bekannte Anlagen in der Nähe: " + verNah.slice(0, 6).map(r => r.name).join("; ") : ""}
3. Ursache, soweit bekannt
4. Prognose und Reihenfolge der Wiederversorgung
5. Benötigte Unterstützung (Zufahrt, Absicherung, Kraftstoff, Flächen)
Vorrangig zu versorgen: Krankenhäuser, Pflegeheime, Dialyse, Wasserwerke, Leitstelle, Stabsraum, Anlaufstellen.`;

  const lfbk = `${kopf.replace("Gesamtleitung und Pressestelle", "Stabsleitung")}

Sofortmeldung an die obere Katastrophenschutzbehörde (LfBK, Lagezentrum)
Absender: Verwaltungsstab Landkreis Altenkirchen, Stand ${stand}
1. Ereignis: ${lagesatz}
2. Ort: ${orte}${str ? ", " + str : ""}
3. Zeitpunkt: [Uhrzeit Ereignis]
4. Betroffene: [bestätigte Zahl], Einwohner der Gemeinden ${profile.reduce((s, p) => s + p.einwohner, 0)}
5. Eingesetzte Kräfte: [laut Einsatzleitung]
6. Getroffene Maßnahmen: Verwaltungsstab arbeitet seit [Uhrzeit]. ${str ? "Sperrung und Umleitung eingerichtet." : ""}
7. Erwartete Entwicklung: [6/24/72 h]
8. Unterstützungsbedarf: [keiner / Art]
9. Katastrophenfall bekanntgegeben: [nein/ja, Uhrzeit] (§ 31 LBKG)
10. Ansprechfunktion: [Funktion, Erreichbarkeit]`;

  return { presse, social, cb, durchsage, buergertelefon, unternehmen, versorger, lfbk };
}

export function aufgabeAlsDatensatz(a, lageId, quelle = "Regelwerk") {
  return {
    typ: "aufgabe", lageId, titel: a.titel, beschreibung: a.beschreibung || "", schutzziel: a.schutzziel, prio: a.prio,
    funktion: a.funktion, einheit: einheitVon(a.funktion)?.id || null, art: a.art || "Aufgabe", ressourcen: a.ressourcen || "", rechtsgrundlage: a.rechtsgrundlage || "", frist: a.frist || null,
    status: "Offen", sachstand: [], bezug: a.bezug || [], quelle,
  };
}

export { eintragText };
