// Prognose: Was kann sich aus der aktuellen Lage entwickeln und wie kann der Stab reagieren?
// Regelbibliothek je Lageart mit drei Entwicklungsmöglichkeiten (günstig, wahrscheinlich, ungünstig)
// für die nächsten 2, 6 und 24 Stunden, Anzeichen zur Beobachtung und Reaktionen mit zuständiger Einheit.
// Dazu Bezüge auf die Daten der Lage (Lagekarte, amtliche Messwerte, Aufgaben). Keine Wetter- oder
// Hochwasservorhersage: Zahlen zu Pegel und Regen kommen nur aus dem amtlichen Abruf.
import { SIEG_BETZDORF } from "./live.js";
import { alle } from "./store.js";
import { auswerten as analyse } from "./analyse.js";
import { auswerten as lkAuswerten } from "./lagekarte.js";
import { alterMin, datumZeit } from "./util.js";

const R = (titel, einheit, prio, sz, text = "") => ({ titel, einheit, prio, schutzziel: sz, text });

export const BIBLIOTHEK = {
  hochwasser: {
    label: "Hochwasser",
    guenstig: "Niederschlag lässt nach, Pegel erreichen Scheitel unter der Meldehöhe oder knapp darüber; Ausuferungen bleiben auf Wiesen und Uferwege beschränkt.",
    wahrscheinlich: "Pegel steigen weiter bis zum Scheitel; einzelne tief liegende Straßen, Keller und Uferbereiche laufen voll; Sperrungen und Umleitungen über mehrere Stunden; Fragen der Bevölkerung nehmen stark zu.",
    unguenstig: "Weiterer Starkregen im Einzugsgebiet (auch NRW), Scheitel deutlich über Meldehöhe; Ortslagen überflutet, Einrichtungen mit hilfsbedürftigen Menschen betroffen, Strom- und Trinkwasserausfälle in Ortsteilen, Ortsteile abgeschnitten.",
    zeit: { "2h": "Anstieg der Pegel verfolgen, Unterlieger warnen", "6h": "Scheitelbereich, höchste Belastung", "24h": "Rückgang, Schadensaufnahme, Aufräumen, Hygiene" },
    anzeichen: ["Pegel Weidenau (NRW) und Betzdorf: Anstieg je Stunde und Abstand zur Meldehöhe", "DWD-Warnungen Dauerregen oder Unwetter im Einzugsgebiet von Sieg, Heller, Wied", "Meldungen über überflutete Keller und Straßen", "Strom- oder Wasserversorger melden Gefährdung von Anlagen"],
    reaktionen: [R("Amtliche Pegel und Vorhersage stündlich abrufen und im Lagebericht führen", "LAGE", "sofort", 1), R("Einrichtungen in Hochwassergefahrenflächen (Pflege, Kitas, Schulen) informieren und Räumungsbereitschaft abfragen", "GESUND", "sofort", 2), R("Warnung und Verhaltenshinweise für Anlieger vorbereiten (Keller, Fahrzeuge, Strom abschalten)", "PRESSE", "sofort", 1), R("Notunterkünfte und Verpflegung vorbereiten", "GESUND", "2h", 3), R("Versorger zu Gefährdung von Umspannwerken, Pumpwerken, Kläranlagen befragen", "VERSORG", "2h", 3), R("Sandsäcke, Pumpen, Bagger bei Betrieben vorab anfragen", "VERSORG", "2h", 4)],
  },
  starkregen: {
    label: "Starkregen / Sturzflut",
    guenstig: "Zelle zieht schnell durch, örtliche Überflutungen von Straßen und Kellern ohne Gefahr für Menschen.",
    wahrscheinlich: "Mehrere Einsatzstellen gleichzeitig, kleine Bäche treten schnell über die Ufer, Schlamm und Geröll auf Straßen, Sperrungen in engen Tälern.",
    unguenstig: "Sturzflut in engen Tälern ohne Vorwarnzeit, Gefahr für Menschen in Kellern, Unterführungen und Fahrzeugen; Hangrutschungen; Ausfall von Strom und Telekommunikation in Ortsteilen.",
    zeit: { "2h": "Akutphase, Menschenrettung durch Gefahrenabwehr", "6h": "Abfluss, Schlamm, Folgeschäden sichtbar", "24h": "Aufräumen, Hygiene, Prüfung von Brücken und Hängen" },
    anzeichen: ["DWD-Unwetterwarnung Starkregen Stufe 3 oder 4", "Radar zeigt stehende oder wiederkehrende Zellen", "Häufung von Notrufen über die Leitstelle", "Bäche mit schnell steigendem Wasser und Treibgut"],
    reaktionen: [R("Warnung der Bevölkerung vorschlagen: Keller, Unterführungen und Bachnähe meiden", "PRESSE", "sofort", 1), R("Lage der Einsatzleitung zu Einsatzschwerpunkten abfragen und in der Lagekarte führen", "VERB", "sofort", 4), R("Einrichtungen mit hilfsbedürftigen Menschen in Bachnähe anrufen", "GESUND", "sofort", 2), R("Bauhöfe und Betriebe mit Radlader und Kipper für Räumung vormerken", "VERSORG", "2h", 4)],
  },
  hangrutsch: {
    label: "Hangrutsch / Erdfall",
    guenstig: "Rutschung kommt zum Stillstand, Straße bleibt gesperrt, keine Gebäude gefährdet.",
    wahrscheinlich: "Sperrung für Tage, Umleitung über Nebenstraßen mit Engstellen, Gutachter erforderlich, Fragen zu Schulweg, Pendelverkehr und Rettungsdienst.",
    unguenstig: "Weitere Bewegungen bei Regen, Gebäude oder Leitungen (Gas, Wasser, Strom) gefährdet, Räumung von Wohnhäusern, Ortsteil abgeschnitten.",
    zeit: { "2h": "Sicherung, Sperrung, erste Begutachtung", "6h": "Umleitung, Prüfung Leitungen und Gebäude", "24h": "Gutachten, Planung Sicherung, Schulweg und ÖPNV" },
    anzeichen: ["Neue Risse in Fahrbahn oder Hang", "Weiterer Regen laut DWD", "Meldungen der Versorger zu Leitungen im Hang"],
    reaktionen: [R("Straßenbaulastträger und Geologen (LGB) einbinden, Gutachten anfordern", "ORDNUNG", "sofort", 4), R("Umleitung, Schulbus und ÖPNV abstimmen", "ORDNUNG", "2h", 4), R("Rettungswege und Anfahrtszeiten für abgeschnittene Bereiche prüfen", "VERB", "sofort", 1), R("Versorger zu Leitungen im Rutschbereich befragen", "VERSORG", "2h", 3)],
  },
  sperrung: {
    label: "Straßensperrung / Verkehr",
    guenstig: "Sperrung nur kurz, Umleitung leistungsfähig.",
    wahrscheinlich: "Rückstau und Umleitungsverkehr durch Ortslagen, längere Fahrzeiten für Rettungsdienst und Pendler, Schulbusse betroffen.",
    unguenstig: "Mehrere Sperrungen gleichzeitig, Ortsteile ohne Zufahrt, Versorgung von Pflegeeinrichtungen und Dialysepatienten verzögert.",
    zeit: { "2h": "Umleitung einrichten, informieren", "6h": "Pendler- und Schulverkehr steuern", "24h": "Dauerlösung, Wiederöffnung planen" },
    anzeichen: ["Rückstau-Meldungen der Polizei", "Beschwerden über Umleitung", "Einschränkungen für Rettungsdienst"],
    reaktionen: [R("Umleitung und Rettungswege mit Polizei und Leitstelle abstimmen", "VERB", "sofort", 1), R("Bevölkerung über Sperrung und Umleitung informieren", "PRESSE", "2h", 4), R("Betroffene Pflege- und Dialysetransporte prüfen", "GESUND", "2h", 2)],
  },
  strom: {
    label: "Stromausfall",
    guenstig: "Netzbetreiber stellt Versorgung binnen weniger Stunden wieder her.",
    wahrscheinlich: "Ausfall über mehrere Stunden: Mobilfunk und Festnetz fallen teilweise aus, Wasserdruck sinkt in höheren Lagen, Heimbeatmete und Pflegeeinrichtungen brauchen Unterstützung, Kühlketten gefährdet.",
    unguenstig: "Ausfall über 24 Stunden: Notrufe nicht absetzbar, Trinkwasser und Abwasser gestört, Notstrom braucht Kraftstoff, Wärme fehlt im Winter, Anlaufstellen werden zum zentralen Kontaktpunkt.",
    zeit: { "2h": "Ursache und Dauer beim Netzbetreiber klären", "6h": "Mobilfunk, Wasser, Pflege, Anlaufstellen", "24h": "Kraftstofflogistik, Wärme, Verpflegung" },
    anzeichen: ["Prognose des Netzbetreibers zur Dauer", "Ausfall von Mobilfunkstandorten", "Druckabfall Trinkwasser", "Notstromaggregate melden Kraftstoffbedarf"],
    reaktionen: [R("Netzbetreiber nach Ursache, Gebiet und voraussichtlicher Dauer fragen", "VERSORG", "sofort", 3), R("Notfall-Infopunkte (Anlaufstellen) öffnen und besetzen", "GESUND", "2h", 1), R("Heimbeatmete und Pflegeeinrichtungen mit Notstrombedarf ermitteln", "GESUND", "sofort", 2), R("Kraftstoffversorgung für Notstrom (Klinik, Wasser, Feuerwehr) sichern", "VERSORG", "2h", 3), R("Bevölkerung per Radio und Lautsprecher informieren (Mobilfunk unsicher)", "PRESSE", "sofort", 1)],
  },
  wasser: {
    label: "Trinkwasser",
    guenstig: "Störung örtlich begrenzt, Versorger stellt binnen Stunden wieder her.",
    wahrscheinlich: "Abkochgebot oder Ersatzversorgung für Ortsteile über mehrere Tage, Nachfrage nach Wasser in Flaschen, besondere Betroffenheit von Kliniken, Pflege, Dialyse, Kitas.",
    unguenstig: "Großflächiger Ausfall, Ersatzversorgung mit Tankwagen nötig, Hygieneprobleme in Einrichtungen, Löschwasser eingeschränkt.",
    zeit: { "2h": "Gebiet abgrenzen, Gesundheitsamt einbinden", "6h": "Information, Ersatzversorgung starten", "24h": "Durchhaltefähigkeit, Proben, Aufhebung planen" },
    anzeichen: ["Laborbefunde und Bewertung Gesundheitsamt", "Meldungen über Druckabfall", "Bedarf von Kliniken und Dialyse"],
    reaktionen: [R("Gesundheitsamt und Versorger zusammenführen, Versorgungsgebiet abgrenzen", "GESUND", "sofort", 3), R("Abkochgebot oder Nutzungsverbot bekannt machen (Entscheidung Gesundheitsamt)", "PRESSE", "sofort", 1), R("Ersatzversorgung planen (Tankwagen, Flaschenwasser, Ausgabestellen)", "VERSORG", "2h", 3)],
  },
  brand: {
    label: "Brand / Vegetationsbrand",
    guenstig: "Brand schnell unter Kontrolle, Rauch ohne Gefährdung.",
    wahrscheinlich: "Rauchentwicklung über Ortslagen, Warnung Fenster und Türen schließen, Sperrungen, längerer Einsatz mit Ablösung.",
    unguenstig: "Ausbreitung durch Wind und Trockenheit, Räumung von Häusern oder Einrichtungen, Löschwasserversorgung kritisch.",
    zeit: { "2h": "Warnung Rauch, Sperrungen", "6h": "Ablösung, Verpflegung Einsatzkräfte", "24h": "Brandwache, Schadstoffmessung, Nachsorge" },
    anzeichen: ["Windrichtung und -stärke laut DWD", "Rauchmeldungen aus Ortslagen", "Löschwasserbedarf"],
    reaktionen: [R("Warnung Rauch vorschlagen (Fenster und Türen schließen, Lüftung aus)", "PRESSE", "sofort", 1), R("Verpflegung und Ablösung der Einsatzkräfte planen", "GESUND", "2h", 4), R("Löschwasser: Landwirte mit Wasserfässern vormerken", "VERSORG", "2h", 4)],
  },
  gefahrstoff: {
    label: "Gefahrstoff",
    guenstig: "Austritt gestoppt, keine Ausbreitung über das Gelände hinaus.",
    wahrscheinlich: "Warnung im Abwindbereich, Sperrungen, Messungen, Fragen zu Gesundheit und Lebensmitteln.",
    unguenstig: "Ausbreitung über Luft oder Gewässer, Räumung oder Schutz in Gebäuden für größere Bereiche, Trinkwasser oder Landwirtschaft betroffen.",
    zeit: { "2h": "Warnung, Schutz in Gebäuden", "6h": "Messergebnisse, Entwarnung oder Ausweitung", "24h": "Umwelt, Boden, Gewässer, Landwirtschaft" },
    anzeichen: ["Messwerte der Gefahrenabwehr", "Windrichtung", "Gewässer: Verfärbung, Fischsterben"],
    reaktionen: [R("Warnung Abwindbereich vorschlagen", "PRESSE", "sofort", 1), R("Untere Wasserbehörde und SGD einbinden, Gewässer beobachten", "UMWELT", "sofort", 5), R("Einrichtungen im Abwindbereich informieren", "GESUND", "sofort", 2)],
  },
  manv: {
    label: "Viele Verletzte",
    guenstig: "Versorgung durch Rettungsdienst mit Nachbarkräften ausreichend.",
    wahrscheinlich: "Kliniken im Kreis und angrenzend stark belastet, Angehörige suchen Auskunft, Medien fragen nach.",
    unguenstig: "Kliniken an der Grenze, Patienten müssen weit verteilt werden, psychosoziale Notfallversorgung über Tage.",
    zeit: { "2h": "Rettung, Verteilung (Rettungsdienst)", "6h": "Angehörigenbetreuung, Auskunftsstelle", "24h": "Nachsorge, PSNV" },
    anzeichen: ["Zahl der Verletzten laut Einsatzleitung", "Kapazitätsmeldungen der Kliniken"],
    reaktionen: [R("Personenauskunftsstelle und Angehörigentelefon vorbereiten", "GESUND", "sofort", 1), R("Pressearbeit nur mit bestätigten Zahlen der Einsatzleitung", "PRESSE", "sofort", 4), R("PSNV-Kräfte anfordern lassen", "GESUND", "2h", 1)],
  },
  hitze: {
    label: "Hitze",
    guenstig: "Hitze nur wenige Tage, Nächte kühlen ab.",
    wahrscheinlich: "Mehrere Hitzetage mit Tropennächten: Belastung für Ältere, Pflegebedürftige, Kleinkinder; mehr Rettungsdiensteinsätze.",
    unguenstig: "Lange Hitzewelle mit Trockenheit: Vegetationsbrände, Wasserknappheit, Ausfälle bei Pflege und Kliniken.",
    zeit: { "2h": "Hitzewarnung weitergeben", "6h": "Einrichtungen prüfen", "24h": "Kühlorte, Trinkwasser, Brandschutz" },
    anzeichen: ["DWD-Hitzewarnung", "Zunahme Rettungsdiensteinsätze", "Waldbrandgefahrenindex"],
    reaktionen: [R("Pflegeeinrichtungen und Kitas auf Hitzeschutz hinweisen", "GESUND", "2h", 2), R("Verhaltenshinweise Hitze veröffentlichen", "PRESSE", "2h", 1)],
  },
  sturm: {
    label: "Sturm / Schnee / Eis",
    guenstig: "Einzelne umgestürzte Bäume, Straßen schnell frei.",
    wahrscheinlich: "Viele Straßen durch Bäume oder Schnee blockiert, Stromleitungen beschädigt, Pendler und Schulbusse betroffen.",
    unguenstig: "Großflächige Stromausfälle, Ortsteile abgeschnitten, Pflegedienste kommen nicht zu Patienten.",
    zeit: { "2h": "Warnung, Räumung Hauptachsen", "6h": "Strom, Pflege, Schulen", "24h": "Aufräumen, Forst, Versorgung" },
    anzeichen: ["DWD-Warnung Sturm, Schnee, Glätte", "Meldungen der Netzbetreiber", "Streusalzvorrat der Straßenmeistereien"],
    reaktionen: [R("Winterdienst und Forst mit Betrieben (Schneepflug, Harvester) verstärken", "VERSORG", "2h", 4), R("Pflegedienste zur Erreichbarkeit ihrer Patienten befragen", "GESUND", "2h", 2), R("Schulausfall mit Schulbehörde abstimmen", "GESUND", "2h", 2)],
  },
  tk: {
    label: "Ausfall Telekommunikation / IT",
    guenstig: "Störung schnell behoben.",
    wahrscheinlich: "Notruf in Teilgebieten nicht erreichbar, Verwaltung und Einrichtungen eingeschränkt.",
    unguenstig: "Längerer Ausfall: Notruf nur über Anlaufstellen und Feuerwehrhäuser, Information nur über Radio und Lautsprecher.",
    zeit: { "2h": "Ausmaß klären, Ersatzwege", "6h": "Anlaufstellen besetzen", "24h": "Durchhaltefähigkeit" },
    anzeichen: ["Meldungen der Netzbetreiber", "Leitstelle meldet Rückgang der Notrufe aus einem Gebiet"],
    reaktionen: [R("Anlaufstellen als Notrufmeldestellen besetzen", "GESUND", "sofort", 1), R("Information über Radio und Lautsprecherwagen", "PRESSE", "sofort", 1), R("Funkverbindung Stab–Verbandsgemeinden sicherstellen", "INNEN", "sofort", 4)],
  },
  evakuierung: {
    label: "Evakuierung / Räumung",
    guenstig: "Räumung kleiner Bereiche, Unterbringung privat.",
    wahrscheinlich: "Notunterkünfte werden belegt, Verpflegung, Betreuung und Registrierung nötig, Fragen zu Haustieren und Medikamenten.",
    unguenstig: "Räumung von Pflegeeinrichtungen oder großen Ortsteilen, Transport liegender Personen, Unterbringung über mehrere Tage.",
    zeit: { "2h": "Räumung, Transport, Registrierung", "6h": "Unterkunft, Verpflegung, Betreuung", "24h": "Rückkehr oder längere Unterbringung" },
    anzeichen: ["Zahl der zu räumenden Personen laut Einsatzleitung", "Belegung der Notunterkünfte"],
    reaktionen: [R("Notunterkünfte öffnen, Belegung im Bereich Stab führen", "GESUND", "sofort", 3), R("Transporte für nicht gehfähige Personen organisieren (Busse, Krankentransport)", "GESUND", "sofort", 2), R("Bevölkerung über Sammelplätze und Unterkünfte informieren", "PRESSE", "sofort", 1), R("Verpflegung berechnen und bestellen (Bereich Stab › Kosten)", "INNEN", "2h", 3)],
  },
};
const ALLGEMEIN = {
  label: "Allgemeine Lage",
  guenstig: "Lage beruhigt sich, Normalbetrieb in Sicht.",
  wahrscheinlich: "Lage bleibt einige Stunden bestehen, Informationsbedarf der Bevölkerung steigt.",
  unguenstig: "Lage weitet sich aus oder es kommen Folgeereignisse hinzu (Strom, Verkehr, Versorgung).",
  zeit: { "2h": "Lagebild festigen", "6h": "Durchhaltefähigkeit des Stabes", "24h": "Schichtbetrieb, Nachsorge" },
  anzeichen: ["Neue Meldungen und deren Bestätigung", "Amtliche Warnungen"],
  reaktionen: [R("Lagebild mit Einsatzleitung abgleichen", "LAGE", "sofort", 4), R("Schichtplan für den Stab festlegen", "INNEN", "2h", 4)],
};

