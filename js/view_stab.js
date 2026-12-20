// Stabsführung: Cockpit mit Lagebericht, Anforderungen von Kräften und Gerät, Stabsbesetzung mit
// Schichtübergabe, Belegung von Unterkünften und Anlaufstellen, Telefonbuch der Lage, Übungs-Drehbuch.
// Eigene Umsetzung des Stabsportals (siehe docs/Abgleich_Fremdsysteme.md).
import { h, anhaengen, datumZeit, zeit, isoLokal, toast, download, toCSV, esc, alterText, eingabe, rueckfrage, eintragLink, blattLink } from "./util.js";
import { alle, speichern, einstellung } from "./store.js";
import { aktiveLage, log } from "./lagebuch.js";
import { FUNKTIONEN, einheitVon } from "./analyse.js";
import { DB, KATEGORIEN } from "./datenbasis.js";
import { kachel } from "./view_teile.js";
import * as lagebericht from "./lagebericht.js";
import * as kosten from "./kosten.js";

export const ANF_STATUS = ["Bedarf erkannt", "Angefragt", "Zugesagt", "Unterwegs", "Im Einsatz", "Zurückgegeben", "Abgelehnt"];
const ANF_OFFEN = s => !["Zurückgegeben", "Abgelehnt"].includes(s);
const KAP_STATUS = ["vorbereitet", "geöffnet", "voll", "geschlossen"];
const KONTAKT_ART = ["Behörde", "Verbandsgemeinde/Gemeinde", "Versorger", "Hilfsorganisation/THW", "Feuerwehr", "Polizei", "Betrieb", "Medien", "Nachbarkreis", "Stab intern", "Sonstige"];
const KERN = ["Leitung Verwaltungsstab", "Koordinierungsgruppe: Lage und Dokumentation", "Koordinierungsgruppe: Innerer Dienst", "Bevölkerungsinformation und Medienarbeit"];
const TEILE = { cockpit: "Cockpit", lagebericht: "Lagebericht", anforderungen: "Anforderungen", kosten: "Kosten", besetzung: "Stabsbesetzung", unterkuenfte: "Unterkünfte", telefon: "Telefonbuch", drehbuch: "Übungs-Drehbuch" };

let box, teil = "cockpit", sicht = null;   // sicht = Teile, die der aufrufende Menüpunkt zeigt

export async function render(container, opts = {}) {
  box = container;
  if (opts.teile) sicht = opts.teile;
  if (opts.teil && TEILE[opts.teil]) teil = opts.teil;
  const zeigen = (sicht || Object.keys(TEILE)).filter(k => k !== "drehbuch");
  if (!zeigen.includes(teil)) teil = zeigen[0];
  if (zeigen.length > 1) anhaengen(box, h("div", { class: "umschalter", style: "margin-bottom:12px" },
    ...zeigen.map(k => h("button", { class: teil === k ? "an" : "", onclick: () => { teil = k; neu(); } }, TEILE[k]))));
  const lage = await aktiveLage();
  if (!lage && teil !== "telefon") { anhaengen(box, h("div", { class: "leer" }, "Bitte zuerst oben eine Lage anlegen oder wählen.")); return; }
  if (einstellung("betriebsart") === "Übung") anhaengen(box, h("div", { class: "uebung", style: "position:static;margin-bottom:8px" }, "ÜBUNG"));
  await ({ cockpit, anforderungen, besetzung, unterkuenfte, telefon, drehbuch, lagebericht: l => lagebericht.teil(box, l), kosten: l => kosten.teil(box, l) })[teil](lage);
}
export function aktualisieren(typ) {
  if (box && !box.querySelector("input:focus, textarea:focus, select:focus") && !document.querySelector("dialog[open]")) neu();
}
function neu() { if (!box) return; box.innerHTML = ""; render(box); }
const karte = (...k) => h("div", { class: "karte" }, ...k);
const sel = (werte, akt, labels = {}) => h("select", {}, ...werte.map(v => h("option", { value: v, selected: v === akt }, labels[v] ?? v)));
const offenA = a => !["Abgeschlossen", "Verworfen"].includes(a.status);

function dialogFormular(titel, felder, onSave) {
  const d = h("dialog", { class: "dlg" });
  d.append(h("h3", {}, titel), ...felder.flatMap(([l, f]) => [h("label", {}, l), f]),
    h("div", { class: "dlg-buttons" }, h("button", { onclick: () => d.close() }, "Abbrechen"),
      h("button", { class: "primaer", onclick: async () => { if (await onSave() !== false) d.close(); } }, "Speichern")));
  d.addEventListener("close", () => { d.remove(); neu(); });
  document.body.append(d); d.showModal();
}

// Wer laut Schichtplan (Seite Stabspersonal) gerade Dienst hat
const imDienst = schichten => schichten.filter(x => x.status !== "ausgefallen" && x.status !== "beendet" && new Date(x.von) <= Date.now() && new Date(x.bis) > Date.now());
const funktionBesetzt = (f, dienst) => dienst.some(x => x.einheit === einheitVon(f)?.id);

