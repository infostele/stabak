// Übungen: Szenarien auswählen und starten, laufende Übung steuern, Übung auswerten, frühere Übungen.
// In der Übung arbeitet das ganze Programm mit FIKTIVEN Werten. Livedaten gibt es nur im Ernstfall.
import { h, anhaengen, toast, datumZeit, zeit as uhr, download, rueckfrage, eingabe } from "./util.js";
import { alle, einstellung, setzeEinstellung } from "./store.js";
import { aktiveLage, lageLoeschen } from "./lagebuch.js";
import { einheitVon } from "./analyse.js";
import { DB } from "./datenbasis.js";
import { meineEinheit } from "./aufgabe.js";
import { einheitBadge } from "./aufgabe_fenster.js";
import * as U from "./uebung.js";
import { SZENARIEN } from "./uebung_szenarien.js";

let box, timer = null, nurMeine = false, drehbuchOffen = false, letzteAuswertung = null;

export async function render(container) {
  box = container; clearInterval(timer);
  const lage = await aktiveLage(), L = lage?.uebungLauf, meine = meineEinheit();
  const lagen = (await alle("lage")).filter(l => l.uebung).sort((a, b) => (b.beginn || "").localeCompare(a.beginn || ""));

  anhaengen(box,
    h("div", { class: "werkzeugzeile" }, h("h2", {}, "Übungen"),
      h("span", { class: "muted wachsen" }, `${SZENARIEN.length} Szenarien. Jeder Lauf wird neu ausgewürfelt und reagiert auf Ihr Handeln.`),
      h("button", { onclick: async () => { const t = await eingabe("Titel der freien Übung (ohne Szenario, Meldungen geben Sie selbst ein)", "Freie Übung", { ok: "Übung anlegen" }); if (t?.trim()) { await U.freieUebung(t.trim()); window.stabsportal.zeige("arbeitsplatz"); } } }, "Freie Übung ohne Szenario"),
      h("button", { class: "primaer", onclick: () => startDialog(SZENARIEN[Math.floor(Math.random() * SZENARIEN.length)], true) }, "Zufälliges Szenario starten")),
    h("div", { class: "hinweis" }, h("b", {}, "Übung und Ernstfall sind getrennt. "), "In einer Übung sind alle Ereignisse, Pegel, Warnungen und Messwerte fiktiv und so gekennzeichnet. Es wird nichts live abgerufen. Die Orte, Einrichtungen, Brücken und Straßen stammen aus der Datenbasis. Livedaten nutzt das Programm nur in den Betriebsarten Voralarm und Einsatz."),
    !DB.geladen ? h("div", { class: "warnung" }, "Die Datenbasis ist nicht geladen. Übungen brauchen die Orte aus der Datenbasis. ", h("button", { class: "klein", onclick: () => window.stabsportal.zeige("daten") }, "Zur Datenbasis")) : null);

  if (L) box.append(steuerung(lage, L));
  if (letzteAuswertung && (!L || !L.aktiv)) box.append(auswertungKarte(letzteAuswertung));

  // Katalog
  const sicht = SZENARIEN.filter(s => !nurMeine || s.gefordert.includes(meine));
  box.append(h("div", { class: "werkzeugzeile", style: "margin-top:14px" }, h("h3", { style: "margin:0" }, "Szenarien"),
    meine ? h("div", { class: "umschalter klein" }, h("button", { class: !nurMeine ? "an" : "", onclick: () => { nurMeine = false; neu(); } }, "alle"), h("button", { class: nurMeine ? "an" : "", onclick: () => { nurMeine = true; neu(); } }, `fordern meine Einheit`)) : null));
  box.append(h("div", { class: "sz-raster" }, ...sicht.map(s => h("div", { class: "sz-karte" },
    h("div", { class: "zeile" }, h("span", { class: "sz-symbol" }, s.symbol), h("h3", { class: "wachsen" }, s.name)),
    h("p", {}, s.kurz),
    h("div", { class: "muted" }, "Anspruch ", h("span", { class: "sz-stufe" }, ...[1, 2, 3].map(i => h("i", { class: i <= s.stufe ? "an" : "" }))), ` · Dauer ${U.uhrText(s.dauer)} Stunden Übungszeit`),
    h("div", { class: "zeile" }, ...s.gefordert.map(e => einheitBadge(e, true))),
    h("details", { class: "mini" }, h("summary", {}, "Übungsziele"), h("ul", {}, ...s.ziele.map(z => h("li", {}, z)))),
    h("div", { class: "zeile" }, h("button", { class: "primaer", onclick: () => startDialog(s) }, "Starten …"))))));

  // Frühere Übungen
  if (lagen.length) box.append(h("h3", {}, "Übungslagen"), h("div", { class: "tabellenbox" }, h("table", { class: "tbl" },
    h("thead", {}, h("tr", {}, ...["Übung", "Beginn", "Szenario", "Stand", "", ""].map(x => h("th", {}, x)))),
    h("tbody", {}, ...lagen.map(l => h("tr", {}, h("td", { style: "min-width:260px" }, l.titel), h("td", { style: "white-space:nowrap" }, datumZeit(l.beginn)), h("td", {}, l.uebungLauf?.name || "ohne Szenario"),
      h("td", {}, l.uebungLauf ? (l.uebungLauf.aktiv ? (l.uebungLauf.pausiert ? "angehalten" : "läuft") : "beendet") : "frei"),
      h("td", {}, h("button", { class: "klein", onclick: async () => { letzteAuswertung = await U.auswertung(l); neu(); document.getElementById("inhalt")?.scrollTo(0, 0); } }, "Auswertung")),
      h("td", {}, h("button", { class: "klein gefahr", onclick: async () => { if (await rueckfrage(`Übung „${l.titel}“ mit allen Aufgaben, Meldungen und Einträgen löschen?`, { ja: "Ja, löschen", nein: "Nein" })) { await lageLoeschen(l); toast("Übung gelöscht", "ok"); neu(); } } }, "löschen"))))))));

  if (L?.aktiv) timer = setInterval(() => { if (!box?.isConnected) { clearInterval(timer); return; } const u = box.querySelector(".uebung-uhr"); if (u) u.textContent = U.uhrText(U.minute(L)); }, 1000);
}

