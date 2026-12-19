// Übungsablauf. Eine Übung ist eine eigene Lage (lage.uebung = true) mit einem Lauf (lage.uebungLauf).
// - Orte kommen aus der Datenbasis, Ereignisse und Messwerte sind FIKTIV. Livedaten werden in der Übung nie abgerufen.
// - Jeder Lauf wird neu ausgewürfelt (Ort, Stärke, Zeitpunkte, Zusatzereignisse) und reagiert auf das Handeln des Stabes:
//   bestellte Lieferungen treffen auf versperrte Zufahrten, erledigte Aufgaben lösen Folgemeldungen aus,
//   unbeantwortete Aufträge werden nachgefragt.
// - Nicht besetzte Einheiten können simuliert werden: sie nehmen Aufträge an, arbeiten ihre Schritte ab und
//   stellen selbst Anfragen. Diese Datensätze tragen simuliert = true.
// Die Simulation schreibt als "Übungsleitung" an den Rechten der Einheiten vorbei. Das ist nur in Übungslagen möglich.
import { h, anhaengen, zeit as uhr, toast, datumZeit, distKm, dauerText, mz } from "./util.js";
import { alle, hole, speichern, einstellung, setzeEinstellung } from "./store.js";
import { eintragAufheben } from "./lagekarte.js";
import { aktiveLage, neueLage, log, naechsteAufgabenNr } from "./lagebuch.js";
import { DB, imUmkreis, gemeindeVonPunkt } from "./datenbasis.js";
import { einheitVon, PRIO } from "./analyse.js";
import { SZENARIEN, szenario, M, AUF } from "./uebung_szenarien.js";
import { vorlage, vorlageErkennen, schritteNeu, mengenStandard, mengenAusText, kostenRechnen } from "./vorlagen.js";
import { bewerten } from "./live.js";
import * as netz from "./netz.js";
import * as aw from "./auswirkungen.js";
import { meineEinheit, einheitDer, offen, einheitName, vorbereiten } from "./aufgabe.js";

const jetzt = () => new Date().toISOString();
const UL = "Übungsleitung";
const simName = e => `${einheitName(e)} (simuliert)`;
export const FAKTOREN = [1, 2, 5, 10];

// ---------------------------------------------------------------- Zufall (wiederholbar je Laufnummer)
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = s => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; };
const platzId = () => { let p = einstellung("platzId", ""); if (!p) { p = Math.random().toString(36).slice(2, 10); setzeEinstellung("platzId", p); } return p; };

const P = r => !r ? null : r._lat != null ? { name: `${r.name}${r.ortsgemeinde && !String(r.name).includes(r.ortsgemeinde) ? ", " + r.ortsgemeinde : ""}`, lat: r._lat, lon: r._lon, kennung: r.kennung, ags: r.ags } : r.lat != null ? { name: r.name, lat: +r.lat, lon: +r.lon, ags: r.ags } : null;
const bruecken = f => (DB.bruecken || []).filter(b => b.im_kreis && b.art === "Brücke" && b.traegt && !["W", "Bahn"].includes(b.traegt.klasse) && f(b));
const bezText = bez => String(bez || "").replace(/^([A-Z])(\d)/, "$1 $2");   // "B62" wird "B 62"
const brueckeName = b => `Brücke ${bezText(b.traegt?.bez) || b.traegt?.nam || ""}${b.quert?.[0] ? " über " + b.quert[0] : ""}`.replace(/\s+/g, " ").trim();

