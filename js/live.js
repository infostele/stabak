// Externe Lage: amtliche Live-Daten auf Knopfdruck (auch Strahlung BfS und Erdbeben EMSC, beide direkt abrufbar)
// Direkt im Browser abrufbar (CORS erlaubt): Pegel RLP (WFS Wasserwirtschaft), DWD-Warnungen, DWD-Geodienste,
// Punktvorhersage DWD MOSMIX über Bright Sky. Ohne CORS (nur über Stabsserver oder GitHub-Abruf): Pegel-API RLP mit
// Vorhersage, Pegel NRW, BBK-Warnungen.
import { einstellung } from "./store.js";
import { server } from "./store.js";

export const KREIS_BBOX = [7.30, 50.55, 8.15, 50.92]; // lon/lat, Kreis plus Rand
export const ORTE_WETTER = [
  { name: "Altenkirchen", lat: 50.686, lon: 7.646 },
  { name: "Betzdorf", lat: 50.790, lon: 7.872 },
  { name: "Wissen", lat: 50.781, lon: 7.735 },
  { name: "Hamm (Sieg)", lat: 50.766, lon: 7.677 },
  { name: "Daaden", lat: 50.731, lon: 7.966 },
  { name: "Flammersfeld", lat: 50.623, lon: 7.527 },
];
export const SIEG_BETZDORF = { mh1: 200, mh2: 270, hq2: 300, hq10: 367, hq20: 408, hq50: 447, quelle: "Meldehöhe: Hochwassermeldeplan 2018; HQ-Werte: Rollenbeschreibung 4.3 (Orientierungswerte, Herkunft ungeprüft)" };
const PEGEL_RLP_API = { "27200500": "Betzdorf (Sieg)", "27250906": "Etzbach (Sieg)", "2721090000": "Niederschelden (Sieg)", "27220508": "Alsdorf (Heller)", "27230501": "Fahren (Daade)", "27240301": "Heimborn (Nister)", "27160100": "Seelbach (Wied)", "27160053": "Borod (Wied)" };
const PEGEL_NRW = { "2721390000100": "Weidenau (Sieg)", "2721770000200": "Niederschelden (Sieg, NRW)", "2725910000100": "Eitorf (Sieg)" };
const ARS = { "071320000000": "Landkreis Altenkirchen", "071430000000": "Westerwaldkreis", "071380000000": "Landkreis Neuwied", "059700000000": "Kreis Siegen-Wittgenstein", "059660000000": "Kreis Olpe", "053740000000": "Oberbergischer Kreis", "053820000000": "Rhein-Sieg-Kreis" };
const DWD_KREISE = ["Altenkirchen", "Westerwaldkreis", "Neuwied", "Siegen-Wittgenstein", "Olpe", "Oberbergischer", "Rhein-Sieg"];

