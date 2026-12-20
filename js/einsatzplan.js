// Einsatzpläne (Musterszenarien): Was bei einem bestimmten Ereignis an einem bestimmten Ort voraussichtlich zu tun ist.
// Grundlage sind nur die Datenbasis, der Rechenkern (Was-wäre-wenn, Regelwerk, Kaskaden) und die Planungswerte.
// Nichts wird erfunden: Wo Daten fehlen, steht das als Lücke im Plan. Schätzungen und Annahmen sind als solche bezeichnet.
// Ein Plan ist eine Vorbereitung für den Stab, kein Lagebild und keine einsatztaktische Anweisung.
import { DB, KATEGORIEN } from "./datenbasis.js";
import { berechnen } from "./view_szenarien.js";
import { auswerten, EINHEITEN, einheitVon, PRIO, SCHUTZZIELE } from "./analyse.js";
import { kaskaden, hqEinrichtungen } from "./kaskaden.js";
import { HQ_BIT } from "./netz.js";
import { zahl, wert, bestaetigt, unbestaetigte, dokBloecke as planungswerteBloecke } from "./planungswerte.js";
import { saetze } from "./kosten.js";
import { distKm, punktInPolygon, kontaktTeile, mz } from "./util.js";
import { tiefeText } from "./live.js";

// ---------------------------------------------------------------- Hilfen
const n0 = v => Math.round(+v || 0).toLocaleString("de-DE");
const dez = (v, st = 1) => (+v || 0).toLocaleString("de-DE", { maximumFractionDigits: st });
const ganz = v => parseInt(String(v ?? "").replace(/[^\d-]/g, ""), 10) || 0;
const auf = Math.ceil;
const kurz = s => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "").toLowerCase();
const eur = n => Math.round(+n || 0).toLocaleString("de-DE") + " €";
const agsVon = r => r.ags || String(r.kennung || "").split("-")[1] || "";
const anschrift = r => [r.strasse, [r.plz, r.ort || r.ortsgemeinde].filter(Boolean).join(" ")].filter(Boolean).join(", ");
const tel = r => { const t = kontaktTeile(r).filter(x => x.typ === "tel"); return t.map(x => (x.art === "Tel." ? "" : x.art + " ") + x.wert).join("; "); };
const mail = r => r?.funktions_email || r?.email || "";
const ungeprueft = r => /ungepr|unsicher/i.test(`${r.pruefstatus || ""} ${r.sicherheitsgrad || ""}`);

export const STUFEN = { hq10: "häufiges Hochwasser (HQ10)", hq100: "mittleres Hochwasser (HQ100)", hqextrem: "seltenes, extremes Hochwasser (HQextrem)" };
export const ART_NAME = { hq: "Hochwasser", starkregen: "Starkregen und Sturzflut", strom: "Stromausfall", wasser: "Ausfall der Trinkwasserversorgung", tk: "Ausfall von Telefon, Mobilfunk und Notruf", hitze: "Hitzewelle", sturm: "Sturm mit umgestürzten Bäumen" };

function huelle(geom) { let x0 = 180, y0 = 90, x1 = -180, y1 = -90; const lauf = c => { if (typeof c[0] === "number") { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(lauf); }; lauf(geom.coordinates); return [x0, y0, x1, y1]; }
const inHuelle = (b, lon, lat) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];

let idx = null, idxFuer = null;
function satz(kennung) {
  if (idxFuer !== DB.kat) { idx = new Map(); for (const rows of Object.values(DB.kat)) for (const r of rows) idx.set(r.kennung, r); idxFuer = DB.kat; }
  return idx.get(kennung) || null;
}

// ---------------------------------------------------------------- Gewässer je Gemeinde
// Gewässernamen stehen nur in den gesetzlichen Überschwemmungsgebieten. Eine Gemeinde gehört zu einem Gewässer,
// wenn Randpunkte des Überschwemmungsgebiets in ihrer Fläche liegen.
let gew = null, gewFuer = null;
export function gewaesserJeGemeinde() {
  if (gew && gewFuer === DB.geo) return gew;
  const gem = DB.gemeinden.filter(g => g._polygon).map(g => ({ g, b: huelle(g._polygon) }));
  const treffer = new Map();
  for (const f of DB.geo?.uesg?.features || []) {
    const name = String(f.properties?.GEW_NAME || "").trim(); if (!name || !f.geometry) continue;
    const ringe = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.map(p => p[0]) : f.geometry.type === "Polygon" ? [f.geometry.coordinates[0]] : [];
    if (!treffer.has(name)) treffer.set(name, new Map());
    const m = treffer.get(name);
    for (const ring of ringe) {
      const schritt = Math.max(1, Math.floor(ring.length / 80));
      for (let i = 0; i < ring.length; i += schritt) { const [lon, lat] = ring[i]; const t = gem.find(x => inHuelle(x.b, lon, lat) && punktInPolygon(lon, lat, x.g._polygon)); if (t) m.set(t.g.ags, (m.get(t.g.ags) || 0) + 1); }
    }
  }
  gew = [...treffer].map(([name, m]) => ({ name, gemeinden: [...m].filter(([, n]) => n >= 2).map(([ags]) => DB.gemeinden.find(g => g.ags === ags)).filter(Boolean) })).filter(x => x.gemeinden.length).sort((a, b) => b.gemeinden.length - a.gemeinden.length || a.name.localeCompare(b.name, "de"));
  gewFuer = DB.geo;
  return gew;
}

const szGem = ags => DB.szenario?.gemeinden?.[ags] || {};
const hqEw = (ags, st) => +szGem(ags)[st + "_ew_schaetzung"] || 0;
const gebTabelle = () => Object.fromEntries((DB.auswertungen?.Gebaeude_Hochwasser_je_Gemeinde || []).map(r => [r.ags, r]));

// ---------------------------------------------------------------- Katalog der Musterszenarien
export function katalog() {
  const out = [], de = (a, b) => a.localeCompare(b, "de");
  const vgs = [...new Set(DB.gemeinden.map(g => g.verbandsgemeinde))].sort(de), alle = DB.gemeinden.map(g => g.ags);
  const geb = gebTabelle(), gefaehrdet = ags => hqEw(ags, "hqextrem") > 0 || ganz(geb[ags]?.hqextrem_wohngebaeude) > 0;
  const benannt = new Set();
  for (const gw of gewaesserJeGemeinde()) {
    const orte = gw.gemeinden.filter(g => gefaehrdet(g.ags)).sort((a, b) => hqEw(b.ags, "hq100") - hqEw(a.ags, "hq100") || de(a.name, b.name));
    if (!orte.length) continue;
    const gruppe = `Hochwasser ${gw.name}`;
    if (orte.length > 1) out.push({ id: `hq-${kurz(gw.name)}-alle`, gruppe, titel: `Hochwasser ${gw.name}, gesamter Verlauf im Kreis`, art: "hq", gewaesser: gw.name, ags: orte.map(g => g.ags), umfang: `${orte.length} Orte` });
    for (const g of orte) { benannt.add(g.ags); out.push({ id: `hq-${kurz(gw.name)}-${g.ags}`, gruppe, titel: `Hochwasser ${gw.name} in ${g.name}`, art: "hq", gewaesser: gw.name, ags: [g.ags], ort: g.name }); }
  }
  for (const g of DB.gemeinden.filter(g => !benannt.has(g.ags) && gefaehrdet(g.ags)).sort((a, b) => de(a.name, b.name)))
    out.push({ id: `hq-ort-${g.ags}`, gruppe: "Hochwasser an weiteren Gewässern", titel: `Hochwasser in ${g.name}`, art: "hq", gewaesser: "", ags: [g.ags], ort: g.name });
  const jeVg = (art, gruppe, text, mitKreis) => {
    if (mitKreis) out.push({ id: `${art}-kreis`, gruppe, titel: `${text} im gesamten Landkreis`, art, ags: alle, kreis: true, umfang: `${alle.length} Gemeinden` });
    for (const v of vgs) { const ags = DB.gemeinden.filter(g => g.verbandsgemeinde === v).map(g => g.ags); out.push({ id: `${art}-${kurz(v)}`, gruppe, titel: `${text} in der Verbandsgemeinde ${v}`, art, ags, vg: v, umfang: `${ags.length} Gemeinden` }); }
  };
  jeVg("starkregen", "Starkregen und Sturzflut", "Starkregen und Sturzflut", false);
  jeVg("strom", "Stromausfall", "Langer Stromausfall", true);
  jeVg("wasser", "Ausfall der Trinkwasserversorgung", "Ausfall der Trinkwasserversorgung", false);
  jeVg("tk", "Ausfall von Telefon und Mobilfunk", "Ausfall von Telefon, Mobilfunk und Notruf", true);
  jeVg("hitze", "Hitzewelle", "Hitzewelle", true);
  jeVg("sturm", "Sturm", "Sturm mit umgestürzten Bäumen", true);
  return out;
}
export const eintrag = id => katalog().find(e => e.id === id) || null;

