// Dokumente und PDF. Jedes PDF trägt das Kreiswappen, den Titel, das Erstellungsdatum und Seitenzahlen.
// Ein Dokument ist eine einfache Beschreibung, aus der sowohl die Anzeige im Programm (dokHtml) als auch das PDF
// (pdfErstellen) entstehen. So sehen Bildschirm und Papier gleich aus.
//   dok = { titel, untertitel, art, quer, dateiname, bloecke: [ ... ] }
//   Blöcke: { h: "Überschrift", stufe: 1 | 2 | 3 } · { p: "Text", klein, fett } · { kv: [["Name", "Wert"], ...] }
//           · { tabelle: { kopf: [...], zeilen: [[...], ...], anteile: [...] } } · { liste: ["a", { text: "b", kinder: [...] }] }
//           · { hinweis: "Text", art: "warn" | "info" | "rot" } · { umbruch: true }
// pdfmake (MIT) wird erst geladen, wenn das erste PDF erzeugt wird.
import { h, toast, datumZeit } from "./util.js";
import { einstellung } from "./store.js";
import { einheitVon } from "./analyse.js";

const BLAU = "#001b28", GELB = "#fdcd20", GRAU = "#4d4c49", LINIE = "#d5d8da";
let geladen = null, wappenText;

function skript(src) { return new Promise((ok, fehler) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => fehler(new Error(src + " konnte nicht geladen werden")); document.head.append(s); }); }
export function laden() {
  return geladen ||= (async () => { if (!window.pdfMake) await skript("vendor/pdfmake/pdfmake.min.js"); if (!window.pdfMake.vfs || !Object.keys(window.pdfMake.vfs).length) await skript("vendor/pdfmake/vfs_fonts.js"); return window.pdfMake; })().catch(e => { geladen = null; throw e; });
}
export async function wappen() {
  if (wappenText !== undefined) return wappenText;
  try {
    const r = await fetch("img/wappen.svg", { cache: "force-cache" });
    let t = r.ok ? await r.text() : "";
    if (!/<svg[\s>]/.test(t)) throw 0;
    t = t.replace(/<\?xml[^>]*\?>/, "").trim();
    if (!/viewBox=/.test(t)) { const b = /<svg[^>]*\swidth="([\d.]+)"/.exec(t)?.[1], ho = /<svg[^>]*\sheight="([\d.]+)"/.exec(t)?.[1]; if (b && ho) t = t.replace(/<svg/, `<svg viewBox="0 0 ${b} ${ho}"`); }
    wappenText = t;
  } catch { wappenText = null; }
  return wappenText;
}

// Ein Wert ist Text, Zahl oder ein Objekt: { text, fett, farbe } · { text, blatt: "e/<Kennung>" } (Verweis auf ein Datenblatt)
// · { text, url } · { text, tel } · { text, mail } · { teile: [Wert, Wert, ...] } (mehrere Teile hintereinander)
const text = v => v == null ? "" : Array.isArray(v) ? v.map(text).join("") : typeof v === "object" ? (v.teile ? v.teile.map(text).join("") : String(v.text ?? "")) : String(v);
// Verweise auf Datenblätter führen im PDF zurück ins Stabsportal (Adresse, unter der das Programm gerade läuft)
const portal = () => /^https?:$/.test(location.protocol) ? location.origin + location.pathname : "";
const verweis = v => v && typeof v === "object" ? (v.url ? String(v.url) : v.mail ? "mailto:" + v.mail : v.tel ? "tel:" + String(v.tel).replace(/[^\d+]/g, "") : v.blatt && portal() ? portal() + "#blatt/" + v.blatt : null) : null;
const wer = () => { const n = einstellung("nutzer", ""), e = einheitVon(einstellung("meineEinheit", ""))?.name || ""; return [n, e].filter(Boolean).join(", "); };
const istUebung = () => einstellung("betriebsart") === "Übung";
export const dateiname = (dok, zeit = new Date()) => (dok.dateiname || `${dok.art || "Dokument"}_${dok.titel || ""}`).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 80) + "_" + zeit.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "_") + ".pdf";