// Zufall und Ortswahl eines Laufs
function kontext(seed) {
  const z = rng(seed);
  const K = {
    z, int: (a, b) => a + Math.floor(z() * (b - a + 1)), w: l => l[Math.floor(z() * l.length)], chance: p => z() < p,
    j: (t, d) => Math.max(1, Math.round(t + (z() * 2 - 1) * d)), zahl: (a, b, s = 1) => a + Math.round(z() * (b - a) / s) * s, P,
  };
  const v = z(); K.v = v < .25 ? .75 : v < .75 ? 1 : 1.3; K.vName = K.v < 1 ? "günstig" : K.v > 1 ? "ungünstig" : "typisch";
  const gemeinden = () => (DB.gemeinden || []).filter(g => g.lat != null && g.name);
  // Gemeinde, nach Einwohnern gewichtet (größere Orte öfter, kleine bleiben möglich)
  K.gem = (f = () => true) => { const l = gemeinden().filter(f); if (!l.length) return f === K._alle ? null : K.gem(K._alle); const sum = l.reduce((s, g) => s + Math.sqrt(+g.einwohner || 300), 0); let x = z() * sum; for (const g of l) { x -= Math.sqrt(+g.einwohner || 300); if (x <= 0) return g; } return l.at(-1); };
  K._alle = () => true;
  // Gemeinde mit passender Brücke; nameRe grenzt auf bestimmte Gemeinden ein (z. B. Orte an der Sieg)
  K.gemMitBruecke = (f, nameRe = null) => {
    let l = bruecken(f).map(br => ({ br, g: gemeindeVonPunkt(br.lat, br.lon) })).filter(x => x.g && (!nameRe || nameRe.test(x.g.name)));
    if (!l.length && nameRe) { const g = K.gem(g => nameRe.test(g.name)); if (g) return g; }
    if (!l.length) l = bruecken(() => true).map(br => ({ br, g: gemeindeVonPunkt(br.lat, br.lon) })).filter(x => x.g);
    return l.length ? K.w(l) : K.gem();
  };
  K.gemMitEinrichtung = kat => { const l = (DB.kat?.[kat] || []).filter(r => r._lat != null); if (!l.length) return K.gem(); const r = K.w(l); const g = gemeindeVonPunkt(r._lat, r._lon); return g ? { g, [{ PFL: "pfl", KRH: "krh", UNT: "halle", KIT: "kita", SCH: "sch" }[kat]]: r } : K.gem(); };
  K.ortUm = x => {
    const vor = x?.g ? x : { g: x }, g = vor.g;
    const nah = (kat, km, n = 3) => { const l = DB.geladen ? imUmkreis(+g.lat, +g.lon, km, [kat]).slice(0, n) : []; return l.length ? K.w(l) : null; };
    const o = { g, gP: P(g), vg: String(g.verbandsgemeinde || g.name).replace(/^(VG|Verbandsgemeinde)\s+/i, ""),
      pfl: vor.pfl || nah("PFL", 7), kita: vor.kita || nah("KIT", 4), sch: vor.sch || nah("SCH", 6), halle: vor.halle || nah("UNT", 6, 4), krh: vor.krh || nah("KRH", 30, 2), fw: nah("FW", 6, 2) };
    o.fwP = P(o.fw);
    o.br = vor.br || bruecken(b => distKm(b.lat, b.lon, +g.lat, +g.lon) < 3.5).sort((a, b) => distKm(a.lat, a.lon, +g.lat, +g.lon) - distKm(b.lat, b.lon, +g.lat, +g.lon))[0] || null;
    o.brP = o.br ? { name: brueckeName(o.br), lat: o.br.lat, lon: o.br.lon } : null;
    const mitBez = o.br?.traegt?.bez ? o.br : bruecken(b => b.traegt?.bez && distKm(b.lat, b.lon, +g.lat, +g.lon) < 6).sort((a, b) => distKm(a.lat, a.lon, +g.lat, +g.lon) - distKm(b.lat, b.lon, +g.lat, +g.lon))[0];
    o.str = mitBez ? bezText(mitBez.traegt.bez) : `Ortsdurchfahrt ${g.name}`;
    o.strP = mitBez ? { name: `${bezText(mitBez.traegt.bez)} bei ${g.name}`, lat: mitBez.lat, lon: mitBez.lon } : null;
    o.nachbar = gemeinden().filter(x => x !== g).sort((a, b) => distKm(+a.lat, +a.lon, +g.lat, +g.lon) - distKm(+b.lat, +b.lon, +g.lat, +g.lon))[K.int(0, 2)] || null;
    return o;
  };
  return K;
}
// Orte und Wertekurve eines Laufs (aus der Laufnummer jederzeit gleich wiederherstellbar)
const cache = new Map();
function lauf(L) {
  const key = `${L.szenario}.${L.seed}`;
  if (!cache.has(key)) { const sz = szenario(L.szenario), K = kontext(L.seed), o = sz.ort(K); cache.set(key, { sz, o, K, werte: sz.werte(o, kontext(L.seed)) }); }
  return cache.get(key);
}
export const minute = L => L.versatz + (L.pausiert ? 0 : (Date.now() - new Date(L.seit)) / 60000 * L.faktor);
export const uhrText = m => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, "0")}`;

// Zusatzereignisse, die in jeder Lage vorkommen können (je Lauf eine zufällige Auswahl)
function zusatz(o, K) {
  const pool = [
    () => M(K.int(30, 70), "Lokalredaktion", `Die Redaktion bittet um ein Gespräch mit der Leitung des Stabes in 30 Minuten und um belastbare Zahlen zur Lage.`),
    () => M(K.int(40, 95), "Soziale Medien", `In einer örtlichen Gruppe wird behauptet, die Behörden hielten Informationen zurück, die Lage sei viel schlimmer. Der Beitrag wird stark geteilt.`, { verl: "unbestätigt" }),
    () => M(K.int(50, 105), "Bürgertelefon", `Rund ${K.zahl(20, 80, 5)} Freiwillige haben sich über soziale Medien verabredet und stehen am Rathaus in ${o.g.name}. Sie wollen helfen und fragen, wo sie gebraucht werden.`, { ags: o.g.ags }),
    () => AUF(K.int(70, 125), "INNEN", `Ablösung des Stabes vorbereiten: Schichtplan, Übergabe, Verpflegung`, { prio: "2h", sz: 4, vorlage: "personal" }),
    () => M(K.int(35, 85), "Mitglied des Kreistags", `Bittet um Auskunft zum Sachstand und möchte in den Stabsraum kommen.`),
    () => M(K.int(45, 115), "Nachbarkreis (Lagezentrum)", `Der Nachbarkreis bietet Unterstützung an: zwei Betreuungseinheiten und ein Verpflegungstrupp könnten in 90 Minuten vor Ort sein. Wird das Angebot angenommen?`, { verl: "bestätigt" }),
    () => AUF(K.int(55, 110), "LAGE", `Lagebericht für die nächste Stabsbesprechung erstellen und vortragen`, { prio: "2h", sz: 4, vorlage: "allgemein" }),
  ];
  const n = K.v > 1 ? 4 : 3, wahl = [];
  while (wahl.length < n && pool.length) wahl.push(pool.splice(K.int(0, pool.length - 1), 1)[0]());
  return wahl;
}

// ---------------------------------------------------------------- Starten
export async function uebungStarten(szId, { faktor = 1, simulieren = true, seed = null } = {}) {
  const sz = szenario(szId); if (!sz) throw new Error("Szenario nicht gefunden.");
  if (!DB.geladen) throw new Error("Die Datenbasis ist nicht geladen. Übungen brauchen die Orte aus der Datenbasis (Menü Datenbasis).");
  seed = seed || (Math.floor(Math.random() * 899999) + 100000);
  const K = kontext(seed), o = sz.ort(K);
  if (!o?.g) throw new Error("Für dieses Szenario wurde kein passender Ort in der Datenbasis gefunden.");
  const plan = [...sz.verlauf(o, K), ...zusatz(o, K)].filter(Boolean).map(p => ({ ...p, t: Math.max(0, Math.round(p.t)), bruecke: p.bruecke ? { id: p.bruecke.id, name: brueckeName(p.bruecke), lat: p.bruecke.lat, lon: p.bruecke.lon } : undefined }))
    .filter(p => p.t <= sz.dauer).sort((a, b) => a.t - b.t).map((p, i) => ({ ...p, id: "p" + i }));
  const vorher = einstellung("betriebsart", "Vorsorge");
  if (vorher !== "Übung") setzeEinstellung("betriebsartVorUebung", vorher);
  setzeEinstellung("betriebsart", "Übung");
  const lage = await neueLage(sz.titel(o), `ÜBUNG. ${sz.kurz} Alle Ereignisse und Messwerte sind fiktiv, die Orte stammen aus der Datenbasis.`, "Übung");
  Object.assign(lage, { uebung: true, uebungLauf: { szenario: sz.id, name: sz.name, seed, start: jetzt(), seit: jetzt(), versatz: 0, faktor, pausiert: false, aktiv: true, simulieren, plan, gefeuert: {}, sim: {}, sperren: [], variante: K.vName, ort: o.g.name, leiter: platzId(), spieler: meineEinheit(), dauer: sz.dauer } });
  await speichern(lage);
  await log(`ÜBUNG gestartet: ${sz.name} (${sz.titel(o)}). Laufnummer ${seed}. Alle Werte fiktiv, keine Livedaten.${simulieren ? " Nicht besetzte Einheiten werden simuliert." : ""}`, { art: "Übung", quelle: UL });
  await tick(true);
  return lage;
}
// Freie Übung ohne Szenario: eigene Meldungen, fiktive Ruhewerte
export async function freieUebung(titel) {
  const vorher = einstellung("betriebsart", "Vorsorge");
  if (vorher !== "Übung") setzeEinstellung("betriebsartVorUebung", vorher);
  setzeEinstellung("betriebsart", "Übung");
  const lage = await neueLage(titel, "ÜBUNG ohne Szenario. Meldungen gibt die Übungsleitung selbst ein. Messwerte sind fiktiv.", "Übung");
  lage.uebung = true; await speichern(lage);
  return lage;
}

// ---------------------------------------------------------------- Steuerung
// Alle Schreibzugriffe auf den Übungslauf laufen nacheinander. Sonst überschreibt ein lang laufender Takt mit seiner
// älteren Kopie der Lage, was der Anwender inzwischen bedient hat (Pause, Tempo, Beenden).
let kette = Promise.resolve();
const nacheinander = fn => { const p = kette.then(fn); kette = p.catch(() => {}); return p; };
// Schreibt nur den Lauf in den aktuellen Stand der Lage. Was sonst an der Lage geändert wurde (Beschreibung, Lagestufe), bleibt.
async function laufSpeichern(lage) { const frisch = await hole(lage.id); if (!frisch) return; Object.assign(frisch, { uebung: true, uebungLauf: lage.uebungLauf }); await speichern(frisch); }
const aendern = fn => nacheinander(async () => { const lage = await aktiveLage(); const L = lage?.uebungLauf; if (!L) return null; fn(L, lage); await speichern(lage); leiste(lage); return lage; });
export const pause = () => aendern(L => { if (!L.pausiert) { L.versatz = minute(L); L.pausiert = true; } });
export const weiter = () => aendern(L => { if (L.pausiert) { L.seit = jetzt(); L.pausiert = false; } }).then(() => tick(true));
export const faktorSetzen = f => aendern(L => { L.versatz = minute(L); L.seit = jetzt(); L.faktor = +f || 1; });
export const springen = () => aendern(L => { const t = minute(L), n = L.plan.find(p => !p.erledigt && p.t > t); if (n) { L.versatz = n.t + .02; L.seit = jetzt(); } }).then(() => tick(true));
export async function beenden() {
  const lage = await aendern(L => { L.versatz = minute(L); L.pausiert = true; L.aktiv = false; L.ende = jetzt(); });
  if (!lage) return null;
  const a = await auswertung(lage);
  await log(`ÜBUNG beendet nach ${uhrText(lage.uebungLauf.versatz)} Übungszeit. ${a.kurz}`, { art: "Übung", quelle: UL, lageId: lage.id });
  return a;
}

// ---------------------------------------------------------------- Fiktive Messwerte (nie live)
function fiktivRes(lage) {
  const L = lage?.uebungLauf, x = L ? lauf(L) : null, t = L ? minute(L) : 0, z = jetzt();
  const w = x ? x.werte(t) : { pegel: 84, tendenz: 0 };
  const Q = (titel, werte) => ({ ok: true, fiktiv: true, stelle: "Übungsleitung (fiktive Werte)", art: "fiktiv", ausgabe: z, abruf: z, titel, werte });
  const q = {};
  q.pegel_rlp = Q("Pegel (fiktiv)", [{ name: "Betzdorf / Sieg (fiktiv)", nr: "27200500", w_cm: w.pegel, q_m3s: null, zeit: z, tendenz_1h_cm: w.tendenz ?? 0 }]);
  q.pegel_rlp_vorhersage = Q("Pegeltendenz (fiktiv)", [{ name: "Betzdorf / Sieg (fiktiv)", nr: "27200500", w_cm: w.pegel, tendenz_1h_cm: w.tendenz ?? 0, reihe: [] }]);
  if (w.weidenau != null) q.pegel_nrw = Q("Pegel NRW (fiktiv)", [{ name: "Weidenau (fiktiv)", w_cm: w.weidenau, zeit: z }]);
  q.dwd = Q("Wetterwarnungen (fiktiv)", (w.warnung || []).map(v => ({ typ: "Warnung", gebiet: "Kreis Altenkirchen (fiktiv)", ereignis: v.ereignis, stufe: v.stufe, beginn: z, ende: new Date(Date.now() + 3 * 3600000).toISOString(), text: v.text })));
  q.bbk = Q("Warnmeldungen (fiktiv)", (w.bbk || []).map(v => ({ titel: v.titel, gebiet: "Kreis Altenkirchen", schwere: v.schwere, quelle: "Übungsleitung (fiktiv)" })));
  q.vorhersage = Q("Vorhersage (fiktiv)", [{ ort: `${x?.o?.g?.name || "Kreisgebiet"} (fiktiv)`, regen_6h: w.regen?.r6h ?? 0, regen_24h: w.regen?.r24h ?? 0, regen_72h: w.regen?.r24h ?? 0, regen_max_1h_24h: w.regen?.max1h ?? 0, boe_max_24h: w.boe ?? 20, boe_max_72h: w.boe ?? 20, temp_max: w.temp ?? null, stunden: [], station: "fiktiv" }]);
  if (w.strahlung != null) q.strahlung = Q("Ortsdosisleistung (fiktiv)", [{ name: "Messstelle im Kreis (fiktiv)", wert: w.strahlung, zeit: z, status: "fiktiv", geprueft: false }]);
  if (w.erdbeben) q.erdbeben = Q("Erdbeben (fiktiv)", [{ zeit: L.start, mag: w.erdbeben.mag, magtyp: "ML", region: w.erdbeben.region, entfernung_km: w.erdbeben.entf, tiefe_km: 8, quelle: "Übungsleitung (fiktiv)" }]);
  const res = { zeit: z, fiktiv: true, uebungsminute: Math.round(t), quellen: q };
  res.bewertung = bewerten(res);
  if (w.temp != null && w.temp >= 33) res.bewertung.push({ ernst: w.temp >= 37 ? 3 : 2, text: `Höchsttemperatur ${w.temp} °C.` });
  if (w.temp != null && w.temp <= -2) res.bewertung.push({ ernst: 2, text: `Frost, ${w.temp} °C. Glätte und Kälteschutz beachten.` });
  res.bewertung = res.bewertung.map(b => ({ ...b, text: "ÜBUNG (fiktiver Wert): " + b.text })).sort((a, b) => b.ernst - a.ernst);
  return res;
}
// Wird von live.abrufen() in der Betriebsart Übung statt eines Abrufs geliefert
export async function fiktiveWerte() { return fiktivRes(await aktiveLage()); }

async function werteSchreiben(lage, t) {
  const L = lage.uebungLauf, res = fiktivRes(lage), ernst = Math.max(0, ...res.bewertung.map(b => b.ernst)), pegel = res.quellen.pegel_rlp.werte[0].w_cm;
  const l = L.werteStand;
  if (l && t - l.t < 10 && l.ernst === ernst && Math.abs(pegel - l.pegel) < 12) return false;
  await speichern({ typ: "lagedaten", lageId: lage.id, zeit: res.zeit, art: "Externe Lage", fiktiv: true, uebung: true, titel: `ÜBUNG: fiktive Mess- und Warnwerte (Übungszeit ${uhrText(t)})`, daten: res }, { still: !!l && l.ernst === ernst });
  L.werteStand = { t, ernst, pegel };
  return true;
}

// ---------------------------------------------------------------- Einlagen ausführen
async function meldung(lage, quelle, text, { verl = "unbestätigt", ags = null } = {}) {
  const m = await speichern({ typ: "meldung", lageId: lage.id, zeit: jetzt(), quelle: `${quelle} (Übung)`, verlaesslichkeit: verl, inhalt: "ÜBUNG: " + text, ags: ags ? [].concat(ags) : [], uebung: true });
  await log(`ÜBUNG, Meldung von ${quelle}: ${text}`, { art: "Meldung", quelle: `${quelle} (Übung)`, lageId: lage.id, bezug: m.id });
  toast(`ÜBUNG · neue Meldung: ${quelle}`, "info", 7000);
  return m;
}
async function sysAufgabe(lage, einheit, p, quelle) {
  const v = p.vorlage ? vorlage(p.vorlage) : vorlageErkennen(p.titel, p.text || ""), prio = p.prio || "2h";
  const a = { typ: "aufgabe", lageId: lage.id, nr: await naechsteAufgabenNr(lage.id), art: "Aufgabe", titel: p.titel, beschreibung: p.text || "", schutzziel: +p.sz || 4, prio,
    einheit, funktion: einheitVon(einheit)?.funktionen?.[0] || "", zustaendig: simName(einheit), erteiltVon: UL, erteilt: jetzt(), frist: new Date(Date.now() + (PRIO[prio]?.min || 120) * 60000).toISOString(),
    status: "Offen", sachstand: [], quelle, bezug: [], vorlage: v.id, schritte: schritteNeu(v), mengen: { ...mengenStandard(v), ...mengenAusText(v, p.titel) }, ort: p.ort || null, vonOrt: null, abhaengig: [], betrifft: [], chronik: [], simuliert: true, uebung: true };
  a.kosten = kostenRechnen(a);
  await speichern(a);
  await log(`ÜBUNG: ${einheitName(einheit)} (simuliert) übernimmt Aufgabe #${a.nr}: ${a.titel}`, { art: "Aufgaben", auftragAn: einheitName(einheit), lageId: lage.id, bezug: a.id });
  return a;
}
async function anfrage(lage, q) {
  const vorhanden = await alle("anfrage", lage.id);
  return speichern({ typ: "anfrage", lageId: lage.id, nr: vorhanden.reduce((m, x) => Math.max(m, x.nr || 0), 0) + 1, zeit: jetzt(), status: "offen", prio: "2h", schutzziel: 4, text: "", uebung: true, ...q });
}

