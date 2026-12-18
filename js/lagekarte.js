// Lagekarte: Bedeutungen (Lagetypen), Zeichenformen und Auswertung der Einträge für Lagebericht, Prognose
// und Kommunikation. Einträge sind Datensätze typ "karteneintrag" der Lage (mit Stabsserver für alle Plätze gleich).
import { DB, KATEGORIEN, alleEintraege, behinderungEinrichtungen } from "./datenbasis.js";
import { distKm, h, sprachKnopf, anhaengen } from "./util.js";
import { imEintrag } from "./karteikarte.js";
import { hole, speichern, einstellung } from "./store.js";
import { log } from "./lagebuch.js";

export const LAGE_TYPEN = {
  gefahr: { label: "Gefahrenbereich", farbe: "#d50000", geo: "flaeche" },
  schaden: { label: "Schadensgebiet", farbe: "#e65100", geo: "flaeche" },
  ausfall: { label: "Ausfallgebiet (Strom, Wasser, TK)", farbe: "#6a1b9a", geo: "flaeche" },
  evakuierung: { label: "Evakuierungs-/Räumungsgebiet", farbe: "#b71c1c", geo: "flaeche" },
  sperrung: { label: "Straßensperrung", farbe: "#c62828", geo: "linie" },
  umleitung: { label: "Umleitung", farbe: "#2e7d32", geo: "linie" },
  ereignis: { label: "Ereignisort", farbe: "#d50000", geo: "punkt" },
  sammel: { label: "Sammelplatz / Sammelstelle", farbe: "#1565c0", geo: "punkt" },
  unterkunft: { label: "Notunterkunft", farbe: "#6a1b9a", geo: "punkt" },
  verpflegung: { label: "Verpflegungsstelle", farbe: "#8d6e63", geo: "punkt" },
  anlauf: { label: "Anlaufstelle", farbe: "#2e7d32", geo: "punkt" },
  bereitstellung: { label: "Bereitstellungsraum", farbe: "#43607d", geo: "punkt" },
  hinweis: { label: "Hinweis / Beobachtung", farbe: "#001b28", geo: "punkt" },
};
export const FORMEN = {
  kommentar: { label: "Kommentar", symbol: "💬", hilfe: "Einmal in die Karte klicken, dann Text eingeben." },
  punkt: { label: "Punkt", symbol: "●", hilfe: "Einmal in die Karte klicken." },
  strecke: { label: "Strecke", symbol: "╱", hilfe: "Punkte setzen, mit Doppelklick oder „Fertig“ abschließen. Länge wird berechnet." },
  flaeche: { label: "Fläche", symbol: "⬠", hilfe: "Eckpunkte setzen, mit Doppelklick oder „Fertig“ abschließen." },
  kasten: { label: "Kasten", symbol: "▭", hilfe: "Zwei gegenüberliegende Ecken anklicken." },
  kreis: { label: "Kreis", symbol: "◯", hilfe: "Mittelpunkt anklicken, dann einen Punkt auf dem Rand." },
  ellipse: { label: "Ellipse", symbol: "⬭", hilfe: "Mittelpunkt, dann Punkt für die Breite (Ost-West), dann für die Höhe (Nord-Süd)." },
};

export const formVon = e => e.form || ({ punkt: "punkt", linie: "strecke", flaeche: "flaeche" }[(LAGE_TYPEN[e.art] || LAGE_TYPEN.ereignis).geo]);
export const istFlaeche = e => ["flaeche", "kasten", "kreis", "ellipse"].includes(formVon(e));

export function streckeKm(p) { let s = 0; for (let i = 1; i < p.length; i++) s += distKm(p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]); return s; }
export function ellipsePunkte(c, rx, ry, n = 72) {
  const k = 111320, cos = Math.cos(c[0] * Math.PI / 180);
  return Array.from({ length: n }, (_, i) => { const t = i / n * 2 * Math.PI; return [c[0] + ry * Math.sin(t) / k, c[1] + rx * Math.cos(t) / (k * cos)]; });
}