// ---------------------------------------------------------------- Dokument -> pdfmake
function listeZuPdf(eintraege, tiefe = 0) {
  // Ein Listenpunkt ist Text, { text, fett, kinder } oder ein Wert mit Verweisen ({ teile } oder { text, blatt })
  const kopf = e => e.teile || e.blatt ? zelle(e) : { text: text(e.text), bold: !!e.fett };
  return { ul: eintraege.filter(x => x != null && x !== "").map(e => typeof e === "object" ? (e.kinder?.length ? [kopf(e), listeZuPdf(e.kinder, tiefe + 1)] : kopf(e)) : text(e)), margin: [tiefe ? 0 : 2, 2, 0, 6] };
}
function zelle(v) {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return text(v);
  if (v.teile) return { text: v.teile.map(x => { const z = zelle(x); return typeof z === "string" ? { text: z } : z; }) };
  const l = verweis(v);
  return { text: text(v), bold: !!v.fett, color: v.farbe || (l ? "#0b4f7a" : undefined), ...(l ? { link: l } : {}) };
}
function tabelleZuPdf(t, breite) {
  const kopf = (t.kopf || []).map(text), zeilen = (t.zeilen || []).map(z => z.map(zelle)), n = Math.max(kopf.length, ...zeilen.map(z => z.length), 1);
  const lang = i => { const w = [kopf[i]?.length || 0, ...zeilen.slice(0, 80).map(z => text(z[i]?.text ?? z[i]).length)]; return Math.min(46, Math.max(5, Math.max(kopf[i]?.length || 0, w.reduce((a, b) => a + b, 0) / Math.max(1, w.length) * 1.25))); };
  const ant = t.anteile?.length === n ? t.anteile : Array.from({ length: n }, (_, i) => lang(i)), sum = ant.reduce((a, b) => a + b, 0), innen = breite - n * 9;
  const koerper = [];
  if (kopf.length) koerper.push(Array.from({ length: n }, (_, i) => ({ text: kopf[i] || "", bold: true, color: BLAU, fillColor: "#ececeb", alignment: (t.rechts || []).includes(i) ? "right" : "left" })));
  const rechts = new Set(t.rechts || []), aus = (x, i) => rechts.has(i) ? (typeof x === "object" ? { ...x, alignment: "right" } : { text: x, alignment: "right" }) : x;
  for (const z of zeilen) koerper.push(Array.from({ length: n }, (_, i) => aus(z[i] ?? "", i)));
  if (!koerper.length) return null;
  return { table: { headerRows: kopf.length ? 1 : 0, keepWithHeaderRows: kopf.length ? 1 : 0, dontBreakRows: zeilen.length < 200, widths: ant.map(a => Math.floor(innen * a / sum)), body: koerper }, fontSize: n > 6 ? 8 : 9,
    layout: { hLineWidth: () => .5, vLineWidth: () => 0, hLineColor: () => LINIE, paddingLeft: () => 4, paddingRight: () => 5, paddingTop: () => 3, paddingBottom: () => 3 }, margin: [0, 2, 0, 10] };
}
function blockZuPdf(b, breite) {
  if (b == null) return null;
  if (b.umbruch) return { text: "", pageBreak: "after" };
  if (b.h != null) { const s = b.stufe || 2; return s === 1 ? { stack: [{ text: text(b.h), fontSize: 14, bold: true, color: BLAU, margin: [0, 12, 0, 3], style: "kopfteil" }, { canvas: [{ type: "line", x1: 0, y1: 0, x2: breite, y2: 0, lineWidth: 2, lineColor: GELB }], style: "kopfteil" }], margin: [0, 0, 0, 8], unbreakable: true, headlineLevel: 1 }
    : { text: text(b.h), fontSize: s === 2 ? 11.5 : 10.5, bold: true, color: BLAU, margin: [0, s === 2 ? 9 : 6, 0, 3], headlineLevel: s }; }
  if (b.p != null) { const z = typeof b.p === "object" ? zelle(b.p) : null;   // Absatz mit Verknüpfungen ({ teile } oder { text, blatt })
    return { ...(z && typeof z === "object" ? z : { text: text(b.p) }), fontSize: b.klein ? 8.5 : 10, ...(b.fett ? { bold: true } : {}), ...(b.klein ? { color: GRAU } : {}), margin: [0, 0, 0, 5] }; }
  if (b.kv) { const z = b.kv.filter(x => x && text(x[1]) !== ""); return z.length ? { table: { widths: [Math.round(breite * .3), "*"], body: z.map(([k, v]) => [{ text: text(k), color: GRAU }, zelle(v)]) }, layout: { hLineWidth: i => i ? .5 : 0, vLineWidth: () => 0, hLineColor: () => LINIE, paddingLeft: () => 2, paddingTop: () => 2.5, paddingBottom: () => 2.5 }, margin: [0, 0, 0, 9] } : null; }
  if (b.tabelle) return tabelleZuPdf(b.tabelle, breite);
  if (b.liste) return b.liste.length ? listeZuPdf(b.liste) : null;
  if (b.hinweis != null) { const f = { warn: ["#fff4d6", "#8a5a00"], rot: ["#fdecea", "#b00014"], info: ["#eef3f6", BLAU] }[b.art || "info"]; return { table: { widths: ["*"], body: [[{ text: text(b.hinweis), color: f[1], fillColor: f[0], margin: [5, 4, 5, 4] }]] }, layout: "noBorders", margin: [0, 2, 0, 8] }; }
  return null;
}
// Die eingebettete Schrift (Roboto) kennt keine Sinnbilder. Sie werden für das PDF in Text übersetzt, der Rest entfällt.
const ERSATZ = [[/☑|✅/g, "[x]"], [/☐/g, "[  ]"], [/[✓✔]\s?/g, ""], [/[→➤➔⇒]/g, "›"], [/←/g, "‹"], [/⚠\s?/g, "Achtung: "], [/[●⬤◆■▪◼]/g, "•"], [/[○◇□▫◻▢▣]/g, "o"], [/[✕✗]/g, "x"], [/[▸▾▴◂]\s?/g, ""]];
export function pdfText(v) {
  let t = v == null ? "" : String(v);
  for (const [re, neu] of ERSATZ) t = t.replace(re, neu);
  return t.replace(/[^\u0009\u000a\u0020-\u024f\u0370-\u03ff\u2010-\u2027\u2030-\u203a\u20ac\u2122\u2212\u2260\u2264\u2265]/gu, "").replace(/[ \t]{2,}/g, " ").replace(/^ +/gm, m => m.length > 1 ? " " : m);
}
function bereinigt(x) {
  if (typeof x === "string") return pdfText(x);
  if (Array.isArray(x)) return x.map(bereinigt);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "farbe" || k === "art" && typeof v === "string" && /^(warn|info|rot)$/.test(v) ? v : bereinigt(v)]));
  return x;
}
export async function definition(dokRoh, zeit = new Date()) {
  const dok = bereinigt(dokRoh);
  const quer = !!dok.quer, breite = (quer ? 841.89 : 595.28) - 80, w = await wappen(), uebung = dok.uebung ?? istUebung(), erstellt = datumZeit(zeit.toISOString());
  const zeichenJeZeile = quer ? 78 : 44, titel = text(dok.titel), kopfTitel = titel.length > zeichenJeZeile * 2 ? titel.slice(0, zeichenJeZeile * 2 - 2).replace(/\s+\S*$/, "") + " …" : titel;
  const inhalt = [];
  if (kopfTitel !== titel) inhalt.push({ text: titel, fontSize: 12, bold: true, color: BLAU, margin: [0, 0, 0, 6] });
  if (dok.untertitel) inhalt.push({ text: text(dok.untertitel), fontSize: 10.5, color: GRAU, margin: [0, 0, 0, 8] });
  for (const b of dok.bloecke || []) { const x = blockZuPdf(b, breite); if (x) inhalt.push(x); }
  if (!inhalt.length) inhalt.push({ text: "Keine Angaben vorhanden.", color: GRAU });
  return {
    pageSize: "A4", pageOrientation: quer ? "landscape" : "portrait", pageMargins: [40, uebung ? 106 : 90, 40, 46],
    info: { title: text(dok.titel), author: "Landkreis Altenkirchen, Verwaltungsstab", creator: "Stabsportal", subject: text(dok.art || "") },
    defaultStyle: { font: "Roboto", fontSize: 10, lineHeight: 1.25, color: "#1d1d1b" },
    // Der Kopf darf die obere Randhöhe nicht überschreiten, sonst lässt pdfmake Teile weg. Deshalb höchstens zwei Titelzeilen.
    header: () => ({ margin: [40, 18, 40, 0], stack: [
      uebung ? { text: "ÜBUNG · ÜBUNG · ÜBUNG   Alle Angaben dieser Lage sind Übungsannahmen.", color: "#b00014", bold: true, fontSize: 9, alignment: "center", margin: [0, 0, 0, 4] } : "",
      { columns: [
        w ? { svg: w, fit: [34, 40], width: 40 } : { text: "", width: 0 },
        { width: "*", stack: [{ text: "Landkreis Altenkirchen · Verwaltungsstab", fontSize: 8.5, color: GRAU }, { text: kopfTitel, fontSize: 13, bold: true, color: BLAU, lineHeight: 1.1 }, dok.art && kopfTitel.length <= zeichenJeZeile ? { text: text(dok.art), fontSize: 8.5, color: GRAU } : ""] },
        { width: 165, alignment: "right", stack: [{ text: "Erstellt am " + erstellt + " Uhr", fontSize: 9.5, bold: true }, wer() ? { text: wer(), fontSize: 8, color: GRAU } : ""] }] },
      { canvas: [{ type: "line", x1: 0, y1: 5, x2: breite, y2: 5, lineWidth: 2, lineColor: GELB }] }] }),
    footer: (seite, seiten) => ({ margin: [40, 12, 40, 0], columns: [
      { width: "*", text: dok.fuss || "Stabsportal · Empfehlungen sind Vorschläge an den Stab. Bei akuter Gefahr: 112 oder 110.", fontSize: 7.5, color: GRAU },
      { width: 90, alignment: "right", text: `Seite ${seite} von ${seiten}`, fontSize: 8, color: GRAU }] }),
    // Eine Überschrift bleibt nie allein am Seitenende stehen: Folgt auf ihrer Seite nichts mehr, beginnt sie die nächste Seite.
    pageBreakBefore: (knoten, folgende, naechsteSeite) => !!knoten.headlineLevel && naechsteSeite.length > 0 && knoten.startPosition?.verticalRatio > .25 && (knoten.startPosition.verticalRatio > .84 || folgende.every(n => n.style === "kopfteil")),
    content: inhalt,
  };
}
export async function pdfErstellen(dok, { herunterladen = true } = {}) {
  try {
    if (herunterladen) toast("PDF wird erzeugt …", "info", 2500);
    const pm = await laden(), zeit = new Date(), dd = await definition(dok, zeit), name = dateiname(dok, zeit);
    const pdf = pm.createPdf(dd);
    if (!herunterladen) return { name, base64: await new Promise(ok => pdf.getBase64(ok)) };
    await new Promise(ok => pdf.download(name, ok));
    toast(`PDF gespeichert: ${name}`, "ok", 6000);
    return { name };
  } catch (e) { console.error("PDF", e); toast("PDF konnte nicht erzeugt werden: " + e.message, "fehler", 9000); return null; }
}

