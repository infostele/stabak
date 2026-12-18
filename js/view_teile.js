// Gemeinsame Darstellungsbausteine (Lage-Auswertung und Was-wäre-wenn)
import { h } from "./util.js";
import { SCHUTZZIELE } from "./analyse.js";

export function kaskadenBlock(kask) {
  if (!kask?.length) return null;
  return h("div", {},
    h("h3", {}, "Kaskadeneffekte (mögliche Folgeausfälle)"),
    h("p", { class: "muted" }, "Regelbasiert. Zeitstufen sind Prüfzeitpunkte, keine Aussage über tatsächliche Reserven: Notstrom- und Vorratsdauer beim Betreiber erfragen."),
    h("table", { class: "tbl" }, h("tr", {}, ...["Wann prüfen", "Bereich", "Mögliche Folge", "Bezug zur Datenbasis", "SZ"].map(x => h("th", {}, x))),
      ...kask.map(k => h("tr", {}, h("td", { style: "white-space:nowrap" }, k.phase), h("td", {}, k.bereich), h("td", {}, k.folge), h("td", { class: "muted" }, k.daten), h("td", {}, h("span", { class: "badge b-sz" + k.schutzziel, title: SCHUTZZIELE[k.schutzziel] }, k.schutzziel))))));
}

const minTxt = m => m == null ? "nicht erreichbar" : m + " min";

export function erreichbarkeitBlock(e, { titel = "Erreichbarkeit im Straßennetz (Was-wäre-wenn)" } = {}) {
  if (!e) return null;
  return h("div", {},
    h("h3", {}, titel),
    e.annahme ? h("div", { class: "hinweis" }, e.annahme) : null,
    h("div", { class: "kacheln" },
      kachel(e.abgeschnitten.length, "Wohnplätze abgeschnitten", e.abgeschnitten.length ? "rot" : ""),
      kachel(e.abgeschnittenEw.toLocaleString("de-DE"), "Einwohner darin (Wohnplatzverzeichnis)", e.abgeschnittenEw ? "rot" : ""),
      kachel(e.fwLaenger.length, "Wohnplätze mit längerer Feuerwehr-Anfahrt (≥ 3 min)", e.fwLaenger.length ? "gelb" : ""),
      kachel(e.khLaenger.length, "Wohnplätze mit längerem Weg zur Klinik (≥ 5 min)", e.khLaenger.length ? "gelb" : "")),
    e.strassen?.length ? h("p", {}, h("b", {}, "Gesperrte überörtliche Straßen: "), e.strassen.slice(0, 30).map(s => `${s.name} (${s.km} km)`).join(", "), e.gemeindestrKm ? ` · dazu ${e.gemeindestrKm} km Gemeinde- und sonstige Straßen` : "") : null,
    e.abgeschnitten.length ? h("details", { open: true }, h("summary", {}, "Abgeschnittene Wohnplätze"),
      h("table", { class: "tbl" }, h("tr", {}, ...["Wohnplatz", "Verbandsgemeinde", "Einwohner"].map(x => h("th", {}, x))),
        ...e.abgeschnitten.sort((a, b) => b.ew - a.ew).map(w => h("tr", {}, h("td", {}, w.name), h("td", {}, w.vg), h("td", {}, w.ew))))) : null,
    e.fwLaenger.length ? h("details", {}, h("summary", {}, `Feuerwehr-Anfahrt vorher/nachher (${e.fwLaenger.length})`),
      h("table", { class: "tbl" }, h("tr", {}, ...["Wohnplatz", "VG", "Einwohner", "vorher", "nachher"].map(x => h("th", {}, x))),
        ...e.fwLaenger.slice(0, 60).map(w => h("tr", {}, h("td", {}, w.name), h("td", {}, w.vg), h("td", {}, w.ew), h("td", {}, minTxt(w.vorher)), h("td", {}, minTxt(w.nachher)))))) : null,
    e.khLaenger.length ? h("details", {}, h("summary", {}, `Weg zur nächsten Akutklinik vorher/nachher (${e.khLaenger.length})`),
      h("table", { class: "tbl" }, h("tr", {}, ...["Wohnplatz", "VG", "Einwohner", "vorher", "nachher"].map(x => h("th", {}, x))),
        ...e.khLaenger.slice(0, 60).map(w => h("tr", {}, h("td", {}, w.name), h("td", {}, w.vg), h("td", {}, w.ew), h("td", {}, minTxt(w.vorher)), h("td", {}, minTxt(w.nachher)))))) : null,
    h("p", { class: "muted" }, `Grundlage: ${e.fwStandorte} von ${e.fwGesamt} Feuerwehrstandorten mit Koordinaten, ${e.khStandorte} Kliniken. ${e.hinweis || ""}`));
}

export function kachel(wert, name, cls = "") { return h("div", { class: "kachel " + cls }, h("div", { class: "wert" }, wert), h("div", { class: "name" }, name)); }