// ---------------------------------------------------------------- Vorschläge je Ereignisart
// THW-Einheiten laut Einheitenkatalog der Datenbasis (Vorschlag zur Voranfrage, die Anforderung entscheidet die Einsatzleitung)
const THW = {
  hq: [/Wasserschaden\/Pumpen Typ B/, /Notversorgung/, /^Bergungsgruppe$/, /Räumen Typ A/, /Elektroversorgung/, /^FGr Infrastruktur/, /Wassergefahren Typ A/, /Trinkwasserversorgung/, /Logistik-Verpflegung/, /Mobiler Hochwasser-Pegel/, /Unbemannte Luftfahrtsysteme/],
  starkregen: [/Wasserschaden\/Pumpen Typ B/, /Notversorgung/, /^Bergungsgruppe$/, /Räumen Typ A/, /^FGr Infrastruktur/, /Einsatzstellensicherung/, /Unbemannte Luftfahrtsysteme/],
  strom: [/Elektroversorgung/, /Notversorgung/, /^FGr Infrastruktur/, /Logistik-Verpflegung/, /Führungsunterstützung/, /Kommunikation Typ A/],
  wasser: [/Trinkwasserversorgung/, /^FGr Infrastruktur/, /Logistik-Materialwirtschaft/, /Schwerer Transport/],
  tk: [/Kommunikation Typ A/, /Kommunikation Typ B/, /Führungsunterstützung/, /Notversorgung/],
  hitze: [/Trinkwasserversorgung/, /Logistik-Verpflegung/],
  sturm: [/^Bergungsgruppe$/, /Räumen Typ A/, /Notversorgung/, /Elektroversorgung/, /Unbemannte Luftfahrtsysteme/],
};
// Betriebe aus der Unternehmensdatenbank nach Art der Mittel (Feld ressourcenart)
const BETRIEBE = {
  hq: [["Pumpen, Sanitär, Brunnenbau", /^Sanitär, Heizung, Pumpen/], ["Bagger, Radlader, Kipper", /^Erdbau, Tiefbau/], ["Baumaschinen und Personal", /^Bauunternehmen/], ["Sandsäcke, Folie, Werkzeug", /^Baustoffe, Baumarkt/], ["Lastwagen und Transport", /^Transport, Spedition/], ["Busse für eine Räumung", /^Personenbeförderung/], ["Traktoren und Anhänger", /^Landwirtschaft/], ["Zelte und Geräteverleih", /^Maschinen- und Geräteverleih/], ["Notstrom und Elektroarbeiten", /^Elektro/], ["Container und Entsorgung", /^Entsorgung/]],
  starkregen: [["Pumpen, Sanitär, Brunnenbau", /^Sanitär, Heizung, Pumpen/], ["Bagger, Radlader, Kipper", /^Erdbau, Tiefbau/], ["Baumaschinen und Personal", /^Bauunternehmen/], ["Sandsäcke, Folie, Werkzeug", /^Baustoffe, Baumarkt/], ["Lastwagen und Transport", /^Transport, Spedition/], ["Traktoren und Anhänger", /^Landwirtschaft/], ["Notstrom und Elektroarbeiten", /^Elektro/], ["Container und Entsorgung", /^Entsorgung/]],
  strom: [["Notstrom und Elektroarbeiten", /^Elektro/], ["Aggregate, Licht (Veranstaltungstechnik)", /^Veranstaltungstechnik/], ["Geräteverleih, Zelte", /^Maschinen- und Geräteverleih/], ["Kraftstoff und Brennstoffe", /^Energie, Brennstoffe/], ["Lebensmittel und Getränke (Großhandel)", /^Großhandel Lebensmittel/], ["Busse und Fahrdienste", /^Personenbeförderung/]],
  wasser: [["Wasserfässer, Traktoren", /^Landwirtschaft/], ["Lastwagen und Transport", /^Transport, Spedition/], ["Getränke und Lebensmittel (Großhandel)", /^Großhandel Lebensmittel/], ["Sanitär, Pumpen, Brunnenbau", /^Sanitär, Heizung, Pumpen/]],
  tk: [["Telekommunikation", /^Telekommunikation/], ["Elektroarbeiten, Notstrom", /^Elektro/], ["Funk, Licht, Aggregate (Veranstaltungstechnik)", /^Veranstaltungstechnik/]],
  hitze: [["Getränke und Lebensmittel (Großhandel)", /^Großhandel Lebensmittel/], ["Busse und Fahrdienste", /^Personenbeförderung/]],
  sturm: [["Forstunternehmen (Motorsägen, Rückezug)", /^Forstunternehmen/], ["Garten- und Landschaftsbau (Häcksler, Kleinbagger)", /^Garten- und Landschaftsbau/], ["Dachdecker, Zimmerei (Notsicherung)", /^Dachdecker, Zimmerei/], ["Kran und Hebetechnik", /^Kran, Hebetechnik/], ["Bagger, Radlader, Kipper", /^Erdbau, Tiefbau/], ["Notstrom und Elektroarbeiten", /^Elektro/]],
};
const STATIONAER = /Pflegeheim|Seniorenheim|Behinderung|Hospiz|Tagespflege|Pflege \/ Betreuung/;
const HALLE = /Halle|Bürgerhaus|Gemeindehaus|Kirche/;
const BEHERBERGUNG = /^Hotel|Gästehaus|Wanderherberge/;
const IM_FREIEN = /Sportplatz|Skatepark|Stadion|Kampfbahn|Sportanlage|Bolzplatz/i;   // keine Gebäude, als Betreuungsstelle ungeeignet

// ---------------------------------------------------------------- Rechenkern aufrufen
async function rechnen(e, stufe) {
  const gebietName = e.kreis ? "Landkreis Altenkirchen" : e.vg ? "Verbandsgemeinde " + e.vg : e.ags.map(a => DB.gemeinden.find(g => g.ags === a)?.name).join(", ");
  if (e.art === "sturm") {
    const meldung = `PLANSPIEL: Sturm mit Orkanböen, umgestürzte Bäume, Straßen blockiert, Stromleitungen beschädigt in ${gebietName}`;
    return { art: "sturm", gebietName, agsListe: e.ags, annahmen: [], erreich: null, expo: null, sri: null, kask: kaskaden({ szIds: ["sturm"], ags: e.kreis ? [] : e.ags }), auswertung: auswerten({ text: meldung, agsManuell: e.ags, betriebsart: "Übung" }), meldung };
  }
  const s = await berechnen({ art: e.art === "hq" ? stufe : e.art, gebiet: "", ags: e.kreis ? [] : e.ags, strasse: "", lagekarte: false });
  if (e.kreis || e.ags.length > 40) s.auswertung = auswerten({ text: s.meldung, agsManuell: e.ags, betriebsart: "Übung" });
  return { ...s, gebietName };
}

// Gesperrte klassifizierte Straßen je Gemeinde bei der Hochwasserstufe (Länge in Metern)
function gesperrteStrassen(stufe, gem) {
  const S = DB.szenario, out = new Map(gem.map(g => [g.ags, {}]));
  if (!S?.kanten?.length) return out;
  const bit = HQ_BIT[stufe], hb = gem.filter(g => g._polygon).map(g => ({ g, b: huelle(g._polygon) }));
  for (const k of S.kanten) {
    if (!(k.hq & bit) || !/^[ABLK]\s?\d/.test(k.n || "")) continue;
    const a = S.knoten[k.a], b = S.knoten[k.b], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    const t = hb.find(z => inHuelle(z.b, x, y) && punktInPolygon(x, y, z.g._polygon));
    if (t) { const m = out.get(t.g.ags); m[k.n] = (m[k.n] || 0) + k.l; }
  }
  return out;
}

function kapazitaet(r) {
  const f = ganz(r.grundflaeche_m2), k = ganz(r.personenkapazitaet), fl = zahl("flaecheJePerson") || 4.5;
  if (f && (!k || /^rechnerisch/.test(r.kapazitaet_rechenweg || ""))) return { plaetze: Math.floor(f * 0.7 / fl), art: "rechnerisch", weg: `${n0(f)} m² Grundfläche × 0,7 nutzbar ÷ ${dez(fl)} m² je Person` };
  if (k) return { plaetze: k, art: "laut Quelle", weg: r.kapazitaet_rechenweg || "" };
  return { plaetze: 0, art: "unbekannt", weg: "" };
}

