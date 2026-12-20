// Stabsportal Version 2: Start, Kopfleiste, Menü links, Seitenwechsel, Anmeldung (Name und Einheit),
// Hinweisglocke, Seiten als verschiebbare Fenster. Die Fachseiten liegen in den view_*-Modulen.
import { $, $$, h, zeit, toast, eingabe, debounce, lsGet, lsSet } from "./util.js";
import * as store from "./store.js";
import * as db from "./datenbasis.js";
import { neueLage, log, aktiveLageId, aktiveLage } from "./lagebuch.js";
import { EINHEITEN, einheitVon } from "./analyse.js";
import * as vArbeit from "./arbeitsplatz.js";
import * as vLage from "./view_lage.js";
import * as vAufgaben from "./view_aufgaben.js";
import * as vLogbuch from "./view_logbuch.js";
import * as vKarte from "./view_karte.js";
import * as vExtern from "./view_extern.js";
import * as vFragen from "./view_fragen.js";
import * as vDaten from "./view_daten.js";
import * as vEinst from "./view_einstellungen.js";
import * as vSzen from "./view_szenarien.js";
import * as vStab from "./view_stab.js";
import * as vKomm from "./view_kommunikation.js";
import * as vWissen from "./view_lagewissen.js";
import * as vHilfe from "./view_hilfe.js";
import * as vUebung from "./view_uebung.js";
import * as vPlan from "./view_einsatzplan.js";
import * as vPersonal from "./view_personal.js";
import * as uebung from "./uebung.js";
import * as fw from "./fruehwarnung.js";
import * as erinnerung from "./erinnerung.js";
import * as assistent from "./assistent.js";
import * as aw from "./auswirkungen.js";
import { meineEinheit, offen as aufgabeOffen, einheitDer, ueberfaellig } from "./aufgabe.js";
import { aufgabeOeffnen, hinweisElement } from "./aufgabe_fenster.js";
import { fenster, fensterOffen, dialogeEinrichten, tabellenEinrichten } from "./fenster.js";
import * as kasten from "./kasten.js";
import * as datenblatt from "./datenblatt.js";
import { berechnen as lagestufeBerechnen, skalaElement } from "./lagestufe.js";

// ---------------------------------------------------------------- Symbole (eigene Strichzeichnungen)
const ICON = {
  menue: "M4 6h16M4 12h16M4 18h16",
  arbeitsplatz: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  aufgaben: "M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11",
  karte: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  lage: "M12 3v10M8 9l4 4 4-4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4",
  lagewissen: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 0 2 2h13M8 7h7M8 11h7",
  extern: "M7 16a4 4 0 1 1 1-7.9A5 5 0 0 1 18 9a3.5 3.5 0 0 1 0 7M8 19v2M12 19v2M16 19v2",
  lagebericht: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7",
  logbuch: "M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4",
  kommunikation: "M4 10v4h3l7 4V6l-7 4zM17 9a4 4 0 0 1 0 6",
  anforderungen: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  stabsbetrieb: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6",
  uebung: "M5 21V4M5 4h12l-3 4 3 4H5",
  einsatzplan: "M8 4h8v3H8zM6 5H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-1M8 12l2 2 4-4M8 17h8",
  personal: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19a5.5 5.5 0 0 1 11 0M15 5h6M15 9h6M15 13h6M15 17h6",
  szenarien: "M6 3v12M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9c0 5-12 3-12 6",
  daten: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  fragen: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  einstellungen: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
  hilfe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17v.5",
  glocke: "M6 16v-5a6 6 0 1 1 12 0v5l2 2H4zM10 21a2 2 0 0 0 4 0",
  chat: "M4 5h16v11H9l-5 4z",
  fenster: "M4 8h12v12H4zM8 8V4h12v12h-4",
};
const icon = name => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.innerHTML = `<path d="${ICON[name] || ICON.hilfe}"/>`; return s; };