// Daten sammeln und Prognose bilden. lage = aktive Lage
export async function prognose(lage) {
  const [ausw, daten, eintr, aufg, kap] = await Promise.all(["auswertung", "lagedaten", "karteneintrag", "aufgabe", "kapazitaet"].map(t => alle(t, lage.id)));
  const a = ausw.sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
  const ids = new Set(a?.erkannt?.szIds || (lage.titel || lage.beschreibung ? analyse({ text: `${lage.titel || ""}. ${lage.beschreibung || ""}` }).erkannt.szIds : []));
  const lk = lkAuswerten(eintr);
  for (const x of lk) { const art = x.e.art; if (art === "evakuierung") ids.add("evakuierung"); if (art === "sperrung" || art === "umleitung") ids.add("sperrung"); if (art === "ausfall" && /strom/i.test(x.text)) ids.add("strom"); }
  const ext = daten.filter(d => d.art === "Externe Lage").sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
  const fakten = [], warn = [];
  let pegel = null;
  if (ext) {
    const p = ext.daten?.quellen?.pegel_rlp?.werte?.find(w => /betzdorf/i.test(w.name));
    if (p?.w_cm != null) {
      pegel = p; const s = SIEG_BETZDORF;
      fakten.push(`Pegel Betzdorf ${p.w_cm} cm (Meldehöhe ${s.mh1} cm)${p.tendenz_1h_cm != null ? `, Tendenz ${p.tendenz_1h_cm > 0 ? "+" : ""}${p.tendenz_1h_cm} cm in 1 h` : ""}, amtlicher Abruf ${datumZeit(ext.zeit)}${alterMin(ext.zeit) > 30 ? " (VERALTET, neu abrufen)" : ""}.`);
      if (p.tendenz_1h_cm > 0 && p.w_cm < s.mh1) fakten.push(`Rechnerisch bei gleicher Tendenz Meldehöhe in etwa ${Math.round((s.mh1 - p.w_cm) / p.tendenz_1h_cm)} h. Das ist eine Fortschreibung, keine Hochwasservorhersage.`);
      if (p.w_cm >= s.mh1 - 40) ids.add("hochwasser");
    }
    for (const b of (ext.daten?.bewertung || []).filter(b => b.ernst >= 2).slice(0, 5)) fakten.push(b.text);
  } else warn.push("Keine amtlichen Daten in dieser Lage abgerufen. Bereich Externe Lage: Jetzt abrufen.");
  const hilflos = [...new Map(lk.flatMap(x => x.hilflos).map(r => [r.kennung, r])).values()];
  if (hilflos.length) fakten.push(`In Gefahren- oder Schadensbereichen der Lagekarte liegen ${hilflos.length} Einrichtungen mit besonders schutzbedürftigen Menschen: ${hilflos.slice(0, 6).map(r => r.name).join(", ")}${hilflos.length > 6 ? " …" : ""}.`);
  const ew = lk.reduce((s, x) => s + (x.ew?.einwohner || 0), 0);
  if (ew) fakten.push(`In eingezeichneten Flächen wohnen rund ${ew} Menschen (Wohnplatzverzeichnis, Näherung).`);
  const offen = aufg.filter(x => !["Abgeschlossen", "Verworfen"].includes(x.status));
  const ueber = offen.filter(x => x.frist && new Date(x.frist) < Date.now());
  if (ueber.length) warn.push(`${ueber.length === 1 ? "1 Aufgabe" : ueber.length + " Aufgaben"} überfällig: Durchhaltefähigkeit des Stabes prüfen.`);
  const plaetze = kap.filter(k => k.status !== "geschlossen").reduce((s, k) => s + (+k.plaetze || 0), 0), belegt = kap.reduce((s, k) => s + (+k.belegt || 0), 0);
  if (plaetze && belegt / plaetze > .7) warn.push(`Unterkünfte zu ${Math.round(belegt / plaetze * 100)} % belegt: weitere Unterkünfte vorbereiten.`);
  const bausteine = [...ids].map(id => ({ id, ...(BIBLIOTHEK[id] || null) })).filter(b => b.label);
  if (!bausteine.length) bausteine.push({ id: "allgemein", ...ALLGEMEIN });
  // Tendenz bestimmen: welche Entwicklung ist nach den Anzeichen wahrscheinlicher?
  let tendenz = "wahrscheinlich";
  if (pegel && pegel.tendenz_1h_cm != null) tendenz = pegel.tendenz_1h_cm > 10 || pegel.w_cm >= SIEG_BETZDORF.mh2 ? "unguenstig" : pegel.tendenz_1h_cm < 0 ? "guenstig" : "wahrscheinlich";
  if ((ext?.daten?.bewertung || []).some(b => b.ernst >= 3)) tendenz = "unguenstig";
  return { erstellt: new Date().toISOString(), bausteine, fakten, warn, tendenz, hilflos, quelleAuswertung: a ? datumZeit(a.zeit) : null };
}