// ---------------------------------------------------------------- Plan erstellen
export async function planErstellen(e, { stufe = "hq100", tage = 2, einsatzkraefte = null, betroffene = null } = {}) {
  const hq = e.art === "hq", flaechig = !["hq", "starkregen"].includes(e.art);
  const s = await rechnen(e, stufe), a = s.auswertung;
  const gem = e.ags.map(x => DB.gemeinden.find(g => g.ags === x)).filter(Boolean), agsSet = new Set(e.ags);
  const vgNamen = [...new Set(gem.map(g => g.verbandsgemeinde))];
  const luecken = [], annahmen = [...(s.annahmen || [])];
  const luecke = t => { if (t && !luecken.includes(t)) luecken.push(t); };
  tage = Math.max(1, +tage || 1);

  // Gefahrenlage der Einrichtungen
  const hqAlle = new Map(hqEinrichtungen("hqextrem", []).map(r => [r.kennung, r.betroffen_ab || ""]));
  const tiefen = Object.fromEntries((DB.auswertungen?.Wassertiefen_Einrichtungen || []).map(r => [r.kennung, r]));
  const nass = r => e.art === "starkregen" && (+tiefen[r.kennung]?.sri10_1h_cm || 0) >= 10;
  const gefaehrdet = r => (hq || e.art === "starkregen") && (hqAlle.has(r.kennung) || nass(r));
  const gefahrText = r => hqAlle.has(r.kennung) ? `in der Hochwassergefahrenfläche (ab ${String(hqAlle.get(r.kennung)).split(" ")[0]})` : nass(r) ? `bei extremem Starkregen ${tiefeText(+tiefen[r.kennung].sri10_1h_cm)} Wasser am Gebäude` : "";

  // Orte
  const geb = gebTabelle(), sperr = hq ? gesperrteStrassen(stufe, gem) : new Map();
  const expoEinr = hq ? (s.expo?.einr || []) : e.art === "starkregen" ? (s.sri || []).map(r => ({ ...r, tiefe: r.sri10 })) : [];
  const orte = gem.map(g => {
    const hier = r => r.ags === g.ags;
    const o = { ags: g.ags, name: g.name, vg: g.verbandsgemeinde, einwohner: g.einw, ue80: ganz(g._bev?.personen_80plus_geschaetzt), lat: g.lat, lon: g.lon,
      feuerwehr: (DB.kat.FW || []).filter(hier), pflege: [...(DB.kat.PFL || []).filter(r => hier(r) && STATIONAER.test(r.unterkategorie || "")), ...(DB.kat.EGH || []).filter(hier)], kliniken: (DB.kat.KRH || []).filter(hier),
      anlaufstellen: (DB.kat.ANL || []).filter(hier), kitas: (DB.kat.KIT || []).filter(hier).length, schulen: (DB.kat.SCH || []).filter(hier).length,
      spitze: (DB.kat.AMT || []).find(r => hier(r) && /^(Orts|Stadt)bürgermeister/.test(r.funktion || "")) || null,
      netz: String(g._netz?.netzbetreiber_strom_haeufigster || "").replace(/\s*\(SNB\d+\)/, "").replace("＆", "&") };
    o.pflegePlaetze = o.pflege.reduce((t, r) => t + ganz(r.plaetze), 0);
    if (hq) {
      o.gefahrEw = hqEw(g.ags, stufe); o.anteil = +szGem(g.ags)[stufe + "_anteil"] || 0;
      o.geb = ganz(geb[g.ags]?.[stufe + "_gebaeude"]); o.wohn = ganz(geb[g.ags]?.[stufe + "_wohngebaeude"]);
      o.abgeschnitten = (s.erreich?.abgeschnitten || []).filter(w => w.ags === g.ags);
      o.strassen = Object.entries(sperr.get(g.ags) || {}).sort((x, y) => y[1] - x[1]).map(([name, m]) => ({ name, km: Math.round(m / 100) / 10 })).filter(x => x.km >= 0.1);
    }
    o.einr = expoEinr.filter(r => agsVon(r) === g.ags && !/^Fiktiver Datensatz/.test(r.name || "")).map(r => ({ ...r, _satz: satz(r.kennung) }));
    o.schutz = o.einr.filter(r => ["KRH", "EGH", "KIT", "SCH"].includes(r.kategorie) || (r.kategorie === "PFL" && STATIONAER.test(r.unterkategorie || "")));
    o.infra = o.einr.filter(r => r.kategorie === "VER");
    o.kritisch = o.einr.filter(r => ["FW", "POL", "BEH", "ANL", "TNK", "RIS", "MED"].includes(r.kategorie));
    return o;
  });
  const ewGebiet = orte.reduce((t, o) => t + o.einwohner, 0), ue80 = orte.reduce((t, o) => t + o.ue80, 0);
  const gefahrEw = hq ? orte.reduce((t, o) => t + o.gefahrEw, 0) : 0;
  const abgeschnitten = hq ? orte.flatMap(o => o.abgeschnitten.map(w => ({ ...w, ort: o.name }))) : [];
  const abgEw = abgeschnitten.reduce((t, w) => t + (w.ew || 0), 0);
  const pflegeAlle = orte.flatMap(o => o.pflege), pflegeGefahr = orte.flatMap(o => o.schutz.filter(r => ["PFL", "EGH", "KRH"].includes(r.kategorie)));

  // Schwerpunkte für Entfernungen
  const schwer = (hq ? orte.filter(o => o.gefahrEw > 0 || o.wohn > 0) : orte).filter(o => isFinite(o.lat));
  const punkte = (schwer.length ? schwer : orte).map(o => [o.lat, o.lon]);
  const naehe = r => r._lat == null ? Infinity : Math.min(...punkte.map(p => distKm(p[0], p[1], r._lat, r._lon)));
  const naherOrt = r => { let best = null, bd = Infinity; for (const o of orte) { const d = distKm(o.lat, o.lon, r._lat, r._lon); if (d < bd) { bd = d; best = o; } } return best?.name || ""; };
  const imGebiet = r => agsSet.has(r.ags);
  const naechste = (rows, n, { maxKm = 25, filter = () => true } = {}) => rows.filter(r => r._lat != null && filter(r)).map(r => ({ r, km: naehe(r) })).filter(x => x.km <= maxKm).sort((x, y) => x.km - y.km).slice(0, n);

  // ---------------- Versorgungsbedarf
  const P = id => zahl(id), ann = id => bestaetigt(id) ? "" : " (Annahme, nicht bestätigt)";
  const bedarf = [];
  const zeile = (posten, menge, rechenweg, stand) => bedarf.push({ posten, menge, rechenweg, stand });
  let basis = null, basisText = "", unterkunft = 0, beispiel = false;
  if (betroffene != null && betroffene !== "") { basis = Math.max(0, +betroffene || 0); basisText = "Eingabe des Stabes"; }
  else if (hq) { basis = gefahrEw; basisText = `Einwohner in der Gefahrenfläche bei ${STUFEN[stufe]}: Einwohner der Gemeinde × Anteil der Ortslage in der Überflutungsfläche (Schätzung, keine Zählung)`; }
  else if (["strom", "wasser", "tk"].includes(e.art)) { basis = ewGebiet; basisText = "alle Einwohner des Gebiets (Annahme des Szenarios: Ausfall im ganzen Gebiet)"; }
  else if (e.art === "starkregen") { basis = 100; beispiel = true; basisText = "Rechenbeispiel für 100 Betroffene. Die Zahl der Betroffenen lässt sich bei Starkregen aus den Daten nicht ableiten. Bitte die erwartete Zahl eintragen."; luecke("Zahl der Betroffenen bei Starkregen: aus den Daten nicht ableitbar (Sturzflutgefahrenkarten liegen nur als Wassertiefe an Einrichtungen vor). Erwartete Zahl im Plan eintragen."); }
  if (basis != null) zeile("Betroffene", `${n0(basis)} Personen`, basisText, betroffene != null && betroffene !== "" ? "Eingabe" : beispiel ? "Rechenbeispiel" : hq ? "Schätzung" : "Annahme");
  if (basis != null && (hq || e.art === "starkregen")) {
    unterkunft = auf(basis * P("anteilUnterkunft") / 100);
    zeile("Plätze in Betreuungsstellen und Notunterkünften", `${n0(unterkunft)} Plätze`, `${n0(basis)} Betroffene × ${dez(P("anteilUnterkunft"))} %${ann("anteilUnterkunft")}`, bestaetigt("anteilUnterkunft") ? "bestätigt" : "Annahme");
    zeile("Fläche für die Unterbringung", `${n0(unterkunft * P("flaecheJePerson"))} m²`, `${n0(unterkunft)} Plätze × ${dez(P("flaecheJePerson"))} m² je Person${ann("flaecheJePerson")}`, bestaetigt("flaecheJePerson") ? "bestätigt" : "Annahme");
    zeile("Toiletten in den Unterkünften", mz(auf(unterkunft / Math.max(1, P("personenJeToilette"))), "Toilette", "Toiletten"), `${n0(unterkunft)} Plätze ÷ ${dez(P("personenJeToilette"))} Personen je Toilette${ann("personenJeToilette")}`, bestaetigt("personenJeToilette") ? "bestätigt" : "Annahme");
    const ohne = auf(basis * P("anteilOhneFahrzeug") / 100);
    zeile("Transport bei Räumung", `${n0(ohne)} Personen, ${mz(auf(ohne / Math.max(1, P("plaetzeJeBus"))), "Busfahrt", "Busfahrten")}`, `${n0(basis)} Betroffene × ${dez(P("anteilOhneFahrzeug"))} % ohne eigene Fahrmöglichkeit${ann("anteilOhneFahrzeug")} ÷ ${dez(P("plaetzeJeBus"))} Plätze je Bus${ann("plaetzeJeBus")}`, "Annahme");
  }
  if (basis != null && e.art === "strom") {
    unterkunft = auf(basis * P("anteilBetreuungAusfall") / 100);
    zeile("Plätze in Betreuungsstellen (Wärme, Strom für medizinische Geräte, Auskunft)", `${n0(unterkunft)} Plätze`, `${n0(basis)} Einwohner × ${dez(P("anteilBetreuungAusfall"))} %${ann("anteilBetreuungAusfall")}`, bestaetigt("anteilBetreuungAusfall") ? "bestätigt" : "Annahme");
  }
  if (unterkunft) {
    zeile("Verpflegung der Betreuten", `${n0(unterkunft * P("mahlzeiten"))} Mahlzeiten je Tag, ${n0(unterkunft * P("mahlzeiten") * tage)} in ${tage} ${tage === 1 ? "Tag" : "Tagen"}`, `${n0(unterkunft)} Personen × ${dez(P("mahlzeiten"))} Mahlzeiten je Tag${ann("mahlzeiten")} × ${tage} ${tage === 1 ? "Tag" : "Tage"}`, bestaetigt("mahlzeiten") ? "bestätigt" : "Annahme");
    zeile("Getränke für die Betreuten", `${n0(unterkunft * P("getraenk"))} Liter je Tag, ${n0(unterkunft * P("getraenk") * tage)} Liter in ${tage} ${tage === 1 ? "Tag" : "Tagen"}`, `${n0(unterkunft)} Personen × ${dez(P("getraenk"))} Liter je Tag${ann("getraenk")} × ${tage} ${tage === 1 ? "Tag" : "Tage"}`, bestaetigt("getraenk") ? "bestätigt" : "Annahme");
  }
  if (e.art === "wasser" && basis != null) {
    const l = basis * P("trinkwasserNot");
    zeile("Trinkwasser-Notversorgung", `${n0(l)} Liter je Tag (${dez(l / 1000)} m³), ${dez(l * tage / 1000)} m³ in ${tage} ${tage === 1 ? "Tag" : "Tagen"}`, `${n0(basis)} Einwohner × ${dez(P("trinkwasserNot"))} Liter je Person und Tag (gesetzt: ${wert("trinkwasserNot").quelle}) × ${tage} ${tage === 1 ? "Tag" : "Tage"}`, "gesetzt");
  }
  if (hq && abgEw) {
    const l = abgEw * P("trinkwasserNot");
    zeile("Trinkwasser für abgeschnittene Wohnplätze, falls dort die Versorgung ausfällt", `${n0(l)} Liter je Tag`, `${n0(abgEw)} Einwohner in ${abgeschnitten.length} abgeschnittenen Wohnplätzen × ${dez(P("trinkwasserNot"))} Liter je Person und Tag (gesetzt)`, "gesetzt");
  }
  if (["strom", "hitze", "tk", "wasser"].includes(e.art)) zeile("Besonders zu beachten: Menschen über 80 Jahre", `rund ${n0(ue80)} Personen`, "Anteil der über 80-Jährigen je Gemeinde (amtlich, Stand 2023) × Einwohner (Schätzung)", "Schätzung");
  const pfl = (hq || e.art === "starkregen") ? pflegeGefahr.map(r => r._satz).filter(Boolean) : pflegeAlle;
  if (pfl.length) { const mit = pfl.filter(r => ganz(r.plaetze)); zeile(hq || e.art === "starkregen" ? "Pflege- und Betreuungsplätze in der Gefahrenfläche" : "Pflege- und Betreuungsplätze im Gebiet", mit.length ? `${n0(mit.reduce((t, r) => t + ganz(r.plaetze), 0))} Plätze in ${mit.length} von ${mz(pfl.length, "Einrichtung", "Einrichtungen")}` : `${mz(pfl.length, "Einrichtung", "Einrichtungen")}, Platzzahl unbekannt`, "Platzzahlen aus der Datenbasis. Zahl der nicht gehfähigen Personen und der Beatmungsplätze ist nicht erfasst (Lücke), bei den Einrichtungen erfragen.", "Datenbasis"); if (mit.length < pfl.length) luecke(`Platzzahl fehlt bei ${mz(pfl.length - mit.length, "Pflege- oder Betreuungseinrichtung", "Pflege- oder Betreuungseinrichtungen")} im Gebiet.`); }
  const kraefte = einsatzkraefte != null && einsatzkraefte !== "" ? Math.max(0, +einsatzkraefte || 0) : null, kBasis = kraefte ?? 100;
  zeile("Verpflegung der Einsatzkräfte", `${n0(kBasis * P("mahlzeiten"))} Mahlzeiten je Tag, ${n0(kBasis * P("mahlzeiten") * tage)} in ${tage} ${tage === 1 ? "Tag" : "Tagen"}`, `${kraefte == null ? "Rechenbeispiel für 100 Einsatzkräfte (tatsächliche Zahl eintragen)" : n0(kraefte) + " Einsatzkräfte (Eingabe)"} × ${dez(P("mahlzeiten"))} Mahlzeiten je Tag${ann("mahlzeiten")} × ${tage} ${tage === 1 ? "Tag" : "Tage"}. Getrennt von der Verpflegung der Betroffenen zu rechnen.`, kraefte == null ? "Rechenbeispiel" : "Eingabe");
  if (kraefte == null) luecke("Zahl der Einsatzkräfte: nicht eingetragen. Die Verpflegung der Einsatzkräfte ist nur als Rechenbeispiel für 100 Kräfte gerechnet.");
  const tagessatz = (saetze().mahlzeiten || []).reduce((t, m) => t + (+m.satz || 0), 0), personenVerpfl = unterkunft + kBasis;
  const kosten = { tagessatz, personen: personenVerpfl, netto: personenVerpfl * tagessatz * tage, text: `(${n0(unterkunft)} Betreute + ${n0(kBasis)} Einsatzkräfte) × ${dez(tagessatz, 2)} € je Person und Tag × ${tage} ${tage === 1 ? "Tag" : "Tage"}` };
  zeile("Kosten der Verpflegung (netto, Planungssatz)", eur(kosten.netto), kosten.text + ". Der Tagessatz ist eine Planungsannahme (Seite „Anforderungen, Kosten“, Kostensätze).", "Annahme");
  if (unbestaetigte().length && bedarf.some(x => x.rechenweg.includes("Annahme, nicht bestätigt"))) luecke("Planungswerte sind bis auf die Trinkwassernotversorgung nicht bestätigt. Bitte vom Katastrophenschutz des Kreises festlegen lassen (Seite „Einsatzpläne“, Kasten Planungswerte).");

  // ---------------- Versorgungspunkte (Vorschläge)
  const punkt = (r, extra = {}) => ({ kennung: r.kennung, name: r.name + (ungeprueft(r) ? " *" : ""), art: r.unterkategorie || KATEGORIEN[r._kat]?.label || "", anschrift: anschrift(r), ort: r.ortsgemeinde || r.ort || "", telefon: tel(r), email: mail(r), internet: r.internet || "", ungeprueft: ungeprueft(r), quelle: r.quelle_stelle || "", ...extra });
  const hallen = (DB.kat.UNT || []).filter(r => HALLE.test(r.unterkategorie || "") && !IM_FREIEN.test(r.name || "") && r._lat != null && !gefaehrdet(r)).map(r => ({ r, kap: kapazitaet(r), km: naehe(r), halle: /^Halle/.test(r.unterkategorie || "") }));
  // Zuerst Hallen und Bürgerhäuser, erst danach Gemeindehäuser und Kirchen. Bei Hochwasser nach Entfernung, bei flächigen Ausfällen nach Größe und reihum je Verbandsgemeinde.
  const reihe = liste => {
    if (!flaechig) return liste.filter(x => x.km <= 12).sort((x, y) => (x.kap.plaetze < 20) - (y.kap.plaetze < 20) || x.km - y.km);
    const drin = liste.filter(x => imGebiet(x.r)).sort((x, y) => y.kap.plaetze - x.kap.plaetze), jeVg = vgNamen.map(v => drin.filter(x => x.r.verbandsgemeinde === v)), out = [];
    for (let i = 0; out.length < drin.length && i < 60; i++) for (const l of jeVg) if (l[i]) out.push(l[i]);
    return out;
  };
  const kandidaten = [...reihe(hallen.filter(x => x.halle)), ...reihe(hallen.filter(x => !x.halle))];
  const betreuung = []; let plaetzeSumme = 0;
  const mindestens = e.kreis ? vgNamen.length * 2 : 3, hoechstens = e.kreis ? 14 : flaechig ? 8 : orte.length > 3 ? 10 : 6;
  if (e.art !== "hitze") for (const x of kandidaten) {
    if (betreuung.length >= hoechstens) break;
    if (betreuung.length >= mindestens && plaetzeSumme >= unterkunft) break;
    if (!x.kap.plaetze && betreuung.length >= 2) continue;
    betreuung.push(punkt(x.r, { plaetze: x.kap.plaetze, kapArt: x.kap.art, kapWeg: x.kap.weg, km: x.km, fuer: flaechig ? x.r.verbandsgemeinde : naherOrt(x.r), kueche: x.r.kueche || "" }));
    plaetzeSumme += x.kap.plaetze;
  }
  if (!betreuung.length && e.art !== "hitze") luecke("Betreuungsstellen: Im Umkreis ist keine Halle und kein Gemeindehaus außerhalb der Gefahrenfläche mit Koordinate erfasst.");
  else if (unterkunft && plaetzeSumme < unterkunft) luecke(`Betreuungsplätze: Die vorgeschlagenen Objekte bieten rechnerisch ${n0(plaetzeSumme)} Plätze, gebraucht werden ${n0(unterkunft)}. Weitere Objekte (Schulen, Sporthallen) festlegen.`);
  if (betreuung.some(b => b.kapArt !== "laut Quelle")) luecke("Kapazität der Betreuungsstellen: nur rechnerisch aus der Gebäudegrundfläche, nicht begangen. Küche, Sanitär, Heizung, Barrierefreiheit, Notstrom und Schlüsselgewalt sind nicht erfasst.");
  const schulen = naechste(DB.kat.SCH || [], 3, { maxKm: 12, filter: r => !gefaehrdet(r) && (!flaechig || imGebiet(r)) }).map(x => punkt(x.r, { km: x.km }));
  const quartiere = naechste((DB.kat.UNT || []).filter(r => BEHERBERGUNG.test(r.unterkategorie || "")), 4, { maxKm: 15, filter: r => !gefaehrdet(r) }).map(x => punkt(x.r, { km: x.km, plaetze: ganz(x.r.personenkapazitaet) }));
  const kuechen = naechste((DB.kat.VPF || []).filter(r => /Catering|Großküche/.test(r.unterkategorie || "")), 4, { maxKm: 30, filter: r => !gefaehrdet(r) }).map(x => punkt(x.r, { km: x.km }));
  const baecker = naechste((DB.kat.VPF || []).filter(r => /Bäckerei|Metzgerei/.test(r.unterkategorie || "")), 4, { maxKm: 10, filter: r => !gefaehrdet(r) }).map(x => punkt(x.r, { km: x.km }));
  if (!kuechen.length) luecke("Verpflegung: Im Umkreis von 30 km ist kein Caterer und keine Großküche erfasst.");
  const flaechen = (DB.kat.FRE || []).filter(r => r._lat != null && !gefaehrdet(r));
  const bereit = ["hitze", "tk"].includes(e.art) ? [] : naechste(flaechen.filter(r => ganz(r.flaeche_m2) >= 3000), 3, { maxKm: 15, filter: r => !flaechig || imGebiet(r) }).map(x => punkt(x.r, { km: x.km, flaeche: ganz(x.r.flaeche_m2) }));
  if (bereit.length) luecke("Freiflächen (Bereitstellungsraum, Sammelstellen): Untergrund, Zufahrt, Hindernisse und Eigentümer sind nicht geprüft.");
  // Sammelstelle je Ort (Räumung) oder Wasserausgabe je Ort oder Anlaufstelle je Ort
  const jeOrt = [];
  if (!e.kreis) for (const o of orte) {
    const nahe = (rows, km) => rows.filter(r => r._lat != null && !gefaehrdet(r)).map(r => ({ r, km: distKm(o.lat, o.lon, r._lat, r._lon) })).filter(x => x.km <= km).sort((x, y) => x.km - y.km)[0];
    if ((hq && (o.gefahrEw > 0 || o.wohn > 0)) || e.art === "starkregen") { const x = nahe([...(DB.kat.FRE || []), ...(DB.kat.UNT || []).filter(r => HALLE.test(r.unterkategorie || ""))].filter(r => r.ags === o.ags), 6) || nahe(DB.kat.FRE || [], 4); if (x) jeOrt.push({ ort: o.name, zweck: "Sammelstelle für die Räumung", ...punkt(x.r, { km: x.km }) }); else jeOrt.push({ ort: o.name, zweck: "Sammelstelle für die Räumung", name: "kein geeignetes Objekt erfasst", luecke: true }); }
    if (e.art === "wasser") { const fw = o.feuerwehr.find(r => r._lat != null), x = fw ? { r: fw, km: 0 } : nahe((DB.kat.UNT || []).filter(r => HALLE.test(r.unterkategorie || "") && r.ags === o.ags), 8) || nahe((DB.kat.FRE || []).filter(r => r.ags === o.ags), 8); jeOrt.push(x ? { ort: o.name, zweck: `Trinkwasser-Ausgabe (Bedarf ${n0(o.einwohner * P("trinkwasserNot"))} Liter je Tag)`, ...punkt(x.r, { km: x.km }) } : { ort: o.name, zweck: `Trinkwasser-Ausgabe (Bedarf ${n0(o.einwohner * P("trinkwasserNot"))} Liter je Tag)`, name: "kein Objekt erfasst", luecke: true }); }
    if (["strom", "tk"].includes(e.art)) { const x = o.anlaufstellen[0] || o.feuerwehr[0]; jeOrt.push(x ? { ort: o.name, zweck: o.anlaufstellen[0] ? "Notfall-Infostelle (erfasst)" : "Anlaufstelle (Vorschlag: Feuerwehrhaus, mit der Wehrleitung abstimmen)", ...punkt(x, {}) } : { ort: o.name, zweck: "Anlaufstelle für Notrufe und Auskunft", name: "kein Objekt erfasst", luecke: true }); }
  }
  if (jeOrt.some(x => x.luecke)) luecke(`Für ${mz(jeOrt.filter(x => x.luecke).length, "Ort", "Orte")} ist kein Objekt als ${jeOrt.find(x => x.luecke).zweck.split(" (")[0]} erfasst.`);
  const anlauf = (DB.kat.ANL || []).filter(imGebiet).map(r => punkt(r, { besetzung: r.besetzung || "", leistungen: r.leistungen || "" }));
  if (["strom", "tk"].includes(e.art) && !anlauf.length) luecke("Notfall-Infostellen: Für dieses Gebiet sind keine erfasst (bisher nur Verbandsgemeinde Altenkirchen-Flammersfeld).");
  if (e.art === "hitze") luecke("Kühle Orte für die Bevölkerung (klimatisierte öffentliche Gebäude, Kirchen) sind in der Datenbasis nicht erfasst.");

  // ---------------- Kräfte und Einheiten
  const fwOrt = (DB.kat.FW || []).filter(imGebiet), fwVg = e.kreis ? [] : (DB.kat.FW || []).filter(r => !imGebiet(r) && vgNamen.includes(r.verbandsgemeinde));
  const fwZeile = r => ({ kennung: r.kennung, name: r.name, ort: r.ortsgemeinde || r.ort || "", art: r.unterkategorie || "", fahrzeuge: r.fahrzeuge || "", telefon: tel(r), email: mail(r), gefahr: gefahrText(r) });
  const feuerwehr = { imGebiet: fwOrt.map(fwZeile), weitere: fwVg.map(fwZeile) };
  if (!fwOrt.length && !e.kreis) luecke("Feuerwehr: In den betroffenen Gemeinden ist keine Einheit erfasst. Zuständig ist die Feuerwehr der Verbandsgemeinde.");
  const ohneFz = [...fwOrt, ...fwVg].filter(r => !r.fahrzeuge).length; if (ohneFz) luecke(`Feuerwehr: Bei ${mz(ohneFz, "Einheit", "Einheiten")} sind die Fahrzeuge nicht erfasst (bei den Wehrleitungen anfordern).`);
  const katalogThw = DB.extra?.HIO_thw_einheitenkatalog || [];
  const thw = (THW[e.art] || []).map(re => katalogThw.find(k => re.test(k.einheit || ""))).filter(Boolean).map(k => ({ einheit: k.einheit, aufgaben: /^wie Typ A/.test(k.aufgaben || "") ? (katalogThw.find(x => x.einheit === String(k.einheit).replace(/Typ [B-D]$/, "Typ A"))?.aufgaben || k.aufgaben) + String(k.aufgaben).replace(/^wie Typ A,?/, ",").replace(/^,$/, "") : k.aufgaben, staerke: k.staerke_gesamt, imKreis: k.im_kreis_vorhanden }));
  const hio = (DB.kat.HIO || []).filter(r => e.art === "hq" || e.art === "starkregen" ? true : r.organisation !== "DLRG").map(r => ({ kennung: r.kennung, name: r.name, art: r.unterkategorie, faehigkeiten: r.faehigkeiten || "", alarmierung: r.alarmierung_ueber || "", telefon: tel(r), email: mail(r), anschrift: anschrift(r), ungeprueft: ungeprueft(r) }));
  if ((DB.kat.HIO || []).some(r => r.organisation === "DRK" && !tel(r))) luecke("DRK-Kreisverband: Rufnummer, Anschrift und Einheiten (Betreuung, Verpflegung, Sanitätsdienst) fehlen in der Datenbasis.");
  const polizei = (DB.kat.POL || []).filter(r => e.kreis || imGebiet(r) || vgNamen.some(v => String(r.zustaendigkeitsbereich || "").includes(v)) || gem.some(g => String(r.zustaendigkeitsbereich || "").includes(g.name))).map(r => ({ kennung: r.kennung, name: r.name, zustaendig: r.zustaendigkeitsbereich || "", telefon: tel(r), email: mail(r), anschrift: anschrift(r) }));
  const akut = (DB.kat.KRH || []).filter(r => /^Akutkrankenhaus/.test(r.unterkategorie || "") && r._lat != null).map(r => ({ r, km: naehe(r) })).sort((x, y) => x.km - y.km).slice(0, 2).map(x => ({ kennung: x.r.kennung, name: x.r.name, ort: x.r.ortsgemeinde, km: x.km, telefon: tel(x.r), email: mail(x.r), gefahr: hqAlle.has(x.r.kennung) ? `in der Hochwassergefahrenfläche (ab ${String(hqAlle.get(x.r.kennung)).split(" ")[0]})` : "" }));
  const nBetriebe = orte.length > 1 ? 4 : 3;
  const betriebe = (BETRIEBE[e.art] || []).map(([gruppe, re]) => ({ gruppe, liste: naechste((DB.kat.BTR || []).filter(r => re.test(r.ressourcenart || "") && (tel(r) || mail(r))), nBetriebe, { maxKm: e.kreis ? 99 : 25, filter: r => !gefaehrdet(r) }).map(x => ({ name: x.r.name, ort: x.r.ortsgemeinde || x.r.ort || "", km: x.km, telefon: tel(x.r), email: mail(x.r), internet: x.r.internet || "", ressourcenart: x.r.ressourcenart, kennung: x.r.kennung })) })).filter(g => g.liste.length);
  if (betriebe.length) luecke("Betriebe: Gerät, Fahrzeuge, Verfügbarkeit und Erreichbarkeit außerhalb der Geschäftszeit sind nicht erfasst. Es bestehen keine hinterlegten Verträge.");
  // Versorger des Gebiets
  const betreiberNamen = [...new Set(orte.map(o => o.netz).filter(Boolean))];
  const versorger = [];
  for (const r of DB.kat.VER || []) {
    const u = r.unterkategorie || "";
    if (u === "Netzbetreiber Strom" && betreiberNamen.some(n => kurz(r.unternehmen || r.name).includes(kurz(n.split(" ")[0])))) versorger.push({ sparte: "Strom", r });
    else if (/^(Wasserversorger|Wasser\/Abwasser|Wasser \(Fernwasser\))/.test(u) && (vgNamen.includes(r.verbandsgemeinde) || /Fernwasser/.test(u))) versorger.push({ sparte: /Abwasser/.test(`${u} ${r.sparte}`) ? "Wasser, Abwasser" : "Wasser", r });
    else if (u === "Netzbetreiber Gas" && ["hq", "starkregen", "sturm", "strom"].includes(e.art)) versorger.push({ sparte: "Gas (Netzgebiet beim Betreiber klären)", r });
  }
  const versorgerListe = versorger.map(v => ({ kennung: v.r.kennung, sparte: v.sparte, name: /^Netzbetreiber/.test(v.r.unterkategorie || "") ? v.r.unternehmen || v.r.name : v.r.name, stoerung: v.r.stoerungsnummer_24h || v.r.telefon_24h || "", telefon: v.r.telefon || "", email: mail(v.r), gebiet: v.r.verbandsgemeinde || "" }));
  for (const v of vgNamen) if (!versorger.some(x => /^Wasser/.test(x.sparte) && x.r.verbandsgemeinde === v)) luecke(`Wasserversorger der Verbandsgemeinde ${v}: in der Datenbasis nicht mit Störungsnummer erfasst.`);
  if (betreiberNamen.length) annahmen.push("Stromnetzbetreiber je Gemeinde: aus dem Marktstammdatenregister abgeleitet (häufigster Anschlussnetzbetreiber), keine amtliche Netzgebietsauskunft.");

  // ---------------- Aufgaben je Einheit
  const aufgaben = (a.aufgaben || []).map(x => ({ titel: x.titel, beschreibung: x.beschreibung || "", prio: x.prio || "2h", schutzziel: x.schutzziel || 4, einheit: einheitVon(x.einheit || x.funktion)?.id || "LTG", funktion: x.funktion || "", ressourcen: x.ressourcen || "", rechtsgrundlage: x.rechtsgrundlage || "", herkunft: "Regelwerk" }));
  const dazu = (einheit, prio, schutzziel, titel, beschreibung = "", ort = null) => aufgaben.push({ titel, beschreibung, prio, schutzziel, einheit, funktion: EINHEITEN.find(x => x.id === einheit)?.funktionen[0] || "", ort, herkunft: "Einsatzplan" });
  const kt = r => [tel(r), mail(r)].filter(Boolean).join(", ") || "Kontakt fehlt in der Datenbasis";
  if (hq || e.art === "starkregen") {
    for (const o of orte) {
      const ortObj = { ags: o.ags, name: o.name, lat: o.lat, lon: o.lon };
      for (const r of o.schutz.filter(r => ["PFL", "EGH", "KRH"].includes(r.kategorie))) dazu("GESUND", "sofort", 2, `Räumung oder Verbleib klären: ${r.name}, ${o.name}`, `${KATEGORIEN[r.kategorie]?.label || r.kategorie}${r.tiefe != null ? `, Wassertiefe am Gebäude laut Gefahrenkarte ${tiefeText(r.tiefe)}` : ""}${ganz(r._satz?.plaetze) ? `, ${r._satz.plaetze} Plätze` : ""}. Mit der Leitung der Einrichtung klären: Zahl der nicht gehfähigen Personen, Transportbedarf, Zielort, Notstrom. Kontakt: ${r._satz ? kt(r._satz) : "fehlt"}.`, ortObj);
      const kinder = o.schutz.filter(r => ["KIT", "SCH"].includes(r.kategorie));
      if (kinder.length) dazu("GESUND", "2h", 2, `Schulen und Kitas in der Gefahrenfläche in ${o.name}: Betrieb und Abholung regeln`, kinder.map(r => r.name).join("; "), ortObj);
      if (o.abgeschnitten?.length) dazu("ORDNUNG", "2h", 1, `Abgeschnittene Wohnplätze in ${o.name} erreichen und versorgen`, `${o.abgeschnitten.map(w => `${w.name} (${n0(w.ew)} Einwohner)`).join(", ")}. Zugang für Rettungsdienst und Feuerwehr klären, Bewohner vorab informieren, Versorgung über Ortsbürgermeister abstimmen.`, ortObj);
      if (o.strassen?.length && orte.length <= 3) dazu("ORDNUNG", "2h", 4, `Sperrungen und Umleitungen in ${o.name} vorbereiten`, `Voraussichtlich überflutet: ${o.strassen.slice(0, 6).map(x => `${x.name} (${dez(x.km)} km)`).join(", ")}. Mit Straßenbaulastträger und Polizei abstimmen, Umleitung für Rettungsdienst festlegen.`, ortObj);
      const fwNass = o.kritisch.filter(r => r.kategorie === "FW");
      if (fwNass.length) dazu("VERB", "sofort", 4, `Feuerwehrhaus in der Gefahrenfläche: ${fwNass.map(r => r.name).join(", ")}`, "Über die Technische Einsatzleitung klären, ob Fahrzeuge und Gerät rechtzeitig verlegt werden.", ortObj);
      const amt = o.kritisch.filter(r => r.kategorie === "BEH");
      if (amt.length) dazu("INNEN", "2h", 4, `Dienstgebäude in der Gefahrenfläche in ${o.name}: Ausweichsitz klären`, amt.map(r => `${r.name}${r.tiefe != null ? ` (Wassertiefe laut Gefahrenkarte ${tiefeText(r.tiefe)})` : ""}`).join("; ") + ". Mit der Verwaltung klären: Ausweichräume, Sicherung von Akten und Technik, Erreichbarkeit für die Bürger.", ortObj);
      const pol = o.kritisch.filter(r => r.kategorie === "POL");
      if (pol.length) dazu("VERB", "2h", 4, `Polizeidienststelle in der Gefahrenfläche: ${pol.map(r => r.name).join(", ")}`, "Über die Verbindungsperson Polizei klären, ob die Dienststelle arbeitsfähig bleibt und wohin sie ausweicht.", ortObj);
      const ris = o.kritisch.filter(r => r.kategorie === "RIS" || r.kategorie === "TNK");
      if (ris.length) dazu("UMWELT", "2h", 5, `Betriebe mit Gefahrstoffen oder Kraftstoff in der Gefahrenfläche in ${o.name} verständigen`, ris.map(r => `${r.name} (${r.unterkategorie})`).join("; ") + ". Sicherung von Tanks und Lagern ansprechen.", ortObj);
    }
    const mitSperrung = orte.filter(o => o.strassen?.length);
    if (orte.length > 3 && mitSperrung.length) dazu("ORDNUNG", "2h", 4, `Sperrungen und Umleitungen in ${mitSperrung.length} Orten vorbereiten`, mitSperrung.map(o => `${o.name}: ${o.strassen.slice(0, 4).map(x => `${x.name} (${dez(x.km)} km)`).join(", ")}`).join("; ") + ". Mit Straßenbaulastträger und Polizei abstimmen, Umleitungen für den Rettungsdienst festlegen.");
    const jeBetreiber = new Map();
    for (const o of orte) for (const r of o.infra) { const b = r._satz?.traeger_betreiber || r._satz?.unternehmen || "Betreiber unbekannt"; if (!jeBetreiber.has(b)) jeBetreiber.set(b, []); jeBetreiber.get(b).push(`${r.name || r.unterkategorie}, ${o.name}`); }
    for (const [b, liste] of [...jeBetreiber].sort((x, y) => y[1].length - x[1].length).slice(0, 8)) dazu("VERSORG", "sofort", 3, b === "Betreiber unbekannt" ? `Betreiber von ${liste.length === 1 ? "einer Versorgungsanlage" : liste.length + " Versorgungsanlagen"} in der Gefahrenfläche ermitteln und verständigen` : `${b} verständigen: ${liste.length} ${liste.length === 1 ? "Anlage" : "Anlagen"} in der Gefahrenfläche`, liste.slice(0, 12).join("; ") + (liste.length > 12 ? ` und ${liste.length - 12} weitere` : "") + ". Abschaltung, Sicherung und Ersatzversorgung abfragen.");
    if (betreuung.length) dazu("GESUND", "2h", 2, `Betreuungsstellen in Betrieb nehmen (Bedarf rund ${n0(unterkunft)} Plätze)`, betreuung.map(b => `${b.name}, ${b.ort}${b.plaetze ? ` (${n0(b.plaetze)} Plätze ${b.kapArt})` : ""}`).join("; ") + ". Schlüsselgewalt, Heizung, Sanitär und Betreuungspersonal (DRK) klären.");
    if (jeOrt.some(x => !x.luecke)) dazu("ORDNUNG", "2h", 1, "Sammelstellen für die Räumung festlegen und bekannt geben", jeOrt.filter(x => !x.luecke).map(x => `${x.ort}: ${x.name}`).join("; ") + ". Eignung vor Ort prüfen lassen.");
    if (bereit.length) dazu("ORDNUNG", "2h", 4, "Bereitstellungsraum für überörtliche Kräfte festlegen", bereit.map(b => `${b.name}, ${b.ort} (${n0(b.flaeche)} m², ${dez(b.km)} km)`).join("; ") + ". Mit der Technischen Einsatzleitung abstimmen.");
  }
  if (e.art === "strom") {
    if (betreuung.length) dazu("GESUND", "2h", 2, `Betreuungsstellen mit Notstrom und Wärme öffnen (Bedarf rund ${n0(unterkunft)} Plätze)`, betreuung.map(b => `${b.name}, ${b.ort}`).join("; ") + ". Notstromeinspeisung und Heizung je Objekt klären (nicht erfasst).");
    const wasserAnl = (DB.kat.VER || []).filter(r => imGebiet(r) && /^Anlage (Wasser|Abwasser)/.test(r.unterkategorie || "")).length;
    if (wasserAnl) dazu("VERSORG", "2h", 3, `Notstrom für Wasserversorgung und Abwasser klären (${n0(wasserAnl)} Anlagen im Gebiet)`, "Mit den Werken klären: Welche Hochbehälter, Pumpwerke und Kläranlagen haben Notstrom, wie lange reicht der Vorrat in den Hochbehältern, wo wird ein Aggregat gebraucht.");
    if (jeOrt.length) dazu("ORDNUNG", "2h", 1, "Anlaufstellen für Notrufe und Auskunft je Ort besetzen lassen", jeOrt.filter(x => !x.luecke).slice(0, 40).map(x => `${x.ort}: ${x.name}`).join("; ") + ". Besetzung über die Wehrleitungen, Funkverbindung zur Leitstelle sicherstellen.");
  }
  if (e.art === "tk" && jeOrt.length) dazu("ORDNUNG", "sofort", 1, "Anlaufstellen für Notrufe je Ort besetzen lassen und bekannt geben", jeOrt.filter(x => !x.luecke).slice(0, 40).map(x => `${x.ort}: ${x.name}`).join("; ") + ". Bekanntgabe über Lautsprecherfahrzeuge, Aushang und Rundfunk, weil Telefon und Mobilfunk ausgefallen sind.");
  if (e.art === "tk" && pflegeAlle.length) dazu("GESUND", "sofort", 2, "Erreichbarkeit der Pflegeheime sicherstellen (Melder oder Funk)", pflegeAlle.slice(0, 20).map(r => `${r.name}, ${r.ortsgemeinde}`).join("; ") + ". Jede Einrichtung braucht einen Weg, einen Notfall zu melden.");
  if (e.art === "wasser") {
    dazu("VERSORG", "2h", 3, `Trinkwasser-Notversorgung aufbauen: ${dez(basis * P("trinkwasserNot") / 1000)} m³ je Tag`, `Bedarf ${n0(basis)} Einwohner × ${dez(P("trinkwasserNot"))} Liter je Person und Tag. Ausgabestellen je Ort festlegen (Vorschläge im Plan), Wasserwagen, Behälter und abgefülltes Wasser beschaffen, THW Fachgruppe Trinkwasserversorgung voranfragen.`);
    if (pflegeAlle.length || orte.some(o => o.kliniken.length)) dazu("GESUND", "sofort", 2, "Pflegeheime, Kliniken und Dialyse vorrangig mit Wasser versorgen", [...orte.flatMap(o => o.kliniken), ...pflegeAlle].slice(0, 20).map(r => `${r.name}, ${r.ortsgemeinde}`).join("; "));
    dazu("GESUND", "2h", 3, "Abkochgebot oder Nutzungsverbot mit dem Gesundheitsamt klären und bekannt geben", "Zuständig ist das Gesundheitsamt gemeinsam mit dem Wasserversorger. Text für Warnung und Presse vorbereiten.");
  }
  if (thw.length) dazu("VERB", "2h", 4, "THW-Einheiten über die Technische Einsatzleitung voranfragen", thw.map(t => `${t.einheit} (${t.imKreis})`).join("; ") + ". Anforderung im Wege der Amtshilfe über die Leitstelle oder die THW-Regionalstelle Koblenz.");
  if (kuechen.length && (unterkunft || kraefte)) dazu("VERSORG", "2h", 3, `Verpflegung beauftragen für ${n0(unterkunft + kBasis)} Personen, ${tage} ${tage === 1 ? "Tag" : "Tage"} (${n0((unterkunft + kBasis) * P("mahlzeiten"))} Mahlzeiten je Tag)`, `Mögliche Lieferanten: ${kuechen.map(k => `${k.name}, ${k.ort}`).join("; ")}. Angebote über die Seite „Anforderungen, Kosten“ erfassen.`);
  const rang = x => (x.schutzziel || 9) * 10 + (PRIO[x.prio]?.rang ?? 5);
  aufgaben.sort((x, y) => rang(x) - rang(y));
  const jeEinheit = EINHEITEN.map(u => ({ einheit: u, aufgaben: aufgaben.filter(x => x.einheit === u.id) })).filter(x => x.aufgaben.length);

  // ---------------- Kontakte
  const kontakte = [], gesehen = new Set();
  const K = (gruppe, stelle, rolle, telefon, email, zusatz = "") => { const key = `${stelle}|${telefon}|${email}`; if (!stelle || gesehen.has(key)) return; gesehen.add(key); kontakte.push({ gruppe, stelle, rolle, telefon: telefon || "", email: email || "", zusatz }); };
  for (const r of DB.kat.NOT || []) if (/Notruf|Behördenruf|Hochwasser|Giftnotruf|Bereitschaftsdienst/.test(r.unterkategorie || "") && (hq || e.art === "starkregen" || r.unterkategorie !== "Hochwasser")) K("Notrufe und Auskunft", r.name, r.unterkategorie, tel(r), mail(r));
  const kreis = (DB.kat.AMT || []).find(r => r.funktion === "Landrat"); if (kreis) K("Kreis und Verbandsgemeinden", "Kreisverwaltung Altenkirchen", "Gesamtleitung, Verwaltungsstab", tel(kreis), mail(kreis));
  for (const v of DB.vgs.filter(v => vgNamen.includes(v.name))) { const bm = (DB.kat.AMT || []).find(r => r.unterkategorie === "Verbandsgemeinde-Spitze" && r.verbandsgemeinde === v.name && /ürgermeister/.test(r.funktion || "")); K("Kreis und Verbandsgemeinden", `Verbandsgemeinde ${v.name}`, `Verwaltung, Wehrleitung${bm ? ` (${bm.name})` : ""}`, [v.zentrale, bm && tel(bm) !== v.zentrale ? tel(bm) : ""].filter(Boolean).join("; "), bm ? mail(bm) : "", v.verwaltung_anschrift || ""); }
  if (!e.kreis) for (const o of orte) if (o.spitze) K("Ortsgemeinden und Städte", o.spitze.gebietskoerperschaft || o.name, o.spitze.name, tel(o.spitze), mail(o.spitze)); else luecke(`Ortsbürgermeister ${o.name}: nicht erfasst.`);
  for (const p of polizei) K("Polizei", p.name, "Verkehr, Absperrung, Räumung", p.telefon, p.email, p.anschrift);
  for (const h of hio) K("Hilfsorganisationen und THW", h.name, h.art, h.telefon, h.email, h.anschrift);
  for (const f of [...feuerwehr.imGebiet, ...feuerwehr.weitere]) if (f.telefon || f.email) K("Feuerwehr", f.name, "Alarmierung über die Leitstelle (112)", f.telefon, f.email);
  for (const k of akut) K("Kliniken", k.name, `Akutklinik, ${dez(k.km)} km`, k.telefon, k.email);
  for (const o of orte) for (const r of o.kliniken) K("Kliniken", r.name, r.unterkategorie, tel(r), mail(r));
  for (const v of versorgerListe) K("Versorger", v.name, v.sparte, [v.stoerung && "Störung " + v.stoerung, v.telefon].filter(Boolean).join("; "), v.email);
  const heimeKontakt = (hq || e.art === "starkregen") ? pflegeGefahr.map(r => r._satz).filter(Boolean) : e.kreis ? [] : pflegeAlle;
  for (const r of heimeKontakt) K("Pflege und Betreuung", r.name, `${r.unterkategorie}, ${r.ortsgemeinde}`, tel(r), mail(r));
  for (const b of betreuung) K("Betreuungsstellen und Unterkünfte", b.name, `Betreuungsstelle (Vorschlag), ${b.ort}`, b.telefon, b.email);
  for (const b of quartiere) K("Betreuungsstellen und Unterkünfte", b.name, `Hotel oder Pension, ${b.ort}`, b.telefon, b.email);
  for (const b of kuechen) K("Verpflegung", b.name, `Caterer oder Großküche, ${b.ort}`, b.telefon, b.email);
  for (const g of betriebe) for (const b of g.liste) K("Betriebe", b.name, `${g.gruppe}, ${b.ort}`, b.telefon, b.email);
  if ((DB.kat.FW || []).filter(r => imGebiet(r) && !tel(r)).length) luecke("Feuerwehrhäuser: Rufnummern sind überwiegend nicht erfasst. Die Alarmierung läuft über die Integrierte Leitstelle Montabaur (112).");

  // ---------------- Beteiligte
  const beteiligte = {
    stab: jeEinheit.map(x => ({ einheit: x.einheit.name, zweck: x.einheit.zweck, aufgaben: x.aufgaben.length, sofort: x.aufgaben.filter(y => y.prio === "sofort").length })),
    extern: [...new Set([...(a.alarmieren || []), ...vgNamen.map(v => `Verbandsgemeinde ${v} (Verwaltung, Wehrleitung)`), polizei.length ? polizei.map(p => p.name).join(", ") : "", thw.length ? "THW (Ortsverband Betzdorf, Regionalstelle Koblenz)" : "", "DRK-Kreisverband (Betreuung, Verpflegung, Sanitätsdienst)", ...versorgerListe.map(v => `${v.name} (${v.sparte})`), akut.length ? `Kliniken: ${akut.map(k => k.name).join(", ")}` : ""].filter(Boolean))],
  };

  const titel = hq ? `${e.titel}: ${STUFEN[stufe]}` : e.titel;
  return { id: e.id, eintrag: e, titel, art: e.art, artName: ART_NAME[e.art], stufe: hq ? stufe : null, gebietName: s.gebietName, zeit: new Date().toISOString(), tage, einsatzkraefte: kraefte, betroffeneEingabe: betroffene,
    zahlen: { einwohner: ewGebiet, ue80, gefahrEw, abgEw, gebaeude: s.expo?.geb ?? null, wohngebaeude: s.expo?.wohn ?? null, einrichtungen: expoEinr.length, tief50: s.expo?.tief50 ?? null, unterkunft, basis },
    orte, abgeschnitten, strassen: s.erreich?.strassen || [], fwLaenger: (s.erreich?.fwLaenger || []).filter(w => agsSet.has(w.ags)), khLaenger: (s.erreich?.khLaenger || []).filter(w => agsSet.has(w.ags)),
    schwellen: a.schwellen || [], kaskaden: s.kask || [], annahmen, aufgaben, jeEinheit,
    punkte: { betreuung, plaetzeSumme, schulen, quartiere, kuechen, baecker, bereit, jeOrt, anlauf },
    kraefte: { feuerwehr, thw, hio, polizei, akut, betriebe, versorger: versorgerListe }, bedarf, kosten, beteiligte, kontakte, luecken };
}