// ------------------------------------------------------------ Daten für Cockpit und Bericht
async function sammeln(lage) {
  const id = lage.id;
  const [aufg, logb, meld, anf, bes, kap, ext, schichten] = await Promise.all(["aufgabe", "logbuch", "meldung", "anforderung", "besetzung", "kapazitaet", "lagedaten", "schicht"].map(t => alle(t, id)));
  const jetzt = Date.now();
  return {
    dienst: imDienst(schichten),
    lage, aufg, logb: logb.sort((a, b) => b.zeit.localeCompare(a.zeit)), meld: meld.sort((a, b) => b.zeit.localeCompare(a.zeit)),
    anf: anf.sort((a, b) => a.nr - b.nr), bes: bes.filter(b => !b.ende), kap, ext: ext.sort((a, b) => b.zeit.localeCompare(a.zeit))[0] || null,
    offen: aufg.filter(offenA), ueber: aufg.filter(a => offenA(a) && a.frist && new Date(a.frist) < jetzt),
    entscheidungen: logb.filter(l => l.entscheidung || l.art === "Entscheidung").sort((a, b) => b.zeit.localeCompare(a.zeit)),
  };
}

async function cockpit(lage) {
  const d = await sammeln(lage);
  const plaetze = d.kap.filter(k => k.status !== "geschlossen").reduce((t, k) => t + (+k.plaetze || 0), 0), belegt = d.kap.reduce((t, k) => t + (+k.belegt || 0), 0);
  const besetzt = new Set(d.bes.map(b => b.funktion)), fehlend = KERN.filter(f => !besetzt.has(f) && !funktionBesetzt(f, d.dienst));
  const personen = new Set([...d.bes.map(b => b.name), ...d.dienst.map(x => x.name)].filter(Boolean)).size;
  const bespr = lage.naechsteBesprechung ? new Date(lage.naechsteBesprechung) : null;
  const minBis = bespr ? Math.round((bespr - Date.now()) / 60000) : null;
  const besprIn = h("input", { type: "datetime-local", value: bespr ? isoLokal(bespr) : "", style: "width:auto" });
  anhaengen(box,
    karte(h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, `Cockpit: ${lage.titel}`),
        h("button", { class: "primaer", onclick: () => { teil = "lagebericht"; neu(); } }, "Lagebericht erstellen"), h("button", { onclick: () => window.print() }, "Drucken")),
      h("div", { class: "muted" }, `Betriebsart ${einstellung("betriebsart", "Vorsorge")} · Lage seit ${datumZeit(lage.beginn)} · Stand ${datumZeit(new Date())}`),
      h("div", { class: "kacheln", style: "margin-top:10px" },
        kachel(d.offen.filter(a => a.prio === "sofort").length, "offene Sofort-Aufgaben", d.offen.some(a => a.prio === "sofort") ? "rot" : ""),
        kachel(d.ueber.length, "Aufgaben überfällig", d.ueber.length ? "rot" : ""),
        kachel(d.offen.length, "Aufgaben offen", ""),
        kachel(d.meld.filter(m => m.verlaesslichkeit !== "bestätigt").length, "Meldungen nicht bestätigt", ""),
        kachel(d.anf.filter(a => ANF_OFFEN(a.status)).length, "Anforderungen offen", d.anf.some(a => a.status === "Angefragt" && Date.now() - new Date(a.verlauf?.at(-1)?.zeit || a.erstellt) > 3600e3) ? "gelb" : ""),
        kachel(d.kap.length ? `${belegt} / ${plaetze}` : "–", "Unterkunftsplätze belegt / verfügbar", plaetze && belegt / plaetze > .8 ? "gelb" : ""),
        kachel(personen, "Personen im Dienst (Anmeldung oder Schichtplan)", fehlend.length ? "gelb" : ""),
        kachel(minBis == null ? "–" : (minBis >= 0 ? `in ${minBis} min` : "fällig"), "nächste Lagebesprechung", minBis != null && minBis <= 10 ? "gelb" : "")),
      fehlend.length ? h("div", { class: "warnung", style: "margin-top:8px" }, "Nicht besetzt: " + fehlend.join(", ")) : null,
      h("div", { class: "zeile", style: "margin-top:8px" }, h("span", {}, "Nächste Lagebesprechung:"), besprIn,
        h("button", { onclick: async () => { lage.naechsteBesprechung = besprIn.value ? new Date(besprIn.value).toISOString() : null; await speichern(lage); await log(`Nächste Lagebesprechung festgelegt: ${lage.naechsteBesprechung ? datumZeit(lage.naechsteBesprechung) : "keine"}`, { art: "Lagebesprechung" }); } }, "Festlegen"))),
    h("div", { class: "raster r2" },
      karte(h("h3", { style: "margin-top:0" }, "Dringend"),
        ...(d.ueber.length || d.offen.some(a => a.prio === "sofort") ? [...new Set([...d.ueber, ...d.offen.filter(a => a.prio === "sofort")])].sort((a, b) => a.schutzziel - b.schutzziel).slice(0, 12).map(a =>
          h("div", { class: `aufgabe sz${a.schutzziel}`, style: "padding:6px 10px" }, h("b", {}, `#${a.nr} `), a.titel, h("div", { class: "muted", style: "font-size:15px" }, `${a.funktion} · Frist ${datumZeit(a.frist)} · ${a.status}`))) : [h("div", { class: "muted" }, "Keine überfälligen oder Sofort-Aufgaben.")])),
      karte(h("h3", { style: "margin-top:0" }, "Entscheidungen und letzte Einträge"),
        ...d.entscheidungen.slice(0, 5).map(l => h("div", { style: "font-size:16px;margin-bottom:4px" }, h("b", {}, `${zeit(l.zeit)} Entscheidung: `), l.entscheidung || l.inhalt)),
        ...d.logb.slice(0, 10).map(l => h("div", { style: "font-size:16px" }, h("span", { class: "muted" }, `${zeit(l.zeit)} #${l.nr} ${l.art} · `), l.inhalt)))),
    d.ext ? karte(h("h3", { style: "margin-top:0" }, "Externe Lage"), h("div", { class: "muted" }, `${d.ext.titel}, ${alterText(d.ext.zeit)}`),
      h("ul", {}, ...(d.ext.daten?.bewertung || []).slice(0, 8).map(b => h("li", {}, typeof b === "string" ? b : (b.text || JSON.stringify(b)))))) : null);
}