async function ausfuehren(lage, p) {
  const L = lage.uebungLauf, spieler = meineEinheit();
  if (p.typ === "meldung") await meldung(lage, p.quelle, p.text, p);
  else if (p.typ === "karte" && p.ort?.lat != null) {
    const e = await speichern({ typ: "karteneintrag", lageId: lage.id, art: p.art, form: p.form, punkte: [[p.ort.lat, p.ort.lon]], radius_m: p.radius || 150, name: p.name, text: "", notiz: "ÜBUNG: " + p.notiz, verlaesslichkeit: p.verl || "unbestätigt", fuerBericht: true, zeit: jetzt(), von: UL, einheit: "", uebung: true });
    if (p.art === "sperrung") L.sperren.push({ eintragId: e.id, lat: p.ort.lat, lon: p.ort.lon, zeit: jetzt(), name: p.name });
    await log(`ÜBUNG, Lagekarte: ${p.name}. ${p.notiz}`, { art: "Lagekarte", quelle: UL, lageId: lage.id, bezug: e.id });
  } else if (p.typ === "bruecke" && p.bruecke) {
    await speichern({ typ: "brueckenstatus", lageId: lage.id, brueckeId: p.bruecke.id, status: p.status, grund: p.grund, zeit: jetzt(), von: UL, name: p.bruecke.name, lat: p.bruecke.lat, lon: p.bruecke.lon, uebung: true });
    await meldung(lage, "Straßenbaulastträger", `${p.bruecke.name}: ${p.status}. ${String(p.grund).replace(/^ÜBUNG:\s*/, "")}`, { verl: "bestätigt" });
  } else if (p.typ === "auftrag") {
    if (!L.simulieren || p.einheit === spieler) {
      const q = await anfrage(lage, { von: "", vonName: "", quelle: "Leitung des Stabes (Übungsleitung)", an: p.einheit, art: "Anweisung", titel: p.titel, text: p.text || "", prio: p.prio || "2h", schutzziel: +p.sz || 4, vorlage: p.vorlage || null, ort: p.ort || null });
      await log(`ÜBUNG, Auftrag der Leitung F${q.nr} an ${einheitName(p.einheit)}: ${p.titel}`, { art: "Anfrage", auftragAn: einheitName(p.einheit), lageId: lage.id, bezug: q.id });
      if (p.einheit === spieler) toast(`ÜBUNG · neuer Auftrag an Ihre Einheit: ${p.titel}`, "warn", 9000);
    } else { const a = await sysAufgabe(lage, p.einheit, p, "Auftrag der Leitung (Übung)"); L.sim[a.id] = minute(L); }
  }
}

