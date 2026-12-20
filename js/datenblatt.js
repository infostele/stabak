// Datenblätter: Zu jedem Eintrag, den das Programm aufführt, gibt es ein Blatt im Format DIN A4 mit dem Kreiswappen
// im Kopf, dem Erstellungsdatum und allen vorhandenen Angaben. Das Blatt erscheint als HTML im Programm, lässt sich
// als eigenständige HTML-Datei speichern, drucken und als PDF erzeugen. Aufgerufen wird es über Verknüpfungen
// (a.blattlink, Adresse #blatt/<Art>/<Kennung>), die überall dort stehen, wo Einträge genannt werden.
//   e/<Kennung>  Eintrag der Datenbasis (Einrichtung, Betrieb, Amtsträger, Anlage …)
//   g/<AGS>      Gemeinde (Ortsblatt)            a/<id>  Aufgabe          u/<Einheit>  Stabseinheit
//   p/<Plan>     Einsatzplan (Musterszenario)    m/<id>  Mitglied des Stabes
import { h, esc, datumZeit, toast, download, kontaktWert, eintragWert } from "./util.js";
import { einstellung, hole, alle } from "./store.js";
import { DB, KATEGORIEN, kurzprofil, eintragVon, hqLage } from "./datenbasis.js";
import { einheitVon } from "./analyse.js";
import { blockHtml, pdfErstellen, wappen, dateiname } from "./pdf.js";
import { aktiveLageId } from "./lagebuch.js";