// ------------------------------------------------------------ Anforderungen (Bedarf an Kräften und Gerät)
async function anforderungen(lage) {
  const rows = (await alle("anforderung", lage.id)).sort((a, b) => ANF_OFFEN(b.status) - ANF_OFFEN(a.status) || a.nr - b.nr);
  anhaengen(box, karte(h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Anforderungen von Kräften, Gerät und Material"),
      h("button", { class: "primaer", onclick: () => anfBearbeiten(lage, null) }, "+ Neue Anforderung"),
      h("button", { onclick: () => download("Anforderungen.csv", toCSV(rows.map(a => ({ Nr: "A" + a.nr, Was: a.was, Menge: a.menge, Einsatzort: a.einsatzort, Zweck: a.zweck, Angefordert_von: a.von, Anbieter: a.anbieter, Telefon: a.telefon, Status: a.status, Kostenvermerk: a.kosten, Verlauf: (a.verlauf || []).map(v => `${datumZeit(v.zeit)} ${v.status} ${v.text || ""}`).join(" | ") }))), "text/csv") }, "CSV (für Abrechnung)")),
    h("div", { class: "muted" }, "Jede Statusänderung steht mit Zeit und Name im Logbuch. Kostenvermerk für die spätere Abrechnung (Kostenträger, Zusage, Stundensatz).")),
    ...(rows.length ? rows.map(a => karte(
      h("div", { class: "zeile" }, h("b", {}, `A${a.nr}`), h("span", { class: "wachsen" }, `${a.menge || ""} ${a.was}`), h("span", { class: "badge" }, a.status)),
      h("div", { class: "muted", style: "font-size:16px" }, `für ${a.einsatzort || "–"}${a.zweck ? " · " + a.zweck : ""} · angefordert von ${a.von || "–"} · Anbieter: ${a.anbieter || "offen"}${a.telefon ? " · " + a.telefon : ""}${a.kosten ? " · Kosten: " + a.kosten : ""}`),
      a.verlauf?.length ? h("div", { class: "sachstand" }, ...a.verlauf.map(v => h("div", {}, h("span", { class: "muted" }, `${datumZeit(v.zeit)} ${v.von || ""}: `), v.status, v.text ? " – " + v.text : ""))) : null,
      h("div", { class: "zeile statusknoepfe", style: "margin-top:6px" }, ...ANF_STATUS.map(s => h("button", { class: s === a.status ? "an" : "", onclick: async () => {
        if (s === a.status) return;
        const notiz = await eingabe(`Status „${s}“: Vermerk (z. B. wer hat zugesagt, Ankunftszeit, Ansprechpartner vor Ort)`, "");
        if (notiz === null) return;
        const alt = a.status; a.status = s; a.verlauf = [...(a.verlauf || []), { zeit: new Date().toISOString(), von: einstellung("nutzer", ""), status: s, text: notiz }];
        await speichern(a); await log(`Anforderung A${a.nr} (${a.was}): ${alt} → ${s}${notiz ? " – " + notiz : ""}`, { art: "Anforderung", bezug: a.id });
      } }, s)), h("button", { onclick: () => anfBearbeiten(lage, a) }, "Bearbeiten"), h("button", { onclick: () => kosten.angeboteDialog(a, lage) }, `Angebote und Auftrag${a.angebote?.length ? " (" + a.angebote.length + ")" : ""}`)),
      a.auftrag ? h("div", { class: "ok", style: "font-size:16px" }, `Beauftragt: ${a.auftrag.anbieter}, ${Number(a.auftrag.wert_brutto).toLocaleString("de-DE", { minimumFractionDigits: 2 })} € brutto, ${a.auftrag.grundlage}, am ${datumZeit(a.auftrag.zeit)} durch ${a.auftrag.von || "–"}`) : null)) : [h("div", { class: "leer" }, "Noch keine Anforderungen. Beispiel: 2 Bagger mit Fahrer für Hangrutsch B 62.")]));
}

function anbieterVorschlaege(text) {
  const w = (text || "").toLowerCase().split(/[^a-zäöüß0-9]+/).filter(x => x.length > 3);
  if (!w.length) return [];
  const pool = [...(DB.kat.BTR || []), ...(DB.kat.HIO || []), ...(DB.kat.FW || [])];
  return pool.map(r => { const g = `${r.ressourcenart || ""} ${r.geraet_fahrzeuge || ""}`.toLowerCase(), t = `${r.name} ${r.branche || ""} ${r.unterkategorie || ""}`.toLowerCase();
    return { r, s: w.reduce((n, x) => n + (new RegExp("(^|[^a-zäöüß])" + x).test(g) ? 3 : g.includes(x) ? 1 : t.includes(x) ? 1 : 0), 0) }; })
    .filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 12).map(x => x.r);
}

