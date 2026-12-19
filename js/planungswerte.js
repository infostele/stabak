// Planungswerte für den Versorgungsbedarf. Gesetzt ist nur die Trinkwassernotversorgung (15 Liter je Person und Tag).
// Alle übrigen Werte sind Planungsannahmen, die der Katastrophenschutz des Kreises bestätigen oder ersetzen muss.
// Jede Rechnung zeigt ihren Rechenweg und kennzeichnet unbestätigte Werte. Die Werte gelten
// je Arbeitsplatz (wie die Kostensätze); auf jedem Platz einmal einstellen oder die Sicherung der Einstellungen übertragen.
import { h, toast, datumZeit } from "./util.js";
import { einstellung, setzeEinstellung } from "./store.js";

export const STANDARD = [
  { id: "trinkwasserNot", name: "Trinkwassernotversorgung", wert: 15, einheit: "Liter je Person und Tag", status: "gesetzt", quelle: "§ 2 Erste Wassersicherstellungsverordnung (laut Rollenbeschreibung, Abschnitt Planungswerte)" },
  { id: "getraenk", name: "Getränke bei Ausgabe an Betroffene", wert: 2, einheit: "Liter je Person und Tag", status: "Annahme", quelle: "Planungsannahme; der Ratgeber des BBK zur Notfallvorsorge nennt 2 Liter Flüssigkeit je Person und Tag (hier ungeprüft übernommen)" },
  { id: "mahlzeiten", name: "Mahlzeiten", wert: 3, einheit: "je Person und Tag", status: "Annahme", quelle: "Planungsannahme: Frühstück, Mittagessen, Abendessen" },
  { id: "anteilUnterkunft", name: "Anteil der Betroffenen, die eine öffentliche Notunterkunft brauchen", wert: 20, einheit: "Prozent", status: "Annahme", quelle: "Planungsannahme; die Übrigen kommen bei Verwandten oder Bekannten unter. Vom Katastrophenschutz des Kreises festzulegen" },
  { id: "anteilBetreuungAusfall", name: "Anteil der Einwohner, die bei flächigem Stromausfall eine Betreuungsstelle brauchen", wert: 1, einheit: "Prozent", status: "Annahme", quelle: "Planungsannahme für Wärme, Strom für medizinische Geräte und Auskunft. Vom Katastrophenschutz des Kreises festzulegen" },
  { id: "flaecheJePerson", name: "Fläche je untergebrachter Person", wert: 4.5, einheit: "m² je Person", status: "Annahme", quelle: "Planungsannahme, wie sie die Datenbasis für die rechnerische Kapazität der Unterkünfte verwendet" },
  { id: "personenJeToilette", name: "Personen je Toilette in der Unterkunft", wert: 20, einheit: "Personen", status: "Annahme", quelle: "Planungsannahme in Anlehnung an den Sphere-Mindeststandard (ungeprüft übernommen)" },
  { id: "plaetzeJeBus", name: "Sitzplätze je Bus", wert: 50, einheit: "Personen", status: "Annahme", quelle: "Planungsannahme für einen Reisebus; mit dem Busunternehmen klären" },
  { id: "anteilOhneFahrzeug", name: "Anteil der Betroffenen ohne eigene Fahrmöglichkeit", wert: 20, einheit: "Prozent", status: "Annahme", quelle: "Planungsannahme für den Transportbedarf bei Räumung" },
  { id: "schichtStunden", name: "Länge einer Stabsschicht", wert: 8, einheit: "Stunden", status: "Annahme", quelle: "Planungsannahme für Ablösung und Einsatzplanung; nach Dienstanweisung des Kreises anpassen" },
  { id: "ruhezeitStunden", name: "Ruhezeit zwischen zwei Schichten", wert: 11, einheit: "Stunden", status: "Annahme", quelle: "Planungsannahme für die Einsatzplanung; nach Dienstanweisung und Arbeitszeitrecht des Kreises anpassen" },
];