// Fläche in km² (Näherung, für Kreis/Ellipse/Kasten/Polygon)
export function flaecheKm2(e) {
  const f = formVon(e), p = e.punkte || [];
  if (f === "kreis") return Math.PI * (e.radius_m / 1000) ** 2;
  if (f === "ellipse") return Math.PI * (e.rx_m / 1000) * (e.ry_m / 1000);
  const poly = f === "kasten" ? [p[0], [p[0][0], p[1][1]], p[1], [p[1][0], p[0][1]]] : p;
  if (poly.length < 3) return 0;
  const lat0 = poly[0][0] * Math.PI / 180; let s = 0;
  for (let i = 0; i < poly.length; i++) { const [y1, x1] = poly[i], [y2, x2] = poly[(i + 1) % poly.length]; s += (x1 * Math.cos(lat0) * 111.32) * (y2 * 110.95) - (x2 * Math.cos(lat0) * 111.32) * (y1 * 110.95); }
  return Math.abs(s / 2);
}

// Welche Einrichtungen liegen in einem Eintrag (bei Linien: bis 150 m)?
export function einrichtungenIn(e) {
  if (!DB.geladen || formVon(e) === "kommentar" || formVon(e) === "punkt") return [];
  return alleEintraege().filter(r => r._lat != null && !["AMT", "NOT", "FOR", "NAB"].includes(r._kat) && imEintrag({ ...e, form: formVon(e) }, r._lat, r._lon));
}

// Einwohner-Schätzung im Gebiet über Wohnplätze (Wohnplatzverzeichnis mit Einwohnern)
export function einwohnerIn(e) {
  const wp = DB.geo?.wohnplaetze?.features || [];
  let s = 0, n = 0;
  for (const f of wp) { const [lon, lat] = f.geometry?.coordinates || []; if (lat && imEintrag({ ...e, form: formVon(e) }, lat, lon)) { s += +(f.properties?.att_ewz_int || f.properties?.einwohner || 0); n++; } }
  return { einwohner: s, wohnplaetze: n };
}

// ---------------------------------------------------------------- Einträge aufheben statt löschen
// Eine Sperrung, ein Gefahrenbereich oder ein Ausfallgebiet endet irgendwann. Aufgehobene Einträge bleiben im
// Lagewissen nachvollziehbar, zählen aber nicht mehr für Wege, Hinweise, Prognose und Lagebericht.
export const AUFHEBBAR = new Set(["sperrung", "gefahr", "evakuierung", "ausfall", "schaden", "umleitung"]);
export const gilt = e => !!e && !e._geloescht && !e.aufgehoben;
export async function eintragAufheben(e, { grund = "", von = einstellung("nutzer", ""), aufgabeId = null } = {}) {
  if (typeof e === "string") e = await hole(e);
  if (!gilt(e)) return null;
  e.aufgehoben = { zeit: new Date().toISOString(), von, grund: String(grund || "").trim(), aufgabeId };
  await speichern(e);
  await log(`Lagekarte: ${LAGE_TYPEN[e.art]?.label || "Eintrag"} „${e.name || ""}“ AUFGEHOBEN${von ? " durch " + von : ""}${e.aufgehoben.grund ? ": " + e.aufgehoben.grund : ""}`, { art: "Lagekarte", bezug: e.id });
  return e;
}
export async function eintragWiederGueltig(e, { von = einstellung("nutzer", "") } = {}) {
  if (typeof e === "string") e = await hole(e);
  if (!e || e._geloescht || !e.aufgehoben) return null;
  delete e.aufgehoben;
  await speichern(e);
  await log(`Lagekarte: ${LAGE_TYPEN[e.art]?.label || "Eintrag"} „${e.name || ""}“ gilt wieder${von ? " (" + von + ")" : ""}`, { art: "Lagekarte", bezug: e.id });
  return e;
}

// Zusammenfassung aller Einträge einer Lage für Bericht, Prognose und Kommunikation
// mitAufgehobenen: auch aufgehobene Einträge liefern (Karte, Lagewissen). Standard: nur, was noch gilt.
export function auswerten(eintraege, { mitAufgehobenen = false } = {}) {
  const aktiv = eintraege.filter(e => !e._geloescht && (mitAufgehobenen || !e.aufgehoben));
  const vuln = new Set(behinderungEinrichtungen().map(r => r.kennung));
  return aktiv.sort((a, b) => (a.zeit || a.erstellt).localeCompare(b.zeit || b.erstellt)).map(e => {
    const t = LAGE_TYPEN[e.art] || LAGE_TYPEN.hinweis, f = formVon(e);
    const rows = einrichtungenIn(e);
    const jeKat = {}; rows.forEach(r => (jeKat[r._kat] ||= []).push(r));
    const hilflos = rows.filter(r => ["KRH", "PFL", "KIT", "SCH", "EGH"].includes(r._kat) || vuln.has(r.kennung));
    return {
      e, typ: t.label, form: FORMEN[f]?.label || f, farbe: e.farbe || t.farbe,
      masse: f === "strecke" ? `${streckeKm(e.punkte).toFixed(1).replace(".", ",")} km` : istFlaeche(e) ? `${flaecheKm2(e).toFixed(2).replace(".", ",")} km²` : "",
      einrichtungen: rows, jeKat, hilflos, ew: istFlaeche(e) ? einwohnerIn(e) : null,
      text: e.text || e.name || "", notiz: e.notiz || "",
    };
  });
}

