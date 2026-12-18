// Kaskadeneffekte kritischer Infrastruktur (regelbasiert)
// Zeigt, welche Folgeausfälle aus einem Ereignis entstehen können, in Zeitstufen, mit Bezug zur Datenbasis.
// Zeitangaben sind Prüfzeitpunkte, keine Aussagen über tatsächliche Reserven: Reserven beim Betreiber erfragen.
import { DB } from "./datenbasis.js";

const txt = r => `${r.name || ""} ${r.unterkategorie || ""} ${r.art || ""} ${r.anlagenart || ""}`.toLowerCase();
const zaehl = (rows, re) => rows.filter(r => re.test(txt(r))).length;

function inGebiet(kat, ags) { const s = new Set(ags); return (DB.kat[kat] || []).filter(r => !ags.length || s.has(r.ags)); }

const HQ_STUFEN = { hq10: /^HQ10 /, hq100: /^HQ10 |^HQ100/, hqextrem: /^HQ10 |^HQ100|^HQextrem/ };
// Einrichtungen in Hochwassergefahrenflächen (07_Auswertungen) bis zur gewählten Stufe; ohne "neben der Fläche"
export function hqEinrichtungen(stufe = "hqextrem", ags = []) {
  const s = new Set(ags), re = HQ_STUFEN[stufe] || HQ_STUFEN.hqextrem;
  return (DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || []).filter(r => (!ags.length || s.has((r.kennung || "").split("-")[1])) && re.test(r.betroffen_ab || ""));
}
function hqZeilen(ags) { return hqEinrichtungen("hqextrem", ags); }