// ---------------------------------------------------------------- Menü
const MENUE = [
  { gruppe: "Meine Arbeit", punkte: [
    { key: "arbeitsplatz", name: "Mein Arbeitsplatz", modul: vArbeit, tipp: "Was muss ich tun, was habe ich getan, was kommt auf mich zu, wie ist der Stand" },
    { key: "aufgaben", name: "Aufgabentafel", modul: vAufgaben, tipp: "Alle Einheiten mit ihren Aufgaben oder nur die eigene Einheit" },
    { key: "karte", name: "Karte", modul: vKarte, voll: true, tipp: "Lagekarte: zeichnen und beschreiben, Aufgaben, Einrichtungen, Brücken, Hochwasserflächen" } ] },
  { gruppe: "Lage", punkte: [
    { key: "lage", name: "Lagebild, Meldungen", modul: vLage, tipp: "Meldung erfassen, auswerten, Prognose, Lagestufe" },
    { key: "lagewissen", name: "Lagewissen", modul: vWissen, tipp: "Alles, was der Stab zu dieser Lage weiß, an einer Stelle" },
    { key: "extern", name: "Wetter und Pegel", modul: vExtern, tipp: "Im Ernstfall Livedaten der amtlichen Dienste, in der Übung fiktive Werte" },
    { key: "lagebericht", name: "Lagebericht", modul: vStab, opts: { teile: ["lagebericht"] }, tipp: "Lagebericht mit Fortschreibung, erledigten Aufgaben und Kosten" },
    { key: "logbuch", name: "Stabstagebuch", modul: vLogbuch, tipp: "Lückenloses Tagebuch aller Einträge, Entscheidungen und Änderungen" } ] },
  { gruppe: "Stab", punkte: [
    { key: "kommunikation", name: "Warnung und Presse", modul: vKomm, tipp: "Texte für Bevölkerung, Presse und soziale Medien mit Freigabe" },
    { key: "anforderungen", name: "Anforderungen, Kosten", modul: vStab, opts: { teile: ["anforderungen", "kosten"] }, tipp: "Kräfte und Gerät anfordern, Angebote, Kostenrechner, Kostensätze" },
    { key: "stabsbetrieb", name: "Stabsbetrieb", modul: vStab, opts: { teile: ["cockpit", "besetzung", "unterkuenfte", "telefon"] }, tipp: "Überblick der Leitung, Besetzung und Schichtübergabe, Unterkünfte, Telefonbuch" },
    { key: "personal", name: "Stabspersonal", modul: vPersonal, tipp: "Mitglieder des Stabes mit Erreichbarkeit und Qualifikation, Schichtplan der Lage, Einsätze je Person" } ] },
  { gruppe: "Vorbereitung", punkte: [
    { key: "einsatzplan", name: "Einsatzpläne", modul: vPlan, tipp: "Musterszenarien je Ort: Aufgaben je Einheit, Versorgungspunkte, Kräfte, Bedarf, Kontakte, PDF" },
    { key: "uebung", name: "Übungen", modul: vUebung, tipp: "Übungsszenarien mit fiktiven Werten, die sich jedes Mal anders entwickeln" },
    { key: "szenarien", name: "Was-wäre-wenn", modul: vSzen, tipp: "Auswirkungen von Hochwasser, Sperrungen und Ausfällen durchrechnen" },
    { key: "daten", name: "Datenbasis", modul: vDaten, tipp: "Stand und Aktualisierung der Datenbasis" },
    { key: "fragen", name: "Abfragen", modul: vFragen, tipp: "Gezielte Abfragen an die Datenbasis" } ] },
  { gruppe: "System", punkte: [
    { key: "einstellungen", name: "Einstellungen", modul: vEinst, tipp: "Arbeitsplatz, Sicherung, Lagen verwalten, Stabsserver, KI" },
    { key: "hilfe", name: "Hilfe", modul: vHilfe, tipp: "So funktioniert das Programm, Schritt für Schritt" } ] },
];
const PUNKTE = Object.fromEntries(MENUE.flatMap(g => g.punkte.map(p => [p.key, { ...p, gruppe: g.gruppe }])));
// Frühere Namen und Aufrufe aus den Fachseiten auf das neue Menü abbilden
function schluessel(name, opts = {}) {
  if (PUNKTE[name]) return name;
  if (name === "einheit") return "arbeitsplatz";
  if (name === "stab") { const t = opts.teil; return t === "lagebericht" ? "lagebericht" : ["anforderungen", "kosten"].includes(t) ? "anforderungen" : t === "drehbuch" ? "uebung" : "stabsbetrieb"; }
  return "arbeitsplatz";
}