export function auswertungText(a) {
  const k = Object.entries(a.jeKat).map(([kk, r]) => `${KATEGORIEN[kk]?.label || kk} ${r.length}`).join(", ");
  return `${a.typ} (${a.form}${a.masse ? ", " + a.masse : ""})${a.text ? ": " + a.text : ""}${a.notiz ? ` – Notiz${a.e.verlaesslichkeit ? " (" + a.e.verlaesslichkeit + ")" : ""}: ${a.notiz.replace(/\s+/g, " ")}` : ""}${a.ew?.wohnplaetze ? `; darin ${a.ew.wohnplaetze} Wohnplätze mit rund ${a.ew.einwohner} Einwohnern (Wohnplatzverzeichnis)` : ""}${k ? "; Einrichtungen: " + k : ""}${a.hilflos.length ? "; besonders schutzbedürftig: " + a.hilflos.slice(0, 8).map(r => r.name).join(", ") : ""}`;
}

// Notizfenster beim Zeichnen und beim Bearbeiten: Bezeichnung, ausführliche Notiz, Verlässlichkeit und
// Verwendung (Lagebericht, Entscheidungsgrundlage). Gibt null zurück, wenn abgebrochen.
export const VERLAESSLICHKEIT = ["bestätigt", "unbestätigt", "Annahme"];
export function notizDialog({ titel, name = "", notiz = "", fuerBericht = true, entscheidung = false, verlaesslichkeit = "unbestätigt", hilfe = "" }) {
  return new Promise(res => {
    const fName = h("input", { value: name, placeholder: "Kurze Bezeichnung, z. B. „Vollsperrung B 62 km 3,2“" });
    const fNotiz = h("textarea", { class: "notizfeld", placeholder: "Was ist hier los? Lage vor Ort, Beobachtungen, Gefahren, betroffene Menschen, getroffene Maßnahmen, offene Fragen. Diese Notiz geht in Lagebild, Prognose und Lagebericht ein." }, notiz);
    const fVer = h("select", {}, ...VERLAESSLICHKEIT.map(v => h("option", { selected: v === verlaesslichkeit }, v)));
    const fBer = h("input", { type: "checkbox", checked: fuerBericht, style: "width:auto" });
    const fEnt = h("input", { type: "checkbox", checked: entscheidung, style: "width:auto" });
    const d = h("dialog", { class: "dlg dlg-breit" });
    let wert = null;
    const ok = () => { wert = { name: fName.value.trim(), notiz: fNotiz.value.trim(), verlaesslichkeit: fVer.value, fuerBericht: fBer.checked, entscheidung: fEnt.checked }; d.close(); };
    anhaengen(d, h("h3", {}, titel), hilfe ? h("div", { class: "muted" }, hilfe) : null,
      h("label", {}, "Bezeichnung"), fName,
      h("div", { class: "zeile", style: "justify-content:space-between;margin-top:8px" }, h("label", { style: "margin:0" }, "Notiz zur Lage an dieser Stelle"), sprachKnopf(fNotiz)),
      fNotiz,
      h("div", { class: "raster r2", style: "margin-top:6px" },
        h("div", {}, h("label", {}, "Verlässlichkeit"), fVer),
        h("div", {}, h("label", { class: "check" }, fBer, " Für den Lagebericht verwenden"), h("label", { class: "check" }, fEnt, " Entscheidungsgrundlage: Leitung muss entscheiden"))),
      h("div", { class: "dlg-buttons" }, h("button", { onclick: () => d.close() }, "Abbrechen"), h("button", { class: "primaer", onclick: ok }, "Speichern")));
    d.addEventListener("close", () => { d.remove(); res(wert); });
    document.body.append(d); d.showModal(); (name ? fNotiz : fName).focus();
  });
}