function steuerung(lage, L) {
  const t = U.minute(L), fertig = L.plan.filter(p => p.erledigt), offen = L.plan.filter(p => !p.erledigt);
  const text = p => p.typ === "meldung" ? `Meldung von ${p.quelle}: ${p.text}` : p.typ === "karte" ? `Lagekarte: ${p.name}` : p.typ === "bruecke" ? `Brücke ${p.bruecke?.name || ""}: ${p.status}` : `Auftrag an ${einheitVon(p.einheit)?.name || p.einheit}: ${p.titel}`;
  const zeile = (p, kommt) => h("div", { class: "einlage" + (kommt ? " kommt" : "") }, h("span", { class: "e-zeit" }, U.uhrText(p.t)), h("span", {}, text(p), p.erledigt ? h("span", { class: "muted" }, ` (${uhr(p.erledigt)} Uhr)`) : null));
  return h("div", { class: "uebung-steuer" },
    h("div", { class: "zeile" }, h("h3", { class: "wachsen" }, `${L.aktiv ? (L.pausiert ? "Übung angehalten" : "Übung läuft") : "Übung beendet"}: ${lage.titel}`), h("span", { class: "uebung-uhr" }, U.uhrText(t)), h("span", { class: "muted" }, `von ${U.uhrText(L.dauer)} Übungszeit`)),
    h("div", { class: "muted" }, `Szenario „${L.name}“ · Laufnummer ${L.seed} · ${L.simulieren ? "nicht besetzte Einheiten werden simuliert" : "ohne Simulation anderer Einheiten"} · ${fertig.length} von ${L.plan.length} Einlagen gespielt`),
    L.aktiv ? h("div", { class: "zeile", style: "margin-top:8px" },
      h("button", { class: "primaer", onclick: async () => { await (L.pausiert ? U.weiter() : U.pause()); neu(); } }, L.pausiert ? "▶ Weiter" : "⏸ Pause"),
      h("label", { style: "margin:0" }, "Zeitraffer"), h("select", { style: "width:auto", onchange: async e => { await U.faktorSetzen(e.target.value); neu(); } }, ...U.FAKTOREN.map(f => h("option", { value: f, selected: f === L.faktor }, f === 1 ? "Echtzeit" : `${f}-fach`))),
      offen.length ? h("button", { title: "Die Übungszeit springt zur nächsten Einlage", onclick: async () => { await U.springen(); neu(); } }, "⏭ Nächste Einlage jetzt") : null,
      h("span", { class: "wachsen" }),
      h("button", { onclick: () => window.stabsportal.zeige("arbeitsplatz") }, "Zu meinem Arbeitsplatz"),
      h("button", { class: "gefahr", onclick: async () => { if (!(await rueckfrage("Übung jetzt beenden und auswerten?", { ja: "Ja, beenden", nein: "Weiter üben" }))) return; letzteAuswertung = await U.beenden(); neu(); } }, "Übung beenden und auswerten")) : null,
    L.faktor > 1 ? h("div", { class: "muted", style: "margin-top:4px" }, "Hinweis zum Zeitraffer: Die Einlagen kommen schneller. Fristen der Aufgaben laufen weiter in echter Zeit.") : null,
    h("details", { class: "mini", open: true }, h("summary", {}, `Bisher gespielt (${fertig.length})`), ...(fertig.length ? fertig.slice().reverse().map(p => zeile(p)) : [h("div", { class: "muted" }, "Noch nichts.")])),
    offen.length ? h("details", { class: "mini", open: drehbuchOffen || null, ontoggle: e => { drehbuchOffen = e.target.open; } }, h("summary", {}, `Drehbuch: noch ${offen.length} Einlagen (nur für die Übungsleitung aufklappen)`),
      h("div", { class: "muted" }, "Dazu kommen Ereignisse, die erst durch Ihr Handeln entstehen, zum Beispiel eine versperrte Zufahrt nach einer Bestellung."), ...offen.map(p => zeile(p, true))) : null,
    !L.aktiv ? h("div", { class: "zeile", style: "margin-top:8px" }, h("button", { class: "primaer", onclick: async () => { letzteAuswertung = await U.auswertung(lage); neu(); } }, "Auswertung zeigen"),
      h("button", { onclick: () => { setzeEinstellung("betriebsart", einstellung("betriebsartVorUebung", "Vorsorge") || "Vorsorge"); setzeEinstellung("aktiveLage", null); location.reload(); } }, "Übung verlassen (zurück in den Normalbetrieb)")) : null);
}