// ---------------------------------------------------------------- Plan als Dokument (Anzeige und PDF)
const ja = (v, t) => v ? t : "";
export function planDok(p) {
  const b = [], H1 = t => b.push({ h: t, stufe: 1 }), H2 = t => b.push({ h: t, stufe: 2 }), T = (kopf, zeilen, anteile, rechts) => zeilen.length && b.push({ tabelle: { kopf, zeilen, anteile, rechts } });
  const hq = p.art === "hq", z = p.zahlen, kontakt = x => [x.telefon, x.email].filter(Boolean).join("\n") || "fehlt";
  const stern = "* Eintrag aus einem offenen Verzeichnis, nicht geprüft.";
  // Name als Verweis auf das Datenblatt (DIN A4), wenn der Eintrag eine Kennung der Datenbasis trägt
  const N = (x, extra = {}) => x?.kennung ? { text: x.name, blatt: "e/" + encodeURIComponent(x.kennung), ...extra } : Object.keys(extra).length ? { text: x?.name || "", ...extra } : x?.name || "";
  const G = (o, extra = {}) => o?.ags ? { text: o.name, blatt: "g/" + o.ags, ...extra } : { text: o?.name || "", ...extra };
  b.push({ hinweis: "Musterplan zur Vorbereitung, kein Lagebild. Zahlen zu Betroffenen sind Schätzungen aus amtlichen Gefahrenkarten und Einwohnerzahlen. Vorschläge für Orte, Kräfte und Betriebe sind nicht vor Ort geprüft. Über Maßnahmen entscheiden Gesamtleitung und Einsatzleitung. Bei akuter Gefahr: 112 oder 110.", art: "warn" });

  H1("1 Überblick");
  b.push({ kv: [["Ereignis", p.artName + (hq ? `, ${STUFEN[p.stufe]}` : "")], ["Gewässer", p.eintrag.gewaesser || ""], ["Gebiet", p.orte.length > 12 ? `${p.gebietName} (${p.orte.length} Gemeinden)` : p.orte.map(o => o.name).join(", ")], ["Einwohner im Gebiet", n0(z.einwohner)],
    ["Einwohner in der Gefahrenfläche", hq ? `${n0(z.gefahrEw)} (Schätzung)` : ""], ["Gebäude in der Gefahrenfläche", hq && z.gebaeude != null ? `${n0(z.gebaeude)}, davon ${n0(z.wohngebaeude)} Wohngebäude (amtliche Gebäudeumrisse, Obergrenze)` : ""],
    ["Einrichtungen in der Gefahrenfläche", hq ? `${n0(z.einrichtungen)}${z.tief50 ? `, davon ${n0(z.tief50)} mit mehr als 50 cm Wasser am Gebäude` : ""}` : p.art === "starkregen" ? `${n0(z.einrichtungen)} Einrichtungen mit mindestens 10 cm Wasser am Gebäude bei extremem Starkregen` : ""],
    ["Abgeschnittene Wohnplätze", hq ? (p.abgeschnitten.length ? `${p.abgeschnitten.length} mit ${n0(z.abgEw)} Einwohnern` : "keine") : ""], ["Menschen über 80 Jahre im Gebiet", `rund ${n0(z.ue80)} (Schätzung)`],
    ["Geplante Dauer", `${p.tage} ${p.tage === 1 ? "Tag" : "Tage"}`], ["Beteiligte Stabseinheiten", p.beteiligte.stab.map(x => x.einheit).join(", ")], ["Aufgaben im Plan", `${p.aufgaben.length}, davon ${p.aufgaben.filter(x => x.prio === "sofort").length} sofort`]] });
  if (hq && p.eintrag.gewaesser) b.push({ p: `Die Gefahrenfläche einer Gemeinde umfasst alle Gewässer im Ort, nicht nur ${p.eintrag.gewaesser}. Die Zuordnung zum Gewässer stammt aus den gesetzlichen Überschwemmungsgebieten.`, klein: true });
  if (p.schwellen.length) { H2("Auslöser und Schwellen"); b.push({ liste: p.schwellen }); }

  H1("2 Lage in den einzelnen Orten");
  if (hq) T(["Ort", "Einwohner", "gefährdet", "Wohngebäude", "Pflege, Klinik", "Anlagen", "abgeschnitten"],
    p.orte.map(o => [G(o, { fett: true }), n0(o.einwohner), n0(o.gefahrEw), n0(o.wohn), String(o.schutz.length), String(o.infra.length), o.abgeschnitten.length ? `${o.abgeschnitten.length} (${n0(o.abgeschnitten.reduce((t, w) => t + (w.ew || 0), 0))} Einw.)` : "0"]), [24, 12, 12, 14, 13, 10, 15], [1, 2, 3, 4, 5]);
  if (hq) b.push({ p: "gefährdet: Einwohner in der Gefahrenfläche (Schätzung). Wohngebäude: in der Gefahrenfläche. Pflege, Klinik: betroffene Einrichtungen für Pflege, Betreuung und Kliniken. Anlagen: betroffene Versorgungsanlagen. abgeschnitten: Wohnplätze, die über die Straße nicht mehr erreichbar sind.", klein: true });
  if (!hq) T(["Ort", "Einwohner", "über 80", "Pflege", "Klinik", "Feuerwehr", p.art === "wasser" ? "Trinkwasser je Tag" : "Stromnetz"],
    p.orte.map(o => [G(o, { fett: true }), n0(o.einwohner), n0(o.ue80), o.pflege.length ? `${o.pflege.length}${o.pflegePlaetze ? ` (${n0(o.pflegePlaetze)} Plätze)` : ""}` : "0", String(o.kliniken.length), String(o.feuerwehr.length), p.art === "wasser" ? `${n0(o.einwohner * zahl("trinkwasserNot"))} l` : o.netz || "unbekannt"]), [24, 11, 12, 16, 8, 10, 19], [1, 2]);
  if (p.orte.length <= 25) for (const o of p.orte) {
    const punkte = [];
    if (hq) {
      if (o.schutz.length) punkte.push({ text: "Schutzbedürftige Einrichtungen in der Gefahrenfläche", fett: true, kinder: o.schutz.map(r => ({ teile: [N(r), ` (${KATEGORIEN[r.kategorie]?.label || r.kategorie})${r.tiefe != null ? `, Wassertiefe ${tiefeText(r.tiefe)}` : ""}${r._satz ? `, ${[tel(r._satz), mail(r._satz)].filter(Boolean).join(", ") || "Kontakt fehlt"}` : ""}`] })) });
      if (o.infra.length) punkte.push({ text: `Versorgungsanlagen in der Gefahrenfläche (${o.infra.length})`, fett: true, kinder: gruppiert(o.infra) });
      if (o.kritisch.length) punkte.push({ text: "Weitere wichtige Objekte in der Gefahrenfläche", fett: true, kinder: o.kritisch.map(r => ({ teile: [N(r), ` (${KATEGORIEN[r.kategorie]?.label || r.kategorie})`] })) });
      if (o.abgeschnitten.length) punkte.push({ text: "Abgeschnittene Wohnplätze", fett: true, kinder: o.abgeschnitten.map(w => `${w.name}, ${n0(w.ew)} Einwohner`) });
      if (o.strassen.length) punkte.push(`Voraussichtlich überflutete Straßen: ${o.strassen.slice(0, 8).map(x => `${x.name} (${dez(x.km)} km)`).join(", ")}`);
    } else {
      if (p.art === "starkregen" && o.einr.length) punkte.push({ text: `Einrichtungen mit Wasser am Gebäude bei extremem Starkregen (${o.einr.length})`, fett: true, kinder: o.einr.slice(0, 12).map(r => `${r.name} (${KATEGORIEN[r.kategorie]?.label || r.kategorie}), ${tiefeText(r.tiefe)}`).concat(o.einr.length > 12 ? [`und ${o.einr.length - 12} weitere`] : []) });
      if (o.pflege.length) punkte.push({ text: "Pflege und Betreuung", fett: true, kinder: o.pflege.map(r => ({ teile: [N(r), `${ganz(r.plaetze) ? `, ${r.plaetze} Plätze` : ""}, ${[tel(r), mail(r)].filter(Boolean).join(", ") || "Kontakt fehlt"}`] })) });
      if (o.kliniken.length) punkte.push(`Kliniken: ${o.kliniken.map(r => r.name).join("; ")}`);
      if (o.kitas || o.schulen) punkte.push(`${o.kitas} Kitas, ${o.schulen} Schulen`);
    }
    punkte.push(o.feuerwehr.length ? `Feuerwehr im Ort: ${o.feuerwehr.map(r => r.name + ja(r.fahrzeuge, ` (${r.fahrzeuge})`)).join("; ")}` : "Feuerwehr im Ort: keine Einheit erfasst");
    const js = p.punkte.jeOrt.filter(x => x.ort === o.name);
    for (const x of js) punkte.push(`${x.zweck}: ${x.name}${x.anschrift ? `, ${x.anschrift}` : ""}`);
    if (o.spitze) punkte.push(`Ansprechperson der Gemeinde: ${o.spitze.name}${[tel(o.spitze), mail(o.spitze)].filter(Boolean).length ? `, ${[tel(o.spitze), mail(o.spitze)].filter(Boolean).join(", ")}` : ""}`);
    if (punkte.length) { H2(`${o.name} (${o.vg})`); b.push({ liste: punkte }); }
  }
  if (hq && (p.fwLaenger.length || p.khLaenger.length)) { H2("Längere Wege für Feuerwehr und Rettungsdienst"); b.push({ liste: [p.fwLaenger.length ? `Längere Anfahrt der Feuerwehr: ${p.fwLaenger.slice(0, 10).map(w => `${w.name} (${w.vorher} › ${w.nachher ?? "nicht erreichbar"} min)`).join(", ")}` : null, p.khLaenger.length ? `Längerer Weg zur Akutklinik: ${p.khLaenger.slice(0, 10).map(w => `${w.name} (${w.vorher} › ${w.nachher ?? "nicht erreichbar"} min)`).join(", ")}` : null].filter(Boolean) }); }

  if (p.kaskaden.length) { H1("3 Voraussichtlicher Verlauf und Folgewirkungen"); T(["Zeit", "Bereich", "Mögliche Folge", "Bezug zur Datenbasis"], p.kaskaden.slice(0, 30).map(k => [k.phase, k.bereich, k.folge, k.daten || ""]), [13, 15, 42, 30]); b.push({ p: "Zeitangaben sind Prüfzeitpunkte, keine Aussagen über tatsächliche Reserven. Reserven beim Betreiber erfragen.", klein: true }); }

  H1("4 Aufgaben je Stabseinheit");
  b.push({ p: "Aufgaben, die bei diesem Ereignis mit hoher Wahrscheinlichkeit anfallen. Reihenfolge nach Schutzziel und Zeitfenster. Im Programm lassen sie sich mit einem Klick in die laufende Lage übernehmen.", klein: true });
  for (const x of p.jeEinheit) { H2(`${x.einheit.name} (${x.aufgaben.length})`); T(["Zeit", "Schutzziel", "Aufgabe"], x.aufgaben.map(y => [PRIO[y.prio]?.label || y.prio, `${y.schutzziel} ${String(SCHUTZZIELE[y.schutzziel] || "").split(/[,(]/)[0]}`.trim(), { text: y.titel + (y.beschreibung ? "\n" + y.beschreibung : "") }]), [13, 17, 70]); }

  H1("5 Versorgungspunkte (Vorschläge)");
  const vp = p.punkte;
  if (vp.betreuung.length) { H2("Betreuungsstellen und Notunterkünfte"); T(["Objekt", "Anschrift", "Plätze", "Entfernung", "für", "Kontakt"], vp.betreuung.map(x => [N(x, { fett: true }), x.anschrift, x.plaetze ? `${n0(x.plaetze)} (${x.kapArt})` : "unbekannt", isFinite(x.km) ? `${dez(x.km)} km` : "", x.fuer, kontakt(x)]), [22, 21, 12, 9, 13, 23]);
    b.push({ p: `Rechnerische Plätze zusammen: ${n0(vp.plaetzeSumme)}${z.unterkunft ? `, Bedarf ${n0(z.unterkunft)}` : ""}. Alle Objekte liegen laut Gefahrenkarten außerhalb der Hochwassergefahrenflächen. Eignung (Küche, Sanitär, Heizung, Barrierefreiheit, Notstrom, Schlüsselgewalt) ist nicht geprüft. ${stern}`, klein: true }); }
  if (vp.schulen.length) { H2("Schulen als weitere mögliche Objekte"); T(["Schule", "Anschrift", "Entfernung", "Kontakt"], vp.schulen.map(x => [N(x), x.anschrift, `${dez(x.km)} km`, kontakt(x)]), [32, 28, 10, 30]); b.push({ p: "Ob eine Turnhalle oder Aula vorhanden ist, steht nicht in der Datenbasis.", klein: true }); }
  if (vp.quartiere.length) { H2("Hotels und Pensionen für Menschen mit besonderem Bedarf"); T(["Haus", "Anschrift", "Entfernung", "Kontakt"], vp.quartiere.map(x => [N(x), x.anschrift, `${dez(x.km)} km`, kontakt(x)]), [30, 28, 10, 32]); b.push({ p: stern, klein: true }); }
  if (vp.kuechen.length || vp.baecker.length) { H2("Verpflegung"); T(["Betrieb", "Art", "Anschrift", "Entfernung", "Kontakt"], [...vp.kuechen, ...vp.baecker].map(x => [N(x), x.art, x.anschrift, `${dez(x.km)} km`, kontakt(x)]), [24, 16, 24, 9, 27]); b.push({ p: stern, klein: true }); }
  if (vp.bereit.length) { H2("Bereitstellungsraum für überörtliche Kräfte"); T(["Fläche", "Art", "Ort", "Größe", "Entfernung"], vp.bereit.map(x => [N(x), x.art, x.ort, `${n0(x.flaeche)} m²`, `${dez(x.km)} km`]), [34, 18, 22, 14, 12], [3, 4]); b.push({ p: "Flächen aus dem amtlichen Landschaftsmodell. Untergrund, Zufahrt, Hindernisse und Eigentümer vor Ort klären.", klein: true }); }
  if (vp.jeOrt.length && p.orte.length > 25) { H2("Stellen je Ort"); T(["Ort", "Zweck", "Objekt", "Anschrift"], vp.jeOrt.map(x => [x.ort, x.zweck, N(x), x.anschrift || ""]), [18, 30, 30, 22]); }
  if (vp.anlauf.length) { H2("Notfall-Infostellen"); T(["Stelle", "Anschrift", "Besetzung", "Leistungen"], vp.anlauf.map(x => [N(x), x.anschrift, x.besetzung, x.leistungen]), [30, 22, 24, 24]); }

  H1("6 Kräfte und Einheiten");
  const k = p.kraefte;
  b.push({ p: "Vorschläge für den Stab. Die Feuerwehren alarmiert die Integrierte Leitstelle. Über die Anforderung überörtlicher Kräfte entscheidet die Einsatzleitung.", klein: true });
  if (k.feuerwehr.imGebiet.length || k.feuerwehr.weitere.length) { H2("Feuerwehr"); T(["Einheit", "Ort", "Fahrzeuge", "Hinweis"], [...k.feuerwehr.imGebiet.map(f => [N(f, { fett: true }), f.ort, f.fahrzeuge || "nicht erfasst", f.gefahr || "im betroffenen Gebiet"]), ...k.feuerwehr.weitere.slice(0, 14).map(f => [N(f), f.ort, f.fahrzeuge || "nicht erfasst", "weitere Einheit der Verbandsgemeinde"])], [28, 16, 36, 20]); }
  if (k.thw.length) { H2("Technisches Hilfswerk"); T(["Einheit", "Aufgaben", "Stärke", "Im Kreis vorhanden"], k.thw.map(t => [{ text: t.einheit, fett: true }, t.aufgaben, String(t.staerke), t.imKreis]), [26, 40, 8, 26]); }
  if (k.hio.length) { H2("Hilfsorganisationen und THW-Dienststellen"); T(["Organisation", "Fähigkeiten und Anforderungsweg", "Kontakt"], k.hio.map(x => [N(x, { fett: true }), [x.faehigkeiten, x.alarmierung].filter(Boolean).join(" Anforderung: ") || "nicht erfasst", [kontakt(x), x.anschrift].filter(Boolean).join("\n")]), [24, 46, 30]); }
  if (k.polizei.length) { H2("Polizei"); T(["Dienststelle", "Zuständigkeit laut Dienststellenseite", "Kontakt"], k.polizei.map(x => [N(x, { fett: true }), x.zustaendig, kontakt(x)]), [24, 46, 30]); }
  if (k.akut.length) { H2("Nächste Akutkliniken"); T(["Klinik", "Ort", "Entfernung", "Hinweis", "Kontakt"], k.akut.map(x => [N(x, { fett: true }), x.ort, `${dez(x.km)} km`, x.gefahr, kontakt(x)]), [30, 16, 10, 20, 24]); }
  if (k.versorger.length) { H2("Versorger"); T(["Unternehmen", "Sparte", "Störungsnummer", "Weitere Erreichbarkeit"], k.versorger.map(v => [N(v, { fett: true }), v.sparte, v.stoerung || "fehlt", [v.telefon, v.email].filter(Boolean).join("\n")]), [30, 16, 28, 26]); }
  if (k.betriebe.length) { H2("Betriebe mit Gerät und Material"); b.push({ p: "Aus der Unternehmensdatenbank der Wirtschaftsförderung, nach Entfernung. Gerät und Verfügbarkeit sind nicht geprüft, Verträge bestehen nicht.", klein: true });
    T(["Mittel", "Betrieb", "Ort", "Entfernung", "Kontakt"], k.betriebe.flatMap(g => g.liste.map((x, i) => [i ? "" : { text: g.gruppe, fett: true }, N(x), x.ort, `${dez(x.km)} km`, kontakt(x)])), [22, 28, 16, 9, 25]); }

  H1("7 Versorgungsbedarf mit Rechenweg");
  T(["Posten", "Menge", "Rechenweg", "Stand"], p.bedarf.map(x => [{ text: x.posten, fett: true }, x.menge, x.rechenweg, x.stand]), [22, 22, 44, 12]);
  b.push({ p: "Gesetzlich gesetzt ist nur die Trinkwassernotversorgung. Alle anderen Planungswerte sind Annahmen und vom Katastrophenschutz des Kreises zu bestätigen.", klein: true });

  H1("8 Beteiligte Stellen");
  H2("Stabseinheiten"); T(["Einheit", "Auftrag", "Aufgaben", "davon sofort"], p.beteiligte.stab.map(x => [{ text: x.einheit, fett: true }, x.zweck, String(x.aufgaben), String(x.sofort)]), [24, 54, 11, 11], [2, 3]);
  H2("Zu beteiligen und zu unterrichten"); b.push({ liste: p.beteiligte.extern });

  H1("9 Telefonnummern und Kontaktdaten");
  let gruppe = "";
  T(["Stelle", "Rolle im Plan", "Telefon", "E-Mail"], p.kontakte.flatMap(x => { const kopf = x.gruppe !== gruppe ? [[{ text: x.gruppe, fett: true, farbe: "#001b28" }, "", "", ""]] : []; gruppe = x.gruppe; return [...kopf, [x.stelle, x.rolle, x.telefon || "fehlt", x.email || ""]]; }), [28, 26, 22, 24]);
  b.push({ p: "Rufnummern aus der veröffentlichten Datenbasis. Private Mobilnummern sind nicht enthalten. Vor der Verwendung im Ernstfall prüfen.", klein: true });

  H1("10 Annahmen, Planungswerte und Lücken");
  if (p.annahmen.length) { H2("Annahmen der Berechnung"); b.push({ liste: p.annahmen }); }
  H2("Planungswerte"); b.push(...planungswerteBloecke());
  if (p.luecken.length) { H2("Lücken, die vor dem Ernstfall zu schließen sind"); b.push({ liste: p.luecken }); }
  b.push({ p: `Datenbasis: ${DB.meta?.quelle || "Datenbasis"}, Stand ${String(DB.meta?.gepackt || "").slice(0, 10)}. Enthält ungeprüfte Einträge.`, klein: true });
  return { titel: p.titel, art: "Einsatzplan (Muster)", dateiname: `Einsatzplan_${p.titel}`, bloecke: b, fuss: "Musterplan zur Vorbereitung. Vorschläge an den Stab, vor Ort zu prüfen. Bei akuter Gefahr: 112 oder 110." };
}

function gruppiert(rows) {
  const m = new Map();
  for (const r of rows) { const key = `${r.unterkategorie || "Anlage"}${r._satz?.traeger_betreiber ? `, ${r._satz.traeger_betreiber}` : ""}`; if (!m.has(key)) m.set(key, []); m.get(key).push(r); }
  return [...m].map(([key, l]) => `${key}: ${l.length}${l.length <= 3 ? ` (${l.map(r => r.name).filter(Boolean).join("; ")})` : ""}`);
}

// Aufgaben eines Plans für die Übernahme in die laufende Lage
export function planAufgaben(p, einheiten = null) {
  return p.aufgaben.filter(x => !einheiten || einheiten.includes(x.einheit)).map(x => ({ titel: x.titel, beschreibung: x.beschreibung, prio: x.prio, schutzziel: x.schutzziel, einheit: x.einheit, funktion: x.funktion, ressourcen: x.ressourcen, rechtsgrundlage: x.rechtsgrundlage, ort: x.ort || null }));
}