// ---------------------------------------------------------------- Reaktionen auf das Handeln des Stabes
const FOLGEN = {
  unterkunft: (a, K) => [`Leitung der Unterkunft`, `Die Unterkunft ist geöffnet. ${K.zahl(20, 70, 5)} Personen sind eingetroffen, weitere folgen. Es fehlen Feldbetten und Decken für etwa ein Drittel, ${K.zahl(3, 9, 1)} Personen brauchen dringend ihre Medikamente.`],
  warnung: (a, K) => [`Bürgertelefon`, `Nach der Veröffentlichung rufen sehr viele Menschen an, bisher ${K.zahl(60, 200, 10)} Anrufe. Häufigste Frage: Wie lange dauert das, und wo bekomme ich Hilfe?`],
  sperrung: (a, K) => [`Polizei`, `Die Umleitung führt durch eine enge Ortsdurchfahrt. Zwei Lastwagen haben sich festgefahren, der Verkehr staut sich zurück.`],
  raeumung: (a, K) => [`Technische Einsatzleitung`, `Bei den Kontrollgängen wurden ${K.zahl(2, 7, 1)} Personen angetroffen, die nicht selbst gehen können. Krankentransport wird gebraucht.`],
  transport: (a, K) => [`Busunternehmen`, `Zwei Busse sind unterwegs. Ein Fahrzeug mit Rollstuhlplätzen ist erst in ${K.zahl(40, 90, 10)} Minuten verfügbar.`],
  notstrom: (a, K) => [`Elektrofachbetrieb`, `Das Aggregat läuft. Der Tank reicht für etwa ${K.zahl(6, 10, 1)} Stunden, danach muss nachgetankt werden.`],
  einrichtung: (a, K) => [`Einrichtungsleitung`, `Danke für die Rückmeldung. Wir brauchen zusätzlich Personal für die Nacht, zwei Pflegekräfte sind ausgefallen.`],
};