function anfBearbeiten(lage, a) {
  const neuA = !a;
  a = a || { typ: "anforderung", lageId: lage.id, status: "Bedarf erkannt", verlauf: [] };
  const f = { was: h("input", { value: a.was || "", placeholder: "z. B. Bagger mit Fahrer, Sandsäcke, Notstromaggregat 100 kVA" }), menge: h("input", { value: a.menge || "", placeholder: "z. B. 2 Stück, 5.000 Säcke" }),
    einsatzort: h("input", { value: a.einsatzort || "" }), zweck: h("input", { value: a.zweck || "" }), von: sel(FUNKTIONEN, a.von || "Leitung Verwaltungsstab"),
    anbieter: h("input", { value: a.anbieter || "" }), telefon: h("input", { value: a.telefon || "" }), kosten: h("input", { value: a.kosten || "", placeholder: "Kostenträger, Zusage, Satz" }) };
  const vorschlag = h("div", { style: "font-size:16px" });
  const suchen = () => { vorschlag.innerHTML = ""; for (const r of anbieterVorschlaege(f.was.value)) vorschlag.append(h("div", {}, h("button", { class: "klein", onclick: () => { f.anbieter.value = `${r.name} (${r.ortsgemeinde || r.ort || ""})`; f.telefon.value = r.telefon_24h || r.telefon || ""; } }, "übernehmen"), " ", eintragLink(r), ` · ${r.ortsgemeinde || ""} · ${r.ressourcenart || r.geraet_fahrzeuge || r.unterkategorie || ""} · ${r.pruefstatus || ""}`)); if (!vorschlag.children.length) vorschlag.append(h("span", { class: "muted" }, "Kein Treffer in der Datenbasis (Betriebe, Hilfsorganisationen, Feuerwehr).")); };
  dialogFormular(neuA ? "Neue Anforderung" : `Anforderung A${a.nr}`, [["Was wird gebraucht?", f.was], ["Menge", f.menge], ["Einsatzort / Abschnitt", f.einsatzort], ["Zweck", f.zweck], ["Angefordert von (Stabsfunktion)", f.von],
    ["Anbieter", h("div", {}, f.anbieter, h("button", { class: "klein", style: "margin-top:4px", onclick: suchen }, "In Datenbasis suchen"), vorschlag)], ["Telefon Anbieter", f.telefon], ["Kostenvermerk", f.kosten]], async () => {
    if (!f.was.value.trim()) { toast("Bitte angeben, was gebraucht wird", "warn"); return false; }
    Object.assign(a, Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value.trim()])));
    if (neuA) { a.nr = (await alle("anforderung", lage.id)).reduce((m, x) => Math.max(m, x.nr || 0), 0) + 1; a.verlauf.push({ zeit: new Date().toISOString(), von: einstellung("nutzer", ""), status: a.status, text: "angelegt" }); }
    await speichern(a);
    await log(neuA ? `Anforderung A${a.nr} angelegt: ${a.menge} ${a.was} für ${a.einsatzort || "–"} (${a.von})` : `Anforderung A${a.nr} geändert`, { art: "Anforderung", bezug: a.id });
  });
}

// ------------------------------------------------------------ Stabsbesetzung und Schichtübergabe
async function besetzung(lage) {
  const alleB = await alle("besetzung", lage.id), aktiv = alleB.filter(b => !b.ende), dienst = imDienst(await alle("schicht", lage.id));
  const besetzt = new Set(aktiv.map(b => b.funktion));
  const lautPlan = f => dienst.filter(x => x.einheit === einheitVon(f)?.id).map(x => x.name).filter(Boolean);
  anhaengen(box, karte(h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Stabsbesetzung"), h("button", { class: "primaer", onclick: () => anmelden(lage) }, "+ Person anmelden")),
      h("div", { class: "muted" }, "Wer ist im Stab, in welcher Funktion, wie erreichbar, seit wann. Bei Ablösung zuerst die Schichtübergabe erzeugen, dann abmelden."),
      h("table", { class: "tbl", style: "margin-top:8px" }, h("tr", {}, ...["Funktion", "Name", "Erreichbarkeit", "seit", "Vertretung", ""].map(x => h("th", {}, x))),
        ...FUNKTIONEN.filter(f => besetzt.has(f) || KERN.includes(f)).flatMap(f => { const p = aktiv.filter(b => b.funktion === f); return p.length ? p.map(b => h("tr", {}, h("td", {}, f), h("td", {}, b.name), h("td", {}, b.erreichbarkeit || ""), h("td", {}, `${datumZeit(b.beginn)} (${alterText(b.beginn)})`), h("td", {}, b.vertretung || ""),
          h("td", {}, h("button", { class: "klein", onclick: () => uebergabe(lage, b.funktion) }, "Schichtübergabe"), " ", h("button", { class: "klein", onclick: async () => { b.ende = new Date().toISOString(); await speichern(b); await log(`Abgemeldet: ${b.name} (${b.funktion})`, { art: "Stabsbesetzung", bezug: b.id }); } }, "Abmelden")))) :
          lautPlan(f).length ? [h("tr", {}, h("td", {}, f), h("td", { class: "pers" }, lautPlan(f).join(", ")), h("td", { colspan: 4, class: "muted" }, "laut Schichtplan im Dienst, hier noch nicht angemeldet"))] :
          [h("tr", { style: "background:var(--gelbbg)" }, h("td", {}, f), h("td", { colspan: 5 }, "nicht besetzt"))]; })),
      h("div", { class: "zeile", style: "margin-top:8px" }, h("span", { class: "muted" }, dienst.length ? `Laut Schichtplan jetzt im Dienst: ${dienst.length} ${dienst.length === 1 ? "Person" : "Personen"}.` : "Für diese Lage ist noch kein Schichtplan geführt."),
        h("button", { class: "klein", onclick: () => window.stabsportal.zeige("personal", { teil: "plan" }) }, "Schichtplan öffnen"), h("button", { class: "klein", onclick: () => window.stabsportal.zeige("personal") }, "Stabspersonal öffnen"))),
    karte(h("h3", { style: "margin-top:0" }, "Verlauf der Besetzung"), h("div", { style: "font-size:16px" }, ...alleB.sort((a, b) => b.beginn.localeCompare(a.beginn)).map(b => h("div", {}, `${datumZeit(b.beginn)} – ${b.ende ? datumZeit(b.ende) : "jetzt"}: ${b.name}, ${b.funktion}`)))));
}