let aktuell = null, kastenAus = null;
const seitenFenster = new Map();   // key -> { f, punkt } für Seiten, die als Fenster gelöst sind

export function zeige(name, opts = {}) {
  const key = schluessel(name, opts), p = PUNKTE[key];
  // Dasselbe Modul kann nur einmal gezeichnet sein: ein gelöstes Fenster wird dafür geschlossen
  for (const [k, w] of seitenFenster) if (w.punkt.modul === p.modul) { w.f.schliessen(); seitenFenster.delete(k); }
  aktuell = key;
  $$("#menue .mp").forEach(b => b.classList.toggle("aktiv", b.dataset.key === key));
  const gruppe = $(`#menue .mp[data-key="${key}"]`)?.closest(".mg"); if (gruppe?.classList.contains("zu")) { gruppe.classList.remove("zu"); gruppenMerken(); }
  const main = $("#inhalt"), box = $("#seite");
  main.classList.toggle("voll", !!p.voll); main.scrollTop = 0;
  box.innerHTML = "";
  const kopf = $("#seitenkopf"); kopf.innerHTML = "";
  kopf.append(...[h("span", { class: "pfad" }, icon(key), p.gruppe, " › ", h("b", {}, p.name)), h("span", { class: "tipp" }, p.tipp || ""),
    p.voll ? null : h("button", { title: "Kästen dieser Seite ein- und ausblenden, alle auf- oder zuklappen, Standard wiederherstellen", onclick: e => kasten.ansichtMenue($("#seite"), key, e.currentTarget) }, "⚙ Ansicht"),
    p.voll ? null : h("button", { title: "Diese Seite als PDF mit Wappen und Erstellungsdatum", onclick: async () => { const P = await import("./pdf.js"); P.pdfAusElement($("#seite"), p.name); } }, "PDF"),
    p.voll ? null : h("button", { title: "Diese Seite als verschiebbares Fenster lösen. So lassen sich zwei Seiten nebeneinander nutzen.", onclick: () => alsFenster(key) }, "⧉ als Fenster"),
    h("button", { title: "Hilfe zu dieser Seite", onclick: () => assistent.oeffnen(`Wie funktioniert „${p.name}“?`) }, "? Hilfe")].filter(Boolean));
  if (location.hash !== "#" + key) history.replaceState(null, "", "#" + key);
  document.title = `${p.name} · Stabsportal`;
  // Jede Seite bekommt einen eigenen Behälter. Verlässt man die Seite, hängt er nicht mehr im Dokument;
  // daran erkennen die Ansichten, dass sie nicht mehr neu zeichnen dürfen.
  const seite = h("div", { class: "seiteninhalt", "data-seite": key }); box.append(seite);
  kastenAus?.(); kastenAus = null;
  Promise.resolve(p.modul.render(seite, { ...(p.opts || {}), ...opts })).catch(e => { console.error(e); seite.append(h("div", { class: "alarm" }, "Fehler beim Anzeigen: " + e.message)); })
    .then(() => { if (seite.isConnected && !p.voll && key !== "arbeitsplatz") kastenAus = kasten.einrichten(seite, key, p.name); });
}