// Versperrt den Weg einer bestellten Lieferung: Sperrpunkt auf einem echten Straßenknoten der Route
function sperrpunktAufRoute(von, nach) {
  if (!netz.netzVerfuegbar() || von?.lat == null || nach?.lat == null) return null;
  const r = netz.route(von, nach); if (!r || !r.weg?.length || !isFinite(r.sek)) return null;
  for (const anteil of [.62, .5, .74, .38]) {
    const p = r.weg[Math.floor(r.weg.length * anteil)]; if (!p) continue;
    if (distKm(p[0], p[1], nach.lat, nach.lon) < .25 || distKm(p[0], p[1], von.lat, von.lon) < .25) continue;
    const neu = netz.route(von, nach, netz.sperrKanten({ punkte: [p] }));
    if (!neu || !isFinite(neu.sek) || neu.sek > r.sek + 60) return { lat: p[0], lon: p[1] };
  }
  return null;
}

async function reaktionen(lage, t, aufg, anfragen) {
  const L = lage.uebungLauf, x = lauf(L), spieler = meineEinheit(); let neu = false;
  const einmal = k => { if (L.gefeuert[k]) return false; L.gefeuert[k] = Math.round(t * 10) / 10; neu = true; return true; };
  // 1. Lieferung bestellt, aber noch nicht da: die Zufahrt wird versperrt (höchstens zwei Mal je Übung)
  const sperrZahl = Object.keys(L.gefeuert).filter(k => k.startsWith("lw.")).length;
  if (sperrZahl < 2) for (const a of aufg.filter(offen)) {
    const v = vorlage(a.vorlage); if (!v.lieferung || a.ort?.lat == null || L.gefeuert["lw." + a.id]) continue;
    const ab = a.schritte.find(s => s.id === v.lieferung[0]), bis = a.schritte.find(s => s.id === v.lieferung[1]);
    if (!ab?.erledigt || bis?.erledigt || (Date.now() - new Date(ab.erledigt)) / 60000 * L.faktor < 2) continue;
    const von = a.vonOrt?.lat != null ? a.vonOrt : x.o.nachbar ? P(x.o.nachbar) : null;
    const p = sperrpunktAufRoute(von, a.ort); if (!p || !einmal("lw." + a.id)) continue;
    const kurz = x.sz.sperrgrund.split(/[,.]/)[0];
    const e = await speichern({ typ: "karteneintrag", lageId: lage.id, art: "sperrung", form: "punkt", punkte: [[p.lat, p.lon]], name: `Zufahrt ${a.ort.name.split(",")[0]}: ${kurz}`, text: "", notiz: `ÜBUNG: ${x.sz.sperrgrund}. Gemeldet vom Bauhof. Dauer der Räumung offen.`, verlaesslichkeit: "bestätigt", fuerBericht: true, zeit: jetzt(), von: UL, einheit: "", uebung: true });
    L.sperren.push({ eintragId: e.id, lat: p.lat, lon: p.lon, zeit: jetzt(), name: e.name, aufgabeId: a.id });
    await meldung(lage, "Bauhof", `Zufahrt nach ${a.ort.name.split(",")[0]}: ${x.sz.sperrgrund}. Die Strecke ist bis auf Weiteres nicht befahrbar.`, { verl: "bestätigt", ags: a.ort.ags });
    break;
  }
  // 2. Erledigte Aufgaben der eigenen Einheit lösen Folgemeldungen aus (je Ablauf ein Mal)
  for (const a of aufg.filter(a => a.status === "Abgeschlossen" && !a.simuliert && FOLGEN[a.vorlage])) {
    if ((Date.now() - new Date(a.erledigt)) / 60000 * L.faktor < 3 || !einmal("fo." + a.vorlage)) continue;
    const [quelle, text] = FOLGEN[a.vorlage](a, kontext(L.seed + a.nr));
    await meldung(lage, quelle, text, { verl: "bestätigt", ags: a.ort?.ags });
  }
  // 3. Auftrag an die eigene Einheit bleibt liegen: die Leitung fragt nach
  for (const q of anfragen.filter(q => q.status === "offen" && q.an === spieler && q.art === "Anweisung")) {
    if ((Date.now() - new Date(q.zeit)) / 60000 * L.faktor < 12 || Object.keys(L.gefeuert).filter(k => k.startsWith("nf.")).length >= 3 || !einmal("nf." + q.id)) continue;
    await meldung(lage, "Leitung des Stabes", `Der Auftrag F${q.nr} „${q.titel}“ ist seit über zehn Minuten nicht übernommen. Die Leitung bittet um Rückmeldung.`, { verl: "bestätigt" });
  }
  // 4. Die eigene Einheit hat nach 40 Minuten noch nichts in Arbeit
  if (spieler && t >= 40 && !aufg.some(a => einheitDer(a) === spieler && !a.simuliert) && einmal("lv")) await meldung(lage, "Leitung des Stabes", `Die Leitung bittet die Einheit ${einheitName(spieler)} um einen kurzen Lagevortrag in zehn Minuten: Was ist veranlasst, was fehlt?`, { verl: "bestätigt" });
  // 5. Räumaufgabe in der Nähe einer Sperrung abgeschlossen: Zufahrt wieder frei
  for (const s of L.sperren.filter(s => !s.frei)) {
    const fertig = aufg.find(a => a.status === "Abgeschlossen" && ["raeumen", "geraet"].includes(a.vorlage) && a.erledigt > s.zeit && ((a.ort?.lat != null && distKm(a.ort.lat, a.ort.lon, s.lat, s.lon) < .7) || anfragen.some(q => q.aufgabeId === a.id && q.bezugAufgabe && q.bezugAufgabe === s.aufgabeId)));
    if (!fertig) continue;
    await eintragAufheben(s.eintragId, { grund: `geräumt, Aufgabe #${fertig.nr}`, von: UL, aufgabeId: fertig.id });
    s.frei = jetzt(); neu = true;
    await meldung(lage, "Bauhof", `${s.name}: Die Strecke ist geräumt und wieder befahrbar (Aufgabe #${fertig.nr}).`, { verl: "bestätigt" });
  }
  return neu;
}