export function werte() {
  const eigene = einstellung("planungswerte", null) || {};
  return STANDARD.map(s => ({ ...s, ...(eigene[s.id] || {}) }));
}
export const wert = id => werte().find(w => w.id === id);
export const zahl = id => +wert(id)?.wert || 0;
export const bestaetigt = id => ["gesetzt", "bestätigt"].includes(wert(id)?.status);
// Kennzeichnung für Rechenwege: "20 % (Annahme, nicht bestätigt)"
export function mitStatus(id, text) { const w = wert(id); return `${text ?? String(w.wert).replace(".", ",") + " " + w.einheit}${bestaetigt(id) ? "" : " (Annahme, nicht bestätigt)"}`; }
export const unbestaetigte = () => werte().filter(w => !["gesetzt", "bestätigt"].includes(w.status));

function speichern(id, felder) {
  const eigene = { ...(einstellung("planungswerte", null) || {}) };
  eigene[id] = { ...(eigene[id] || {}), ...felder };
  setzeEinstellung("planungswerte", eigene);
}

// Tabelle zum Ansehen und Ändern (Einsatzpläne, Einstellungen)
export function tabelle({ nachAenderung = () => {} } = {}) {
  const nutzer = einstellung("nutzer", "");
  const zeilen = werte().map(w => {
    const gesetzt = w.status === "gesetzt";
    const feld = h("input", { type: "number", step: "any", min: 0, value: w.wert, disabled: gesetzt || null, style: "width:110px", onchange: e => { const v = parseFloat(e.target.value); if (isNaN(v) || v < 0) { e.target.value = w.wert; return; } speichern(w.id, { wert: v, status: "Annahme", geaendert: new Date().toISOString(), von: nutzer }); toast("Planungswert geändert. Er gilt bis zur Bestätigung als Annahme.", "info"); nachAenderung(); } });
    const knopf = gesetzt ? h("span", { class: "badge st-Abgeschlossen" }, "gesetzlich gesetzt")
      : w.status === "bestätigt" ? h("span", {}, h("span", { class: "badge st-Abgeschlossen" }, "bestätigt"), h("div", { class: "muted" }, `${w.von || ""} ${w.geaendert ? datumZeit(w.geaendert) : ""}`), h("button", { class: "klein", onclick: () => { speichern(w.id, { status: "Annahme" }); nachAenderung(); } }, "zurücknehmen"))
      : h("span", {}, h("span", { class: "badge st-InKlaerung" }, "Annahme"), " ", h("button", { class: "klein", title: "Nur die zuständige Fachfunktion (Katastrophenschutz des Kreises) sollte bestätigen.", onclick: () => { speichern(w.id, { wert: +feld.value, status: "bestätigt", geaendert: new Date().toISOString(), von: nutzer }); toast("Planungswert als bestätigt vermerkt.", "ok"); nachAenderung(); } }, "als bestätigt vermerken"));
    return h("tr", {}, h("td", {}, h("b", {}, w.name), h("div", { class: "muted" }, w.quelle)), h("td", { style: "white-space:nowrap" }, feld, " ", h("span", { class: "muted" }, w.einheit)), h("td", {}, knopf));
  });
  return h("div", {}, h("div", { class: "hinweis" }, "Gesetzlich gesetzt ist nur die Trinkwassernotversorgung. Alle anderen Werte sind Annahmen, damit das Programm rechnen kann. Bitte vom Katastrophenschutz des Kreises bestätigen oder ersetzen lassen. Jede Rechnung nennt ihren Rechenweg."),
    h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ...["Planungswert", "Wert", "Stand"].map(x => h("th", {}, x)))), h("tbody", {}, ...zeilen))),
    h("div", { class: "zeile", style: "margin-top:6px" }, h("button", { class: "klein", onclick: () => { setzeEinstellung("planungswerte", null); toast("Planungswerte zurückgesetzt.", "info"); nachAenderung(); } }, "Auf Ausgangswerte zurücksetzen")));
}

export function dokBloecke() {
  return [{ tabelle: { kopf: ["Planungswert", "Wert", "Stand", "Quelle"], anteile: [30, 16, 12, 42], zeilen: werte().map(w => [w.name, `${String(w.wert).replace(".", ",")} ${w.einheit}`, w.status, w.quelle]) } }];
}