function anmelden(lage) {
  const f = { funktion: sel(FUNKTIONEN, einstellung("nutzerFunktion", FUNKTIONEN[0])), name: h("input", { value: einstellung("nutzer", "") }), erreichbarkeit: h("input", { placeholder: "Platz, Telefon, Funkrufname" }), vertretung: h("input", {}) };
  dialogFormular("Person im Stab anmelden", [["Funktion", f.funktion], ["Name", f.name], ["Erreichbarkeit", f.erreichbarkeit], ["Vertretung", f.vertretung]], async () => {
    if (!f.name.value.trim()) { toast("Name fehlt", "warn"); return false; }
    const b = await speichern({ typ: "besetzung", lageId: lage.id, funktion: f.funktion.value, name: f.name.value.trim(), erreichbarkeit: f.erreichbarkeit.value.trim(), vertretung: f.vertretung.value.trim(), beginn: new Date().toISOString(), ende: null });
    await log(`Angemeldet: ${b.name} als ${b.funktion}${b.erreichbarkeit ? " (" + b.erreichbarkeit + ")" : ""}`, { art: "Stabsbesetzung", bezug: b.id });
  });
}

async function uebergabe(lage, funktion) {
  const d = await sammeln(lage);
  const eig = d.offen.filter(a => a.funktion === funktion);
  const L = [einstellung("betriebsart") === "Übung" ? "ÜBUNG\n" : "", `SCHICHTÜBERGABE ${funktion}`, `Lage: ${lage.titel} · ${datumZeit(new Date())} · übergeben von ${einstellung("nutzer", "–")}`, "",
    `Offene Aufgaben dieser Funktion (${eig.length}):`, ...eig.map(a => `- #${a.nr} ${a.titel} · Frist ${datumZeit(a.frist)} · ${a.status}${a.sachstand?.length ? " · zuletzt: " + a.sachstand.at(-1).text : ""}`), "",
    `Alle überfälligen Aufgaben (${d.ueber.length}):`, ...d.ueber.map(a => `- #${a.nr} ${a.titel} (${a.funktion})`), "",
    "Offene Anforderungen:", ...d.anf.filter(a => ANF_OFFEN(a.status)).map(a => `- A${a.nr} ${a.menge || ""} ${a.was}: ${a.status}`), "",
    "Letzte Entscheidungen:", ...d.entscheidungen.slice(0, 8).map(l => `- ${datumZeit(l.zeit)} ${l.entscheidung || l.inhalt}`), "",
    "Letzte 15 Logbucheinträge:", ...d.logb.slice(0, 15).map(l => `- ${datumZeit(l.zeit)} #${l.nr} ${l.art}: ${l.inhalt}`), "",
    `Nächste Lagebesprechung: ${lage.naechsteBesprechung ? datumZeit(lage.naechsteBesprechung) : "nicht festgelegt"}`, "", "Übernommen von: ____________________  Uhrzeit: ______"].join("\n");
  const ta = h("textarea", { style: "width:100%;height:55vh;font-family:monospace;font-size:15px" }, L);
  const dlg = h("dialog", { class: "dlg", style: "max-width:900px" });
  dlg.append(h("h3", {}, "Schichtübergabe"), ta, h("div", { class: "dlg-buttons" }, h("button", { onclick: () => dlg.close() }, "Schließen"),
    h("button", { onclick: () => { const w = window.open("", "_blank"); w.document.write(`<pre style="font:13px monospace;white-space:pre-wrap">${esc(ta.value)}</pre>`); w.print(); } }, "Drucken"),
    h("button", { class: "primaer", onclick: async () => { await log(`Schichtübergabe ${funktion} erstellt`, { art: "Stabsbesetzung" }); await speichern({ typ: "bericht", lageId: lage.id, art: "Schichtübergabe", zeit: new Date().toISOString(), text: ta.value }); toast("Übergabe gespeichert", "ok"); dlg.close(); } }, "Speichern")));
  dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}