// Seite als schwebendes Fenster (verschieben, Größe ändern, einklappen). Die Hauptfläche zeigt dann den Arbeitsplatz.
function alsFenster(key) {
  const p = PUNKTE[key]; if (!p || p.voll) return;
  if (aktuell && PUNKTE[aktuell].modul === p.modul) { aktuell = null; $("#seite").innerHTML = ""; }
  for (const [k, w] of seitenFenster) if (w.punkt.modul === p.modul) { w.f.schliessen(); seitenFenster.delete(k); }
  const box = h("div", { class: "seite-im-fenster" });
  const f = fenster({ id: "seite." + key, titel: p.name, inhalt: box, breite: Math.min(900, window.innerWidth - 120), hoehe: Math.min(760, window.innerHeight - 120), onClose: () => seitenFenster.delete(key) });
  seitenFenster.set(key, { f, punkt: p });
  Promise.resolve(p.modul.render(box, { ...(p.opts || {}) })).catch(e => box.append(h("div", { class: "alarm" }, "Fehler: " + e.message))).then(() => { if (key !== "arbeitsplatz") kasten.einrichten(box, key, p.name); });
  if (!aktuell) zeige(key === "arbeitsplatz" ? "aufgaben" : "arbeitsplatz");
}

const gruppenZu = () => { try { return JSON.parse(lsGet("menue.gruppen") || "{}"); } catch { return {}; } };
function gruppenMerken() { lsSet("menue.gruppen", JSON.stringify(Object.fromEntries($$("#menue .mg").map(g => [g.dataset.g, g.classList.contains("zu")])))); }
function menueBauen() {
  const nav = $("#menue"), zu = gruppenZu(); nav.innerHTML = "";
  for (const g of MENUE) {
    nav.append(h("div", { class: "mg" + (zu[g.gruppe] ? " zu" : ""), "data-g": g.gruppe },
      h("button", { class: "mg-titel", title: "Gruppe auf- oder zuklappen", onclick: e => { e.currentTarget.parentElement.classList.toggle("zu"); gruppenMerken(); } }, g.gruppe),
      ...g.punkte.map(p => h("button", { class: "mp", "data-key": p.key, title: `${p.name}: ${p.tipp}`, onclick: e => { if (e.target.closest(".mp-fenster")) return; zeige(p.key); } },
        icon(p.key), h("span", { class: "mp-name" }, p.name), h("span", { class: "zahl", "data-zahl": p.key }),
        p.voll ? null : h("span", { class: "mp-fenster", role: "button", title: "Als verschiebbares Fenster öffnen", onclick: () => alsFenster(p.key) }, "⧉")))));
  }
  nav.append(h("div", { class: "menue-fuss", id: "speicherstatus" }));
  $("#app").classList.toggle("menue-zu", lsGet("menue.zu") === "1");
}

// Zähler im Menü und an der Glocke
const zahlen = debounce(async () => {
  const lageId = aktiveLageId(), meine = meineEinheit();
  const aufg = lageId ? await store.alle("aufgabe", lageId) : [];
  const off = aufg.filter(aufgabeOffen), mein = off.filter(a => einheitDer(a) === meine);
  const setze = (k, n, cls = "") => { const el = $(`[data-zahl="${k}"]`); if (el) { el.textContent = n || ""; el.className = "zahl " + cls; } };
  setze("arbeitsplatz", mein.length, mein.some(ueberfaellig) ? "rot" : "gelb");
  setze("aufgaben", off.length);
  const anf = lageId ? (await store.alle("anfrage", lageId)).filter(q => q.status === "offen" && q.an === meine).length : 0;
  const hw = meine ? aw.fuerEinheit(meine, { nurNeu: true }) : [];
  const g = $("#hinweisKnopf .zahl"); if (g) { g.textContent = hw.length + anf || ""; g.className = "zahl" + (hw.some(x => x.stufe >= 3) ? " rot" : ""); }
  setze("uebung", (await aktiveLage())?.uebungLauf?.aktiv ? "läuft" : "", "rot");
}, 350);

