// Lagewissen: alles, was der Stab zu dieser Lage weiß, an einer Stelle und in zeitlicher Folge.
// Quellen: Meldungen, beschriebene Kartenzeichnungen, erledigte Aufgaben mit Ergebnis, Stand laufender Aufgaben,
// Entscheidungen, Brücken, Mess- und Warnwerte, freigegebene Texte, Unterkünfte, Anforderungen, Lageberichte.
// Der Assistent und der Lagebericht greifen auf dieselbe Sammlung zu.
import { h, anhaengen, datumZeit, download, toast, norm, debounce } from "./util.js";
import { speichern, einstellung } from "./store.js";
import { aktiveLageId, log } from "./lagebuch.js";
import { EINHEITEN, einheitVon } from "./analyse.js";
import { sammeln, ARTEN, wissenText } from "./lagewissen.js";
import { meineEinheit, ich } from "./aufgabe.js";
import { aufgabeOeffnen, einheitBadge } from "./aufgabe_fenster.js";
import { VERLAESSLICHKEIT } from "./lagekarte.js";

let box, filter = { arten: new Set(), text: "", einheit: "" };

export async function render(container) {
  box = container;
  const lageId = aktiveLageId();
  if (!lageId) { box.append(h("div", { class: "leer karte" }, "Bitte zuerst oben eine Lage anlegen oder wählen.")); return; }
  const w = await sammeln(lageId);
  const zahl = Object.fromEntries(ARTEN.map(a => [a, w.eintraege.filter(e => e.art === a).length]));
  const ohne = w.eintraege.filter(e => e.ohneBeschreibung);
  const liste = h("div");
  const zeichne = () => {
    const t = norm(filter.text);
    const sicht = w.eintraege.filter(e => (!filter.arten.size || filter.arten.has(e.art)) && (!filter.einheit || e.einheit === filter.einheit) && (!t || norm(`${e.titel} ${e.text} ${e.quelle}`).includes(t)));
    liste.innerHTML = "";
    if (!sicht.length) liste.append(h("div", { class: "leer" }, w.eintraege.length ? "Kein Eintrag für diese Auswahl." : "Noch kein Lagewissen. Es entsteht aus Meldungen, beschriebenen Kartenzeichnungen und erledigten Aufgaben."));
    for (const e of sicht.slice(0, 400)) liste.append(h("div", { class: "wissen-zeile" + (e.ohneBeschreibung ? " ohne" : "") },
      h("div", {}, h("div", { class: "g-zeit" }, datumZeit(e.zeit)), e.uebung ? h("span", { class: "badge b-sofort" }, "ÜBUNG") : null),
      h("div", {}, h("span", { class: "badge lw-art" }, e.art), e.einheit ? h("div", { style: "margin-top:4px" }, einheitBadge(e.einheit, true)) : null,
        e.verlaesslichkeit ? h("div", { class: "muted", style: "font-size:13.5px" }, e.verlaesslichkeit) : null),
      h("div", {}, h("div", { class: "w-titel" }, e.titel, e.entscheidung ? h("span", { class: "badge b-2h", style: "margin-left:6px" }, "Entscheidungsgrundlage") : null),
        e.text ? h("div", { class: "w-text" }, e.text) : null,
        e.ohneBeschreibung ? h("div", { class: "muted" }, "Diese Kartenzeichnung hat noch keine Beschreibung. Ohne Beschreibung fehlt sie im Lagebericht.") : null,
        h("div", { class: "zeile", style: "margin-top:3px" }, e.quelle ? h("span", { class: "muted" }, "Quelle: " + e.quelle) : null, ...oeffnen(e)))));
    if (sicht.length > 400) liste.append(h("div", { class: "muted" }, `Die ersten 400 von ${sicht.length} Einträgen. Bitte Auswahl eingrenzen.`));
  };
  const chips = h("div", { class: "filterchips" }, ...ARTEN.filter(a => zahl[a]).map(a => h("button", { class: filter.arten.has(a) ? "an" : "", onclick: ev => { filter.arten.has(a) ? filter.arten.delete(a) : filter.arten.add(a); ev.currentTarget.classList.toggle("an"); zeichne(); } }, `${a} (${zahl[a]})`)),
    filter.arten.size ? h("button", { onclick: () => { filter.arten.clear(); neu(); } }, "alle zeigen") : null);
  anhaengen(box,
    einstellung("betriebsart") === "Übung" ? h("div", { class: "uebung", style: "position:static;margin-bottom:8px" }, "ÜBUNG") : null,
    h("div", { class: "werkzeugzeile" }, h("h2", {}, "Lagewissen"),
      h("input", { class: "suchfeld", style: "width:260px", placeholder: "Im Lagewissen suchen …", value: filter.text, oninput: debounce(e => { filter.text = e.target.value; zeichne(); }, 200) }),
      h("select", { style: "width:auto", onchange: e => { filter.einheit = e.target.value; zeichne(); } }, h("option", { value: "" }, "alle Einheiten"), ...EINHEITEN.map(e => h("option", { value: e.id, selected: filter.einheit === e.id }, e.name))),
      h("span", { class: "wachsen" }),
      h("button", { class: "primaer", onclick: feststellung }, "+ Feststellung eintragen"),
      h("button", { onclick: () => window.stabsportal.zeige("karte") }, "In der Karte zeichnen"),
      h("button", { class: "klein", onclick: async () => download(`Lagewissen_${new Date().toISOString().slice(0, 16).replace(/:/g, "")}.txt`, `Lagewissen: ${w.lage?.titel || ""}\nStand ${datumZeit(new Date())}\n\n` + await wissenText(lageId, { max: 2000 }), "text/plain") }, "Als Text sichern"),
      h("button", { class: "klein", onclick: () => window.stabsportal.assistent("Fasse die Lage zusammen") }, "Assistent fragen")),
    h("div", { class: "muted", style: "margin-bottom:6px" }, `${w.eintraege.length} ${w.eintraege.length === 1 ? "Eintrag" : "Einträge"}. Bestätigtes, Unbestätigtes und Annahmen sind getrennt gekennzeichnet. Abgeschlossene Aufgaben und beschriebene Kartenzeichnungen fließen von selbst hierher und in den Lagebericht.`),
    ohne.length ? h("div", { class: "warnung" }, `${ohne.length} Kartenzeichnung${ohne.length === 1 ? " hat" : "en haben"} noch keine Beschreibung. `, h("button", { class: "klein", onclick: () => window.stabsportal.zeige("karte", { eintrag: ohne[0].bezug.id, beschreiben: true }) }, "Jetzt beschreiben")) : null,
    chips, h("div", { class: "karte", style: "padding:6px 12px" }, liste));
  zeichne();
}