// ------------------------------------------------------------ Unterkünfte und Anlaufstellen
async function unterkuenfte(lage) {
  const rows = (await alle("kapazitaet", lage.id)).sort((a, b) => KAP_STATUS.indexOf(a.status) - KAP_STATUS.indexOf(b.status) || a.name.localeCompare(b.name));
  const pl = rows.filter(k => k.status !== "geschlossen").reduce((t, k) => t + (+k.plaetze || 0), 0), be = rows.reduce((t, k) => t + (+k.belegt || 0), 0);
  anhaengen(box, karte(h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Unterkünfte, Notunterkünfte und Anlaufstellen"), h("button", { class: "primaer", onclick: () => kapNeu(lage) }, "+ Einrichtung öffnen")),
      h("div", { class: "kacheln", style: "margin-top:8px" }, kachel(rows.filter(r => r.status === "geöffnet").length, "geöffnet"), kachel(be, "Personen untergebracht / betreut"), kachel(Math.max(0, pl - be), "freie Plätze", pl && pl - be < 20 ? "gelb" : ""))),
    ...rows.map(k => karte(h("div", { class: "zeile" }, h("b", { class: "wachsen" }, k.kennung ? blattLink("e/" + encodeURIComponent(k.kennung), k.name) : k.name), h("span", { class: "badge" }, k.status)),
      h("div", { class: "muted", style: "font-size:16px" }, `${k.ort || ""} · Plätze ${k.plaetze || "?"} · ${k.leitung ? "Leitung: " + k.leitung : ""} ${k.telefon || ""}`),
      h("div", { class: "zeile", style: "margin-top:6px" }, h("span", {}, "Belegt: ", h("b", { style: "font-size:24px" }, String(k.belegt || 0))),
        ...[-10, -1, 1, 10].map(n => h("button", { class: "klein", onclick: async () => { const alt = +k.belegt || 0; k.belegt = Math.max(0, alt + n); k.verlauf = [...(k.verlauf || []), { zeit: new Date().toISOString(), von: einstellung("nutzer", ""), belegt: k.belegt }]; if (k.plaetze && k.belegt >= +k.plaetze) k.status = "voll"; await speichern(k); await log(`${k.name}: Belegung ${alt} → ${k.belegt}`, { art: "Unterbringung", bezug: k.id }); } }, (n > 0 ? "+" : "") + n)),
        ...KAP_STATUS.map(s => h("button", { class: "klein" + (s === k.status ? " an" : ""), onclick: async () => { if (s === k.status) return; const alt = k.status; k.status = s; await speichern(k); await log(`${k.name}: ${alt} → ${s}`, { art: "Unterbringung", bezug: k.id }); } }, s))))),
    rows.length ? null : h("div", { class: "leer" }, "Noch keine Einrichtung geöffnet. Vorschläge kommen aus der Datenbasis (Unterkünfte, Anlaufstellen)."));
}

function kapNeu(lage) {
  const pool = [...(DB.kat.UNT || []), ...(DB.kat.ANL || [])];
  const wahl = h("select", {}, h("option", { value: "" }, "– frei eingeben –"), ...pool.map((r, i) => h("option", { value: i }, `${r.name} (${r.ortsgemeinde || r.ort || ""})${r.personenkapazitaet ? " · " + r.personenkapazitaet + " Plätze" : ""}`)));
  const f = { name: h("input"), ort: h("input"), plaetze: h("input", { type: "number" }), leitung: h("input"), telefon: h("input") };
  wahl.onchange = () => { const r = pool[wahl.value]; if (!r) return; f.name.value = r.name; f.ort.value = [r.strasse, r.ortsgemeinde].filter(Boolean).join(", "); f.plaetze.value = parseInt(r.personenkapazitaet) || ""; f.telefon.value = r.telefon || ""; };
  dialogFormular("Unterkunft oder Anlaufstelle öffnen", [["Aus der Datenbasis", wahl], ["Name", f.name], ["Anschrift", f.ort], ["Plätze", f.plaetze], ["Leitung vor Ort", f.leitung], ["Telefon", f.telefon]], async () => {
    if (!f.name.value.trim()) { toast("Name fehlt", "warn"); return false; }
    const k = await speichern({ typ: "kapazitaet", lageId: lage.id, ...Object.fromEntries(Object.entries(f).map(([a, b]) => [a, b.value.trim()])), status: "vorbereitet", belegt: 0, verlauf: [] });
    await log(`Einrichtung vorbereitet: ${k.name}, ${k.plaetze || "?"} Plätze`, { art: "Unterbringung", bezug: k.id });
  });
}