// ---------------------------------------------------------------- Nicht besetzte Einheiten simulieren
async function simulieren(lage, t, aufg, anfragen) {
  const L = lage.uebungLauf, spieler = meineEinheit(); let neu = false;
  // Anfragen an simulierte Einheiten: nach wenigen Minuten angenommen, selten abgelehnt
  for (const q of anfragen.filter(q => q.status === "offen" && q.an !== spieler && einheitVon(q.an))) {
    const k = "q." + q.id; if (L.sim[k] == null) { L.sim[k] = t; neu = true; continue; }
    if (t - L.sim[k] < 2 + hash(q.id + L.seed) * 4) continue;
    if (q.art === "Hinweis") Object.assign(q, { status: "zur Kenntnis genommen", antwortZeit: jetzt(), antwortVon: simName(q.an) });
    else if (q.art === "Bitte" && hash(L.seed + q.id) < .14) Object.assign(q, { status: "abgelehnt", antwort: "Kräfte sind gebunden. Frühestens in einer Stunde möglich. Bitte Dringlichkeit begründen oder anderen Weg suchen.", antwortZeit: jetzt(), antwortVon: simName(q.an) });
    else { const a = await sysAufgabe(lage, q.an, { titel: q.titel, text: q.text, prio: q.prio, sz: q.schutzziel, vorlage: q.vorlage, ort: q.ort }, `Anfrage F${q.nr}${q.von ? " von " + einheitName(q.von) : ""}`); L.sim[a.id] = t; Object.assign(q, { status: "angenommen", aufgabeId: a.id, aufgabeNr: a.nr, antwortZeit: jetzt(), antwortVon: simName(q.an) }); }
    await speichern(q); neu = true;
    await log(`ÜBUNG: Anfrage F${q.nr} von ${simName(q.an)} ${q.status}${q.antwort ? ": " + q.antwort : ""}`, { art: "Anfrage", lageId: lage.id, bezug: q.id });
  }
  // Aufgaben simulierter Einheiten: Schritt für Schritt, Lieferungen warten bei versperrter Zufahrt
  const wege = aw.aktuell().wege;
  for (const a of aufg.filter(a => a.simuliert && offen(a) && einheitDer(a) !== spieler)) {
    if (L.sim[a.id] == null) { L.sim[a.id] = t; neu = true; continue; }
    const idx = a.schritte.findIndex(s => !s.erledigt), v = vorlage(a.vorlage);
    if (t - L.sim[a.id] < 4 + hash(a.id + idx) * 8) continue;
    const w = wege?.get(a.id), zu = w && ["versperrt", "abgeschnitten"].includes(w.art);
    const iAb = v.lieferung ? a.schritte.findIndex(s => s.id === v.lieferung[0]) : -1, iBis = v.lieferung ? a.schritte.findIndex(s => s.id === v.lieferung[1]) : -1;
    if (zu && iAb >= 0 && idx > iAb && idx <= iBis) {
      // Lieferung kommt nicht durch: die Einheit bittet um Räumung (ein Mal)
      if (!L.gefeuert["bitte." + a.id]) {
        L.gefeuert["bitte." + a.id] = t; neu = true;
        const s = L.sperren.find(s => !s.frei && s.aufgabeId === a.id) || L.sperren.filter(s => !s.frei).at(-1);
        const ziel = einheitDer(a) === "ORDNUNG" ? "VERSORG" : "ORDNUNG";
        const q = await anfrage(lage, { von: einheitDer(a), vonName: simName(einheitDer(a)), an: ziel, art: "Bitte", titel: `Zufahrt nach ${a.ort.name.split(",")[0]} freimachen`, text: `Für Aufgabe #${a.nr} („${a.titel}“) kommt die Lieferung nicht durch${s ? ": " + s.name : ""}. Bitte Räumung oder befahrbare Umleitung veranlassen und Rückmeldung geben.`, prio: "sofort", schutzziel: a.schutzziel, vorlage: "raeumen", ort: s ? { name: `${s.name} (Lagekarte)`, lat: s.lat, lon: s.lon, eintrag: s.eintragId } : a.ort, hebtAuf: s ? [s.eintragId] : [], bezugAufgabe: a.id });
        await log(`ÜBUNG: ${simName(einheitDer(a))} bittet ${einheitName(ziel)} mit F${q.nr}, die Zufahrt für Aufgabe #${a.nr} freizumachen.`, { art: "Anfrage", auftragAn: einheitName(ziel), lageId: lage.id, bezug: q.id });
        if (ziel === spieler) toast(`ÜBUNG · Anfrage an Ihre Einheit: ${q.titel}`, "warn", 9000);
      }
      continue;
    }
    L.sim[a.id] = t; neu = true;
    if (idx < 0 || idx === a.schritte.length - 1) {
      if (idx >= 0) Object.assign(a.schritte[idx], { erledigt: jetzt(), von: simName(einheitDer(a)) });
      Object.assign(a, { status: "Abgeschlossen", erledigt: jetzt(), abgeschlossen: { zeit: jetzt(), von: simName(einheitDer(a)) }, ergebnis: "ÜBUNG: von der simulierten Einheit erledigt." });
      a.chronik.push({ zeit: jetzt(), von: simName(einheitDer(a)), art: "abschluss", text: "Aufgabe abgeschlossen (simuliert)" });
      await speichern(a);
      await log(`ÜBUNG: Aufgabe #${a.nr} von ${simName(einheitDer(a))} abgeschlossen: ${a.titel}`, { art: "Aufgabe abgeschlossen", lageId: lage.id, bezug: a.id });
    } else {
      const s = a.schritte[idx];
      Object.assign(s, { erledigt: jetzt(), von: simName(einheitDer(a)) });
      if (a.status === "Offen") a.status = "In Bearbeitung";
      a.chronik.push({ zeit: jetzt(), von: simName(einheitDer(a)), art: "schritt", text: `Schritt erledigt: ${s.titel}` });
      await speichern(a);
    }
  }
  return neu;
}