// ---------------------------------------------------------------- Dokument -> Anzeige im Programm
function listeHtml(eintraege) { return h("ul", {}, ...eintraege.filter(x => x != null && x !== "").map(e => typeof e === "object" ? h("li", {}, e.teile || e.blatt ? wertHtml(e) : e.fett ? h("b", {}, text(e.text)) : text(e.text), e.kinder?.length ? listeHtml(e.kinder) : null) : h("li", {}, text(e)))); }
// Wert für die Anzeige: Verweise werden zu anklickbaren Verknüpfungen (Datenblatt, Telefon, E-Mail, Internet)
export function wertHtml(v) {
  if (v == null || typeof v !== "object" || Array.isArray(v)) return text(v);
  if (v.teile) return h("span", {}, ...v.teile.map(wertHtml));
  const t = text(v), l = verweis(v);
  const el = v.blatt ? h("a", { class: "blattlink", href: "#blatt/" + v.blatt, "data-blatt": v.blatt, title: "Datenblatt öffnen (DIN A4, auch als PDF)" }, t)
    : l ? h("a", { href: l, ...(v.url ? { target: "_blank", rel: "noopener" } : {}) }, t) : t;
  return v.fett ? h("b", {}, el) : el;
}
const zelleHtml = v => h("td", { style: v && typeof v === "object" && v.farbe ? `color:${v.farbe}` : "" }, wertHtml(v));
export function blockHtml(b) {
  if (b == null || b.umbruch) return null;
  if (b.h != null) return h(b.stufe === 1 ? "h3" : "h4", { class: b.stufe === 1 ? "dok-h1" : "" }, text(b.h));
  if (b.p != null) return h("p", { class: b.klein ? "muted" : "", style: b.fett ? "font-weight:700" : "" }, typeof b.p === "object" ? wertHtml(b.p) : text(b.p));
  if (b.kv) { const z = b.kv.filter(x => x && text(x[1]) !== ""); return z.length ? h("table", { class: "kv" }, ...z.map(([k, v]) => h("tr", {}, h("td", {}, text(k)), h("td", {}, wertHtml(v))))) : null; }
  if (b.tabelle) return (b.tabelle.zeilen || []).length || (b.tabelle.kopf || []).length ? h("table", { class: "tbl" }, b.tabelle.kopf?.length ? h("thead", {}, h("tr", {}, ...b.tabelle.kopf.map(k => h("th", {}, text(k))))) : null, h("tbody", {}, ...(b.tabelle.zeilen || []).map(z => h("tr", {}, ...z.map(zelleHtml))))) : null;
  if (b.liste) return b.liste.length ? listeHtml(b.liste) : null;
  if (b.hinweis != null) return h("div", { class: b.art === "rot" ? "alarm" : b.art === "warn" ? "warnung" : "hinweis" }, text(b.hinweis));
  return null;
}
export function dokHtml(dok, { kopf = true } = {}) {
  const el = h("div", { class: "dok-vorschau" });
  if (kopf) el.append(h("div", { class: "dok-kopf" }, h("img", { src: "img/wappen.svg", alt: "", onerror: e => e.target.remove() }),
    h("div", {}, h("div", { class: "muted" }, "Landkreis Altenkirchen · Verwaltungsstab" + (dok.art ? " · " + dok.art : "")), h("div", { class: "dok-titel" }, text(dok.titel)), dok.untertitel ? h("div", { class: "muted" }, text(dok.untertitel)) : null)));
  for (const b of dok.bloecke || []) { const x = blockHtml(b); if (x) el.append(x); }
  return el;
}