// ------------------------------------------------------------ Telefonbuch
let tbFilter = { text: "", art: "" };
async function telefon(lage) {
  const eigene = await alle("kontakt");
  const ausDb = [["AMT", "Verbandsgemeinde/Gemeinde"], ["BEH", "Behörde"], ["VER", "Versorger"], ["HIO", "Hilfsorganisation/THW"], ["FW", "Feuerwehr"], ["POL", "Polizei"], ["MED", "Medien"], ["NAB", "Nachbarkreis"], ["KRH", "Behörde"], ["NOT", "Sonstige"]]
    .flatMap(([k, art]) => (DB.kat[k] || []).filter(r => r.telefon || r.telefon_24h || r.stoerungsnummer_24h || r.funktions_email).map(r => ({ r, name: r.name, organisation: r.traeger_betreiber || r.unterkategorie || KATEGORIEN[k]?.label || k, art, telefon: r.telefon_24h || r.stoerungsnummer_24h || r.telefon, email: r.funktions_email || "", ort: r.ortsgemeinde || r.ort || "", quelle: "Datenbasis " + (r.pruefstatus || "") })));
  const liste = [...eigene.map(k => ({ ...k, quelle: "eigener Eintrag" })), ...ausDb];
  const q = tbFilter.text.toLowerCase();
  const tr = liste.filter(k => (!tbFilter.art || k.art === tbFilter.art) && (!q || `${k.name} ${k.organisation} ${k.ort} ${k.telefon} ${k.email}`.toLowerCase().includes(q)));
  const suche = h("input", { class: "wachsen", placeholder: "Suchen: Name, Organisation, Ort …", value: tbFilter.text, oninput: e => { tbFilter.text = e.target.value; clearTimeout(window._tbT); window._tbT = setTimeout(neu, 300); } });
  const art = sel(["", ...KONTAKT_ART], tbFilter.art, { "": "alle Arten" }); art.onchange = () => { tbFilter.art = art.value; neu(); };
  anhaengen(box, karte(h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Telefonbuch"), h("button", { class: "primaer", onclick: () => kontaktNeu() }, "+ Eigener Kontakt"),
      h("button", { onclick: () => download("Telefonbuch.csv", toCSV(tr.map(k => ({ Name: k.name, Organisation: k.organisation, Art: k.art, Telefon: k.telefon, Email: k.email, Ort: k.ort, Quelle: k.quelle }))), "text/csv") }, "CSV")),
    h("div", { class: "muted" }, "Eigene Kontakte bleiben im Stab (Browser oder Stabsserver) und werden nie veröffentlicht. Einträge aus der Datenbasis mit Prüfstatus."),
    h("div", { class: "zeile", style: "margin-top:6px" }, suche, art),
    h("table", { class: "tbl", style: "margin-top:8px" }, h("tr", {}, ...["Name", "Organisation", "Art", "Telefon", "E-Mail", "Ort", "Quelle"].map(x => h("th", {}, x))),
      ...tr.slice(0, 300).map(k => h("tr", {}, h("td", {}, k.r ? eintragLink(k.r, k.name) : k.name), h("td", {}, k.organisation || ""), h("td", {}, k.art), h("td", {}, h("a", { href: "tel:" + (k.telefon || "").replace(/[^\d+]/g, "") }, k.telefon || "")), h("td", {}, k.email ? h("a", { href: "mailto:" + k.email }, k.email) : ""), h("td", {}, k.ort || ""), h("td", { class: "muted" }, k.quelle)))),
    tr.length > 300 ? h("div", { class: "muted" }, `${tr.length - 300} weitere, bitte Suche eingrenzen.`) : null));
}
function kontaktNeu() {
  const f = { name: h("input"), organisation: h("input"), art: sel(KONTAKT_ART, "Sonstige"), telefon: h("input"), email: h("input"), ort: h("input"), bemerkung: h("input") };
  dialogFormular("Eigener Kontakt", Object.entries({ name: "Name", organisation: "Organisation / Funktion", art: "Art", telefon: "Telefon", email: "E-Mail", ort: "Ort", bemerkung: "Bemerkung" }).map(([k, l]) => [l, f[k]]), async () => {
    if (!f.name.value.trim()) { toast("Name fehlt", "warn"); return false; }
    await speichern({ typ: "kontakt", ...Object.fromEntries(Object.entries(f).map(([a, b]) => [a, b.value.trim()])) });
  });
}

// ------------------------------------------------------------ Übungs-Drehbuch mit Zeitstrahl
export async function faelligeEinlagen() {
  const lage = await aktiveLage();
  if (!lage?.uebungsbeginn || einstellung("betriebsart") !== "Übung") return [];
  const t0 = new Date(lage.uebungsbeginn).getTime();
  return (await alle("einlage", lage.id)).filter(e => e.status === "geplant" && t0 + e.tMin * 60000 <= Date.now());
}

async function einspielen(lage, e) {
  await speichern({ typ: "meldung", lageId: lage.id, zeit: new Date().toISOString(), quelle: `ÜBUNG Einlage ${e.nr}: ${e.absender || "Übungsleitung"}`, verlaesslichkeit: "unbestätigt", inhalt: `ÜBUNG: ${e.inhalt}`, einlage: e.id });
  e.status = "eingespielt"; e.eingespielt = new Date().toISOString(); await speichern(e);
  await log(`ÜBUNG Einlage ${e.nr} eingespielt an ${e.empfaenger}: ${e.inhalt}`, { art: "Übung", bezug: e.id });
}