// ---------------------------------------------------------------- Takt
let laeuft = false, timer = null;
async function tick() {
  if (laeuft) return; laeuft = true;
  try { await nacheinander(taktschritt); } catch (e) { console.error("Übung", e); } finally { laeuft = false; }
}
async function taktschritt() {
    const lage = await aktiveLage(), L = lage?.uebungLauf;
    leiste(lage);
    if (!L?.aktiv || L.pausiert || einstellung("betriebsart") !== "Übung" || L.leiter !== platzId()) return;
    const t = minute(L); let neu = false;
    for (const p of L.plan) if (!p.erledigt && p.t <= t) { try { await ausfuehren(lage, p); } catch (e) { console.error("Übungseinlage", p, e); } p.erledigt = jetzt(); neu = true; }
    const aufg = (await alle("aufgabe", lage.id)).map(vorbereiten), anfragen = await alle("anfrage", lage.id);
    try { neu = (await reaktionen(lage, t, aufg, anfragen)) || neu; } catch (e) { console.error("Übung Reaktionen", e); }
    if (L.simulieren) try { neu = (await simulieren(lage, t, aufg, anfragen)) || neu; } catch (e) { console.error("Übung Simulation", e); }
    try { neu = (await werteSchreiben(lage, t)) || neu; } catch (e) { console.error("Übung Werte", e); }
    if (t >= L.dauer + 20 && !L.gefeuert.ende) { L.gefeuert.ende = t; neu = true; await meldung(lage, UL, `Das Drehbuch ist abgearbeitet. Die Übung kann beendet und ausgewertet werden (Menü Übungen).`, { verl: "bestätigt" }); }
    if (neu) await laufSpeichern(lage);
    leiste(lage);
}
export function starten() { if (!timer) timer = setInterval(tick, 5000); setTimeout(tick, 1200); }
export const pruefen = () => tick(true);

// Leiste unter dem Kopf: Stand der Übung und Steuerung
function leiste(lage) {
  const ziel = document.getElementById("meldeleiste"); if (!ziel) return;
  let el = document.getElementById("uebungsleiste");
  const uebung = einstellung("betriebsart") === "Übung";
  if (!uebung) { el?.remove(); return; }
  if (!el) { el = h("div", { id: "uebungsleiste", class: "uebungsleiste" }); ziel.append(el); }
  const L = lage?.uebungLauf; el.innerHTML = "";
  const zu = () => window.stabsportal?.zeige("uebung");
  if (!L) { el.append(h("b", {}, "ÜBUNG ohne Szenario."), " Messwerte sind fiktiv, es werden keine Livedaten abgerufen.", h("button", { class: "klein", onclick: zu }, "Szenario starten")); return; }
  const t = minute(L), n = L.plan.find(p => !p.erledigt);
  anhaengen(el, h("b", {}, L.aktiv ? (L.pausiert ? "ÜBUNG angehalten" : "ÜBUNG läuft") : "ÜBUNG beendet"), h("span", {}, `${L.name} · Übungszeit ${uhrText(t)} von ${uhrText(L.dauer)}${L.faktor > 1 ? ` · Zeitraffer ×${L.faktor}` : ""}`),
    L.aktiv && n ? h("span", { class: "muted" }, `nächste Einlage in ${Math.max(0, Math.ceil((n.t - t) / L.faktor))} min`) : null,
    h("span", { class: "muted" }, "Alle Werte fiktiv."),
    L.aktiv ? h("button", { class: "klein", onclick: () => L.pausiert ? weiter() : pause() }, L.pausiert ? "▶ Weiter" : "⏸ Pause") : null,
    L.aktiv && n ? h("button", { class: "klein", title: "Die Übungszeit springt zur nächsten Einlage", onclick: springen }, "⏭ Nächste Einlage") : null,
    h("button", { class: "klein", onclick: zu }, "Steuerung"));
}

