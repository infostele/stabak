// Erreichbarkeit im Straßennetz (ATKIS Basis-DLM, vorberechnet mit werkzeuge/szenarien_vorberechnen.py)
// Was-wäre-wenn: Kanten sperren (Hochwasserfläche, Straßenabschnitt, eingezeichnete Sperrung) und vorher/nachher vergleichen.
import { DB } from "./datenbasis.js";
import { distKm, distPunktStrecke } from "./util.js";

let G = null; // { n, adj: [[nachbar, kante]...], kosten: Float32Array, quelle }

export function netzVerfuegbar() { return !!DB.szenario?.kanten?.length; }

function graph() {
  if (G && G.quelle === DB.szenario) return G;
  const S = DB.szenario, v = S.geschwindigkeit_kmh || {};
  const n = S.knoten.length, adj = Array.from({ length: n }, () => []);
  const kosten = new Float32Array(S.kanten.length);
  S.kanten.forEach((e, i) => {
    const kmh = v[String(e.w)] || v.sonst || 20;
    kosten[i] = e.l / (kmh / 3.6);
    adj[e.a].push(e.b, i); adj[e.b].push(e.a, i);
  });
  G = { n, adj, kosten, quelle: S };
  return G;
}

// Kleiner Binärheap für Dijkstra
class Heap {
  constructor() { this.k = []; this.p = []; }
  push(knoten, prio) { const k = this.k, p = this.p; let i = k.length; k.push(knoten); p.push(prio); while (i > 0) { const j = (i - 1) >> 1; if (p[j] <= p[i]) break; [k[i], k[j]] = [k[j], k[i]]; [p[i], p[j]] = [p[j], p[i]]; i = j; } }
  pop() { const k = this.k, p = this.p, top = k[0], tp = p[0], lk = k.pop(), lp = p.pop(); if (k.length) { k[0] = lk; p[0] = lp; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < k.length && p[l] < p[m]) m = l; if (r < k.length && p[r] < p[m]) m = r; if (m === i) break; [k[i], k[m]] = [k[m], k[i]]; [p[i], p[m]] = [p[m], p[i]]; i = m; } } return [top, tp]; }
  get leer() { return !this.k.length; }
}

// Fahrzeit in Sekunden von allen Quellknoten; gesperrt = Set von Kantenindizes
function dijkstra(quellen, gesperrt) {
  const g = graph(), t = new Float64Array(g.n).fill(Infinity), h = new Heap();
  for (const q of quellen) if (q != null && t[q] > 0) { t[q] = 0; h.push(q, 0); }
  while (!h.leer) {
    const [u, d] = h.pop(); if (d > t[u]) continue;
    const a = g.adj[u];
    for (let i = 0; i < a.length; i += 2) {
      const e = a[i + 1]; if (gesperrt.has(e)) continue;
      const nd = d + g.kosten[e], v = a[i];
      if (nd < t[v]) { t[v] = nd; h.push(v, nd); }
    }
  }
  return t;
}

export function naechsterKnoten(lat, lon, maxKm = 2) {
  const K = DB.szenario.knoten; let best = null, bd = Infinity;
  for (let i = 0; i < K.length; i++) { const [x, y] = K[i]; if (Math.abs(y - lat) > 0.03 || Math.abs(x - lon) > 0.045) continue; const d = distKm(lat, lon, y, x); if (d < bd) { bd = d; best = i; } }
  return bd <= maxKm ? best : null;
}

export const HQ_BIT = { hq10: 1, hq100: 2, hqextrem: 4 };
export const HQ_NAME = { hq10: "HQ10 (häufiges Hochwasser)", hq100: "HQ100 (mittleres Hochwasser)", hqextrem: "HQextrem (seltenes Hochwasser)" };

