// Fragen an den Assistenten (KI mit Datenbasis-Werkzeugen) bzw. Suche in der Datenbasis ohne KI
import { anhaengen, eintragLink, blattLink } from "./util.js";
import { h, md, datumZeit, toast, zeit, norm, sprachKnopf } from "./util.js";
import { alle, speichern, einstellung } from "./store.js";
import { DB, suche, orteErkennen, kurzprofil, eintragText } from "./datenbasis.js";
import { kiVerfuegbar, fragen } from "./ki.js";
import { aktiveLageId, log } from "./lagebuch.js";
import { PRIO, einheitVon } from "./analyse.js";
import * as A from "./aufgabe.js";

let box, laeuft = false;
const SCHNELL = [
  "Welche Pflegeheime und Krankenhäuser liegen in Wissen und wie viele Plätze haben sie?",
  "Welche Unternehmen in der Nähe von Kirchen (Sieg) haben Bagger oder Radlader?",
  "Wie ist die Wetter- und Pegellage für die nächsten 24 Stunden? Ruf die amtlichen Daten ab.",
  "Erstelle aus dem aktuellen Lagestand einen Lagebericht für die nächste Lagebesprechung.",
  "Schreibe eine Pressemitteilung und einen Social-Media-Beitrag zum aktuellen Lagestand.",
  "Welche Notfall-Infostellen und Notrufnummern gibt es?",
];

export async function render(container, opts = {}) {
  box = container;
  const lageId = aktiveLageId() || "ohne-lage";
  const verlaeufe = await alle("ki_verlauf", lageId);
  let v = verlaeufe.sort((a, b) => b.geaendert.localeCompare(a.geaendert))[0];
  const chat = h("div", { class: "chat" });
  const eingabe = h("textarea", { placeholder: "Frage an den Assistenten, z. B.: Welche Auswirkungen hat die Sperrung der B 62 auf die Pflegedienste?", style: "min-height:80px" });
  const senden = h("button", { class: "primaer gross" }, kiVerfuegbar() ? "Fragen" : "In Datenbasis suchen");
  const ki = kiVerfuegbar();

  anhaengen(box, h("div", { class: "karte" },
    h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Fragen"),
      v ? h("button", { onclick: async () => { v = null; chat.innerHTML = ""; toast("Neues Gespräch begonnen"); } }, "Neues Gespräch") : null),
    ki ? h("div", { class: "hinweis" }, `Der Assistent nutzt die interne Datenbasis${einstellung("kiInternet", true) ? ", die amtlichen Live-Daten und bei Bedarf die Internetsuche" : " und die amtlichen Live-Daten"}. Antworten sind Vorschläge an den Stab. Modell: ${einstellung("modell", "claude-fable-5-2")}.`)
      : h("div", { class: "warnung" }, "Die KI ist an diesem Arbeitsplatz nicht eingerichtet (Einstellungen). Fragen werden als Suche in der internen Datenbasis beantwortet."),
    h("div", { class: "zeile", style: "margin:8px 0" }, ...SCHNELL.map(s => h("button", { class: "klein", onclick: () => { eingabe.value = s; eingabe.focus(); } }, s.length > 60 ? s.slice(0, 58) + "…" : s))),
    chat,
    h("div", { style: "margin-top:12px" }, eingabe, h("div", { class: "zeile", style: "margin-top:6px" }, senden, sprachKnopf(eingabe), h("span", { class: "muted" }, "Strg+Enter sendet")))));

  if (v) for (const e of v.anzeige || []) chat.append(blase(e));
  if (opts.frage) { eingabe.value = opts.frage; eingabe.focus(); }

  const los = async () => {
    const frage = eingabe.value.trim(); if (!frage || laeuft) return;
    eingabe.value = "";
    chat.append(blase({ rolle: "frage", text: frage, zeit: new Date().toISOString(), von: einstellung("nutzer", "") }));
    if (!ki) { chat.append(sucheAntwort(frage)); await log(`Suche in der Datenbasis: ${frage}`, { art: "Frage" }); return; }
    laeuft = true; senden.disabled = true;
    const ant = h("div", { class: "msg antwort" }, "…"), werk = h("div", { class: "werkzeug" });
    chat.append(h("div", {}, werk, ant)); ant.scrollIntoView({ behavior: "smooth", block: "end" });
    if (!v) v = { typ: "ki_verlauf", lageId, messages: [], anzeige: [] };
    const msgs = v.messages;
    try {
      const r = await fragen(msgs, frage, { onText: t => { ant.innerHTML = md(t); }, onWerkzeug: n => werk.textContent = `Arbeitet: ${n} (${zeit()})` });
      werk.textContent = "";
      if (r.vorschlaege.length) ant.after(vorschlaege(r.vorschlaege));
      v.anzeige.push({ rolle: "frage", text: frage, zeit: new Date().toISOString(), von: einstellung("nutzer", "") }, { rolle: "antwort", text: r.text, zeit: new Date().toISOString(), vorschlaege: r.vorschlaege });
      v = await speichern(v, { still: true });
      await log(`Frage an KI: ${frage}\nAntwort (Auszug): ${r.text.slice(0, 500)}${r.text.length > 500 ? " …" : ""}`, { art: "Frage" });
    } catch (e) {
      msgs.splice(-1); // fehlgeschlagene Frage nicht im Verlauf behalten
      ant.innerHTML = ""; ant.append(h("div", { class: "alarm" }, "KI-Fehler: " + (e.message || e)), sucheAntwort(frage));
    } finally { laeuft = false; senden.disabled = false; }
  };
  senden.onclick = los;
  eingabe.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) los(); });
}