export function kaskaden({ szIds = [], ags = [], hqStufe = null } = {}) {
  const ids = new Set(szIds), out = [];
  const add = (phase, bereich, folge, daten, schutzziel) => out.push({ phase, bereich, folge, daten: daten || "", schutzziel });
  const ver = inGebiet("VER", ags), pfl = inGebiet("PFL", ags), ges = inGebiet("GES", ags), tnk = inGebiet("TNK", ags), anl = inGebiet("ANL", ags), krh = inGebiet("KRH", ags);
  const pflS = pfl.filter(r => /heim|stationär|stationaer|hospiz|wohngruppe|behinderung/i.test(txt(r)));
  const dialyse = ges.filter(r => /dialyse|nephro/i.test(txt(r)));
  const wasser = zaehl(ver, /wasserwerk|hochbehälter|hochbehaelter|pumpwerk|brunnen|quelle|trinkwasser|wasserbehälter|wasserbehaelter/);
  const abwasser = zaehl(ver, /kläranlage|klaeranlage|abwasser|regenüberlauf|regenueberlauf|mischwasser|pumpwerk/);
  const strom = zaehl(ver, /umspann|trafo|schaltanlage|station/);
  const funk = zaehl(ver, /funk|mobilfunk|sendemast|antenne/);
  const gebiet = ags.length ? `im betroffenen Gebiet` : `im Kreis`;
  let stromDrin = false;
  const stromKette = () => {
    if (stromDrin) return; stromDrin = true;
    add("sofort bis 1 h", "Menschen in Notlagen", "Personen in Aufzügen, Heimbeatmung und Sauerstoffgeräte (Akku), elektrische Pflegebetten, Hausnotruf", `${pflS.length} stationäre Pflege-/Betreuungseinrichtungen ${gebiet}; Heimbeatmete: Liste bei Pflegediensten und Gesundheitsamt anfragen (nicht in Datenbasis)`, 1);
    add("sofort bis 1 h", "Verkehr", "Ampeln, Schranken, Bahnübergänge, Tunnelbeleuchtung fallen aus", "", 4);
    add("1 bis 8 h", "Kommunikation", "Mobilfunk und Festnetz können ausfallen, sobald Notstrom der Anlagen erschöpft ist; Notruf 112 dann nicht erreichbar", `${funk ? funk + " Funkstandorte in der Datenbasis; " : ""}Reserven bei Netzbetreibern erfragen; Notfall-Infopunkte: ${anl.length || (DB.kat.ANL || []).length} in der Datenbasis`, 1);
    add("1 bis 8 h", "Trinkwasser", "Pumpwerke und Hochbehälter ohne Strom: Druckabfall, zuerst in höher gelegenen Ortsteilen", `${wasser} Wasseranlagen ${gebiet}; Füllstände und Notstrom bei Wasserversorger erfragen`, 3);
    add("1 bis 8 h", "Abwasser", "Abwasserpumpwerke stehen: Rückstau, Überlauf in Gewässer", `${abwasser} Abwasseranlagen ${gebiet}`, 5);
    add("1 bis 8 h", "Medizin", "Dialyse, Arztpraxen, Apotheken (Kühlware) eingeschränkt; Krankenhäuser auf Notstrom", `${dialyse.length} Dialysestandorte, ${krh.length} Kliniken ${gebiet}; Notstromdauer und Kraftstoffvorrat erfragen`, 1);
    add("1 bis 8 h", "Versorgung", "Tankstellen ohne Pumpen, Kassen und Kartenzahlung gestört, Kühlketten Lebensmittel", `${tnk.length} Tankstellen ${gebiet}`, 3);
    add("8 bis 24 h", "Notstrom", "Notstromaggregate (Klinik, Pflege, Wasser, Feuerwehr) brauchen Kraftstoff-Nachschub", "Kraftstofflogistik und Vorrangliste festlegen", 3);
    add("8 bis 24 h", "Wärme", "Heizungen fallen aus (Pumpen, Steuerung); im Winter Auskühlung von Wohnungen und Heimen", "Wärmeinseln/Anlaufstellen mit Notstrom benennen", 2);
    add("8 bis 24 h", "Tiere", "Melk-, Lüftungs- und Tränkeanlagen in Ställen", "Veterinäramt, Kreisbauernverband einbinden", 5);
    add("über 24 h", "Grundversorgung", "Lebensmittel, Hygiene, Bargeld, Medikamente; Unterbringung Hilfsbedürftiger mit Strom und Wärme", "Notversorgung über Anlaufstellen planen", 3);
  };
  if (ids.has("strom")) stromKette();
  if (ids.has("hochwasser") || ids.has("starkregen")) {
    const hq = hqEinrichtungen(hqStufe || "hqextrem", ags);
    const hqVer = hq.filter(r => r.kategorie === "VER"), hqPfl = hq.filter(r => r.kategorie === "PFL"), hqKrh = hq.filter(r => r.kategorie === "KRH");
    const hqStrom = zaehl(hqVer, /umspann|trafo|station/), hqAbw = zaehl(hqVer, /klär|klaer|abwasser|mischwasser|regen/), hqWas = zaehl(hqVer, /wasser|brunnen|quelle|hochbeh/);
    add("vor Eintritt", "Vorwarnung", "Gebäude in Hochwassergefahrenflächen räumen lassen (Vorlauf für Pflege und Kliniken)", `${hqPfl.length} Pflege-/Betreuungseinrichtungen, ${hqKrh.length} Kliniken in Hochwassergefahrenflächen ${gebiet}`, 2);
    add("sofort", "Strom", "Überflutete Umspann- und Trafostationen werden abgeschaltet: Stromausfall auch außerhalb der Überflutungsfläche", `${hqStrom} Stromanlagen in Hochwassergefahrenflächen ${gebiet}`, 3);
    add("sofort", "Verkehr", "Überflutete Straßen und Unterführungen: Rettungswege und Orte können abgeschnitten werden", "Erreichbarkeit unter „Was-wäre-wenn“ berechnen", 1);
    add("1 bis 8 h", "Abwasser und Umwelt", "Kläranlagen und Pumpwerke überflutet; Heizöltanks aufgeschwommen: Gewässerverunreinigung", `${hqAbw} Abwasseranlagen in Hochwassergefahrenflächen ${gebiet}`, 5);
    add("1 bis 8 h", "Trinkwasser", "Brunnen und Schutzzonen überflutet: Verkeimung, Abkochgebot möglich (Gesundheitsamt)", `${hqWas} Wasseranlagen in Hochwassergefahrenflächen ${gebiet}`, 3);
    if (hqStrom) stromKette();
    add("über 24 h", "Wiederherstellung", "Schlamm, Sperrmüll, Trocknung, Schimmel; Gutachten für Gebäude und Brücken", "Betriebe mit Gerät (Bagger, Pumpen, Container) in der Betriebsdatenbank", 6);
  }
  if (ids.has("hangrutsch") || ids.has("sperrung")) {
    add("sofort", "Rettungswege", "Längere Anfahrt für Feuerwehr und Rettungsdienst", "Fahrzeiten vorher/nachher unter „Was-wäre-wenn“", 1);
    add("1 bis 8 h", "Pflege und Medizin", "Pflegedienst-Touren, Dialysefahrten, Medikamentenlieferungen umplanen", `${dialyse.length} Dialysestandorte, ${pflS.length} stationäre Einrichtungen ${gebiet}`, 2);
    add("1 bis 8 h", "Schüler und Pendler", "Schülerverkehr und Busse umleiten, Pendlerströme", "Verkehrsunternehmen, Schulträger", 2);
    add("über 24 h", "Wirtschaft und Versorgung", "Lieferketten, Lebensmittel- und Kraftstoffanlieferung", "", 3);
  }
  if (ids.has("tk")) {
    add("sofort", "Notruf", "Notrufe 110/112 möglicherweise nicht absetzbar; Hausnotruf und Aufzugsnotruf gestört", `Notfall-Infopunkte besetzen: ${anl.length || (DB.kat.ANL || []).length} in der Datenbasis; Feuerwehrhäuser als Meldestellen`, 1);
    add("1 bis 8 h", "Medizin", "Telemedizin, Rezepte, Abrechnung und Laborbefunde gestört", "", 3);
    add("1 bis 8 h", "Versorgung", "Kartenzahlung fällt aus, Bargeld knapp", "", 3);
  }
  if (ids.has("wasser")) {
    add("sofort", "Medizin", "Kliniken und Dialyse haben hohen Wasserbedarf", `${krh.length} Kliniken, ${dialyse.length} Dialysestandorte ${gebiet}`, 1);
    add("sofort", "Brandschutz", "Löschwasser aus dem Netz fehlt: Hydranten ohne Druck", "Löschwasserentnahmestellen und Pendelverkehr mit Feuerwehr klären", 1);
    add("1 bis 8 h", "Pflege", "Pflegeheime: Trinken, Hygiene, Küche", `${pflS.length} stationäre Einrichtungen ${gebiet}`, 2);
    add("8 bis 24 h", "Bevölkerung und Tiere", "Trinkwasserausgabe, Hygiene, Tierhaltung", "Ausgabestellen und Wasserwagen planen", 3);
  }
  if (ids.has("hitze")) {
    add("vor Eintritt", "Hilflose", "Pflegeheime, Kitas, ambulant Versorgte und Alleinlebende über 80 durch Hitze gefährdet", `${pflS.length} stationäre Einrichtungen ${gebiet}`, 2);
    add("1 bis 3 Tage", "Medizin", "Mehr Rettungseinsätze und Klinikaufnahmen", `${krh.length} Kliniken ${gebiet}`, 1);
    add("1 bis 3 Tage", "Trinkwasser", "Verbrauchsspitzen, Druckabfall in Hochzonen", `${wasser} Wasseranlagen ${gebiet}`, 3);
    add("mehrere Tage", "Umwelt", "Waldbrandgefahr, Niedrigwasser, Fischsterben", "Forstamt, Untere Wasserbehörde", 5);
  }
  return out.sort((a, b) => PHASEN_REIHE.indexOf(a.phase) - PHASEN_REIHE.indexOf(b.phase) || a.schutzziel - b.schutzziel);
}

export const PHASEN_REIHE = ["vor Eintritt", "sofort", "sofort bis 1 h", "1 bis 8 h", "8 bis 24 h", "1 bis 3 Tage", "über 24 h", "mehrere Tage"];