// Sperrungen zusammenstellen
// opts: { hq: "hq100", abschnitte: [{bez, punkte:[[lat,lon]]}], linien: [[[lat,lon],...]], punkte: [[lat,lon]], innen: [(lat, lon) => liegt in gesperrter Fläche], pufferM }
export function sperrKanten({ hq = null, abschnitte = [], linien = [], punkte = [], innen = [], pufferM = 60 } = {}) {
  const S = DB.szenario, K = S.knoten, out = new Set();
  const bit = hq ? HQ_BIT[hq] : 0;
  const bboxe = abschnitte.map(a => { const ys = a.punkte.map(p => p[0]), xs = a.punkte.map(p => p[1]); return { bez: a.bez.replace(/\s/g, ""), y0: Math.min(...ys) - 0.002, y1: Math.max(...ys) + 0.002, x0: Math.min(...xs) - 0.003, x1: Math.max(...xs) + 0.003 }; });
  const pkm = pufferM / 1000;
  S.kanten.forEach((e, i) => {
    if (bit && (e.hq & bit)) { out.add(i); return; }
    const [ax, ay] = K[e.a], [bx, by] = K[e.b];
    for (const b of bboxe) if (e.n.replace(/\s/g, "") === b.bez && ay >= b.y0 && ay <= b.y1 && ax >= b.x0 && ax <= b.x1 && by >= b.y0 && by <= b.y1 && bx >= b.x0 && bx <= b.x1) { out.add(i); return; }
    if (linien.length || punkte.length || innen.length) {
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const pts = [[ay, ax], [by, bx], [my, mx]];
      for (const f of innen) if (f(my, mx) || (f(ay, ax) && f(by, bx))) { out.add(i); return; }
      for (const l of linien) for (let j = 0; j + 1 < l.length; j++) for (const p of pts) if (distPunktStrecke(p[0], p[1], l[j], l[j + 1]) < pkm) { out.add(i); return; }
      for (const q of punkte) for (const p of pts) if (distKm(p[0], p[1], q[0], q[1]) < Math.max(pkm, 0.08)) { out.add(i); return; }
    }
  });
  return out;
}

function standortKnoten(kat) {
  return (DB.kat[kat] || []).filter(r => r._lat != null).map(r => ({ r, k: naechsterKnoten(r._lat, r._lon, 1.5) })).filter(x => x.k != null);
}

// Bester Wert über die Zugangsknoten eines Wohnplatzes (Knoten im Umkreis 400 m)
function best(t, w) { let m = t[w.knoten]; for (const k of w.zugang || []) if (t[k] < m) m = t[k]; return m; }

// Vergleich vorher/nachher
export function erreichbarkeit(gesperrt) {
  const S = DB.szenario, leer = new Set();
  const aus0 = dijkstra(S.ausgaenge, leer), aus1 = dijkstra(S.ausgaenge, gesperrt);
  const fw = standortKnoten("FW"), krh = standortKnoten("KRH").filter(x => !/reha|psychiat/i.test(x.r.name + " " + x.r.unterkategorie));
  const fw0 = dijkstra(fw.map(x => x.k), leer), fw1 = dijkstra(fw.map(x => x.k), gesperrt);
  const kh0 = dijkstra(krh.map(x => x.k), leer), kh1 = dijkstra(krh.map(x => x.k), gesperrt);
  const wp = S.wohnplaetze.filter(w => w.knoten != null);
  const abgeschnitten = wp.filter(w => isFinite(best(aus0, w)) && !isFinite(best(aus1, w)));
  const min = s => isFinite(s) ? Math.round(s / 60) : null;
  const zeile = (w, a, b) => ({ ...w, vorher: min(best(a, w)), nachher: min(best(b, w)) });
  const fwLaenger = wp.map(w => zeile(w, fw0, fw1)).filter(x => x.vorher != null && (x.nachher == null || x.nachher - x.vorher >= 3)).sort((a, b) => ((b.nachher ?? 999) - b.vorher) - ((a.nachher ?? 999) - a.vorher));
  const khLaenger = wp.map(w => zeile(w, kh0, kh1)).filter(x => x.vorher != null && (x.nachher == null || x.nachher - x.vorher >= 5)).sort((a, b) => ((b.nachher ?? 999) - b.vorher) - ((a.nachher ?? 999) - a.vorher));
  const strassen = {};
  for (const i of gesperrt) { const e = S.kanten[i]; if (/^[ABLK]\d/.test(e.n)) strassen[e.n] = (strassen[e.n] || 0) + e.l; }
  const strassenListe = Object.entries(strassen).sort((a, b) => b[1] - a[1]).map(([n, l]) => ({ name: n, km: Math.round(l / 100) / 10 }));
  const gemeindestrKm = Math.round([...gesperrt].reduce((s, i) => s + (/^[ABLK]\d/.test(S.kanten[i].n) ? 0 : S.kanten[i].l), 0) / 100) / 10;
  return {
    gesperrteKanten: gesperrt.size, strassen: strassenListe, gemeindestrKm,
    abgeschnitten, abgeschnittenEw: abgeschnitten.reduce((s, w) => s + (w.ew || 0), 0),
    fwLaenger, khLaenger, fwStandorte: fw.length, fwGesamt: (DB.kat.FW || []).length, khStandorte: krh.length,
    fwMax: wp.map(w => ({ ...w, min: min(best(fw1, w)) })).filter(x => x.min != null).sort((a, b) => b.min - a.min).slice(0, 10),
    hinweis: S.hinweis,
  };
}