function blase(e) {
  if (e.rolle === "frage") return h("div", { class: "msg frage" }, h("div", { class: "muted" }, `${datumZeit(e.zeit)}${e.von ? " · " + e.von : ""}`), e.text);
  const d = h("div", {}, h("div", { class: "msg antwort", html: md(e.text) }));
  if (e.vorschlaege?.length) d.append(vorschlaege(e.vorschlaege));
  return d;
}

function vorschlaege(vs) {
  return h("div", {}, h("h4", {}, "Aufgabenvorschläge"), ...vs.map(v => {
    const b = h("button", { class: "klein primaer", onclick: async () => {
      try { const erg = await A.vorschlaegeUebernehmen([v], { quelle: "KI-Vorschlag" }); b.disabled = true; b.textContent = erg.aufgaben.length ? `Aufgabe #${erg.aufgaben[0].nr}` : "Anfrage gesendet"; }
      catch (e) { toast(e.message, "warn"); }
    } }, einheitVon(v.einheit || v.funktion)?.id === A.meineEinheit() ? "Als Aufgabe übernehmen" : "Als Anfrage senden");
    return h("div", { class: "vorschlag" }, h("span", { class: "badge b-sz" + v.schutzziel }, v.schutzziel), h("span", { class: "badge b-" + v.prio }, PRIO[v.prio]?.label || v.prio), h("span", { style: "flex:1" }, h("b", {}, v.titel), " · ", v.funktion), b);
  }));
}

const KAT_WORTE = [
  [/pflege|altenheim|seniorenheim|altenzentrum|pflegeheim/, "PFL"], [/krankenh|klinik|kh\b/, "KRH"], [/arzt|aerzt|praxis|praxen|apothek|dialyse/, "GES"],
  [/kita|kinderg|kindertages/, "KIT"], [/schule/, "SCH"], [/feuerwehr|loesch|gerätehaus|geraetehaus/, "FW"], [/thw|drk|asb|malteser|johanniter|dlrg|hilfsorg/, "HIO"],
  [/polizei/, "POL"], [/unterkunft|unterkuenfte|hotel|halle|notunterkunft/, "UNT"], [/tankstell/, "TNK"], [/lades/, "LAD"], [/versorger|wasserwerk|klaeranl|kläranl|umspann|strom|netzbetreib|stoerung|störung/, "VER"],
  [/bagger|radlader|unternehm|betrieb|firma|firmen|bauunternehm|geraet|gerät/, "BTR"], [/anlaufstell|infostell|leuchtturm/, "ANL"], [/rettungspunkt/, "FOR"], [/pegel|gewaesser|gewässer/, "GEW"],
  [/buergermeist|bürgermeist|amtstraeg|amtsträg/, "AMT"], [/notruf/, "NOT"], [/bruecke|brücke/, "VRK"], [/risik|seveso|gefahrstoff/, "RIS"]];