// Aussehen des Blattes. Steht hier als Text, weil die gespeicherte HTML-Datei dasselbe Aussehen mitbekommt.
export const BLATT_CSS = `
.a4-buehne { background: #dfe3e6; padding: 16px 12px 28px; display: flex; justify-content: center; }
.a4-blatt { background: #fff; width: 210mm; max-width: 100%; min-height: 297mm; box-sizing: border-box; padding: 13mm 15mm 12mm; box-shadow: 0 2px 16px rgba(0,0,0,.28); color: #1d1d1b; font: 11pt/1.42 Arial, Helvetica, sans-serif; display: flex; flex-direction: column; text-align: left; hyphens: manual; overflow-wrap: break-word; }
.a4-blatt.quer { width: 297mm; min-height: 210mm; }
.a4-blatt * { box-sizing: border-box; }
.a4-blatt .a4-uebung { color: #b00014; font-weight: 700; text-align: center; font-size: 10pt; letter-spacing: .6px; margin: 0 0 4mm; }
.a4-blatt .a4-kopf { display: flex; gap: 5mm; align-items: center; border-bottom: 1.1mm solid #fdcd20; padding: 0 0 4mm; margin: 0 0 5mm; }
.a4-blatt .a4-wappen { height: 21mm; width: auto; max-width: none; flex: 0 0 auto; }
.a4-blatt .a4-mitte { flex: 1 1 auto; min-width: 0; }
.a4-blatt .a4-absender, .a4-blatt .a4-art { font-size: 9pt; color: #4d4c49; line-height: 1.3; }
.a4-blatt .a4-kopf h1 { font: 700 17pt/1.15 "Leelawadee UI", Leelawadee, "Segoe UI", Arial, sans-serif; color: #001b28; margin: 1mm 0 1mm; padding: 0; border: 0; }
.a4-blatt .a4-rechts { flex: 0 0 auto; text-align: right; font-size: 9pt; color: #4d4c49; line-height: 1.35; max-width: 52mm; }
.a4-blatt .a4-rechts b { color: #1d1d1b; font-size: 9.5pt; display: block; }
.a4-blatt .a4-inhalt { flex: 1 1 auto; }
.a4-blatt .a4-inhalt h3 { font: 700 13pt/1.2 "Leelawadee UI", Leelawadee, "Segoe UI", Arial, sans-serif; color: #001b28; margin: 6mm 0 2.5mm; padding: 0 0 1.2mm; border: 0; border-bottom: .7mm solid #fdcd20; text-transform: none; letter-spacing: 0; }
.a4-blatt .a4-inhalt > h3:first-child { margin-top: 0; }
.a4-blatt .a4-inhalt h4 { font: 700 11pt/1.25 Arial, Helvetica, sans-serif; color: #001b28; margin: 4.5mm 0 1.5mm; padding: 0; border: 0; text-transform: none; letter-spacing: 0; }
.a4-blatt .a4-inhalt p { margin: 0 0 3mm; max-width: none; }
.a4-blatt .a4-inhalt .muted { color: #4d4c49; font-size: 9pt; }
.a4-blatt .a4-inhalt table { width: 100%; border-collapse: collapse; margin: 0 0 4mm; font-size: 10pt; table-layout: auto; min-width: 0; }
.a4-blatt .a4-inhalt table.kv td { padding: 1.4mm 2mm 1.4mm 0; border: 0; border-bottom: .2mm solid #d5d8da; vertical-align: top; background: none; font-size: 10pt; }
.a4-blatt .a4-inhalt table.kv td:first-child { width: 33%; color: #4d4c49; font-weight: 400; }
.a4-blatt .a4-inhalt table.tbl th { position: static; text-align: left; background: #ececeb; color: #001b28; padding: 1.6mm 2mm; font-size: 9.5pt; font-weight: 700; border: 0; white-space: normal; }
.a4-blatt .a4-inhalt table.tbl td { padding: 1.6mm 2mm; border: 0; border-bottom: .2mm solid #d5d8da; vertical-align: top; background: none; font-size: 9.5pt; }
.a4-blatt .a4-inhalt ul { margin: 0 0 3mm; padding-left: 6mm; }
.a4-blatt .a4-inhalt li { margin: 0 0 1mm; max-width: none; }
.a4-blatt .a4-inhalt .hinweis, .a4-blatt .a4-inhalt .warnung, .a4-blatt .a4-inhalt .alarm { padding: 2mm 3mm; border-radius: 1mm; margin: 0 0 3mm; border: 0; font-size: 10pt; box-shadow: none; }
.a4-blatt .a4-inhalt .hinweis { background: #eef3f6; color: #001b28; border-left: 1mm solid #001b28; }
.a4-blatt .a4-inhalt .warnung { background: #fff4d6; color: #6b4600; border-left: 1mm solid #e0a800; }
.a4-blatt .a4-inhalt .alarm { background: #fdecea; color: #b00014; border-left: 1mm solid #d80019; }
.a4-blatt a { color: #0b4f7a; text-decoration: underline; }
.a4-blatt .a4-fuss { margin: 8mm 0 0; padding: 2.5mm 0 0; border-top: .3mm solid #b9c0c4; display: flex; justify-content: space-between; gap: 6mm; font-size: 8pt; color: #4d4c49; line-height: 1.35; }
.a4-blatt .a4-fuss span:last-child { text-align: right; flex: 0 0 auto; }
@media print {
  @page { size: A4; margin: 13mm 14mm; }
  .a4-buehne { background: none !important; padding: 0 !important; display: block !important; }
  .a4-blatt { box-shadow: none !important; width: auto !important; max-width: none !important; min-height: 0 !important; padding: 0 !important; }
  .a4-blatt .a4-inhalt h3, .a4-blatt .a4-inhalt h4 { break-after: avoid; }
  .a4-blatt .a4-inhalt tr { break-inside: avoid; }
  .a4-blatt a { color: inherit; text-decoration: none; }
}`;
let stilDa = false;
function stil() { if (stilDa) return; stilDa = true; document.head.append(h("style", { id: "blatt-stil" }, BLATT_CSS)); }