// Geometrie gesperrter Kanten für die Karte (Leaflet-Reihenfolge lat, lon)
export function kantenGeometrie(gesperrt, max = 4000) {
  const S = DB.szenario, out = [];
  for (const i of gesperrt) { const e = S.kanten[i]; out.push(e.g ? e.g.map(([x, y]) => [y, x]) : [[S.knoten[e.a][1], S.knoten[e.a][0]], [S.knoten[e.b][1], S.knoten[e.b][0]]]); if (out.length >= max) break; }
  return out;
}

// Grund-Kennzahl je Wohnplatz ohne Sperrung (für Resilienz-Kennzahlen)
let grundCache = null;
export function grundErreichbarkeit() {
  if (grundCache && grundCache.quelle === DB.szenario) return grundCache;
  const leer = new Set();
  const fw = standortKnoten("FW"), krh = standortKnoten("KRH").filter(x => !/reha|psychiat/i.test(x.r.name + " " + x.r.unterkategorie));
  const fw0 = dijkstra(fw.map(x => x.k), leer), kh0 = dijkstra(krh.map(x => x.k), leer);
  const hq100 = erreichbarkeit(sperrKanten({ hq: "hq100" }));
  const abg = new Set(hq100.abgeschnitten.map(w => w.name + w.ags));
  const jeGem = {};
  for (const w of DB.szenario.wohnplaetze) {
    if (w.knoten == null || !w.ags) continue;
    const z = (jeGem[w.ags] ||= { fwMax: 0, khMax: 0, abgeschnittenHq100: 0, abgeschnittenEwHq100: 0, wohnplaetze: 0 });
    z.wohnplaetze++;
    const f = best(fw0, w), k = best(kh0, w);
    if (isFinite(f)) z.fwMax = Math.max(z.fwMax, Math.round(f / 60));
    if (isFinite(k)) z.khMax = Math.max(z.khMax, Math.round(k / 60));
    if (abg.has(w.name + w.ags)) { z.abgeschnittenHq100++; z.abgeschnittenEwHq100 += w.ew || 0; }
  }
  grundCache = { quelle: DB.szenario, jeGem };
  return grundCache;
}

// ---------------------------------------------------------------- Wege zwischen zwei Orten (Auswirkungen auf Aufgaben)
// Fahrzeiten in Sekunden von Quellknoten zu allen Knoten (Infinity = nicht erreichbar)
export function zeitenVon(quellen, gesperrt = new Set()) { return dijkstra(quellen, gesperrt); }
export function ausgangsKnoten() { return DB.szenario?.ausgaenge || []; }

// Kürzester Weg zwischen zwei Punkten { lat, lon }. Ergebnis: null (kein Straßenanschluss in 1,5 km) oder
// { sek, min, km, weg: [[lat, lon], ...] }; sek = Infinity, wenn bei diesen Sperrungen kein Weg besteht.
export function route(von, nach, gesperrt = new Set()) {
  if (!netzVerfuegbar() || von?.lat == null || nach?.lat == null) return null;
  const a = naechsterKnoten(+von.lat, +von.lon, 1.5), b = naechsterKnoten(+nach.lat, +nach.lon, 1.5);
  if (a == null || b == null) return null;
  const g = graph(), S = DB.szenario, t = new Float64Array(g.n).fill(Infinity), vorK = new Int32Array(g.n).fill(-1), vorE = new Int32Array(g.n).fill(-1), hp = new Heap();
  t[a] = 0; hp.push(a, 0);
  while (!hp.leer) {
    const [u, d] = hp.pop(); if (d > t[u]) continue; if (u === b) break;
    const ad = g.adj[u];
    for (let i = 0; i < ad.length; i += 2) {
      const e = ad[i + 1]; if (gesperrt.has(e)) continue;
      const nd = d + g.kosten[e], v = ad[i];
      if (nd < t[v]) { t[v] = nd; vorK[v] = u; vorE[v] = e; hp.push(v, nd); }
    }
  }
  if (!isFinite(t[b])) return { sek: Infinity, min: null, km: null, weg: [] };
  const weg = []; let m = 0, k = b;
  while (k !== a && k >= 0) { const e = S.kanten[vorE[k]]; m += e.l; const geo = e.g ? e.g.map(([x, y]) => [y, x]) : [[S.knoten[e.a][1], S.knoten[e.a][0]], [S.knoten[e.b][1], S.knoten[e.b][0]]]; if (e.b !== k) geo.reverse(); weg.unshift(...geo); k = vorK[k]; }
  return { sek: t[b], min: Math.max(1, Math.round(t[b] / 60)), km: Math.round(m / 100) / 10, weg };
}