function sucheAntwort(frage) {
  if (!DB.geladen) return h("div", { class: "msg antwort" }, "Die interne Datenbasis ist nicht geladen.");
  const orte = orteErkennen(frage);
  const nf = norm(frage);
  const kats = [...new Set(KAT_WORTE.filter(([re]) => re.test(nf) || re.test(frage.toLowerCase())).map(([, k]) => k))];
  const stop = /^(welche|welcher|wie|viele|gibt|es|der|die|das|in|im|am|an|und|oder|mit|von|zu|zur|nach|naehe|nähe|haben|hat|sind|ist|liegen|bei|fuer|für|den|dem|des|ein|eine|einer|alle|wo|wer|was|bitte|plaetze|plätze)$/i;
  const worte = frage.split(/[^A-Za-zÄÖÜäöüß0-9]+/).filter(w => w.length > 2 && !stop.test(w) && !orte.some(o => o.name.toLowerCase().includes(w.toLowerCase())));
  const ags = orte.length ? orte.map(o => o.ags) : null;
  let treffer;
  if (kats.length) {
    treffer = Object.values(DB.kat).flat().filter(r => kats.includes(r._kat) && (!ags || ags.includes(r.ags)));
    if (worte.length) { const t = new Set(suche(worte.join(" "), { kats, ags, limit: 500 })); const enger = treffer.filter(r => t.has(r)); if (enger.length) treffer = enger; }
    treffer = treffer.slice(0, 60);
  } else treffer = worte.length ? suche(worte.join(" "), { ags, limit: 40 }) : [];
  const d = h("div", { class: "msg antwort" });
  for (const o of orte.slice(0, 3)) {
    const p = kurzprofil(o.ags);
    d.append(h("h4", {}, `Kurzprofil ${p.g.name} `, blattLink("g/" + o.ags, "Ortsblatt", "Ortsblatt öffnen (DIN A4, auch als PDF)")), h("div", {}, `${p.einwohner.toLocaleString("de-DE")} Einwohner (${p.stand}), über 80: ${p.ue80 || "?"} (geschätzt). Pflege stationär: ${p.pflege.length} (${p.pflegePlaetze || "?"} Plätze). Kitas: ${p.kitas.length}. Schulen: ${p.schulen.length}. Kliniken: ${p.krh.map(r => r.name).join(", ") || "keine"}. Feuerwehr: ${p.fw.map(r => r.name).join(", ") || "Lücke"}. Ortsbürgermeister: ${p.ob || "Lücke"}. Strom-Netzbetreiber: ${(p.netzStrom?.netzbetreiber_strom_haeufigster || "Lücke").replace(/ \(SNB\d+\)/, "")} (Ableitung).`));
  }
  d.append(h("h4", {}, `Treffer in der Datenbasis (${treffer.length})`), treffer.length ? h("ul", { style: "font-size:16px" }, ...treffer.map(r => { const t = eintragText(r), n = r.name || ""; return h("li", {}, ...(n && t.startsWith(n) ? [eintragLink(r), t.slice(n.length)] : [t, " ", eintragLink(r, "Datenblatt")])); })) : h("div", {}, "Keine Treffer. Andere Begriffe versuchen oder im Bereich Datenbasis filtern."));
  return d;
}