const n0 = v => (+String(v ?? "").replace(",", ".") || 0).toLocaleString("de-DE");
const leer = v => v == null || String(v).trim() === "";
const anschrift = r => [r.strasse, [r.plz, r.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");

// ---------------------------------------------------------------- Ortsblatt einer Gemeinde
export async function gemeindeDok(ags) {
  const p = kurzprofil(ags); if (!p) throw new Error("Gemeinde nicht in der Datenbasis: " + ags);
  const g = p.g, bl = [], teile = (DB.teile || []).filter(t => t.ags === ags).map(t => t.name);
  const amt = (DB.kat.AMT || []).filter(a => a.ags === ags);
  const vgBm = (DB.kat.AMT || []).find(a => (a.gebietskoerperschaft || "").includes(g.verbandsgemeinde || "§") && /bürgermeister/i.test(a.funktion || "") && /verbandsgemeinde/i.test(`${a.funktion} ${a.gebietskoerperschaft} ${a.unterkategorie}`) && !/beigeordnet|orts/i.test(a.funktion || ""));
  bl.push({ h: "Stammdaten", stufe: 1 }, { kv: [
    ["Art der Gemeinde", g.status], ["Verbandsgemeinde", g.verbandsgemeinde], ["Amtlicher Gemeindeschlüssel", g.ags],
    ["Einwohner", g.einw ? `${n0(g.einw)}${g.einwohner_stand ? " (Stand " + g.einwohner_stand + ")" : ""}` : "Lücke"],
    ["Fläche", g.flaeche_km2 ? g.flaeche_km2 + " km²" : ""],
    ["Menschen ab 65 Jahren (Schätzung)", p.ue65 ? n0(p.ue65) : ""], ["Menschen ab 80 Jahren (Schätzung)", p.ue80 ? n0(p.ue80) : ""],
    ["Gemeindeteile und Wohnplätze", teile.join(", ")],
    ["Stromnetzbetreiber (abgeleitet aus dem Marktstammdatenregister)", g._netz ? [g._netz.netzbetreiber || g._netz.name, g._netz.hinweis].filter(Boolean).join(" · ") : ""]] });
  if (amt.length || vgBm) bl.push({ h: "Amtsträger", stufe: 1 }, { tabelle: { kopf: ["Funktion", "Name", "Erreichbarkeit"], anteile: [30, 34, 36],
    zeilen: [...amt.map(a => [a.funktion || a.unterkategorie || "", eintragWert(a, { text: a.name_amtstraeger || a.name }), kontaktWert(a) || "nicht erfasst"]),
      ...(vgBm ? [[`${vgBm.funktion || "Bürgermeister"} der Verbandsgemeinde`, eintragWert(vgBm, { text: vgBm.name_amtstraeger || vgBm.name }), kontaktWert(vgBm) || "nicht erfasst"]] : [])] } });

  const { ortGefahrBloecke } = await import("./assistent_wissen.js");
  const gefahr = ortGefahrBloecke(ags), hqAlle = (DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || []).filter(x => eintragVon(x.kennung)?.ags === ags);
  const hq = hqAlle.filter(x => hqLage(x).drin), nah = hqAlle.filter(x => hqLage(x).nah);
  const hqTab = liste => ({ tabelle: { kopf: ["Einrichtung", "Art", "Lage zur Gefahrenfläche"], anteile: [44, 28, 28], zeilen: liste.slice(0, 60).map(x => { const r = eintragVon(x.kennung); return [eintragWert(r, { fett: (KATEGORIEN[r._kat]?.schutz || 9) <= 2 }), KATEGORIEN[r._kat]?.label || x.kategorie || "", hqLage(x).kurz]; }) } });
  bl.push({ h: "Gefährdung", stufe: 1 });
  if (gefahr.length) bl.push(...gefahr); else bl.push({ p: "Keine Gebäude in den amtlichen Hochwassergefahrenflächen erfasst.", klein: true });
  if (hq.length) bl.push({ h: `Einrichtungen in Hochwassergefahrenflächen (${hq.length})`, stufe: 2 }, hqTab(hq));
  if (nah.length) bl.push({ h: `Einrichtungen bis etwa 50 m neben der Fläche des extremen Hochwassers (${nah.length})`, stufe: 2 }, hqTab(nah));
  if (p.ris?.length) bl.push({ h: "Besondere Risiken", stufe: 2 }, { tabelle: { kopf: ["Name", "Art", "Anschrift"], anteile: [40, 30, 30], zeilen: p.ris.map(r => [eintragWert(r), r.unterkategorie || r.art || "", anschrift(r)]) } });

  // Einrichtungen der Gemeinde, nach Schutzziel geordnet
  const gruppen = Object.entries(KATEGORIEN).filter(([k]) => !["AMT", "NOT", "NAB", "RIS", "EGH"].includes(k)).sort((a, b) => (a[1].schutz || 9) - (b[1].schutz || 9));
  bl.push({ h: "Einrichtungen, Betriebe und Anlagen in der Gemeinde", stufe: 1 });
  let gesamt = 0;
  for (const [k, kat] of gruppen) {
    const rows = (DB.kat[k] || []).filter(r => r.ags === ags); if (!rows.length) continue; gesamt += rows.length;
    const zusatz = r => [r.unterkategorie || r.art || r.schulart || r.branche || "", r.plaetze ? r.plaetze + " Plätze" : "", r.betten ? r.betten + " Betten" : "", r.schuelerzahl ? r.schuelerzahl + " Schüler" : "", r.personenkapazitaet ? r.personenkapazitaet + " Personen" : ""].filter(Boolean).join(", ");
    bl.push({ h: `${kat.label} (${rows.length})`, stufe: 2 }, { tabelle: { kopf: ["Name", "Art und Größe", "Anschrift", "Erreichbarkeit"], anteile: [30, 22, 22, 26],
      zeilen: rows.slice(0, 80).map(r => [eintragWert(r, { fett: (kat.schutz || 9) <= 2 }), zusatz(r), anschrift(r), kontaktWert(r)]) } });
    if (rows.length > 80) bl.push({ p: `Weitere ${rows.length - 80} Einträge dieser Art stehen in der Datenbasis.`, klein: true });
  }
  if (!gesamt) bl.push({ p: "Für diese Gemeinde sind keine Einrichtungen in der Datenbasis erfasst.", klein: true });
  bl.push({ h: "Quelle und Stand", stufe: 1 }, { kv: [["Einwohnerzahl", g.einwohner_quelle], ["Koordinate", g.koord_quelle], ["Datenbasis", DB.meta?.gepackt ? "gepackt am " + datumZeit(DB.meta.gepackt) : ""]] },
    { p: "Die Datenbasis enthält geprüfte und ungeprüfte Einträge. Der Prüfstatus steht auf dem Datenblatt des einzelnen Eintrags. Zahlen vor einer Einsatzentscheidung bei der Quelle bestätigen.", klein: true });
  return { titel: `${g.name}`, art: `Ortsblatt · ${g.status || "Gemeinde"} · Verbandsgemeinde ${g.verbandsgemeinde || ""}`, dateiname: `Ortsblatt_${g.name}`, bloecke: bl, _karte: { gemeinde: ags } };
}

// ---------------------------------------------------------------- Verweis -> Dokument
export async function dokFuer(ref) {
  const [art, ...rest] = String(ref || "").split("/"), id = decodeURIComponent(rest.join("/"));
  const D = await import("./dokumente.js");
  if (art === "e") {
    const r = eintragVon(id); if (!r) throw new Error("Dieser Eintrag steht nicht mehr in der Datenbasis: " + id);
    const dok = await D.poiDok(r);
    return { ...dok, art: `Datenblatt · ${KATEGORIEN[r._kat]?.label || "Eintrag"}`, dateiname: `Datenblatt_${r.name || id}`, _eintrag: r };
  }
  if (art === "g") return gemeindeDok(id);
  if (art === "a") { const a = await hole(id); if (!a || a._geloescht) throw new Error("Diese Aufgabe gibt es nicht mehr."); return { ...(await D.aufgabeDok(a)), _aufgabe: a.id }; }
  if (art === "u") { if (!einheitVon(id)) throw new Error("Unbekannte Einheit: " + id); return D.einheitDok(id); }
  if (art === "p") { const E = await import("./einsatzplan.js"), e = E.eintrag(id); if (!e) throw new Error("Unbekannter Einsatzplan: " + id); return E.planDok(await E.planErstellen(e, {})); }
  if (art === "m") {
    const P = await import("./personal.js"), m = (await P.mitglieder()).find(x => x.id === id); if (!m) throw new Error("Dieses Mitglied steht nicht in der Mitgliederdatenbank dieses Arbeitsplatzes.");
    const lageId = aktiveLageId(), lage = lageId ? await hole(lageId) : null;
    return { ...P.personDok(m, await P.schichten(lageId), { mitPrivat: false, lageTitel: lage?.titel || "" }), uebung: false };
  }
  throw new Error("Unbekannter Verweis: " + ref);
}

// ---------------------------------------------------------------- Dokument -> Blatt (HTML)
export function blattHtml(dok, zeit = new Date()) {
  stil();
  const uebung = dok.uebung ?? einstellung("betriebsart") === "Übung";
  const wer = [einstellung("nutzer", ""), einheitVon(einstellung("meineEinheit", ""))?.name].filter(Boolean).join(", ");
  const inhalt = h("div", { class: "a4-inhalt" });
  if (dok.untertitel) inhalt.append(h("p", { class: "muted" }, dok.untertitel));
  for (const b of dok.bloecke || []) { const x = blockHtml(b); if (x) inhalt.append(x); }
  if (!inhalt.children.length) inhalt.append(h("p", { class: "muted" }, "Keine Angaben vorhanden."));
  return h("article", { class: "a4-blatt" + (dok.quer ? " quer" : "") },
    uebung ? h("div", { class: "a4-uebung" }, "ÜBUNG · ÜBUNG · ÜBUNG   Alle Angaben dieser Lage sind Übungsannahmen.") : null,
    h("header", { class: "a4-kopf" },
      h("img", { class: "a4-wappen", src: "img/wappen.svg", alt: "Wappen des Landkreises Altenkirchen", onerror: e => e.target.remove() }),
      h("div", { class: "a4-mitte" }, h("div", { class: "a4-absender" }, "Landkreis Altenkirchen · Verwaltungsstab"), h("h1", {}, dok.titel || "Datenblatt"), dok.art ? h("div", { class: "a4-art" }, dok.art) : null),
      h("div", { class: "a4-rechts" }, h("b", {}, `Erstellt am ${datumZeit(zeit.toISOString())} Uhr`), wer ? h("div", {}, wer) : null)),
    inhalt,
    h("footer", { class: "a4-fuss" }, h("span", {}, dok.fuss || "Stabsportal · Empfehlungen sind Vorschläge an den Stab. Bei akuter Gefahr: 112 oder 110."),
      h("span", {}, DB.meta?.gepackt ? `Datenbasis vom ${datumZeit(DB.meta.gepackt).split(" ")[0]}` : "")));
}

// Eigenständige HTML-Datei: Aussehen und Wappen sind eingebettet, Verweise führen zurück ins Stabsportal
export async function htmlText(dok, blatt) {
  const klon = blatt.cloneNode(true), w = await wappen(), bild = klon.querySelector(".a4-wappen");
  if (bild) { if (w) bild.setAttribute("src", "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(w)))); else bild.remove(); }
  const basis = location.origin && location.origin !== "null" ? location.origin + location.pathname : "";
  klon.querySelectorAll("a.blattlink").forEach(a => { if (basis) { a.setAttribute("href", basis + a.getAttribute("href")); a.removeAttribute("data-blatt"); } else a.replaceWith(document.createTextNode(a.textContent)); });
  return `<!doctype html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(dok.titel || "Datenblatt")} · Landkreis Altenkirchen, Verwaltungsstab</title>\n<style>\nbody { margin: 0; background: #dfe3e6; }\n${BLATT_CSS}\n</style>\n</head>\n<body>\n<div class="a4-buehne">${klon.outerHTML}</div>\n</body>\n</html>\n`;
}
export async function htmlSpeichern(dok, blatt) {
  const name = dateiname(dok).replace(/\.pdf$/, ".html");
  download(name, await htmlText(dok, blatt), "text/html;charset=utf-8");
  toast(`HTML-Datei gespeichert: ${name}`, "ok", 6000);
}

// Nur das Blatt drucken (der Browser teilt es auf DIN-A4-Seiten auf). Im Druckdialog lässt es sich auch als PDF sichern.
export function drucken(blatt) {
  document.getElementById("druckblatt")?.remove();
  const kopie = h("div", { id: "druckblatt", class: "a4-buehne" }, blatt.cloneNode(true));
  document.body.append(kopie); document.documentElement.classList.add("druckt-blatt");
  const fertig = () => { document.documentElement.classList.remove("druckt-blatt"); kopie.remove(); window.removeEventListener("afterprint", fertig); };
  window.addEventListener("afterprint", fertig);
  setTimeout(() => { window.print(); setTimeout(fertig, 1500); }, 60);
}

// Werkzeugleiste über dem Blatt
function leiste(ref, dok, blatt, { zurueck = null, einzeln = false } = {}) {
  const knopf = (text, titel, fn, klasse = "klein") => h("button", { class: klasse, type: "button", title: titel, onclick: fn }, text);
  const r = dok._eintrag;
  return h("div", { class: "blatt-leiste nicht-drucken" },
    zurueck ? knopf("‹ Zurück", "Zum vorher gezeigten Datenblatt", zurueck) : null,
    knopf("PDF speichern", "Dieses Datenblatt als PDF mit Wappen, Datum und Seitenzahlen speichern", () => pdfErstellen(dok), "klein primaer"),
    knopf("HTML speichern", "Dieses Datenblatt als eigenständige HTML-Datei speichern (lässt sich in jedem Browser öffnen und weitergeben)", () => htmlSpeichern(dok, blatt)),
    knopf("Drucken", "Nur dieses Blatt drucken, DIN A4", () => drucken(blatt)),
    einzeln ? null : h("a", { class: "knopf klein", href: "#blatt/" + ref, target: "_blank", rel: "noopener", title: "Dieses Datenblatt in einem eigenen Browserfenster öffnen" }, "In neuem Tab"),
    !einzeln && r && r._lat != null ? knopf("Auf der Karte zeigen", "Die Karte öffnen und diesen Eintrag markieren", () => window.stabsportal?.zeige("karte", { kennung: r.kennung || `~${r._kat}~${r._nr}` })) : null,
    !einzeln && dok._karte?.gemeinde ? knopf("Auf der Karte zeigen", "Die Karte öffnen und die Gemeinde zeigen", () => window.stabsportal?.zeige("karte", { gemeinde: dok._karte.gemeinde })) : null,
    !einzeln && dok._aufgabe ? knopf("Aufgabe öffnen", "Die Aufgabe zum Bearbeiten öffnen", () => window.stabsportal?.aufgabeOeffnen(dok._aufgabe)) : null,
    !einzeln && r?.ags && r._kat !== "GEM" ? h("a", { class: "blattlink knopf klein", href: "#blatt/g/" + r.ags, "data-blatt": "g/" + r.ags, title: "Ortsblatt der Gemeinde mit allen Einrichtungen" }, "Ortsblatt " + (r.ortsgemeinde || "")) : null,
    einzeln ? h("a", { class: "knopf klein", href: location.pathname, title: "Das Stabsportal öffnen" }, "Zum Stabsportal") : null);
}

// ---------------------------------------------------------------- Anzeige im Programm (Fenster) mit Verlauf
const verlauf = [];
export async function oeffnen(ref, { ausVerlauf = false } = {}) {
  stil();
  let dok;
  try { dok = await dokFuer(ref); } catch (e) { toast(e.message || String(e), "warn", 7000); return null; }
  if (!ausVerlauf && verlauf[verlauf.length - 1] !== ref) verlauf.push(ref);
  const blatt = blattHtml(dok);
  const zurueck = verlauf.length > 1 ? () => { verlauf.pop(); oeffnen(verlauf[verlauf.length - 1], { ausVerlauf: true }); } : null;
  const inhalt = h("div", { class: "blatt-ansicht" }, leiste(ref, dok, blatt, { zurueck }), h("div", { class: "a4-buehne" }, blatt));
  const { fenster } = await import("./fenster.js");
  const breit = dok.quer ? 1220 : 900;
  const f = fenster({ id: "datenblatt", titel: "Datenblatt: " + (dok.titel || ""), inhalt, breite: Math.min(breit, window.innerWidth - 40), hoehe: Math.min(980, window.innerHeight - 90), klasse: "fenster-blatt", pdf: () => dok, onClose: () => { verlauf.length = 0; } });
  f.pdf = () => dok;
  f.koerper.scrollTop = 0;
  return f;
}

// Eigene Seite (neuer Tab): nur das Blatt mit Werkzeugleiste, ohne das übrige Programm
export async function einzelseite(ref) {
  stil();
  let dok;
  try { dok = await dokFuer(ref); } catch (e) { return false; }
  const blatt = blattHtml(dok);
  document.documentElement.classList.add("nur-blatt");
  document.getElementById("blattseite")?.remove();
  document.body.append(h("div", { id: "blattseite" }, leiste(ref, dok, blatt, { einzeln: true }), h("div", { class: "a4-buehne" }, blatt)));
  document.title = `${dok.titel || "Datenblatt"} · Stabsportal`;
  window.scrollTo(0, 0);
  return true;
}

// Klick auf eine Verknüpfung: im Programm öffnet sich das Fenster, auf der eigenen Seite wechselt das Blatt.
// Mit Strg-Klick oder mittlerer Maustaste öffnet der Browser das Blatt in einem neuen Tab.
export function einrichten() {
  stil();
  document.addEventListener("click", e => {
    const a = e.target.closest?.("a.blattlink"); if (!a) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    const ref = a.dataset.blatt || (a.getAttribute("href") || "").replace(/^.*#blatt\//, "");
    e.preventDefault(); e.stopPropagation();
    if (document.documentElement.classList.contains("nur-blatt")) { history.pushState(null, "", "#blatt/" + ref); einzelseite(ref); }
    else oeffnen(ref);
  }, true);
  window.addEventListener("popstate", () => { if (document.documentElement.classList.contains("nur-blatt") && location.hash.startsWith("#blatt/")) einzelseite(location.hash.slice(7)); });
}