function oeffnen(e) {
  const b = e.bezug || {}, z = (name, opts) => () => window.stabsportal.zeige(name, opts);
  if (b.typ === "aufgabe") return [h("button", { class: "klein", onclick: () => aufgabeOeffnen(b.id) }, "Aufgabe öffnen")];
  if (b.typ === "karteneintrag") return [h("button", { class: "klein", onclick: z("karte", { eintrag: b.id }) }, "In der Karte zeigen"), h("button", { class: "klein", onclick: z("karte", { eintrag: b.id, beschreiben: true }) }, "Beschreibung ändern")];
  if (b.typ === "meldung" || b.typ === "auswertung") return [h("button", { class: "klein", onclick: z("lage") }, "Zum Lagebild")];
  if (b.typ === "logbuch") return [h("button", { class: "klein", onclick: z("logbuch") }, "Stabstagebuch")];
  if (b.typ === "lagedaten") return [h("button", { class: "klein", onclick: z("extern") }, "Werte ansehen")];
  if (b.typ === "kommunikation") return [h("button", { class: "klein", onclick: z("kommunikation") }, "Text ansehen")];
  if (b.typ === "bericht") return [h("button", { class: "klein", onclick: z("lagebericht") }, "Lagebericht")];
  if (b.typ === "anforderung") return [h("button", { class: "klein", onclick: z("anforderungen") }, "Anforderung")];
  if (b.typ === "kapazitaet") return [h("button", { class: "klein", onclick: z("stabsbetrieb", { teil: "unterkuenfte" }) }, "Unterkünfte")];
  if (b.typ === "brueckenstatus") return [h("button", { class: "klein", onclick: z("karte") }, "Karte")];
  return [];
}

// Eigene Feststellung der Einheit: wird Teil des Lagewissens (als Meldung mit Quelle und Verlässlichkeit)
function feststellung() {
  const meine = meineEinheit();
  const text = h("textarea", { class: "notizfeld", placeholder: "Was wurde festgestellt? Wer, was, wo, seit wann." });
  const verl = h("select", {}, ...VERLAESSLICHKEIT.map(v => h("option", {}, v)));
  const d = h("dialog", { class: "dlg" });
  d.append(h("h3", {}, "Feststellung in das Lagewissen eintragen"), h("label", {}, "Feststellung"), text, h("label", {}, "Verlässlichkeit"), verl,
    h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => d.close() }, "Abbrechen"),
      h("button", { type: "button", class: "primaer", onclick: async () => {
        if (!text.value.trim()) { toast("Bitte Text eintragen.", "warn"); return; }
        const quelle = `Eigene Feststellung${meine ? " " + (einheitVon(meine)?.name || "") : ""}${ich() ? ", " + ich() : ""}`;
        const m = await speichern({ typ: "meldung", lageId: aktiveLageId(), zeit: new Date().toISOString(), quelle, verlaesslichkeit: verl.value, inhalt: text.value.trim(), uebung: einstellung("betriebsart") === "Übung" });
        await log(`Feststellung (${verl.value}): ${text.value.trim()}`, { art: "Meldung", quelle, bezug: m.id });
        d.close(); neu();
      } }, "Eintragen")));
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal(); text.focus();
}

function neu() { if (!box?.isConnected) return; box.innerHTML = ""; render(box); }
const spaeter = debounce(neu, 600);
export function aktualisieren(typ) {
  if (["meldung", "karteneintrag", "aufgabe", "logbuch", "brueckenstatus", "lagedaten", "kommunikation", "bericht", "*"].includes(typ) && box?.isConnected && !box.querySelector("input:focus") && !document.querySelector("dialog[open]")) spaeter();
}