// ---------------------------------------------------------------- Beliebiger Bildschirminhalt -> Dokument
const AUSLASSEN = "button, select, script, style, svg, canvas, .nicht-drucken, .kk, .groesse-griff, .leaflet-container, .kasten-kopf > :not(.kasten-titel), .fenster-fuss, dialog, [hidden], .baum-knoepfe, .baum-leiste";
const BLOCK = "DIV,P,TABLE,UL,OL,DETAILS,SECTION,ARTICLE,HEADER,FOOTER,H1,H2,H3,H4,H5,SUMMARY,PRE,FORM,FIELDSET,DL,LABEL,HR,LI,BLOCKQUOTE";
function reinText(el) {
  let out = "";
  const lauf = n => {
    if (n.nodeType === 3) { out += n.nodeValue; return; }
    if (n.nodeType !== 1 || n.matches(AUSLASSEN)) return;
    if (n.tagName === "INPUT") { if (n.type === "checkbox" || n.type === "radio") out += n.checked ? "☑ " : "☐ "; else if (n.value) out += n.value + " "; return; }
    if (n.tagName === "TEXTAREA") { out += n.value + " "; return; }
    if (n.tagName === "BR") { out += "\n"; return; }
    const block = BLOCK.includes(n.tagName);
    if (block && out && !/\s$/.test(out)) out += " ";
    n.childNodes.forEach(lauf);
    if (block && out && !/\s$/.test(out)) out += " ";
  };
  lauf(el);
  return out.replace(/[ \t\u00a0]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
}
function hatBlockKinder(el) { return [...el.children].some(c => BLOCK.split(",").includes(c.tagName) && !c.matches(AUSLASSEN)); }
function listeAusDom(ul) { return [...ul.children].filter(li => li.tagName === "LI" && !li.matches(AUSLASSEN)).map(li => { const unter = [...li.children].filter(c => c.matches("ul, ol")); const klon = li.cloneNode(true); klon.querySelectorAll(":scope > ul, :scope > ol").forEach(x => x.remove()); const t = reinText(klon); return unter.length ? { text: t, kinder: unter.flatMap(listeAusDom) } : t; }).filter(x => (typeof x === "string" ? x : x.text || x.kinder?.length)); }
export function ausElement(wurzel) {
  const bl = [];
  const lauf = (el, tiefe) => {
    if (el.nodeType !== 1 || el.matches(AUSLASSEN) || bl.length > 2500) return;
    const tag = el.tagName;
    if (/^H[1-5]$/.test(tag) || tag === "SUMMARY") { const t = reinText(el); if (t) bl.push({ h: t, stufe: tag === "H2" || el.classList.contains("kasten-titel") ? 1 : tag === "H3" ? 2 : 3 }); return; }
    if (tag === "TABLE") {
      const zeilen = [...el.rows].map(r => [...r.cells].map(c => reinText(c))), hatKopf = el.rows[0] && [...el.rows[0].cells].every(c => c.tagName === "TH");
      if (el.classList.contains("kv") || el.classList.contains("kk-tab") || (!hatKopf && zeilen.every(z => z.length === 2))) { bl.push({ kv: zeilen.filter(z => z.length === 2) }); return; }
      const kopf = hatKopf ? zeilen.shift() : [], behalten = Array.from({ length: Math.max(kopf.length, ...zeilen.map(z => z.length)) }, (_, i) => zeilen.some(z => z[i]) || (!zeilen.length && kopf[i]));
      const f = z => z.filter((_, i) => behalten[i]);
      if (zeilen.length || kopf.length) bl.push({ tabelle: { kopf: f(kopf), zeilen: zeilen.map(f) } });
      return;
    }
    if (tag === "UL" || tag === "OL") { const l = listeAusDom(el); if (l.length) bl.push({ liste: l }); return; }
    if (el.classList.contains("kennzahlen") || el.classList.contains("kacheln")) { const kv = [...el.children].map(k => { const w = k.querySelector(".kw, .wert, .zahl, b"), n = k.querySelector(".kn, .name, .text, .muted"); return w ? [n ? reinText(n) : "", reinText(w)] : null; }).filter(x => x && x[0]); if (kv.length) { bl.push({ kv }); return; } }
    if (el.classList.contains("hinweis") || el.classList.contains("warnung") || el.classList.contains("alarm")) { if (!hatBlockKinder(el)) { const t = reinText(el); if (t) bl.push({ hinweis: t, art: el.classList.contains("alarm") ? "rot" : el.classList.contains("warnung") ? "warn" : "info" }); return; } }
    if (tag === "PRE") { const t = el.textContent.trim(); if (t) for (const abs of t.split(/\n{2,}/)) bl.push({ p: abs }); return; }
    if (hatBlockKinder(el)) { [...el.children].forEach(c => lauf(c, tiefe + 1)); return; }
    const t = reinText(el);
    if (t) bl.push({ p: t, klein: el.classList.contains("muted") });
  };
  lauf(wurzel, 0);
  return bl;
}
export function pdfAusElement(el, titel, extra = {}) {
  const bl = ausElement(el);
  // Eine Überschrift, die nur den Titel wiederholt, entfällt
  if (bl[0]?.h && bl[0].h.replace(/\s+/g, " ").trim() === String(titel).trim()) bl.shift();
  const breit = bl.some(b => b.tabelle && (b.tabelle.kopf?.length || b.tabelle.zeilen?.[0]?.length || 0) >= 7);
  return pdfErstellen({ titel, art: extra.art || "Auszug aus dem Stabsportal", quer: breit, bloecke: bl, ...extra });
}

// Fenster mit Vorschau eines Dokuments und Knopf „PDF“
export async function dokFenster(dok, { id = "dok." + (dok.titel || "") } = {}) {
  const { fenster } = await import("./fenster.js");
  return fenster({ id, titel: dok.titel, inhalt: dokHtml(dok), breite: 780, hoehe: Math.min(820, window.innerHeight - 100), pdf: () => dok });
}