function auswertungKarte(a) {
  const z = a.zahlen;
  const kz = (w, n) => h("div", { class: "kennzahl" }, h("div", { class: "kw" }, w), h("div", { class: "kn" }, n));
  return h("div", { class: "karte" }, h("div", { class: "zeile" }, h("h3", { class: "wachsen", style: "margin:0" }, `Auswertung: ${a.lage.titel}`),
      h("button", { class: "klein", onclick: () => download(`Uebungsauswertung_${new Date().toISOString().slice(0, 10)}.txt`, U.auswertungText(a), "text/plain") }, "Als Text sichern"),
      h("button", { class: "klein", onclick: () => window.print() }, "Drucken"), h("button", { class: "klein", onclick: () => { letzteAuswertung = null; neu(); } }, "✕")),
    h("div", { class: "muted", style: "margin:4px 0 10px" }, `Szenario „${a.L.name || "ohne"}“, Laufnummer ${a.L.seed || "–"}, Verlauf ${a.L.variante || "–"}, gespielt ${a.dauer} in echter Zeit. Mit derselben Laufnummer lässt sich genau dieser Verlauf wiederholen.`),
    h("div", { class: "kennzahlen" }, kz(`${z.einlagen}/${z.einlagenGesamt}`, "Einlagen gespielt"), kz(z.meldungen, "Meldungen"), kz(z.eigene, "eigene Aufgaben"), kz(z.fertig, "selbst abgeschlossen"), kz(z.ueber, "Frist überschritten"), kz(z.reaktion != null ? Math.round(z.reaktion) + " min" : "–", "Reaktion auf Aufträge"), kz(Math.round(z.kosten).toLocaleString("de-DE") + " €", "Kosten netto geschätzt")),
    ...a.punkte.map(p => h("div", { class: p.gut ? "ok" : "warnung" }, (p.gut ? "✓ " : "! ") + p.text)),
    h("div", { class: "muted" }, "Die Auswertung zählt nur, was im Programm festgehalten wurde. Sie ersetzt keine Nachbesprechung."));
}

