// Hilfe: So funktioniert das Programm. Kurzer Leitfaden und Nachschlagen aller Funktionen (aus hilfe.js).
import { h, anhaengen, norm, debounce } from "./util.js";
import { FUNKTIONEN_HILFE } from "./hilfe.js";
import { VORLAGEN } from "./vorlagen.js";

const LEITFADEN = [
  ["1", "Anmelden", "Oben rechts Name und Stabseinheit festlegen. Davon hängt ab, welche Aufgaben Sie anlegen und bearbeiten können. Sehen können Sie alle."],
  ["2", "Lage wählen oder Übung starten", "Oben in der Leiste die Lage wählen. Für eine Übung im Menü „Übungen“ ein Szenario starten. In der Übung arbeitet das Programm nur mit fiktiven Werten."],
  ["3", "Aufgaben abarbeiten", "„Mein Arbeitsplatz“ zeigt, was zu tun ist. Der grüne Knopf vermerkt den nächsten Schritt als erledigt. Jede Aufgabe hat einen Ablauf, eine Chronik und eine Kostenschätzung."],
  ["4", "Hinweise beachten", "Das Programm prüft laufend, ob Sperrungen, Gefahren, Fristen oder andere Einheiten Ihre Aufgaben berühren, und meldet es an der Glocke."],
  ["5", "Abschließen", "Fertige Aufgaben mit „Aufgabe abschließen“ beenden. Es wird nachgefragt und ein Ergebnis verlangt. Das Ergebnis geht in das Lagewissen und in den Lagebericht."],
  ["6", "Fragen", "Der Assistent oben rechts kennt die Bedienung, die Lage, Ihre Aufgaben und die Datenbasis."],
];

export function render(box) {
  const liste = h("div", { class: "hilfe-raster" });
  const zeichne = (t = "") => {
    const n = norm(t);
    liste.innerHTML = "";
    const treffer = FUNKTIONEN_HILFE.filter(f => !n || norm(`${f.titel} ${f.stich} ${f.text} ${f.schritte.join(" ")}`).includes(n));
    if (!treffer.length) liste.append(h("div", { class: "leer" }, "Kein Eintrag. Fragen Sie den Assistenten oben rechts."));
    for (const f of treffer) liste.append(h("div", { class: "hilfe-karte" }, h("div", { class: "wo" }, f.wo), h("h3", {}, f.titel), h("div", {}, f.text),
      h("ol", {}, ...f.schritte.map(s => h("li", {}, s))),
      f.ziel ? h("button", { class: "klein", onclick: () => window.stabsportal.zeige(f.ziel) }, "Dorthin wechseln") : null));
  };
  anhaengen(box,
    h("div", { class: "werkzeugzeile" }, h("h2", {}, "So funktioniert das Programm"),
      h("input", { class: "suchfeld", style: "width:300px", placeholder: "Hilfe durchsuchen, zum Beispiel „abschließen“", oninput: debounce(e => zeichne(e.target.value), 150) }),
      h("span", { class: "wachsen" }), h("button", { class: "primaer", onclick: () => window.stabsportal.assistent() }, "Assistent fragen")),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "In sechs Schritten"),
      h("div", { class: "hilfe-raster" }, ...LEITFADEN.map(([nr, titel, text]) => h("div", { class: "hilfe-karte" }, h("div", { class: "wo" }, "Schritt " + nr), h("h3", {}, titel), h("div", {}, text))))),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Bildschirm einrichten"),
      h("ul", {},
        h("li", {}, "Menü links: mit dem Knopf ☰ oben links schmal oder breit stellen. Gruppen lassen sich zuklappen."),
        h("li", {}, "Fenster: am blauen Titel verschieben, an der Ecke unten rechts in der Größe ändern, ▁ klappt ein, ▢ füllt den Bildschirm, ✕ schließt. Lage und Größe bleiben gespeichert."),
        h("li", {}, "Seiten nebeneinander: im Menü auf ⧉ neben dem Namen klicken. Die Seite öffnet sich als Fenster."),
        h("li", {}, "Kästen auf jeder Seite: am dunklen Kopf ziehen zum Umstellen, an der Ecke unten rechts Breite und Höhe ändern (Doppelklick stellt zurück), ▾ klappt zu, ✕ schließt, ⧉ löst als Fenster, „PDF“ gibt den Inhalt mit Wappen und Datum aus. „⚙ Ansicht“ oben rechts holt geschlossene Kästen zurück."),
        h("li", {}, "Der Text in Kästen und Tabellen bricht um und passt sich der Breite an. Wird ein Kasten breiter, stehen die Zeilen länger; wird er schmaler, wächst er in die Höhe."),
        h("li", {}, "Tabellen rollen im eigenen Rahmen nach unten und zur Seite. Kopfzeile und erste Spalte bleiben stehen. Die Höhe des Rahmens lässt sich an der unteren Kante ändern."),
        h("li", {}, "Schrift größer oder kleiner: Taste Strg zusammen mit + oder −."))),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, `Abläufe für Aufgaben (${VORLAGEN.length})`),
      h("p", { class: "muted" }, "Das Programm erkennt den passenden Ablauf am Text der Aufgabe. Jeder Ablauf bringt seine Schritte und seine Kostenrechnung mit."),
      h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, h("th", {}, "Ablauf"), h("th", {}, "Schritte in dieser Reihenfolge"), h("th", {}, "Kosten aus"))),
        h("tbody", {}, ...VORLAGEN.map(v => h("tr", {}, h("td", { style: "white-space:nowrap" }, `${v.symbol} ${v.name}`), h("td", { style: "min-width:520px" }, v.schritte.map(s => s[1]).join(" → ")), h("td", { style: "min-width:260px" }, v.felder.map(f => f.label).join(", ") || "keine Fremdkosten"))))))),
    h("h3", {}, "Alle Funktionen zum Nachschlagen"), liste);
  zeichne();
}