function proxyBasis() {
  const p = (einstellung("proxyUrl") || "").replace(/\/$/, "");
  if (p) return p;
  if (server.aktiv) return (einstellung("serverUrl") || ".").replace(/\/$/, "");
  return null;
}
async function holeJSON(url, { proxy = false, timeout = 20000 } = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    let u = url;
    if (proxy) { const b = proxyBasis(); if (!b) throw new Error("kein Abrufweg (Stabsserver oder Proxy nicht eingerichtet)"); u = `${b}/api/proxy?url=${encodeURIComponent(url)}`; }
    const r = await fetch(u, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const txt = await r.text();
    return JSON.parse(txt.replace(/^[^{[]*\(/, "").replace(/\);?\s*$/, ""));
  } finally { clearTimeout(t); }
}

// 1 Pegel RLP aktuell (WFS der Wasserwirtschaftsverwaltung, alle Landespegel)
async function pegelRlpWfs() {
  const [x0, y0, x1, y1] = KREIS_BBOX;
  const url = `https://geodienste-wasser.rlp-umwelt.de/geoserver/Pegel_aktuell/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=Pegel_aktuell:PEGEL_AKTUELL&outputFormat=application/json&srsName=EPSG:4326&bbox=${y0},${x0},${y1},${x1},urn:ogc:def:crs:EPSG::4326`;
  const j = await holeJSON(url);
  const werte = j.features.map(f => {
    const p = f.properties, [lon, lat] = f.geometry.coordinates;
    const [d, z] = String(p.DATUM).split(" "); const [tt, mm, jj] = d.split(".");
    return { name: p.MESSST_BEZ, nr: String(f.id).split(".")[1], w_cm: p.WASSERSTAND, q_m3s: p.ABFLUSS > 0 ? p.ABFLUSS : null, zeit: `${jj}-${mm}-${tt}T${z}`, lat, lon };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { stelle: "Wasserwirtschaftsverwaltung RLP (LfU), Pegel aktuell", art: "Messwert", url, ausgabe: j.timeStamp, werte };
}

// 2 Pegel RLP mit Verlauf und Vorhersage (Hochwasservorhersagedienst, nur über Proxy)
async function pegelRlpApi() {
  const cfg = await holeJSON("https://hochwasser.rlp.de/api/v1/config", { proxy: true }).catch(() => ({}));
  const werte = [];
  for (const [nr, name] of Object.entries(PEGEL_RLP_API)) {
    try {
      const d = await holeJSON(`https://hochwasser.rlp.de/api/v1/measurement-site/${nr}`, { proxy: true });
      const W = d.W || {};
      const reihe = (W.measurements || []).slice(-96);
      const tend = reihe.length > 4 ? reihe[reihe.length - 1].y - reihe[reihe.length - 5].y : null;
      werte.push({ nr, name, w_cm: W.yLast, zeit: W.xLast, tendenz_1h_cm: tend, meldehoehe: cfg?.measurementsite?.[nr]?.mh1 || (nr === "27200500" ? 200 : null), vorhersage: W.predictions || null, reihe });
    } catch (e) { werte.push({ nr, name, fehler: String(e.message || e) }); }
  }
  if (werte.every(w => w.fehler)) throw new Error(werte[0].fehler);
  return { stelle: "LfU RLP, Hochwasservorhersagedienst (hochwasser.rlp.de)", art: "Messwert und Vorhersage", url: "https://hochwasser.rlp.de", werte };
}

// 3 Pegel NRW an der Sieg (nur über Proxy)
async function pegelNrw() {
  const werte = [];
  for (const [nr, name] of Object.entries(PEGEL_NRW)) {
    try {
      const base = `https://www.hochwasserportal.nrw/data/internet/stations/100/${nr}`;
      const d = (await holeJSON(base + "/S/week.json", { proxy: true }))[0];
      const data = d.data || [];
      const r = { nr, name, w_cm: data.at(-1)?.[1], zeit: data.at(-1)?.[0], tendenz_1h_cm: data.length > 4 ? data.at(-1)[1] - data.at(-5)[1] : null, reihe: data.slice(-96).map(([x, y]) => ({ x, y })) };
      try {
        const al = await holeJSON(base + "/S/alarmlevel.json", { proxy: true });
        r.informationswerte = al.filter(x => x.ts_name.startsWith("W.Informationswert_") && x.data?.length).map(x => x.data.at(-1)[1]);
      } catch { /* optional */ }
      werte.push(r);
    } catch (e) { werte.push({ nr, name, fehler: String(e.message || e) }); }
  }
  if (werte.every(w => w.fehler)) throw new Error(werte[0].fehler);
  return { stelle: "LANUK NRW, Hochwasserportal", art: "Messwert", url: "https://www.hochwasserportal.nrw", werte };
}

// 4 DWD Wetterwarnungen (JSON der Warn-App, CORS erlaubt)
async function dwdWarnungen() {
  const url = "https://www.dwd.de/DWD/warnungen/warnapp/json/warnings.json";
  const j = await holeJSON(url);
  const out = [];
  for (const key of ["warnings", "vorabInformation"]) for (const arr of Object.values(j[key] || {})) for (const w of arr) {
    if (!DWD_KREISE.some(k => (w.regionName || "").includes(k))) continue;
    out.push({ typ: key === "warnings" ? "Warnung" : "Vorabinformation", gebiet: w.regionName, ereignis: w.event, stufe: w.level, beginn: new Date(w.start).toISOString(), ende: w.end ? new Date(w.end).toISOString() : null, text: w.description, hinweis: w.instruction, kopf: w.headline });
  }
  out.sort((a, b) => b.stufe - a.stufe);
  return { stelle: "Deutscher Wetterdienst, Warnungen", art: "Warnung", url, ausgabe: j.time ? new Date(j.time).toISOString() : null, werte: out };
}

// 5 BBK Warnungen (MoWaS, DWD, LHP, Polizei gebündelt; nur über Proxy)
async function bbkWarnungen() {
  const out = [];
  for (const [ars, name] of Object.entries(ARS)) {
    const arr = await holeJSON(`https://warnung.bund.de/api31/dashboard/${ars}.json`, { proxy: true });
    for (const w of arr) out.push({ gebiet: name, titel: w.payload?.data?.headline, schwere: w.payload?.data?.severity, art: w.payload?.data?.msgType, quelle: String(w.payload?.id || w.id || "").split(".")[0], gesendet: w.sent || w.payload?.data?.sent, id: w.id });
  }
  return { stelle: "BBK, Warn-API (warnung.bund.de)", art: "Warnung", url: "https://warnung.bund.de/meldungen", werte: out };
}

// 6 Punktvorhersage DWD MOSMIX über Bright Sky (Regen, Böen), 72 Stunden
async function vorhersage() {
  const jetzt = new Date(), bis = new Date(Date.now() + 72 * 3600e3);
  const werte = [];
  for (const o of ORTE_WETTER) {
    try {
      const url = `https://api.brightsky.dev/weather?lat=${o.lat}&lon=${o.lon}&date=${jetzt.toISOString()}&last_date=${bis.toISOString()}&tz=Europe/Berlin`;
      const j = await holeJSON(url);
      const h = j.weather || [];
      const summe = n => +h.slice(0, n).reduce((s, x) => s + (x.precipitation || 0), 0).toFixed(1);
      const maxBoe = n => Math.max(0, ...h.slice(0, n).map(x => x.wind_gust_speed || 0));
      const max1h = n => Math.max(0, ...h.slice(0, n).map(x => x.precipitation || 0));
      const quelle = (j.sources || []).find(s => s.observation_type === "forecast");
      werte.push({
        ort: o.name, lat: o.lat, lon: o.lon,
        regen_6h: summe(6), regen_24h: summe(24), regen_72h: summe(72), regen_max_1h_24h: +max1h(24).toFixed(1),
        boe_max_24h: Math.round(maxBoe(24)), boe_max_72h: Math.round(maxBoe(72)), wind_mittel_jetzt: Math.round(h[0]?.wind_speed || 0),
        temperatur_jetzt: h[0]?.temperature, station: quelle ? `${quelle.station_name} (MOSMIX ${quelle.wmo_station_id || ""})` : "",
        stunden: h.map(x => ({ t: x.timestamp, rr: x.precipitation, boe: x.wind_gust_speed, wind: x.wind_speed, temp: x.temperature })),
      });
    } catch (e) { werte.push({ ort: o.name, fehler: String(e.message || e) }); }
  }
  if (werte.every(w => w.fehler)) throw new Error(werte[0].fehler);
  return { stelle: "Deutscher Wetterdienst, MOSMIX-Punktvorhersage (vermittelt über Bright Sky, nicht-staatliche Schnittstelle)", art: "Vorhersage", url: "https://brightsky.dev", werte };
}

// 8 Ortsdosisleistung (Gamma-Strahlung), Messnetz des Bundesamts für Strahlenschutz, 1-Stunden-Mittel
export const ODL_HINTERGRUND = "natürlicher Hintergrund in Deutschland meist etwa 0,05 bis 0,2 µSv/h (BfS); Regen kann kurzzeitig erhöhen";
async function strahlung() {
  const url = "https://www.imis.bfs.de/ogc/opendata/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=opendata:odlinfo_odl_1h_latest&outputFormat=application/json&bbox=50.45,7.2,51.05,8.3,urn:ogc:def:crs:EPSG::4326";
  const j = await holeJSON(url);
  const werte = (j.features || []).map(f => ({ name: f.properties.name, wert: f.properties.value, einheit: f.properties.unit, zeit: f.properties.end_measure, status: f.properties.site_status_text, geprueft: f.properties.validated, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))
    .filter(w => w.wert != null).sort((a, b) => b.wert - a.wert);
  return { stelle: "Bundesamt für Strahlenschutz, ODL-Messnetz (odlinfo.bfs.de)", art: "Messwert (1-Stunden-Mittel)", url: "https://odlinfo.bfs.de", ausgabe: werte[0]?.zeit || null, werte };
}

// 9 Erdbeben im Umkreis von rund 150 km, letzte 30 Tage (EMSC, inkl. Meldungen der Landeserdbebendienste)
async function erdbeben() {
  const seit = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const url = `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&lat=50.75&lon=7.8&maxradius=1.4&starttime=${seit}&limit=100`;
  const j = await holeJSON(url);
  const werte = (j.features || []).map(f => { const p = f.properties; return { zeit: p.time, mag: p.mag, magtyp: p.magtype, region: p.flynn_region, lat: p.lat, lon: p.lon, tiefe_km: p.depth, quelle: p.auth, entfernung_km: Math.round(entfernung(50.75, 7.8, p.lat, p.lon)) }; })
    .sort((a, b) => b.zeit.localeCompare(a.zeit));
  return { stelle: "EMSC (Europäisch-Mediterranes Seismologisches Zentrum), Meldungen u. a. der Landeserdbebendienste", art: "Ereignismeldung", url: "https://www.seismicportal.eu", ausgabe: werte[0]?.zeit || null, werte };
}
function entfernung(a, b, c, d) { const r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.sqrt(x * x + y * y) * 6371; }

// 7 Letzter automatischer Abruf aus dem GitHub-Workflow (live/aktuell.json neben der Seite)
async function serverAbruf() {
  const j = await holeJSON("live/aktuell.json?" + Date.now());
  if (!j.abruf_utc) throw new Error("Kein zwischengespeicherter Abruf vorhanden (nur mit Stabsserver oder Abrufskript)");
  return { stelle: "Zwischengespeicherter Abruf (Abrufskript), " + (j.hinweis || ""), art: "Messwert und Warnung (zwischengespeichert)", url: "live/aktuell.json", ausgabe: j.abruf_utc, werte: j };
}

export const QUELLEN = [
  { id: "strahlung", titel: "Strahlung (Ortsdosisleistung BfS)", fn: strahlung },
  { id: "erdbeben", titel: "Erdbeben (150 km, 30 Tage)", fn: erdbeben },
  { id: "pegel_rlp", titel: "Pegel Rheinland-Pfalz (aktuell)", fn: pegelRlpWfs },
  { id: "pegel_rlp_vorhersage", titel: "Pegel RLP mit Vorhersage", fn: pegelRlpApi, proxy: true },
  { id: "pegel_nrw", titel: "Pegel NRW (Sieg oberhalb/unterhalb)", fn: pegelNrw, proxy: true },
  { id: "dwd", titel: "DWD Wetterwarnungen", fn: dwdWarnungen },
  { id: "bbk", titel: "BBK Warnungen (alle Warnstellen)", fn: bbkWarnungen, proxy: true },
  { id: "vorhersage", titel: "Regen- und Windvorhersage 72 h", fn: vorhersage },
  { id: "zwischenspeicher", titel: "Letzter automatischer Abruf (Pegel NRW, BBK)", fn: serverAbruf },
];

export function proxyVerfuegbar() { return !!proxyBasis(); }

// Alles abrufen; Ergebnis mit Zeitstempel je Quelle
export async function abrufen(ids = null, fortschritt = () => {}) {
  // ÜBUNG: niemals Livedaten. Die Übung liefert fiktive Werte (uebung.js). Livedaten gibt es nur außerhalb der Betriebsart Übung.
  if (einstellung("betriebsart") === "Übung") { fortschritt("fiktive Werte der Übung"); return (await import("./uebung.js")).fiktiveWerte(); }
  const res = { zeit: new Date().toISOString(), quellen: {} };
  const liste = QUELLEN.filter(q => !ids || ids.includes(q.id)).filter(q => !(q.proxy && !proxyBasis()) || ids);
  await Promise.all(liste.map(async q => {
    const t0 = new Date().toISOString();
    try {
      if (q.proxy && !proxyBasis()) throw new Error("nur über Stabsserver abrufbar");
      const r = await q.fn();
      res.quellen[q.id] = { ...r, titel: q.titel, abruf: t0, ok: true };
    } catch (e) {
      res.quellen[q.id] = { titel: q.titel, abruf: t0, ok: false, fehler: String(e.message || e) };
    }
    fortschritt(q.titel);
  }));
  for (const q of QUELLEN.filter(q => q.proxy && !proxyBasis() && !ids)) res.quellen[q.id] = { titel: q.titel, abruf: res.zeit, ok: false, fehler: "Im Browser nicht direkt abrufbar (Sperre der Quelle für fremde Seiten). Wird über den letzten automatischen Abruf oder den Stabsserver geliefert.", uebersprungen: true };
  res.bewertung = bewerten(res);
  return res;
}

// Einordnung nach Rollenbeschreibung 18.5 (Warnstufen) und 4.3 (Pegel Betzdorf)
export function bewerten(res) {
  const hinweise = [];
  const q = res.quellen;
  const betz = q.pegel_rlp?.werte?.find(w => /betzdorf/i.test(w.name)) || q.pegel_rlp_vorhersage?.werte?.find(w => w.nr === "27200500");
  if (betz?.w_cm != null) {
    const w = betz.w_cm, s = SIEG_BETZDORF;
    let stufe = "unter Meldehöhe";
    if (w >= s.hq50) stufe = "über 50-jährlichem Hochwasser (HQ50)"; else if (w >= s.hq20) stufe = "über HQ20"; else if (w >= s.hq10) stufe = "über HQ10"; else if (w >= s.hq2) stufe = "über HQ2"; else if (w >= s.mh2) stufe = "über Meldehöhe 2"; else if (w >= s.mh1) stufe = "über Meldehöhe 1 (Meldedienst)";
    hinweise.push({ ernst: w >= s.mh1 ? 3 : w >= s.mh1 - 40 ? 2 : 0, text: `Pegel Betzdorf ${w} cm (${stufe}). Abstand zur Meldehöhe 200 cm: ${s.mh1 - w} cm.` });
  }
  const weid = (q.pegel_nrw?.werte || []).find(w => /weidenau/i.test(w.name)) || (q.zwischenspeicher?.werte?.pegel_nrw || []).find?.(w => /weidenau/i.test(w.name));
  if (weid?.w_cm != null) hinweise.push({ ernst: weid.w_cm >= 90 ? 3 : 0, text: `Pegel Weidenau (NRW) ${weid.w_cm} cm, Informationswert 1 = 90 cm${weid.w_cm >= 90 ? ": Anstieg in Kirchen, Betzdorf, Wissen, Hamm ankündigen" : ""}.` });
  for (const w of q.dwd?.werte || []) if (w.typ === "Warnung" && /altenkirchen/i.test(w.gebiet)) {
    const e = w.stufe >= 4 ? 4 : w.stufe;
    hinweise.push({ ernst: e, text: `DWD Stufe ${w.stufe}: ${w.ereignis} (${w.gebiet}), ${new Date(w.beginn).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })} bis ${w.ende ? new Date(w.ende).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "offen"}.${w.stufe >= 4 ? " Vorschlag laut Rolle 18.5: Stab einberufen." : w.stufe >= 3 ? " Vorschlag laut Rolle 18.5: Koordinierungsgruppe in Bereitschaft." : ""}` });
  }
  for (const v of q.vorhersage?.werte || []) {
    if (v.fehler) continue;
    if (v.regen_max_1h_24h >= 15 || v.regen_6h >= 20) hinweise.push({ ernst: v.regen_max_1h_24h >= 25 || v.regen_6h >= 35 ? 3 : 2, text: `${v.ort}: vorhergesagt bis ${v.regen_max_1h_24h} l/m² in 1 h, ${v.regen_6h} l/m² in 6 h (Schwelle Starkregen-Warnstufe 2: 15 l/m² in 1 h oder 20 l/m² in 6 h). Punktvorhersage, keine Warnung.` });
    if (v.boe_max_24h >= 65) hinweise.push({ ernst: v.boe_max_24h >= 105 ? 3 : 2, text: `${v.ort}: Böen bis ${v.boe_max_24h} km/h in 24 h vorhergesagt (ab 65 km/h Sturmböen, ab 105 km/h orkanartig). Punktvorhersage.` });
  }
  for (const w of q.bbk?.werte || []) hinweise.push({ ernst: /extreme|severe/i.test(w.schwere) ? 3 : 2, text: `BBK: ${w.titel} (${w.gebiet}, ${w.quelle})` });
  const odl = q.strahlung?.werte || [];
  if (odl.length) { const m = odl[0]; hinweise.push({ ernst: m.wert > 1 ? 3 : m.wert > 0.3 ? 2 : 0, text: `Strahlung: höchster Wert ${String(m.wert).replace(".", ",")} µSv/h in ${m.name} (${odl.length} Messstellen im Umkreis; ${ODL_HINTERGRUND}).${m.wert > 0.3 ? " Auffällig: Plausibilität beim BfS prüfen, Regenereignis ausschließen." : ""}` }); }
  const eq = (q.erdbeben?.werte || []).filter(e => e.entfernung_km <= 150);
  if (eq.length) { const m = eq.reduce((a, b) => (b.mag > a.mag ? b : a)); hinweise.push({ ernst: m.mag >= 4 && m.entfernung_km <= 100 ? 3 : m.mag >= 3 && m.entfernung_km <= 60 ? 2 : 0, text: `Erdbeben: ${eq.length} Ereignisse in 30 Tagen im Umkreis 150 km, stärkstes M ${String(m.mag).replace(".", ",")} am ${new Date(m.zeit).toLocaleString("de-DE")} (${m.region}, ${m.entfernung_km} km).` }); }
  hinweise.sort((a, b) => b.ernst - a.ernst);
  return hinweise;
}

// Kartendienste (WMS) der Länder und des DWD
export const WMS = [
  { id: "hwgk_hq10", titel: "Hochwassergefahrenkarte HQ10 (Wassertiefen, häufig)", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "HWGK25:HWGK2025_12_HQ010_WT_UEF", gruppe: "Hochwasser RLP" },
  { id: "hwgk_hq100", titel: "Hochwassergefahrenkarte HQ100 (Wassertiefen, mittel)", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "HWGK25:HWGK2025_12_HQ100_WT_UEF", gruppe: "Hochwasser RLP" },
  { id: "hwgk_hqext", titel: "Hochwassergefahrenkarte HQextrem (Wassertiefen, selten)", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "HWGK25:HWGK2025_12_HQEXT_WT_UEF", gruppe: "Hochwasser RLP" },
  { id: "uesg", titel: "Überschwemmungsgebiete (gesetzlich)", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "fuerlvermgeo:UESG_LVERMGEO_VW", gruppe: "Hochwasser RLP" },
  { id: "sfgk_10_1h", titel: "Sturzflutgefahrenkarte: Wassertiefe, außergewöhnlich, 1 h", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "Sturzflut:Visdom_SRI07_1h_WaterDepth", gruppe: "Starkregen RLP" },
  { id: "sfgk_10_1h_x", titel: "Sturzflutgefahrenkarte: Wassertiefe, extrem, 1 h", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "Sturzflut:Visdom_SRI10_1h_WaterDepth", gruppe: "Starkregen RLP" },
  { id: "sfgk_10_4h", titel: "Sturzflutgefahrenkarte: Wassertiefe, extrem, 4 h", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "Sturzflut:Visdom_SRI10_4h_WaterDepth", gruppe: "Starkregen RLP" },
  { id: "sfgk_fliess", titel: "Sturzflutgefahrenkarte: Fließgeschwindigkeit, extrem, 1 h", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "Sturzflut:Visdom_SRI10_1h_FlowVelocity", gruppe: "Starkregen RLP" },
  { id: "pegel_wms", titel: "Pegel aktuell RLP", url: "https://geodienste-wasser.rlp-umwelt.de/geoserver/ows", layers: "Pegel_aktuell:PEGEL_AKTUELL", gruppe: "Hochwasser RLP", live: true },
  { id: "radar", titel: "Niederschlagsradar DWD (aktuell, 5 min)", url: "https://maps.dwd.de/geoserver/dwd/wms", layers: "dwd:Niederschlagsradar", gruppe: "Wetter DWD", live: true, opacity: 0.6 },
  { id: "radolan_rw", titel: "Niederschlag letzte Stunde DWD (RADOLAN RW)", url: "https://maps.dwd.de/geoserver/dwd/wms", layers: "dwd:RADOLAN-RW", gruppe: "Wetter DWD", live: true, opacity: 0.6 },
  { id: "warn_gem", titel: "DWD-Warnungen nach Gemeinden", url: "https://maps.dwd.de/geoserver/dwd/wms", layers: "dwd:Warnungen_Gemeinden", gruppe: "Wetter DWD", live: true, opacity: 0.5 },
  { id: "icon_rr24", titel: "Niederschlag nächste 24 h, Modell ICON-EU (DWD)", url: "https://maps.dwd.de/geoserver/dwd/wms", layers: "dwd:Icon-eu_reg00625_fd_sl_TOTPREC24H", gruppe: "Wetter DWD", live: true, opacity: 0.5 },
  { id: "icon_rr1", titel: "Niederschlag je Stunde, Modell ICON-D2-EPS (DWD)", url: "https://maps.dwd.de/geoserver/dwd/wms", layers: "dwd:Icon-d2-eps_reg002_fd_sl_TOTPREC01H", gruppe: "Wetter DWD", live: true, opacity: 0.5 },
  { id: "blitz", titel: "Blitzdichte DWD", url: "https://maps.dwd.de/geoserver/dwd/wms", layers: "dwd:Blitzdichte", gruppe: "Wetter DWD", live: true, opacity: 0.6 },
];

// Amtliche Wassertiefen an einem Punkt (Hochwasser- und Sturzflutgefahrenkarten RLP), Werte in cm
export const TIEFEN_EBENEN = [
  { k: "hq10_cm", n: "Hochwasser HQ10 (häufig)", l: "HWGK:HQ10_akt_Land_utm32" },
  { k: "hq100_cm", n: "Hochwasser HQ100 (mittel)", l: "HWGK:HQ100_akt_Land_utm32" },
  { k: "hqextrem_cm", n: "Hochwasser HQextrem (selten)", l: "HWGK:HQext_akt_Land_utm32" },
  { k: "sri7_1h_cm", n: "Starkregen SRI 7, 1 h (außergewöhnlich)", l: "Sturzflut:Visdom_SRI07_1h_WaterDepth" },
  { k: "sri10_1h_cm", n: "Starkregen SRI 10, 1 h (extrem)", l: "Sturzflut:Visdom_SRI10_1h_WaterDepth" },
  { k: "sri10_4h_cm", n: "Starkregen SRI 10, 4 h (extrem)", l: "Sturzflut:Visdom_SRI10_4h_WaterDepth" },
];
export async function wassertiefen(lat, lon, abstandM = 12) {
  const ls = TIEFEN_EBENEN.map(e => e.l).join(",");
  const d = 1.5 / 111320, dl = d / Math.cos(lat * Math.PI / 180);
  const dlat = abstandM / 111320, dlon = dlat / Math.cos(lat * Math.PI / 180);
  const punkte = abstandM ? [[lat, lon], [lat + dlat, lon], [lat - dlat, lon], [lat, lon + dlon], [lat, lon - dlon]] : [[lat, lon]];
  const max = TIEFEN_EBENEN.map(() => null);
  await Promise.all(punkte.map(async ([la, lo]) => {
    const u = `https://geodienste-wasser.rlp-umwelt.de/geoserver/ows?service=WMS&version=1.1.1&request=GetFeatureInfo&layers=${ls}&query_layers=${ls}&styles=&srs=EPSG:4326&bbox=${lo - dl},${la - d},${lo + dl},${la + d}&width=3&height=3&x=1&y=1&info_format=application/json&feature_count=10`;
    const j = await (await fetch(u)).json();
    j.features.forEach((f, i) => { const v = f.properties?.GRAY_INDEX ?? f.properties?.Wassertiefe_in_cm; if (v != null && v >= 0 && v < 32767 && (max[i] == null || v > max[i])) max[i] = Math.round(v); });
  }));
  return { zeit: new Date().toISOString(), stelle: "Wasserwirtschaftsverwaltung RLP, Hochwasser- und Sturzflutgefahrenkarten", werte: TIEFEN_EBENEN.map((e, i) => ({ ...e, cm: max[i] })) };
}
export const tiefeText = cm => cm == null ? "trocken / kein Wert" : cm < 100 ? `${cm} cm` : `${(cm / 100).toFixed(1).replace(".", ",")} m`;