// ---------------------------------------------------------------- Auswertung
export async function auswertung(lage) {
  const L = lage.uebungLauf || {}, id = lage.id;
  const [aufgRoh, anfragen, meld, eintr, ber, logb] = await Promise.all(["aufgabe", "anfrage", "meldung", "karteneintrag", "bericht", "logbuch"].map(t => alle(t, id)));
  const aufg = aufgRoh.map(vorbereiten), spieler = L.spieler || meineEinheit();
  const eigene = aufg.filter(a => !a.simuliert), fertig = eigene.filter(a => a.status === "Abgeschlossen");
  const auftraege = anfragen.filter(q => q.art === "Anweisung" && !q.vonName);
  const beantwortet = auftraege.filter(q => q.antwortZeit && !String(q.antwortVon || "").includes("simuliert"));
  const reaktion = beantwortet.length ? beantwortet.reduce((s, q) => s + (new Date(q.antwortZeit) - new Date(q.zeit)), 0) / beantwortet.length / 60000 : null;
  const ende = L.ende || jetzt();
  const ueber = eigene.filter(a => a.frist && new Date(a.frist) < new Date(a.erledigt || ende) && a.status !== "Verworfen");
  const ohneErg = fertig.filter(a => !String(a.ergebnis || "").trim()), ohneOrt = eigene.filter(a => !a.ort?.lat);
  const zeichn = eintr.filter(e => e.von !== UL), ohneNotiz = zeichn.filter(e => !e.notiz);
  const sperren = L.sperren || [], kosten = eigene.reduce((s, a) => s + (a.istKosten ?? a.kosten?.netto ?? 0), 0);
  const offenAuftraege = auftraege.filter(q => q.status === "offen" && !String(q.an).startsWith("_"));
  const punkte = [];
  const P_ = (gut, text) => punkte.push({ gut, text });
  P_(eigene.length > 0, eigene.length ? `${eigene.length} ${eigene.length === 1 ? "Aufgabe" : "Aufgaben"} selbst angelegt oder übernommen, ${fertig.length} davon abgeschlossen.` : "Es wurde keine Aufgabe selbst angelegt oder übernommen.");
  if (reaktion != null) P_(reaktion <= 10, `Aufträge der Leitung wurden im Mittel nach ${Math.round(reaktion)} Minuten beantwortet.`);
  if (offenAuftraege.length) P_(false, `${offenAuftraege.length} Aufträge der Leitung blieben unbeantwortet: ${offenAuftraege.slice(0, 4).map(q => "F" + q.nr).join(", ")}.`);
  if (ueber.length) P_(false, `${mz(ueber.length, "Aufgabe überschritt", "Aufgaben überschritten")} ihre Frist.`); else if (eigene.length) P_(true, "Keine eigene Aufgabe hat ihre Frist überschritten.");
  if (ohneErg.length) P_(false, `${mz(ohneErg.length, "Aufgabe wurde", "Aufgaben wurden")} ohne Ergebnistext abgeschlossen. Dann fehlt der Inhalt im Lagebericht.`);
  if (ohneOrt.length) P_(false, `${mz(ohneOrt.length, "Aufgabe", "Aufgaben")} ohne Ort: Lieferwege und Auswirkungen konnten dort nicht geprüft werden.`);
  if (sperren.length) P_(sperren.every(s => s.frei), `${sperren.filter(s => s.frei).length} von ${sperren.length} Sperrungen auf Zufahrten wurden während der Übung beseitigt.`);
  P_(ber.some(b => b.art === "Lagebericht"), ber.some(b => b.art === "Lagebericht") ? `${ber.filter(b => b.art === "Lagebericht").length} Lagebericht(e) erstellt.` : "Es wurde kein Lagebericht erstellt.");
  if (zeichn.length) P_(!ohneNotiz.length, ohneNotiz.length ? `${ohneNotiz.length} von ${zeichn.length} eigenen Kartenzeichnungen haben keine Beschreibung.` : `Alle ${zeichn.length} eigenen Kartenzeichnungen sind beschrieben.`);
  const entsch = logb.filter(l => l.entscheidung || l.art === "Entscheidung").length;
  P_(entsch > 0, entsch ? `${entsch} Entscheidungen im Stabstagebuch festgehalten.` : "Keine Entscheidung wurde als Entscheidung im Stabstagebuch festgehalten.");
  const kurz = `${mz(meld.length, "Meldung", "Meldungen")}, ${mz(aufg.length, "Aufgabe", "Aufgaben")} (${eigene.length} selbst, ${aufg.length - eigene.length} simuliert), ${fertig.length} selbst abgeschlossen, geschätzte Kosten ${Math.round(kosten).toLocaleString("de-DE")} € netto.`;
  return { lage, L, kurz, punkte, zahlen: { meldungen: meld.length, einlagen: (L.plan || []).filter(p => p.erledigt).length, einlagenGesamt: (L.plan || []).length, aufgaben: aufg.length, eigene: eigene.length, fertig: fertig.length, ueber: ueber.length, reaktion, kosten, spieler }, dauer: dauerText(L.start || lage.beginn, ende) };
}
export function auswertungText(a) {
  return [`ÜBUNGSAUSWERTUNG: ${a.lage.titel}`, `Szenario ${a.L.name || "ohne"}, Laufnummer ${a.L.seed || "–"}, Verlauf ${a.L.variante || "–"}, gespielt ${a.dauer} in echter Zeit, Übungszeit ${uhrText(a.L.versatz || 0)}.`, a.kurz, "", ...a.punkte.map(p => `${p.gut ? "[+]" : "[!]"} ${p.text}`), "", "Alle Ereignisse und Messwerte dieser Übung waren fiktiv."].join("\n");
}
export { SZENARIEN, datumZeit, uhr };