// ---------------------------------------------------------------- Kopfleiste
async function lagewahlFuellen() {
  const sel = $("#lagewahl");
  const lagen = (await store.alle("lage")).sort((a, b) => (b.beginn || "").localeCompare(a.beginn || ""));
  sel.innerHTML = "";
  if (!lagen.length) sel.append(h("option", { value: "" }, "– keine Lage angelegt –"));
  for (const l of lagen) sel.append(h("option", { value: l.id, selected: l.id === aktiveLageId() }, `${l.uebung ? "ÜBUNG: " : ""}${l.titel}${l.status === "beendet" ? " (beendet)" : ""}`));
  sel.append(h("option", { value: "__neu" }, "+ Neue Lage anlegen …"), h("option", { value: "__uebung" }, "+ Übung starten …"));
  if (!aktiveLageId() && lagen[0]) store.setzeEinstellung("aktiveLage", lagen[0].id);
}

let skalaTimer = null;
async function kopfSkala() {
  clearTimeout(skalaTimer); skalaTimer = setTimeout(kopfSkala, 60000);
  const box = $("#kopfskala"); if (!box) return;
  try {
    const lage = await aktiveLage();
    const s = await lagestufeBerechnen(lage);
    box.innerHTML = "";
    box.append(skalaElement(s.wert, { klein: true, titel: `Lagestufe${s.manuell ? " (festgesetzt)" : ""}`, onclick: () => zeige("lage") }));
  } catch (e) { console.warn("Lageskala", e); }
}

function kopfAktualisieren() {
  const ba = store.einstellung("betriebsart", "Vorsorge");
  $("#betriebsart").value = ba;
  $("#uebungsband").hidden = ba !== "Übung";
  document.body.classList.toggle("ist-uebung", ba === "Übung");
  const name = store.einstellung("nutzer", ""), e = einheitVon(meineEinheit());
  const pk = $("#profilKnopf"); pk.innerHTML = ""; pk.classList.toggle("fehlt", !e);
  pk.append(h("span", { class: "kreis", style: `background:${e?.farbe || "#8b96a3"}` }, e ? e.id.slice(0, 3) : "?"),
    h("span", { class: "ptext" }, h("b", {}, name || "Name fehlt"), h("small", { class: "lang" }, e ? e.name : "Einheit festlegen"), h("small", { class: "kurz" }, e ? e.kurz || e.name : "Einheit festlegen")));
  const s = store.server, fuss = $("#speicherstatus"); if (!fuss) return;
  fuss.innerHTML = "";
  fuss.append(h("div", {}, h("span", { class: "punkt", style: `background:${s.aktiv ? (s.fehler ? "#e0a000" : "#3fb950") : "#8b96a3"}` }), s.aktiv ? (s.fehler ? "Stabsserver gestört" : "Stabsserver verbunden (Mehrplatz)") : "Einzelplatz: Speicher in diesem Browser"),
    h("div", { style: db.DB.geladen ? "" : "color:#ffb4a9;font-weight:700" }, db.DB.geladen ? `Datenbasis Stand ${db.DB.meta?.gepackt ? String(db.DB.meta.gepackt).slice(0, 10).split("-").reverse().join(".") : "unbekannt"} · Version 2.2` : "Datenbasis fehlt · Version 2.2"));
}

