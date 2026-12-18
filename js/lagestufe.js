// Lagestufe: eine Zahl von 0 bis 100 als Farbskala (grün – gelb – rot) mit Pfeil, angelehnt an die
// Darstellung des Energieausweises. Die Stufe wird aus nachvollziehbaren Bausteinen berechnet; die Leitung
// kann sie mit Begründung festsetzen (das hat Vorrang und steht im Logbuch).
import { h, datumZeit, alterMin } from "./util.js";
import { alle, einstellung } from "./store.js";
import { SIEG_BETZDORF } from "./live.js";

export const STUFEN = [
  { bis: 20, name: "Normal", farbe: "#2e7d32" },
  { bis: 40, name: "Erhöht", farbe: "#7cb342" },
  { bis: 60, name: "Angespannt", farbe: "#f9a825" },
  { bis: 80, name: "Ernst", farbe: "#ef6c00" },
  { bis: 101, name: "Kritisch", farbe: "#d50000" },
];
export const stufeVon = w => STUFEN.find(s => w < s.bis) || STUFEN.at(-1);

const BASIS = { Vorsorge: 5, Nachsorge: 20, Übung: 25, Voralarm: 35, Einsatz: 55 };
const SCHWER = { manv: 25, evakuierung: 20, gefahrstoff: 20, hochwasser: 15, hangrutsch: 12, brand: 12, strom: 12, wasser: 12, tk: 10, polizei: 15, starkregen: 10, sturm: 8, hitze: 6, sperrung: 4, bahn: 4 };

// Berechnet die Lagestufe der aktiven Lage. Ergebnis: { wert, stufe, gruende[], manuell }
export async function berechnen(lage) {
  const ba = einstellung("betriebsart", "Vorsorge");
  const gruende = [];
  let wert = BASIS[ba] ?? 5;
  gruende.push({ punkte: wert, text: `Betriebsart ${ba}` });
  if (lage) {
    const [aufg, ausw, daten] = await Promise.all([alle("aufgabe", lage.id), alle("auswertung", lage.id), alle("lagedaten", lage.id)]);
    const offen = aufg.filter(a => !["Abgeschlossen", "Verworfen"].includes(a.status));
    const sofort = offen.filter(a => a.prio === "sofort").length, ueber = offen.filter(a => a.frist && new Date(a.frist) < Date.now()).length;
    const sz1 = offen.filter(a => +a.schutzziel <= 2).length;
    if (sofort) { const p = Math.min(15, sofort * 3); wert += p; gruende.push({ punkte: p, text: `${sofort} offene Sofort-Aufgaben` }); }
    if (ueber) { const p = Math.min(10, ueber * 3); wert += p; gruende.push({ punkte: p, text: `${ueber} überfällige Aufgaben` }); }
    if (sz1) { const p = Math.min(8, sz1 * 2); wert += p; gruende.push({ punkte: p, text: `${sz1} offene Aufgaben für Leben oder hilflose Menschen` }); }
    const a = ausw.sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
    if (a?.erkannt?.szIds?.length && ba !== "Vorsorge") {
      const p = Math.min(30, a.erkannt.szIds.reduce((s, id) => s + (SCHWER[id] || 3), 0));
      wert += p; gruende.push({ punkte: p, text: `Erkannte Lage: ${a.erkannt.szenarien.join(", ")}` });
    }
    const ext = daten.filter(d => d.art === "Externe Lage" && d.daten?.bewertung).sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
    if (ext && alterMin(ext.zeit) < 180) {
      const ernst = Math.max(0, ...ext.daten.bewertung.map(b => b.ernst || 0));
      if (ernst) { const p = ernst * 8; wert += p; gruende.push({ punkte: p, text: `${ext.fiktiv ? "Fiktive Übungswerte" : "Amtliche Daten"} (${datumZeit(ext.zeit)}): ${ext.daten.bewertung.filter(b => b.ernst === ernst)[0]?.text.replace(/^ÜBUNG \(fiktiver Wert\): /, "").slice(0, 120)}` }); }
    }
  }
  wert = Math.max(0, Math.min(100, Math.round(wert)));
  const m = lage?.lagestufeManuell;
  if (m && alterMin(m.zeit) < 12 * 60) return { wert: m.wert, stufe: stufeVon(m.wert), gruende: [{ punkte: null, text: `Festgesetzt durch ${m.von || "Leitung"} am ${datumZeit(m.zeit)}: ${m.begruendung || "ohne Begründung"}` }, ...gruende.map(g => ({ ...g, text: "(berechnet) " + g.text }))], manuell: m, berechnet: wert };
  return { wert, stufe: stufeVon(wert), gruende, manuell: null, berechnet: wert };
}

// Skala zeichnen. wert 0..100; marken = Beschriftungen unter der Skala (gleich verteilt)
export function skalaElement(wert, { titel = "", klein = false, marken = STUFEN.map(s => s.name), onclick = null, text = null } = {}) {
  const w = Math.max(0, Math.min(100, +wert || 0));
  const st = stufeVon(w);
  return h("div", { class: "skala" + (klein ? " klein" : ""), onclick, style: onclick ? "cursor:pointer" : "", title: titel },
    titel && !klein ? h("div", { class: "skala-titel" }, titel) : null,
    h("div", { class: "skala-bahn" },
      h("div", { class: "skala-pfeil", style: `left:${w}%` }, h("span", { style: `background:${st.farbe}` }, text ?? `${st.name} ${Math.round(w)}`)),
      h("div", { class: "skala-verlauf" })),
    h("div", { class: "skala-marken" }, ...marken.map(m => h("span", {}, m))),
    titel && klein ? h("div", { class: "skala-titel klein" }, titel) : null);
}

// Pegel Betzdorf auf die Skala abbilden: 0 = 50 cm, Meldehöhe 200 ≈ 40, HQ10 ≈ 75, HQ50 = 100
export function pegelWert(cm) {
  const s = SIEG_BETZDORF;
  const p = [[50, 0], [s.mh1, 40], [s.mh2, 55], [s.hq10, 75], [s.hq50, 100]];
  if (cm <= p[0][0]) return 0;
  for (let i = 1; i < p.length; i++) if (cm <= p[i][0]) return p[i - 1][1] + (cm - p[i - 1][0]) / (p[i][0] - p[i - 1][0]) * (p[i][1] - p[i - 1][1]);
  return 100;
}