export function prognoseText(p) {
  const L = [];
  L.push(`Prognose (Stand ${datumZeit(p.erstellt)}). Grundlage: ${p.quelleAuswertung ? "Lageauswertung " + p.quelleAuswertung : "keine Lageauswertung"}, Lagekarte, amtliche Daten.`);
  for (const f of p.fakten) L.push("- " + f);
  for (const w of p.warn) L.push("- Achtung: " + w);
  for (const b of p.bausteine) {
    L.push("", `${b.label}:`, `  günstig: ${b.guenstig}`, `  wahrscheinlich: ${b.wahrscheinlich}`, `  ungünstig: ${b.unguenstig}`);
    L.push(`  Zeitachse: 2 h ${b.zeit["2h"]}; 6 h ${b.zeit["6h"]}; 24 h ${b.zeit["24h"]}.`);
    L.push(`  Beobachten: ${b.anzeichen.join("; ")}.`);
  }
  L.push("", `Einschätzung nach den vorliegenden Anzeichen: Entwicklung ${({ guenstig: "günstig", wahrscheinlich: "wie wahrscheinlich beschrieben", unguenstig: "eher ungünstig, auf den ungünstigen Fall vorbereiten" })[p.tendenz]}. Annahme, keine Vorhersage.`);
  return L.join("\n");
}
