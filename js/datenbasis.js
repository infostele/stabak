// Interne Datenbasis: Laden (Ordner, Paketdatei oder Server), Suche, räumliche Abfragen
import { parseCSV, norm, distKm, distPunktStrecke, punktInPolygon } from "./util.js";
import { kvGet, kvSet, kvDel, server } from "./store.js";

export const KATEGORIEN = {
  KRH: { label: "Krankenhäuser", farbe: "#c62828", schutz: 1, symbol: "H" },
  PFL: { label: "Pflege und Betreuung", farbe: "#ad1457", schutz: 2, symbol: "P" },
  GES: { label: "Gesundheit ambulant", farbe: "#e53935", schutz: 3, symbol: "+" },
  EGH: { label: "Menschen mit Behinderungen (Einrichtungen)", farbe: "#6d4c41", schutz: 2, symbol: "Bh" },
  KIT: { label: "Kitas", farbe: "#f9a825", schutz: 2, symbol: "K" },
  SCH: { label: "Schulen", farbe: "#ef6c00", schutz: 2, symbol: "S" },
  FW: { label: "Feuerwehr", farbe: "#b71c1c", schutz: 4, symbol: "F" },
  HIO: { label: "Hilfsorganisationen und THW", farbe: "#1565c0", schutz: 4, symbol: "T" },
  POL: { label: "Polizei", farbe: "#0d47a1", schutz: 4, symbol: "Po" },
  BEH: { label: "Behörden", farbe: "#455a64", schutz: 4, symbol: "B" },
  AMT: { label: "Amtsträger", farbe: "#546e7a", schutz: 4, symbol: "A" },
  ANL: { label: "Anlaufstellen", farbe: "#2e7d32", schutz: 1, symbol: "!" },
  UNT: { label: "Unterkünfte", farbe: "#6a1b9a", schutz: 3, symbol: "U" },
  VPF: { label: "Verpflegung", farbe: "#8d6e63", schutz: 3, symbol: "V" },
  ALL: { label: "Alltagsversorgung", farbe: "#795548", schutz: 3, symbol: "L" },
  VER: { label: "Versorger und Anlagen", farbe: "#00838f", schutz: 3, symbol: "E" },
  TNK: { label: "Tankstellen", farbe: "#37474f", schutz: 4, symbol: "T" },
  LAD: { label: "Ladestationen", farbe: "#00695c", schutz: 5, symbol: "L" },
  VRK: { label: "Verkehr und Brücken", farbe: "#616161", schutz: 4, symbol: "Br" },
  GEW: { label: "Gewässer und Pegel", farbe: "#0277bd", schutz: 1, symbol: "W" },
  FOR: { label: "Forst und Rettungspunkte", farbe: "#33691e", schutz: 4, symbol: "RP" },
  FRE: { label: "Freiflächen", farbe: "#9e9d24", schutz: 4, symbol: "Fl" },
  RIS: { label: "Besondere Risiken", farbe: "#d84315", schutz: 1, symbol: "R" },
  BTR: { label: "Unternehmen (Betriebsdatenbank)", farbe: "#5d4037", schutz: 4, symbol: "Bt" },
  LWB: { label: "Landwirtschaftliche Betriebe", farbe: "#689f38", schutz: 5, symbol: "Lw" },
  MED: { label: "Medien", farbe: "#7b1fa2", schutz: 4, symbol: "M" },
  NAB: { label: "Nachbarn", farbe: "#3949ab", schutz: 4, symbol: "N" },
  NOT: { label: "Notrufe", farbe: "#d50000", schutz: 1, symbol: "☎" },
};