function startDialog(s, zufall = false) {
  const faktor = h("select", {}, ...U.FAKTOREN.map(f => h("option", { value: f }, f === 1 ? "Echtzeit (empfohlen für Stabsübungen)" : `${f}-fach schneller`)));
  const sim = h("input", { type: "checkbox", checked: true, style: "width:auto" });
  const seed = h("input", { type: "number", placeholder: "leer lassen für einen neuen, zufälligen Verlauf" });
  const meine = meineEinheit();
  const d = h("dialog", { class: "dlg" });
  anhaengen(d, h("h3", {}, `${s.symbol} Übung starten: ${s.name}`),
    zufall ? h("div", { class: "hinweis" }, "Zufällig gewählt. Wenn es nicht passt: abbrechen und erneut wählen.") : null,
    h("p", {}, s.kurz),
    h("div", { class: "muted" }, "Besonders gefordert: ", ...s.gefordert.map(e => einheitBadge(e, true)), meine && !s.gefordert.includes(meine) ? ` Ihre Einheit (${einheitVon(meine)?.name}) hat in diesem Szenario eher eine Nebenrolle.` : ""),
    !meine ? h("div", { class: "warnung" }, "Sie haben noch keine Einheit festgelegt. Ohne Einheit können Sie in der Übung keine Aufgaben übernehmen.") : null,
    h("label", {}, "Tempo"), faktor,
    h("label", { class: "check" }, sim, " Nicht besetzte Einheiten simulieren (sie übernehmen Aufträge, arbeiten sie ab und stellen Anfragen an Sie)"),
    h("div", { class: "muted" }, "Abschalten, wenn alle Einheiten an eigenen Plätzen mitüben (Mehrplatzbetrieb mit Stabsserver)."),
    h("label", {}, "Laufnummer (freiwillig, wiederholt einen früheren Verlauf)"), seed,
    h("div", { class: "hinweis" }, "Es wird eine eigene Übungslage angelegt. Die Betriebsart wechselt auf Übung, das rote Band erscheint, alle Werte sind fiktiv."),
    h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => d.close() }, "Abbrechen"),
      h("button", { type: "button", class: "primaer", onclick: async ev => {
        ev.target.disabled = true;
        try { await U.uebungStarten(s.id, { faktor: +faktor.value, simulieren: sim.checked, seed: +seed.value || null }); d.close(); toast("ÜBUNG gestartet. Die ersten Meldungen sind da.", "ok"); window.stabsportal.zeige("arbeitsplatz"); }
        catch (e) { ev.target.disabled = false; toast(e.message, "fehler", 8000); }
      } }, "Übung starten")));
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
}

function neu() { if (!box?.isConnected) return; box.innerHTML = ""; render(box); }
let warte = null;
export function aktualisieren(typ) { if (["lage", "*"].includes(typ) && box?.isConnected && !document.querySelector("dialog[open]")) { clearTimeout(warte); warte = setTimeout(neu, 500); } }