// ---------------------------------------------------------------- Anmeldung: Name und Einheit des Arbeitsplatzes
export function profil() {
  return new Promise(resolve => {
    let einheit = meineEinheit();
    const alt = { name: store.einstellung("nutzer", ""), einheit };
    const name = h("input", { value: alt.name, placeholder: "zum Beispiel M. Schmidt", autocomplete: "off" });
    const funktion = h("select");
    const fuelle = () => { const e = einheitVon(einheit); funktion.innerHTML = ""; funktion.append(h("option", { value: "" }, "– ohne Angabe –"), ...(e?.funktionen || []).map(f => h("option", { selected: f === store.einstellung("funktion", "") }, f))); };
    const wahl = h("div", { class: "einheitwahl" }, ...EINHEITEN.map(e => h("button", { type: "button", "data-id": e.id, style: `--ef:${e.farbe}`, class: e.id === einheit ? "an" : "",
      onclick: () => { einheit = e.id; wahl.querySelectorAll("button").forEach(b => b.classList.toggle("an", b.dataset.id === e.id)); fuelle(); } }, h("b", {}, e.name), h("small", {}, e.zweck))));
    fuelle();
    const d = h("dialog", { class: "dlg dlg-breit" });
    const fertig = async () => {
      if (!name.value.trim()) { toast("Bitte den Namen eintragen. Er steht in jedem Eintrag des Stabstagebuchs.", "warn"); name.focus(); return; }
      if (!einheit) { toast("Bitte die Stabseinheit wählen, für die dieser Platz arbeitet.", "warn"); return; }
      store.setzeEinstellung("nutzer", name.value.trim()); store.setzeEinstellung("meineEinheit", einheit); store.setzeEinstellung("funktion", funktion.value);
      if ((alt.einheit !== einheit || alt.name !== name.value.trim()) && aktiveLageId()) await log(`Arbeitsplatz: ${name.value.trim()} arbeitet für die Einheit „${einheitVon(einheit).name}“${funktion.value ? " (" + funktion.value + ")" : ""}${alt.einheit && alt.einheit !== einheit ? `, vorher „${einheitVon(alt.einheit)?.name}“` : ""}.`, { art: "Stabsbetrieb" });
      d.close(); kopfAktualisieren(); zahlen(); if (alt.einheit !== einheit) zeige(aktuell || "arbeitsplatz"); resolve(true);
    };
    d.append(h("h3", {}, "Wer arbeitet an diesem Platz?"),
      h("p", { class: "muted", style: "margin-top:0" }, "Jeder sieht alle Aufgaben. Anlegen und bearbeiten können Sie nur Aufgaben Ihrer eigenen Einheit. Andere Einheiten erreichen Sie über eine Anfrage. Jeder Wechsel der Einheit steht im Stabstagebuch."),
      h("label", {}, "Name"), name,
      h("label", {}, "Stabseinheit dieses Arbeitsplatzes"), wahl,
      h("label", {}, "Funktion im Stab (freiwillig)"), funktion,
      h("p", { class: "muted" }, "Schrift größer oder kleiner: Taste Strg zusammen mit + oder −. Die Aufteilung des Bildschirms passt sich an."),
      h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => { d.close(); resolve(false); } }, "Abbrechen"), h("button", { type: "button", class: "primaer", onclick: fertig }, "Übernehmen")));
    d.addEventListener("close", () => d.remove());
    document.body.append(d); d.showModal(); if (!alt.name) name.focus();
  });
}

// ---------------------------------------------------------------- Hinweisglocke
function hinweisFenster() {
  let umfang = "meine";
  const box = h("div");
  const zeichne = () => {
    const meine = meineEinheit(), st = aw.aktuell();
    const liste = umfang === "meine" && meine ? aw.fuerEinheit(meine) : [...st.hinweise].sort((a, b) => b.stufe - a.stufe);
    box.innerHTML = "";
    box.append(h("div", { class: "zeile", style: "margin-bottom:8px" },
      h("div", { class: "umschalter klein" }, ...[["meine", "meine Einheit"], ["alle", "alle Einheiten"]].map(([v, t]) => h("button", { class: umfang === v ? "an" : "", onclick: () => { umfang = v; zeichne(); } }, t))),
      h("span", { class: "wachsen muted" }, st.zeit ? `geprüft ${zeit(new Date(st.zeit))} Uhr` : "wird geprüft …"),
      liste.some(x => !aw.istGelesen(x)) ? h("button", { class: "klein", onclick: async () => { await aw.alsGelesen(liste.map(x => x.id)); zeichne(); zahlen(); } }, "alle gelesen") : null));
    if (!aktiveLageId()) box.append(h("div", { class: "muted" }, "Keine Lage aktiv."));
    else if (!liste.length) box.append(h("div", { class: "muted kachel-leer" }, "Keine Hinweise. Das Programm prüft laufend Orte, Lieferwege, Sperrungen, Abhängigkeiten, Fristen und Anfragen."));
    for (const x of liste) box.append(hinweisElement(x));
  };
  zeichne();
  const ab = aw.beiAenderung(zeichne);
  fenster({ id: "hinweise", titel: "Hinweise und Auswirkungen", inhalt: box, breite: 560, hoehe: 620, onClose: ab });
}