// Datei-Namen, die beim Laden eines Ordners gelesen werden
const KARTEN_DATEIEN = {
  "03_Karten/Grenzen/gemeinden_altenkirchen.geojson": "gemeinden",
  "03_Karten/Grenzen/verbandsgemeinden_altenkirchen.geojson": "vg",
  "03_Karten/Grenzen/kreis_altenkirchen.geojson": "kreis",
  "03_Karten/GEW/pegel_messstellen.geojson": "pegel",
  "03_Karten/GEW/uesg_gesetzlich.geojson": "uesg",
  "03_Karten/VRK/dlm_strassenachse.geojson": "strassen",
  "03_Karten/STAMM/wohnplaetze.geojson": "wohnplaetze",
};

export const DB = { geladen: false, szenario: null, meta: {}, gemeinden: [], vgs: [], teile: [], bev: [], kat: {}, profile: {}, geo: {}, auswertungen: {}, luecken: [], live: null, extra: {} };

let index = []; // Suchindex

export async function ausCacheLaden() {
  const d = server.info?.datenbasis ? null : await kvGet("datenbasis");
  const vonSeite = d && /^daten\/|Veröffentlicht/.test(d.meta?.quelle || "");
  if (d && !vonSeite) { uebernehmen(d); return true; }
  // Mit der Seite bereitgestellte Fassung (Stabsserver oder veröffentlichte Seite): daten/datenbasis.json
  try {
    if (d) {
      const st = await fetch("daten/stand.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null);
      if (!st || st.gepackt === d.meta?.gepackt) { uebernehmen(d); return true; }
    }
    const r = await fetch("daten/datenbasis.json", { cache: "no-cache" });
    if (r.ok) { const j = await r.json(); j.meta = { ...j.meta, quelle: "daten/datenbasis.json " + (server.info?.datenbasis ? "(Stabsserver)" : "(mit der Seite veröffentlicht)") }; uebernehmen(j); if (!server.info?.datenbasis) await kvSet("datenbasis", j); return true; }
  } catch { /* nicht vorhanden */ }
  if (d) { uebernehmen(d); return true; }
  return false;
}

export async function verwerfen() { await kvDel("datenbasis"); Object.assign(DB, { geladen: false, kat: {}, gemeinden: [], profile: {}, geo: {} }); index = []; }

// Ordner "Datenbasis" aus dem Dateisystem (input webkitdirectory)
export async function ausOrdnerLaden(files, fortschritt = () => {}) {
  const d = { meta: { quelle: "Ordner", geladen: new Date().toISOString(), dateien: 0 }, kat: {}, profile: {}, geo: {}, auswertungen: {}, extra: {} };
  const liste = [...files];
  const rel = f => { const p = (f.webkitRelativePath || f.name); const m = p.match(/(?:^|\/)(0\d_[^/]+\/.*)$/); return m ? m[1] : p; };
  let n = 0;
  for (const f of liste) {
    const p = rel(f);
    n++; if (n % 20 === 0) fortschritt(`${n} von ${liste.length} Dateien geprüft`);
    try {
      if (/^00_Stamm\/gemeinden\.csv$/.test(p)) d.gemeinden = parseCSV(await f.text());
      else if (/^00_Stamm\/verbandsgemeinden\.csv$/.test(p)) d.vgs = parseCSV(await f.text());
      else if (/^00_Stamm\/gemeindeteile\.csv$/.test(p)) d.teile = parseCSV(await f.text());
      else if (/^00_Stamm\/bevoelkerung_alter_je_gemeinde\.csv$/.test(p)) d.bev = parseCSV(await f.text());
      else if (/^01_Kategorien\/[A-Z]{2,3}_.*\.csv$/.test(p)) {
        const name = p.split("/")[1].replace(".csv", "");
        const rows = parseCSV(await f.text());
        const k = name.split("_")[0];
        if (rows[0]?.kennung !== undefined || k === "NAB" && /grenznaehe/.test(name)) (d.kat[k] ||= []).push(...rows.map(r => ({ ...r, _datei: name, kategorie: r.kategorie || k })));
        else d.extra[name] = rows;
      }
      else if (/^02_Ortsprofile\/OP-\d+\.md$/.test(p)) d.profile[p.match(/OP-(\d+)/)[1]] = await f.text();
      else if (/^07_Auswertungen\/Szenario_Grundlagen\.json$/.test(p)) { fortschritt("lese Szenario-Grundlagen"); d.szenario = JSON.parse(await f.text()); }
      else if (/^07_Auswertungen\/.*\.csv$/.test(p)) d.auswertungen[p.split("/")[1].replace(".csv", "")] = parseCSV(await f.text());
      else if (/^05_Pruefung\/Lueckenliste_Stufe1_gesamt\.csv$/.test(p)) d.luecken = parseCSV(await f.text());
      else if (/^06_Dienste\/live\/aktuell\.json$/.test(p)) d.live = JSON.parse(await f.text());
      else if (/^06_Dienste\/mastr\/netzbetreiber_je_gemeinde\.csv$/.test(p)) d.extra.netzbetreiber = parseCSV(await f.text());
      else if (KARTEN_DATEIEN[p]) {
        fortschritt(`lese Karte ${p}`);
        let gj = JSON.parse(await f.text());
        if (KARTEN_DATEIEN[p] === "strassen") gj = strassenReduzieren(gj);
        d.geo[KARTEN_DATEIEN[p]] = gj;
      } else continue;
      d.meta.dateien++;
    } catch (e) { console.warn("Datei nicht lesbar", p, e); }
  }
  if (!d.gemeinden?.length) throw new Error("Im gewählten Ordner fehlt 00_Stamm/gemeinden.csv. Bitte den Ordner \"Datenbasis\" wählen.");
  d.meta.eintraege = Object.values(d.kat).reduce((s, a) => s + a.length, 0);
  await kvSet("datenbasis", d);
  uebernehmen(d);
  return d.meta;
}

// Paketdatei (werkzeuge/datenbasis_packen.py)
export async function ausPaketLaden(file) {
  const j = JSON.parse(await file.text());
  if (!j.gemeinden) throw new Error("Keine Datenbasis-Paketdatei");
  j.meta = { ...j.meta, quelle: "Paketdatei " + file.name, geladen: new Date().toISOString() };
  await kvSet("datenbasis", j);
  uebernehmen(j);
  return j.meta;
}

// Nur benannte Straßen (B, L, K) behalten, Koordinaten auf 5 Stellen
function strassenReduzieren(gj) {
  const out = [];
  for (const f of gj.features || []) {
    const bez = f.properties?.bez; if (!bez || !/^[BLK]\d/.test(bez)) continue;
    const g = f.geometry; if (!g) continue;
    const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
    for (const l of lines) out.push({ bez, nam: f.properties.nam || "", im_kreis: f.properties.im_kreis, c: l.map(([x, y]) => [Math.round(y * 1e5) / 1e5, Math.round(x * 1e5) / 1e5]) });
  }
  return { reduziert: true, segmente: out };
}

function uebernehmen(d) {
  Object.assign(DB, { gemeinden: [], vgs: [], teile: [], bev: [], kat: {}, profile: {}, geo: {}, auswertungen: {}, luecken: [], extra: {}, szenario: null }, d, { geladen: true });
  // Gemeinden aufbereiten
  const bev = Object.fromEntries((DB.bev || []).map(b => [b.ags, b]));
  const nb = Object.fromEntries((DB.extra?.netzbetreiber || []).map(b => [b.ags, b]));
  for (const g of DB.gemeinden) {
    g.lat = parseFloat(g.lat_ortsmitte); g.lon = parseFloat(g.lon_ortsmitte);
    g.einw = parseInt(g.einwohner) || 0;
    g._bev = bev[g.ags]; g._netz = nb[g.ags];
    g._polygon = null;
  }
  // Gemeindepolygone zuordnen (AGS = 07132 + gmdesch[3:])
  for (const f of DB.geo.gemeinden?.features || []) {
    const ags = "07132" + String(f.properties.gmdesch || "").slice(3);
    const g = DB.gemeinden.find(x => x.ags === ags);
    if (g) g._polygon = f.geometry;
  }
  // Koordinaten der Einträge
  for (const [k, rows] of Object.entries(DB.kat)) rows.forEach((r, nr) => {
    r._lat = parseFloat(r.lat); r._lon = parseFloat(r.lon);
    if (isNaN(r._lat) || isNaN(r._lon)) r._lat = r._lon = null;
    r._kat = k; r._nr = nr;   // _nr = Platz in der Liste der Kategorie, für Verweise auf Einträge ohne Kennung
  });
  indexBauen();
}

function indexBauen() {
  index = [];
  const felder = ["name", "unterkategorie", "art", "ort", "ortsteil", "ortsgemeinde", "verbandsgemeinde", "strasse", "traeger_betreiber", "branche", "ressourcenart", "geraet_fahrzeuge", "sparte", "anlagenart", "unternehmen", "funktion", "name_amtstraeger", "gebietskoerperschaft", "schulart", "gebaeudeart", "faehigkeiten", "dienst", "zweck", "fachrichtung", "organisation", "einheit", "fahrzeuge", "objektart", "strasse_nr", "gewaesser", "marke", "medienart", "nachbar", "bemerkung"];
  for (const [k, rows] of Object.entries(DB.kat)) for (const r of rows) {
    index.push({ r, t: norm(felder.map(f => r[f] || "").join(" ") + " " + (KATEGORIEN[k]?.label || "")) });
  }
  for (const g of DB.gemeinden) index.push({ r: { ...g, _kat: "GEM", name: g.name, kennung: g.ags }, t: norm(g.name + " " + g.verbandsgemeinde + " gemeinde ortsgemeinde") });
}

// Volltextsuche mit einfacher Gewichtung
export function suche(text, { kats = null, ags = null, limit = 50 } = {}) {
  const worte = norm(text).split(/[^a-z0-9]+/).filter(w => w.length > 1);
  if (!worte.length) return [];
  const treffer = [];
  for (const e of index) {
    if (kats && !kats.includes(e.r._kat)) continue;
    if (ags && !ags.includes(e.r.ags)) continue;
    let s = 0;
    for (const w of worte) { if (e.t.includes(w)) s += norm(e.r.name).includes(w) ? 3 : 1; }
    if (s >= Math.max(1, worte.length * 0.6)) treffer.push({ s, r: e.r });
  }
  treffer.sort((a, b) => b.s - a.s);
  return treffer.slice(0, limit).map(t => t.r);
}

export function alleEintraege(kats) {
  return (kats || Object.keys(DB.kat)).flatMap(k => DB.kat[k] || []);
}

export function inGemeinden(agsListe, kats) {
  const set = new Set(agsListe);
  return alleEintraege(kats).filter(r => set.has(r.ags));
}

export function imUmkreis(lat, lon, km, kats) {
  return alleEintraege(kats).filter(r => r._lat != null && distKm(lat, lon, r._lat, r._lon) <= km)
    .map(r => ({ ...r, _dist: distKm(lat, lon, r._lat, r._lon) })).sort((a, b) => a._dist - b._dist);
}

export function nahePolylinie(pts, km, kats) {
  const out = [];
  for (const r of alleEintraege(kats)) {
    if (r._lat == null) continue;
    let d = Infinity;
    for (let i = 1; i < pts.length; i++) d = Math.min(d, distPunktStrecke(r._lat, r._lon, pts[i - 1], pts[i]));
    if (d <= km) out.push({ ...r, _dist: d });
  }
  return out.sort((a, b) => a._dist - b._dist);
}

export function gemeindeVonPunkt(lat, lon) {
  const g = DB.gemeinden.find(g => g._polygon && punktInPolygon(lon, lat, g._polygon));
  if (g) return g;
  let best = null, bd = Infinity;
  for (const x of DB.gemeinden) { const d = distKm(lat, lon, x.lat, x.lon); if (d < bd) { bd = d; best = x; } }
  return bd < 8 ? best : null;
}

export function gemeinde(ags) { return DB.gemeinden.find(g => g.ags === ags); }
// Lage einer Einrichtung zur amtlichen Hochwassergefahrenfläche (Auswertung Einrichtungen_in_Hochwassergefahrenflaechen, Feld betroffen_ab).
// Die Auswertung führt auch Einrichtungen, die nur bis etwa 50 m NEBEN der Fläche des extremen Hochwassers liegen. Sie liegen nicht in der Fläche.
export function hqLage(x) {
  if (!x) return { drin: false, nah: false, text: "nein bzw. nicht ausgewertet", kurz: "" };
  const b = String(x.betroffen_ab || "").trim();
  if (/neben/i.test(b)) return { drin: false, nah: true, text: "nein, liegt aber bis etwa 50 m neben der Fläche des extremen Hochwassers (HQextrem)", kurz: "bis etwa 50 m neben HQextrem" };
  if (/gesetzlich/i.test(b)) return { drin: true, nah: false, text: "ja, im gesetzlichen Überschwemmungsgebiet (ohne Gefahrenkarte)", kurz: "gesetzliches Überschwemmungsgebiet" };
  return { drin: true, nah: false, text: "ja, betroffen ab " + (b || "unbekannter Stufe"), kurz: b };
}

// Eintrag zu einer Kennung oder zu einem Verweis „~KAT~Nummer“ (Einträge ohne Kennung)
let nachKennung = null, nachKennungFuer = null;
export function eintragVon(kennung) {
  const m = /^~([A-Z]+)~(\d+)$/.exec(kennung || "");
  if (m) return DB.kat[m[1]]?.[+m[2]] || null;
  if (nachKennungFuer !== DB.kat) { nachKennung = new Map(); for (const rows of Object.values(DB.kat)) for (const r of rows) if (r.kennung) nachKennung.set(r.kennung, r); nachKennungFuer = DB.kat; }
  return nachKennung.get(kennung) || null;
}

// Orte in einem Freitext erkennen (Gemeinden, Gemeindeteile)
export function orteErkennen(text) {
  const t = " " + norm(text).replace(/[^a-z0-9]+/g, " ") + " ";
  const gef = new Map();
  const kern = n => norm(n).replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  for (const g of DB.gemeinden) {
    const k = kern(g.name);
    if (k.length > 2 && t.includes(" " + k + " ")) gef.set(g.ags, { ags: g.ags, name: g.name, art: "Gemeinde" });
  }
  for (const teil of DB.teile || []) {
    const k = kern(teil.name);
    if (k.length > 3 && t.includes(" " + k + " ") && !gef.has(teil.ags)) gef.set(teil.ags, { ags: teil.ags, name: teil.ortsgemeinde, art: "Gemeindeteil " + teil.name, lat: parseFloat(teil.lat), lon: parseFloat(teil.lon) });
  }
  return [...gef.values()];
}

// Straßen (B 62, L 280, K 101) im Text erkennen
export function strassenErkennen(text) {
  const m = [...String(text).matchAll(/\b([BLK])\s?-?(\d{1,3})\b/g)].map(x => x[1] + x[2]);
  return [...new Set(m)];
}

// Abschnitt einer Straße zwischen zwei Orten (oder um einen Ort)
export function strassenAbschnitt(bez, orte) {
  const seg = (DB.geo.strassen?.segmente || []).filter(s => s.bez === bez);
  if (!seg.length) return null;
  const pts = orte.map(o => { const g = gemeinde(o.ags); return o.lat ? [o.lat, o.lon] : g ? [g.lat, g.lon] : null; }).filter(Boolean);
  let wahl;
  if (pts.length >= 2) {
    const [a, b] = pts;
    const lat0 = Math.min(a[0], b[0]) - 0.012, lat1 = Math.max(a[0], b[0]) + 0.012, lon0 = Math.min(a[1], b[1]) - 0.018, lon1 = Math.max(a[1], b[1]) + 0.018;
    wahl = seg.filter(s => s.c.some(([y, x]) => y >= lat0 && y <= lat1 && x >= lon0 && x <= lon1));
  } else if (pts.length === 1) {
    wahl = seg.filter(s => s.c.some(([y, x]) => distKm(pts[0][0], pts[0][1], y, x) < 3));
  } else wahl = seg.filter(s => s.im_kreis);
  if (!wahl.length) return null;
  const alle = wahl.flatMap(s => s.c);
  return { bez, segmente: wahl.map(s => s.c), punkte: alle };
}

export function kurzprofil(ags) {
  const g = gemeinde(ags); if (!g) return null;
  const in_ = k => (DB.kat[k] || []).filter(r => r.ags === ags);
  const pfl = in_("PFL").filter(r => /heim|stationär|behinderung|hospiz/i.test(r.unterkategorie + r.art));
  const summe = (rows, f) => rows.reduce((s, r) => s + (parseInt(r[f]) || 0), 0);
  const ob = (DB.kat.AMT || []).find(r => r.ags === ags && /ortsbürgermeister|stadtbürgermeister|bürgermeisterin|bürgermeister$/i.test(r.funktion || r.unterkategorie) && !/beigeordnet/i.test(r.funktion || ""));
  const fw = in_("FW");
  return {
    g, einwohner: g.einw, stand: g.einwohner_stand,
    ue65: g._bev?.personen_65plus_geschaetzt, ue80: g._bev?.personen_80plus_geschaetzt,
    pflege: pfl, pflegePlaetze: summe(pfl, "plaetze"),
    kitas: in_("KIT"), kitaPlaetze: summe(in_("KIT"), "plaetze"),
    schulen: in_("SCH"), schueler: summe(in_("SCH"), "schuelerzahl"),
    krh: in_("KRH"), ges: in_("GES"), dialyse: in_("GES").filter(r => /dialyse/i.test(r.name + r.art + r.fachrichtung)),
    unterkuenfte: in_("UNT"), fw, anl: in_("ANL"), tnk: in_("TNK"), ris: in_("RIS"),
    ver: in_("VER"), netzStrom: g._netz,
    ob: ob ? `${ob.name_amtstraeger || ob.name} (${ob.funktion || ob.unterkategorie})${ob.telefon ? ", " + ob.telefon : ""}${ob.funktions_email ? ", " + ob.funktions_email : ""}` : null,
    profilText: DB.profile[ags] || null,
  };
}

export function eintragText(r) {
  const k = KATEGORIEN[r._kat]?.label || r._kat;
  const teile = [r.name, r.unterkategorie || r.art, [r.strasse, [r.plz, r.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "), r.telefon && "Tel. " + r.telefon, r.telefon_24h && "24h " + r.telefon_24h, r.stoerungsnummer_24h && "Störung " + r.stoerungsnummer_24h, r.funktions_email && "E-Mail " + r.funktions_email];
  return `${teile.filter(Boolean).join(" · ")} [${k}, ${r.kennung || ""}, ${r.pruefstatus || "ohne Prüfstatus"}]`;
}

export function statistik() {
  return Object.entries(DB.kat).map(([k, rows]) => ({ k, label: KATEGORIEN[k]?.label || k, n: rows.length, mitKoord: rows.filter(r => r._lat != null).length, geprueft: rows.filter(r => /bestätigt/i.test(r.pruefstatus)).length }));
}

// Einrichtungen für Menschen mit Behinderungen: eigene Kategorie EGH plus passende Einträge aus Pflege und Schulen
export function behinderungEinrichtungen() {
  return [...(DB.kat.EGH || []), ...(DB.kat.PFL || []).filter(r => /behinder|eingliederung|lebenshilfe/i.test(`${r.unterkategorie} ${r.name}`)),
    ...(DB.kat.SCH || []).filter(r => /förderschul|foerderschul|schwerpunkt/i.test(`${r.schulart || ""} ${r.name}`))];
}