async function drehbuch(lage) {
  const ein = (await alle("einlage", lage.id)).sort((a, b) => a.tMin - b.tMin || a.nr - b.nr);
  const t0 = lage.uebungsbeginn ? new Date(lage.uebungsbeginn).getTime() : null;
  const jetztMin = t0 ? Math.floor((Date.now() - t0) / 60000) : null;
  const imp = h("input", { type: "file", accept: ".json", style: "display:none", onchange: async ev => {
    try { const arr = JSON.parse(await ev.target.files[0].text()); let nr = ein.reduce((m, x) => Math.max(m, x.nr || 0), 0); for (const x of arr) await speichern({ typ: "einlage", lageId: lage.id, nr: ++nr, tMin: +x.tMin || 0, absender: x.absender || "", empfaenger: x.empfaenger || "", inhalt: x.inhalt || "", erwartet: x.erwartet || "", stufe: x.stufe || "normal", status: "geplant" }); toast(`${arr.length} Einlagen übernommen`, "ok"); } catch (e) { toast("Datei nicht lesbar: " + e.message, "warn"); }
  } });
  anhaengen(box, karte(h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Übungs-Drehbuch"),
      h("button", { class: "primaer", onclick: () => einlageBearbeiten(lage, null, ein) }, "+ Einlage"),
      h("button", { onclick: () => imp.click() }, "Drehbuch laden"), imp,
      h("button", { onclick: () => download(`Drehbuch_${lage.titel.replace(/\W+/g, "_")}.json`, JSON.stringify(ein.map(({ tMin, absender, empfaenger, inhalt, erwartet, stufe }) => ({ tMin, absender, empfaenger, inhalt, erwartet, stufe })), null, 1)) }, "Drehbuch speichern")),
    h("div", { class: "muted" }, "Die Übungsleitung plant Einlagen mit Zeitpunkt ab Übungsbeginn (T + Minuten). In der Betriebsart Übung erinnert das Portal an fällige Einlagen; „Einspielen“ legt sie als unbestätigte Meldung mit Kennzeichen ÜBUNG in die Lage. Verschieben verschiebt auf Wunsch alle folgenden mit."),
    h("div", { class: "zeile", style: "margin-top:8px" },
      t0 ? h("span", {}, `Übungsbeginn ${datumZeit(t0)} · jetzt T+${jetztMin} min`) : h("span", { class: "muted" }, "Übung nicht gestartet."),
      h("button", { onclick: async () => { lage.uebungsbeginn = new Date().toISOString(); await speichern(lage); await log("ÜBUNG gestartet (Drehbuch T = 0)", { art: "Übung" }); if (einstellung("betriebsart") !== "Übung") toast("Hinweis: Betriebsart oben auf Übung stellen", "warn", 6000); } }, t0 ? "Neu starten (T = jetzt)" : "Übung starten (T = jetzt)"),
      t0 ? h("button", { onclick: async () => { lage.uebungsbeginn = null; await speichern(lage); await log("ÜBUNG beendet", { art: "Übung" }); } }, "Übung beenden") : null)),
    karte(h("h3", { style: "margin-top:0" }, "Zeitstrahl"),
      ...(ein.length ? ein.map(e => {
        const faellig = t0 && e.status === "geplant" && e.tMin <= jetztMin;
        return h("div", { class: "aufgabe", style: `padding:6px 10px;${faellig ? "border-left-color:var(--rot);background:var(--rotbg)" : e.status !== "geplant" ? "opacity:.6" : ""}` },
          h("div", { class: "zeile" }, h("b", {}, `T+${e.tMin}`), t0 ? h("span", { class: "muted" }, zeit(t0 + e.tMin * 60000)) : null, h("span", { class: "wachsen" }, `${e.nr}. ${e.absender || "Übungsleitung"} → ${e.empfaenger || "Stab"}${e.stufe && e.stufe !== "normal" ? " · " + e.stufe : ""}`), h("span", { class: "badge" }, e.status + (e.eingespielt ? " " + zeit(e.eingespielt) : ""))),
          h("div", {}, e.inhalt), e.erwartet ? h("div", { class: "muted", style: "font-size:16px" }, "Erwartete Reaktion: " + e.erwartet) : null,
          h("div", { class: "zeile", style: "margin-top:4px" },
            e.status === "geplant" ? h("button", { class: "klein" + (faellig ? " primaer" : ""), onclick: () => einspielen(lage, e) }, "Jetzt einspielen") : null,
            ...[-5, 5, 15].map(n => h("button", { class: "klein", onclick: async () => { const alle_ = await rueckfrage("Alle folgenden Einlagen mitverschieben?", { ja: "Ja, alle folgenden", nein: "Nur diese" }); for (const x of ein) if (x === e || (alle_ && x.tMin > e.tMin && x.status === "geplant")) { x.tMin = Math.max(0, x.tMin + n); await speichern(x, { still: true }); } neu(); } }, (n > 0 ? "+" : "") + n + " min")),
            e.status === "geplant" ? h("button", { class: "klein", onclick: async () => { e.status = "entfallen"; await speichern(e); await log(`ÜBUNG Einlage ${e.nr} entfallen`, { art: "Übung" }); } }, "entfällt") : null,
            h("button", { class: "klein", onclick: () => einlageBearbeiten(lage, e, ein) }, "Bearbeiten")));
      }) : [h("div", { class: "leer" }, "Noch keine Einlagen.")])));
}

function einlageBearbeiten(lage, e, ein) {
  const neuE = !e;
  e = e || { typ: "einlage", lageId: lage.id, status: "geplant", stufe: "normal", tMin: (ein.at(-1)?.tMin || 0) + 10 };
  const f = { tMin: h("input", { type: "number", value: e.tMin }), absender: h("input", { value: e.absender || "", placeholder: "z. B. Bürger, Polizei, VG Kirchen, Presse" }), empfaenger: sel(FUNKTIONEN, e.empfaenger || "Koordinierungsgruppe: Lage und Dokumentation"),
    inhalt: h("textarea", {}, e.inhalt || ""), erwartet: h("input", { value: e.erwartet || "" }), stufe: sel(["leicht", "normal", "schwer"], e.stufe) };
  dialogFormular(neuE ? "Neue Einlage" : `Einlage ${e.nr}`, [["Zeitpunkt T + Minuten", f.tMin], ["Absender (gespielt)", f.absender], ["Empfänger", f.empfaenger], ["Inhalt der Einlage", f.inhalt], ["Erwartete Reaktion des Stabs", f.erwartet], ["Schwierigkeit", f.stufe]], async () => {
    if (!f.inhalt.value.trim()) { toast("Inhalt fehlt", "warn"); return false; }
    Object.assign(e, { tMin: +f.tMin.value || 0, absender: f.absender.value.trim(), empfaenger: f.empfaenger.value, inhalt: f.inhalt.value.trim(), erwartet: f.erwartet.value.trim(), stufe: f.stufe.value });
    if (neuE) e.nr = ein.reduce((m, x) => Math.max(m, x.nr || 0), 0) + 1;
    await speichern(e);
  });
}