// ---------------------------------------------------------------- Start
async function start() {
  if (!store.einstellung("betriebsart")) store.setzeEinstellung("betriebsart", "Vorsorge");
  await store.oeffnen();
  if (store.nurFluechtig && !window.STABSPORTAL_DEMO) toast("Dieser Browser erlaubt keine dauerhafte Speicherung. Eingaben gehen beim Schließen verloren. Bitte Stabsserver nutzen oder Lagestand regelmäßig sichern.", "warn", 12000);
  await db.ausCacheLaden().catch(e => console.warn(e));
  // Datenblatt als eigene Seite (Verknüpfung in neuem Tab geöffnet): nur das Blatt zeigen, das übrige Programm startet nicht
  datenblatt.einrichten();
  if (location.hash.startsWith("#blatt/") && db.DB.geladen && await datenblatt.einzelseite(location.hash.slice(7))) return;

  $("#menueKnopf").append(icon("menue"));
  $("#hinweisKnopf").append(icon("glocke"), h("span", { class: "lk-text" }, "Hinweise"), h("span", { class: "zahl" }));
  $("#assistentKnopf").append(icon("chat"), h("span", { class: "lk-text" }, "Assistent"));
  menueBauen();
  await lagewahlFuellen();
  kopfAktualisieren();
  window.stabsportal = { zeige, profil, assistent: f => assistent.oeffnen(f), aufgabeOeffnen, fruehwarnungNeu: fw.neuPlanen, alsFenster, blatt: datenblatt.oeffnen };

  setInterval(() => { $("#uhr").textContent = zeit() + " Uhr"; }, 1000);
  $("#uhr").textContent = zeit() + " Uhr";
  const main = $("#inhalt");
  // --frei = Höhe der Arbeitsfläche, --kopf-unten = Unterkante der Kopfleiste (ein Fenster über den ganzen Bildschirm beginnt darunter, das Band ÜBUNG bleibt sichtbar)
  const frei = () => { document.documentElement.style.setProperty("--frei", main.clientHeight + "px"); document.documentElement.style.setProperty("--kopf-unten", Math.round($("#leiste").getBoundingClientRect().bottom) + "px"); };
  new ResizeObserver(frei).observe(main); new ResizeObserver(frei).observe($("#leiste")); frei();

  $("#menueKnopf").addEventListener("click", () => { const zu = $("#app").classList.toggle("menue-zu"); lsSet("menue.zu", zu ? "1" : "0"); });
  $("#profilKnopf").addEventListener("click", () => profil());
  $("#hinweisKnopf").addEventListener("click", () => fensterOffen("hinweise") ? fensterOffen("hinweise").schliessen() : hinweisFenster());
  $("#assistentKnopf").addEventListener("click", () => assistent.oeffnen());
  $("#betriebsart").addEventListener("change", async e => {
    const alt = store.einstellung("betriebsart"), neu = e.target.value, lage = await aktiveLage();
    if (lage?.uebung && neu !== "Übung") { toast("Diese Lage ist eine Übung. Für den Ernstfall bitte oben eine andere Lage wählen oder eine neue anlegen.", "warn", 8000); e.target.value = "Übung"; return; }
    store.setzeEinstellung("betriebsart", neu);
    await log(`Betriebsart geändert: ${alt || "–"} → ${neu}`, { art: "Betriebsart" });
    if (neu === "Übung") toast("ÜBUNG: Das Programm arbeitet jetzt nur mit fiktiven Werten. Es werden keine Livedaten abgerufen.", "info", 8000);
    kopfAktualisieren(); fw.neuPlanen(); uebung.pruefen(); zeige(aktuell || "arbeitsplatz");
  });
  $("#lagewahl").addEventListener("change", async e => {
    if (e.target.value === "__uebung") { await lagewahlFuellen(); zeige("uebung"); return; }
    if (e.target.value === "__neu") {
      const t = await eingabe("Titel der neuen Lage, zum Beispiel „Hangrutsch B 62 Betzdorf–Kirchen“", "", { ok: "Lage anlegen" });
      if (t?.trim()) { if (store.einstellung("betriebsart") === "Übung") store.setzeEinstellung("betriebsart", "Vorsorge"); await neueLage(t.trim()); }
      await lagewahlFuellen();
    } else {
      store.setzeEinstellung("aktiveLage", e.target.value);
      const lage = await aktiveLage(), ba = store.einstellung("betriebsart");
      // Übungslagen laufen immer in der Betriebsart Übung, echte Lagen nie
      if (lage?.uebung && ba !== "Übung") { store.setzeEinstellung("betriebsartVorUebung", ba); store.setzeEinstellung("betriebsart", "Übung"); }
      if (lage && !lage.uebung && ba === "Übung") store.setzeEinstellung("betriebsart", store.einstellung("betriebsartVorUebung", "Vorsorge") || "Vorsorge");
    }
    kopfAktualisieren(); fw.neuPlanen(); uebung.pruefen(); zeige(aktuell || "arbeitsplatz");
  });

  let skalaWarte = null;
  store.onChange(typ => {
    if (["aufgabe", "auswertung", "lagedaten", "lage", "einstellungen", "*"].includes(typ)) { clearTimeout(skalaWarte); skalaWarte = setTimeout(kopfSkala, 400); }
    if (typ === "lage" || typ === "*") lagewahlFuellen();
    if (["einstellungen", "server", "*"].includes(typ)) kopfAktualisieren();
    if (["aufgabe", "anfrage", "lage", "einstellungen", "*"].includes(typ)) zahlen();
    if (["einstellungen", "server"].includes(typ)) return;
    const v = aktuell && PUNKTE[aktuell].modul; v?.aktualisieren?.(typ);
    for (const w of seitenFenster.values()) w.punkt.modul.aktualisieren?.(typ);
  });
  let ersteRechnung = true;
  aw.beiAenderung(st => {
    zahlen();
    const meine = meineEinheit();
    if (!ersteRechnung) for (const x of (st.neuRot || []).filter(x => !meine || x.einheiten.includes(meine)).slice(0, 2)) toast("⚠ " + x.titel, "fehler", 10000);
    ersteRechnung = false;
  });

  // Brücken für Analyse und Karte (statische Datei, unabhängig von der Datenbasis)
  fetch("daten/bruecken.json").then(r => r.ok ? r.json() : null).then(d => { if (d) db.DB.bruecken = d.bruecken; }).catch(() => {});
  dialogeEinrichten(); tabellenEinrichten(document.body);
  window.addEventListener("hashchange", () => {
    const k = location.hash.slice(1);
    if (k.startsWith("blatt/")) { history.replaceState(null, "", "#" + (aktuell || "arbeitsplatz")); datenblatt.oeffnen(k.slice(6)); }
    else if (PUNKTE[k] && k !== aktuell) zeige(k);
  });

  const lage = await aktiveLage();
  if (lage?.uebung && store.einstellung("betriebsart") !== "Übung") { store.setzeEinstellung("betriebsart", "Übung"); kopfAktualisieren(); }
  const ziel = location.hash.slice(1);
  zeige(!db.DB.geladen ? "daten" : PUNKTE[ziel] ? ziel : "arbeitsplatz");
  if (!meineEinheit() || !store.einstellung("nutzer")) setTimeout(profil, 300);
  fw.neuPlanen(); erinnerung.starten(); aw.starten(); uebung.starten(); kopfSkala(); zahlen();
  // Offline-Betrieb: Seite und Daten nach dem ersten Aufruf im Browser vorhalten
  if ("serviceWorker" in navigator && !window.STABSPORTAL_DEMO && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1"))
    navigator.serviceWorker.register("sw.js").catch(e => console.warn("Offline-Speicher nicht verfügbar", e));
}

start();
