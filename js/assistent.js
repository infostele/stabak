// Assistent: ein Fenster, das aus allem antwortet, was das Programm weiß.
// Reihenfolge: 1 Gruß und „Was kannst du?“, 2 Befehle („Zeige … auf der Karte“, „Datenblatt …“, „Neue Aufgabe: …“),
// 3 eine bestimmte Aufgabe, 4 Fragen zum Gebiet der Lage (Versorger und Störungsnummern, schutzbedürftige Einrichtungen, Brücken,
// Planungssätze), 5 Einsatzpläne, Versorgungsbedarf, Stabspersonal, Hochwassergefahr, Zuständigkeit, 6 eigene Aufgaben, Hinweise,
// Vorschau, Stand, Kosten, Mess- und Warnwerte, 7 Programmhilfe, 8 Datenbasis des Kreises, 9 Lagewissen der aktiven Lage.
// Fehlt in der Frage ein Ort, gilt der Ort der laufenden Lage. Tippfehler werden ausgeglichen (assistent_lage.js).
// Mehrteilige Fragen werden zerlegt, Folgefragen beziehen sich auf die vorige Antwort, und nach jeder Antwort stehen
// passende Ergänzungsfragen zum Anklicken. Namen in den Antworten führen zum Datenblatt (DIN A4).
// Das alles läuft ohne KI und ohne Internet nach festen
// Regeln und Suche. Ist die KI eingerichtet (Einstellungen), vertieft sie die Antwort mit Zugriff auf dieselben Quellen.
// Antworten sind Vorschläge an den Stab. Fehlt eine Angabe, steht sie als Lücke da; nichts wird geschätzt.
import { h, norm, zeit as uhr, datumZeit, dauerText, alterMin, md, download, toCSV, toast, sprachKnopf, anhaengen, kontaktEl, eintragLink, blattLink, blattRef } from "./util.js";
import { fenster, fensterOffen } from "./fenster.js";
import { einstellung, setzeEinstellung, alle } from "./store.js";
import { aktiveLageId, aktiveLage } from "./lagebuch.js";
import { DB, KATEGORIEN } from "./datenbasis.js";
import { EINHEITEN, einheitVon } from "./analyse.js";
import * as A from "./aufgabe.js";
import * as aw from "./auswirkungen.js";
import * as lw from "./lagewissen.js";
import { hilfeSuchen, FUNKTIONEN_HILFE } from "./hilfe.js";
import { antwortenAlle, artenIn } from "./antworten.js";
import * as W from "./assistent_wissen.js";
import * as L from "./assistent_lage.js";
import { blockHtml, pdfErstellen, pdfAusElement } from "./pdf.js";
import { ablaufBloecke } from "./ablaufplan.js";
import { orteErkennen } from "./datenbasis.js";
import { empfehlungen } from "./empfehlung.js";
import { vorlage, eur } from "./vorlagen.js";
import { berechnen as lagestufe } from "./lagestufe.js";
import { aufgabeOeffnen, neueAufgabeDialog, anfrageDialog, hinweisElement, einheitBadge, statusBadge, fristBadge } from "./aufgabe_fenster.js";

let verlaufEl = null, eingabeEl = null, modusEl = null, chipsEl = null, laeuft = false;
let protokoll = [];     // [{ rolle: "ich"|"er", el }] bleibt erhalten, wenn das Fenster geschlossen wird
let kiVerlauf = [];     // Gesprächsverlauf für die KI
let kontext = {};       // Bezug für Folgefragen: zuletzt genannte Art, Ort, Verbandsgemeinde, Einsatzplan, Aufgabe
const gestellt = new Set();   // schon gestellte Fragen, damit Ergänzungsfragen sich nicht wiederholen
const uebung = () => einstellung("betriebsart") === "Übung";
const zeige = (view, opts) => window.stabsportal?.zeige(view, opts);

// ------------------------------------------------------------------ Erkennen, worum es geht
const RE = {
  tun: /\b(was (muss|soll|kann) ich|was (mache|tue) ich|meine aufgaben|zu tun|naechste[rn]? schritt|was steht an|was ist offen|womit (fange|soll|beginne)|was jetzt|was nun|als erstes|zuerst|todo)\b/,
  getan: /\b(was habe ich|was haben wir|schon (getan|erledigt|gemacht)|bisher (getan|erledigt|gemacht)|erledigte aufgaben|was ist erledigt|abgeschlossene aufgaben)\b/,
  vorschau: /\b(was kommt|kommt auf|vorschau|forecast|demnaechst|rechnen muss|entwickelt sich|entwicklung|prognose|als naechstes|worauf (muss|soll) ich mich)\b/,
  hinweis: /\b(hinweis|hinweise|auswirkung|auswirkungen|betrifft mich|gesperrt|sperrung|sperrungen|blockiert|versperrt|zufahrt|lieferweg|weg frei|befahrbar|abhaengig)\b/,
  stand: /\b(stand der lage|lagebild|lagestufe|ueberblick|uebersicht|zusammenfass\w*|fasse .* zusammen|wie ist die lage|wie steht es|status der lage|lagevortrag|was ist passiert|gesamtstand)\b/,
  sperr: /\b(gesperrt\w*|sperrung\w*|blockiert|versperrt|befahrbar|strassen? (frei|dicht|gesperrt)|baeume auf|bruecken?)\b/,
  kosten: /\b(kosten|kostet|teuer|ausgaben|budget|wie viel geld|was haben wir ausgegeben)\b/,
  empf: /\b(empfehl\w*|tipp|tipps|rat|vorgehen|wie gehe ich|was beachten|worauf achten|hinweise zu aufgabe|wen (kann|soll) ich|wer liefert|lieferant\w*|wie erledige)\b/,
  hilfeWie: /\bwie (kann|lege|mache|erstelle|schliesse|oeffne|aendere|funktioniert|geht|trage|zeichne|starte|beende|verschiebe|drucke|sende|loesche|stelle|richte|klappe|vergroessere|verkleinere|ziehe|speichere|sichere|erzeuge|exportiere|nutze|benutze|bediene|melde|plane|teile)\b|anleitung|bedienung|was kann (das programm|ich hier|man hier)|welche funktionen|programmfunktion\w*/,
  hilfeWo: /\b(wie (finde|bekomme)|wo (finde|ist|kann|steht|sehe|stelle))\b/,
  extern: /\b(pegel|pegelstand|wetter|warnung|warnungen|warnlage|regen|niederschlag|wind|sturm|boe|boeen|orkan|strahlung|erdbeben|dwd|temperatur|hitze|messwerte?)\b/,
  einheit: /\b(was macht|aufgaben (der|von|des|bei)|stand (der|bei|von)|wie weit ist|einheit)\b/,
  alle: /\b(alle aufgaben|aufgaben aller|alle einheiten|gesamte aufgaben|aufgabenstand)\b/,
  ueber: /\b(ueberfaellig\w*|frist\w* (abgelaufen|ueberschritten|verstrichen)|verspaetet|im verzug|zu spaet)\b/,
  ablauf: /\b(was fehlt|fehlt noch|noch offen|noch zu tun|naechste[rn]? schritt|ablauf\w*|schritte|unterpunkte)\b/,
};
const EINHEIT_RE = { LTG: /\b(leitung|landrat|gesamtleitung)\b/, LAGE: /\b(lage und dokumentation|dokumentation|einheit lage)\b/, PRESSE: /\b(presse|bevoelkerungsinformation|pressestelle)\b/, INNEN: /\b(innerer dienst|innere[nr]? dienst|personal|finanzen)\b/, ORDNUNG: /\b(ordnung|sicherheit|katastrophenschutz|ordnungsamt)\b/, GESUND: /\b(gesundheit|soziales|betreuung|gesundheitsamt)\b/, VERSORG: /\b(versorgung|infrastruktur|logistik)\b/, UMWELT: /\b(umwelt|veterinaer|wasserwirtschaft)\b/, VERB: /\b(verbindung|verbindungsperson\w*)\b/ };

// ------------------------------------------------------------------ Bausteine der Darstellung
const abschnitt = (quelle, ...kinder) => anhaengen(h("div", { class: "abschnitt" }, h("div", { class: "quelle" }, quelle)), ...kinder);
const knopf = (text, fn, klasse = "klein") => h("button", { class: klasse, type: "button", onclick: fn }, text);
const liste = (zeilen, geordnet = false) => h(geordnet ? "ol" : "ul", {}, ...zeilen.map(z => h("li", {}, ...[].concat(z))));
const tabelle = (kopf, zeilen) => h("div", { class: "tabellenbox auto" }, h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ...kopf.map(k => h("th", {}, k)))), h("tbody", {}, ...zeilen.map(z => h("tr", {}, ...z.map(c => h("td", {}, c ?? "")))))));
const aufgabeLink = a => h("a", { href: "#", title: "Aufgabe öffnen", onclick: e => { e.preventDefault(); aufgabeOeffnen(a.id); } }, `#${a.nr} ${a.titel}`);
const datensatzLink = r => eintragLink(r);

function aufgabeZeile(a, { mitEinheit = false } = {}) {
  const n = A.naechsterSchritt(a), f = A.fortschritt(a);
  return [aufgabeLink(a), " ", mitEinheit ? einheitBadge(A.einheitDer(a), true) : null, " ", A.offen(a) && a.frist ? fristBadge(a.frist) : null,
    h("div", { class: "muted" }, `Stand: ${A.standKurz(a)} (${f.erledigt} von ${f.gesamt} Schritten)${n && A.offen(a) ? ". Nächster Schritt: " + n.titel : ""}${a.kosten?.netto ? ". Kosten rund " + eur(a.kosten.netto) + " netto" : ""}`)].filter(x => x != null);
}

// ------------------------------------------------------------------ Antworten aus den einzelnen Quellen
async function lageDaten() {
  const lageId = aktiveLageId();
  if (!lageId) return { lageId: null, lage: null, aufg: [], anfragen: [], meine: A.meineEinheit() };
  const [lage, aufg, anfragen] = await Promise.all([aktiveLage(), A.aufgabenDerLage(lageId), alle("anfrage", lageId)]);
  return { lageId, lage, aufg, anfragen, meine: A.meineEinheit() };
}
const ohneLage = () => h("div", {}, "Es ist keine Lage aktiv. Oben in der Kopfzeile unter „Lage“ eine Lage anlegen oder wählen, oder im Menü Vorbereitung › Übungen eine Übung starten.");
const ohneEinheit = () => h("div", {}, "Sie haben noch keine Einheit gewählt. ", knopf("Name und Einheit festlegen", () => window.stabsportal?.profil()));

function teilTun(d) {
  if (!d.lageId) return abschnitt("Meine Aufgaben", ohneLage());
  if (!d.meine) return abschnitt("Meine Aufgaben", ohneEinheit());
  const offen = A.ordnen(d.aufg.filter(a => A.einheitDer(a) === d.meine && A.offen(a)));
  const anfr = d.anfragen.filter(q => q.an === d.meine && q.status === "offen");
  const rot = aw.fuerEinheit(d.meine).filter(x => x.stufe >= 3);
  const el = abschnitt(`Was muss ich tun · ${A.einheitName(d.meine)}`);
  if (rot.length) anhaengen(el, h("div", { class: "alarm" }, `Zuerst: ${rot.length} ${rot.length === 1 ? "roter Hinweis" : "rote Hinweise"} für Ihre Einheit. `, knopf("Hinweise zeigen", () => frage("Welche Hinweise gibt es für mich?"))));
  if (anfr.length) anhaengen(el, h("div", {}, h("b", {}, `${anfr.length} offene ${anfr.length === 1 ? "Anfrage" : "Anfragen"} an Ihre Einheit: `), anfr.slice(0, 4).map(q => `F${q.nr} ${A.ANFRAGE_ART[q.art] || q.art} von ${A.einheitName(q.von) === "ohne Einheit" ? (q.quelle || "Leitung") : A.einheitName(q.von)}: ${q.titel}`).join("; "), ". ", knopf("Am Arbeitsplatz beantworten", () => zeige("arbeitsplatz"))));
  if (!offen.length) anhaengen(el, h("div", {}, "Für Ihre Einheit ist keine Aufgabe offen. Neue Aufgabe am Arbeitsplatz oben eintippen, oder im Lagebild eine Meldung auswerten."));
  else anhaengen(el, h("div", {}, `${offen.length} offene ${offen.length === 1 ? "Aufgabe" : "Aufgaben"}, geordnet nach Schutzziel und Zeitfenster:`), liste(offen.slice(0, 8).map(a => aufgabeZeile(a)), true), offen.length > 8 ? h("div", { class: "muted" }, `und ${offen.length - 8} weitere auf der Aufgabentafel.`) : null);
  if (offen[0]) anhaengen(el, h("div", { class: "zeile" }, knopf(`Empfehlung zu #${offen[0].nr}`, () => frage(`Empfehlung zu Aufgabe #${offen[0].nr}`)), knopf("Mein Arbeitsplatz", () => zeige("arbeitsplatz"))));
  return el;
}

async function teilGetan(d) {
  if (!d.lageId) return abschnitt("Was habe ich getan", ohneLage());
  if (!d.meine) return abschnitt("Was habe ich getan", ohneEinheit());
  const { eintraege } = await lw.sammeln(d.lageId);
  const e = eintraege.filter(x => x.einheit === d.meine && ["Erledigte Aufgabe", "Aufgabenstand"].includes(x.art)).slice(0, 12);
  const fertig = d.aufg.filter(a => A.einheitDer(a) === d.meine && a.status === "Abgeschlossen").length;
  const el = abschnitt(`Was habe ich getan · ${A.einheitName(d.meine)}`);
  if (!e.length) return anhaengen(el, h("div", {}, "Für Ihre Einheit ist in dieser Lage noch kein Schritt erledigt und keine Aufgabe abgeschlossen."));
  return anhaengen(el, h("div", {}, `${fertig} abgeschlossene ${fertig === 1 ? "Aufgabe" : "Aufgaben"}. Letzte Schritte, neueste zuerst:`), liste(e.map(x => [h("b", {}, uhr(x.zeit) + " "), x.titel, x.text ? h("div", { class: "muted" }, x.text.slice(0, 220)) : null].filter(Boolean))),
    h("div", { class: "muted" }, "Abgeschlossene Aufgaben stehen im Lagewissen und gehen in den nächsten Lagebericht ein."));
}

function teilVorschau(d) {
  if (!d.lageId) return abschnitt("Was kommt auf mich zu", ohneLage());
  const v = aw.vorschauFuer(d.meine || null).slice(0, 8);
  const el = abschnitt("Was kommt auf mich zu");
  if (!v.length) return anhaengen(el, h("div", {}, "Aus Fristen, Abläufen und der Prognose ergibt sich im Augenblick nichts, was Sie vorbereiten müssten."));
  anhaengen(el, liste(v.map(x => [h("b", {}, `${x.wann}: `), x.titel, h("div", { class: "muted" }, x.text),
    x.aktion?.typ === "aufgabe" && d.meine ? knopf("Als Aufgabe meiner Einheit anlegen", () => neueAufgabeDialog({ titel: x.aktion.titel, prio: x.aktion.prio, schutzziel: x.aktion.schutzziel, beschreibung: x.aktion.beschreibung })) : null].filter(Boolean))));
  anhaengen(el, h("div", { class: "muted" }, "Annahmen aus Fristen, Abläufen und der Regelprognose. Keine Vorhersage."));
  return el;
}

function teilHinweise(d) {
  if (!d.lageId) return null;
  const hw = aw.fuerEinheit(d.meine || null).slice(0, 6);
  const el = abschnitt(d.meine ? `Hinweise und Auswirkungen · ${A.einheitName(d.meine)}` : "Hinweise und Auswirkungen");
  if (!hw.length) return anhaengen(el, h("div", {}, "Zurzeit liegt kein Hinweis vor, der Ihre Aufgaben berührt. Das Programm prüft laufend Sperrungen auf Lieferwegen, überschrittene Fristen, Abhängigkeiten zwischen Aufgaben und neue Meldungen am Ort einer Aufgabe."));
  for (const x of hw) anhaengen(el, hinweisElement(x));
  return el;
}

function teilSperrungen(d) {
  if (!d.lageId) return null;
  const sp = aw.aktuell().sperr || {}, q = sp.quellen || [], br = sp.brueckenNichtFrei || [];
  const el = abschnitt("Sperrungen und Brücken laut Lagekarte");
  if (!q.length && !br.length) return anhaengen(el, h("div", {}, "Auf der Lagekarte ist keine Sperrung und kein gesperrter Bereich eingetragen, und für keine Brücke ist ein Befund festgehalten. Das heißt nur: Dem Stab ist nichts gemeldet."));
  if (q.length) anhaengen(el, h("div", {}, `${q.length} ${q.length === 1 ? "Eintrag sperrt" : "Einträge sperren"} Wege:`), liste(q.slice(0, 12).map(x => [h("b", {}, `${x.art}: `), x.name, x.wer ? h("span", { class: "muted" }, ` · ${x.wer}`) : null, x.e?.notiz ? h("div", { class: "muted" }, x.e.notiz.slice(0, 200)) : null, " ", x.art !== "Brücke" && x.e?.id ? knopf("zeigen", () => zeige("karte", { eintrag: x.e.id })) : null].filter(Boolean))));
  const nurBefund = br.filter(b => b.status !== "gesperrt");
  if (nurBefund.length) anhaengen(el, h("div", {}, h("b", {}, "Brücken mit Einschränkung: "), nurBefund.slice(0, 8).map(b => `${b.name || "Brücke"}: ${b.status}`).join("; "), "."));
  const wege = [...(aw.aktuell().wege?.values() || [])].filter(w => w.art && w.art !== "frei");
  if (wege.length) anhaengen(el, h("div", { class: "warnung" }, `${wege.length} ${wege.length === 1 ? "Lieferweg einer Aufgabe ist" : "Lieferwege von Aufgaben sind"} davon betroffen. Die Hinweise oben nennen Aufgabe, Ursache und Umweg.`));
  anhaengen(el, h("div", { class: "zeile" }, knopf("Karte öffnen", () => zeige("karte"))), h("div", { class: "muted" }, "Grundlage sind die Einträge der Lagekarte und die Brückenbefunde dieser Lage, nicht eine amtliche Verkehrsmeldung."));
  return el;
}

async function teilStand(d) {
  if (!d.lageId) return abschnitt("Stand der Lage", ohneLage());
  const [stufe, wissen, ber] = await Promise.all([lagestufe(d.lage), lw.sammeln(d.lageId), lw.fuerBericht(d.lageId)]);
  const el = abschnitt("Stand der Lage");
  anhaengen(el, h("div", {}, h("b", {}, d.lage.titel), `, Betriebsart ${einstellung("betriebsart", "Vorsorge")}, läuft seit ${dauerText(d.lage.beginn)}. Lagestufe `, h("b", {}, `${stufe.stufe.name} (${stufe.wert} von 100)`), stufe.gruende?.[1] ? `; größter Einfluss: ${stufe.gruende.slice(1).sort((a, b) => (b.punkte || 0) - (a.punkte || 0))[0].text}.` : "."));
  const je = EINHEITEN.map(e => { const a = d.aufg.filter(x => A.einheitDer(x) === e.id); const off = a.filter(A.offen); return { e, off: off.length, ueber: off.filter(A.ueberfaellig).length, fertig: a.filter(x => x.status === "Abgeschlossen").length }; }).filter(x => x.off || x.fertig);
  if (je.length) anhaengen(el, tabelle(["Einheit", "offen", "überfällig", "erledigt"], je.map(x => [einheitBadge(x.e.id, true), x.off, x.ueber ? h("b", { class: "ueberfaellig" }, x.ueber) : "0", x.fertig])));
  else anhaengen(el, h("div", { class: "muted" }, "Noch keine Aufgaben in dieser Lage."));
  const neu = wissen.eintraege.filter(x => ["Meldung", "Lagekarte", "Erledigte Aufgabe", "Entscheidung", "Brücke", "Veröffentlichung"].includes(x.art)).slice(0, 6);
  if (neu.length) anhaengen(el, h("div", { style: "margin-top:6px" }, h("b", {}, "Zuletzt im Lagewissen:")), liste(neu.map(x => [h("span", { class: "muted" }, `${uhr(x.zeit)} ${x.art}${x.verlaesslichkeit ? " [" + x.verlaesslichkeit + "]" : ""}: `), x.titel])));
  if (ber.summe) anhaengen(el, h("div", {}, `Kosten bisher: rund ${eur(ber.summe)} netto geschätzt${ber.summeIst ? ", davon laut Rechnung " + eur(ber.summeIst) : ""}.`));
  anhaengen(el, h("div", { class: "zeile" }, knopf("Lagewissen", () => zeige("lagewissen")), knopf("Lagebericht", () => zeige("lagebericht")), knopf("Aufgabentafel", () => zeige("aufgaben"))));
  return el;
}

async function teilKosten(d, a) {
  if (!d.lageId) return abschnitt("Kosten", ohneLage());
  if (a) {
    const k = a.kosten || {};
    return abschnitt(`Kosten · Aufgabe #${a.nr}`, h("div", {}, aufgabeLink(a), `: geschätzt ${eur(k.netto)} netto${k.brutto ? " (" + eur(k.brutto) + " brutto)" : ""}${a.istKosten != null ? ", laut Rechnung " + eur(a.istKosten) + " netto" : ""}.`),
      k.positionen?.length ? tabelle(["Posten", "Menge", "Satz", "netto"], k.positionen.map(p => [p.text || "", `${String(p.menge).replace(".", ",")} ${p.einheit || ""}`, eur(p.satz), eur(p.summe)])) : null,
      h("div", { class: "muted" }, "Planungswert aus dem Ablauf und den Kostensätzen dieses Arbeitsplatzes (Einstellungen). Verbindlich sind Angebot und Rechnung."));
  }
  const ber = await lw.fuerBericht(d.lageId);
  const el = abschnitt("Kosten der Lage");
  if (!ber.kosten.length) return anhaengen(el, h("div", {}, "Bisher sind keine Kosten angefallen: Es gibt noch keine Aufgabe mit Mengen oder Preisen."));
  anhaengen(el, tabelle(["Einheit", "geschätzt netto", "laut Rechnung", "offen / erledigt"], ber.kosten.map(k => [einheitVon(k.einheit) ? einheitBadge(k.einheit, true) : "ohne Einheit", eur(k.geschaetzt), k.ist ? eur(k.ist) : "–", `${k.offen} / ${k.erledigt}`])),
    h("div", {}, h("b", {}, `Summe: ${eur(ber.summe)} netto geschätzt`), ber.summeIst ? `, davon laut Rechnung ${eur(ber.summeIst)}` : "", "."));
  const teuer = d.aufg.filter(x => x.status !== "Verworfen" && x.kosten?.netto).sort((x, y) => y.kosten.netto - x.kosten.netto).slice(0, 5);
  if (teuer.length) anhaengen(el, h("div", { style: "margin-top:6px" }, h("b", {}, "Größte Posten:")), liste(teuer.map(x => [aufgabeLink(x), ` ${eur(x.kosten.netto)}`])));
  anhaengen(el, h("div", { class: "muted" }, "Schätzwerte aus den Abläufen und Kostensätzen. Angebote und Aufträge stehen im Menü Stab › Anforderungen, Kosten."));
  return el;
}

function teilAufgabe(a, mitEmpfehlung = true, mitAblauf = false) {
  const el = abschnitt(`Aufgabe #${a.nr} · ${A.einheitName(A.einheitDer(a))}`);
  if (mitAblauf) { const n = A.naechsterSchritt(a), f = A.fortschritt(a); anhaengen(el, h("div", {}, h("b", {}, A.offen(a) ? `Noch offen: ${f.gesamt - f.erledigt} von ${f.gesamt} Schritten.` : "Die Aufgabe ist abgeschlossen."), n && A.offen(a) ? ` Als Nächstes: ${n.titel}.` : ""), ...ablaufBloecke(a).map(blockHtml)); }
  anhaengen(el, h("div", {}, aufgabeLink(a), " ", statusBadge(a), " ", A.offen(a) && a.frist ? fristBadge(a.frist) : null),
    h("div", {}, `Ablauf „${vorlage(a.vorlage).name}“, Stand: ${A.standKurz(a)}. Besteht seit ${dauerText(A.beginn(a), a.erledigt || Date.now())}. Kosten rund ${eur(a.kosten?.netto)} netto geschätzt.`));
  const ch = A.chronik(a).slice(-6);
  if (ch.length) anhaengen(el, h("div", { style: "margin-top:6px" }, h("b", {}, "Chronologie (letzte Einträge):")), liste(ch.map(c => [h("span", { class: "muted" }, uhr(c.zeit) + " "), c.text, c.von ? h("span", { class: "muted" }, " · " + c.von) : null].filter(Boolean))));
  for (const x of aw.fuerAufgabe(a.id).slice(0, 3)) anhaengen(el, hinweisElement(x, { mitAufgabe: false }));
  if (mitEmpfehlung && A.offen(a)) {
    const emp = empfehlungen(a);
    if (emp.length) anhaengen(el, h("div", { style: "margin-top:6px" }, h("b", {}, "Empfehlungen:")));
    for (const e of emp.slice(0, 7)) anhaengen(el, h("div", { class: "empf" + (e.luecke ? " luecke" : "") }, h("b", {}, e.titel + (e.text ? ": " : "")), e.text || "",
      e.zeilen?.length ? tabelle(["Name", "Ort", "Telefon, E-Mail", "km"], e.zeilen.slice(0, 5).map(z => [[datensatzLink(z.r || z), z.zusatz ? h("div", { class: "muted" }, z.zusatz) : ""], z.ort, z.r ? kontaktEl(z.r, { leer: "Lücke" }) : z.telefon || h("span", { class: "luecke" }, "Lücke"), z.dist != null ? z.dist.toFixed(1).replace(".", ",") : ""])) : null));
    anhaengen(el, h("div", { class: "muted" }, "Empfehlungen sind Vorschläge aus der Datenbasis. Telefonnummern mit Prüfstatus „ungeprüft“ vor dem Anruf prüfen."));
  }
  anhaengen(el, h("div", { class: "zeile" }, knopf("Aufgabe öffnen", () => aufgabeOeffnen(a.id), "klein primaer")));
  return el;
}

function teilEinheit(d, id) {
  const a = A.ordnen(d.aufg.filter(x => A.einheitDer(x) === id && A.offen(x))), fertig = d.aufg.filter(x => A.einheitDer(x) === id && x.status === "Abgeschlossen");
  const el = abschnitt(`Einheit ${A.einheitName(id)}`);
  if (!d.lageId) return anhaengen(el, ohneLage());
  anhaengen(el, h("div", { class: "muted" }, einheitVon(id)?.zweck || ""));
  if (!a.length && !fertig.length) return anhaengen(el, h("div", {}, "Diese Einheit hat in der Lage noch keine Aufgabe."));
  if (a.length) anhaengen(el, h("div", {}, `${a.length} offen:`), liste(a.slice(0, 8).map(x => aufgabeZeile(x)), true));
  if (fertig.length) anhaengen(el, h("div", {}, `${fertig.length} erledigt: `, fertig.slice(-4).map(x => `#${x.nr} ${x.titel}`).join("; "), "."));
  if (id !== d.meine && d.meine) anhaengen(el, h("div", { class: "zeile" }, knopf(`Anfrage an ${einheitVon(id)?.kurz || id} senden`, () => anfrageDialog({ an: id }))), h("div", { class: "muted" }, "Aufgaben einer anderen Einheit können Sie lesen, aber nicht ändern. Bitten gehen als Anfrage; die Einheit nimmt an oder lehnt ab."));
  return el;
}

function teilAlle(d) {
  if (!d.lageId) return abschnitt("Alle Aufgaben", ohneLage());
  const off = A.ordnen(d.aufg.filter(A.offen));
  const el = abschnitt("Alle offenen Aufgaben der Lage");
  if (!off.length) return anhaengen(el, h("div", {}, "Keine offene Aufgabe."));
  return anhaengen(el, liste(off.slice(0, 12).map(a => aufgabeZeile(a, { mitEinheit: true })), true), off.length > 12 ? h("div", { class: "muted" }, `und ${off.length - 12} weitere.`) : null, h("div", { class: "zeile" }, knopf("Aufgabentafel öffnen", () => zeige("aufgaben"))));
}

async function teilExtern(d) {
  const el = abschnitt(uebung() ? "ÜBUNG · fiktive Mess- und Warnwerte" : "Mess- und Warnwerte (amtliche Dienste)");
  if (!d.lageId) return anhaengen(el, h("div", {}, "Ohne aktive Lage sind keine Werte gespeichert. "), knopf("Wetter und Pegel öffnen", () => zeige("extern")));
  const ext = (await alle("lagedaten", d.lageId)).filter(x => x.art === "Externe Lage" && x.daten?.bewertung).sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
  if (!ext) return anhaengen(el, h("div", {}, uebung() ? "Die Übung hat noch keine Werte geliefert." : "Für diese Lage wurden noch keine Werte abgerufen. Ich rufe sie nicht von selbst ab; der Abruf erfolgt bewusst auf der Seite „Wetter und Pegel“. "), knopf("Wetter und Pegel öffnen", () => zeige("extern")));
  const alt = alterMin(ext.zeit);
  if (ext.fiktiv) anhaengen(el, h("div", { class: "alarm" }, "Alle folgenden Werte sind erfunden und gehören zur Übung. Es wurde nichts live abgerufen."));
  else if (alt > 30) anhaengen(el, h("div", { class: "warnung" }, `Der letzte Abruf ist ${Math.round(alt)} Minuten alt und damit veraltet (älter als 30 Minuten). Bitte neu abrufen.`));
  const b = ext.daten.bewertung;
  anhaengen(el, h("div", {}, `Stand ${datumZeit(ext.zeit)}:`), b.length ? liste(b.map(x => h("span", { class: x.ernst >= 3 ? "ueberfaellig" : "" }, x.text.replace(/^ÜBUNG \(fiktiver Wert\): /, "")))) : h("div", {}, "Keine Schwelle der Rollenbeschreibung erreicht."));
  anhaengen(el, h("div", { class: "zeile" }, knopf("Wetter und Pegel öffnen", () => zeige("extern"))), h("div", { class: "muted" }, ext.fiktiv ? "Quelle: Übungsleitung des Programms." : "Quelle: amtliche Dienste (Pegel RLP und NRW, DWD, BBK, BfS) mit Abrufzeit. Maßgeblich bleiben die amtlichen Meldewege."));
  return el;
}

function teilHilfe(frageText, min = 3) {
  let f = hilfeSuchen(frageText, 3, min);
  const t = norm(frageText);
  const genau = FUNKTIONEN_HILFE.filter(x => t.includes(norm(x.titel)));
  if (genau.length) f = [...genau, ...f.filter(x => !genau.includes(x))].slice(0, 3);
  if (!f.length) return null;
  const el = abschnitt("Programm · so geht es");
  f.forEach((x, i) => anhaengen(el, h("div", { class: "empf" }, h("b", {}, x.titel), h("span", { class: "muted" }, ` · ${x.wo}`), h("div", {}, x.text), i === 0 || f.length === 1 ? liste(x.schritte, true) : null, x.ziel ? knopf("Dorthin wechseln", () => zeige(x.ziel)) : null)));
  anhaengen(el, h("div", { class: "zeile" }, knopf("Ganze Hilfe", () => zeige("hilfe"))));
  return el;
}

async function teilLagewissen(d, frageText) {
  if (!d.lageId) return null;
  const tr = (await lw.suchen(frageText, d.lageId, 8, { nurTreffer: true, minPunkte: 3 })).filter(x => x.art !== "Externe Werte").slice(0, 5);
  if (!tr.length) return null;
  const el = abschnitt("Lagewissen dieser Lage");
  anhaengen(el, liste(tr.map(x => [h("span", { class: "muted" }, `${datumZeit(x.zeit)} · ${x.art}${x.verlaesslichkeit ? " [" + x.verlaesslichkeit + "]" : ""}${x.einheit ? " · " + (einheitVon(x.einheit)?.kurz || x.einheit) : ""}`), h("div", {}, h("b", {}, x.titel)), x.text && x.text !== x.titel ? h("div", { class: "muted" }, x.text.replace(/\s+/g, " ").slice(0, 260)) : null].filter(Boolean))),
    h("div", { class: "zeile" }, knopf("Lagewissen öffnen", () => zeige("lagewissen"))));
  return el;
}

function teilDatenbasis(a) {
  const el = abschnitt("Datenbasis des Kreises", h("div", {}, h("b", {}, a.titel)));
  if (a.text) anhaengen(el, h("div", { style: "white-space:pre-wrap" }, a.text));
  if (a.gemeinden?.length) anhaengen(el, h("div", { class: "asst-gemeinden", style: "margin:6px 0;line-height:1.9" }, ...a.gemeinden.flatMap((g, i) => [i ? " · " : "", blattLink("g/" + g.ags, g.name, "Ortsblatt öffnen (DIN A4)"), g.einw ? ` ${g.einw.toLocaleString("de-DE")}` : ""]), a.mehrGemeinden ? ` · und ${a.mehrGemeinden} weitere` : ""));
  if (a.zeilen?.length) {
    const tb = h("tbody"), mehr = knopf(`Alle ${a.zeilen.length} anzeigen`, () => fuell(a.zeilen.length));
    const fuell = n => {
      tb.innerHTML = "";
      for (const z of a.zeilen.slice(0, n)) { const r = z.r; tb.append(h("tr", {},
        h("td", {}, datensatzLink(r), h("div", { class: "muted" }, z.zusatz || KATEGORIEN[r._kat]?.label || "")),
        h("td", {}, [r.strasse, [r.plz, r.ort || r.ortsgemeinde].filter(Boolean).join(" ")].filter(Boolean).join(", ") || h("span", { class: "luecke" }, "Anschrift: Lücke")),
        h("td", {}, kontaktEl(r, { leer: "–" })),
        h("td", { style: "text-align:right;white-space:nowrap" }, z.dist != null ? z.dist.toFixed(1).replace(".", ",") : ""))); }
      mehr.hidden = a.zeilen.length <= n;
    };
    const mitKm = a.zeilen.some(z => z.dist != null);
    anhaengen(el, h("div", { class: "tabellenbox auto" }, h("table", { class: "tbl asst-tab" + (mitKm ? " mit-km" : "") }, h("colgroup", {}, h("col", { class: "c-name" }), h("col", { class: "c-anschrift" }), h("col", { class: "c-kontakt" }), h("col", { class: "c-km" })),
      h("thead", {}, h("tr", {}, h("th", {}, "Name"), h("th", {}, "Anschrift"), h("th", {}, "Telefon, E-Mail"), h("th", { title: "Entfernung in Luftlinie", style: "text-align:right" }, mitKm ? "km" : ""))), tb)),
      h("div", { class: "zeile" }, mehr, knopf("Als Tabelle sichern", () => download("Antwort.csv", toCSV(a.zeilen.map(z => ({ Name: z.r.name, Art: z.zusatz, Strasse: z.r.strasse, PLZ: z.r.plz, Ort: z.r.ort, Gemeinde: z.r.ortsgemeinde, Telefon: z.r.telefon, Email: z.r.funktions_email, Entfernung_km: z.dist?.toFixed(1), Kennung: z.r.kennung, Pruefstatus: z.r.pruefstatus }))), "text/csv"))));
    fuell(8);
  }
  for (const l of a.luecken || []) anhaengen(el, h("div", { class: "warnung" }, "Lücke: " + l));
  if (a.hinweis) anhaengen(el, h("div", { class: "muted", style: "margin-top:6px" }, a.hinweis));
  return el;
}

// Abschnitt aus Blöcken (Einsatzplan, Bedarf, Stabspersonal, Hochwassergefahr, Zuständigkeit)
function teilWissen(w) {
  const el = abschnitt(w.quelle);
  for (const b of w.bloecke) { const x = blockHtml(b); if (x) el.append(x.matches?.("table.tbl") ? h("div", { class: "tabellenbox auto" }, x) : x); }
  if (w.knoepfe?.length) anhaengen(el, h("div", { class: "zeile" }, ...w.knoepfe.map(k => knopf(k.text, () => k.ziel ? zeige(...k.ziel) : k.pdf ? pdfErstellen(k.pdf) : k.anfrage ? anfrageDialog({ an: k.anfrage }) : k.blatt ? window.stabsportal?.blatt(k.blatt) : k.karte ? import("./karteikarte.js").then(m => m.karteikarteFenster(k.karte)) : null))));
  return el;
}
function teilUeberfaellig(d) {
  if (!d.lageId) return abschnitt("Überfällige Aufgaben", ohneLage());
  const l = A.ordnen(d.aufg.filter(a => A.offen(a) && A.ueberfaellig(a))).sort((a, b) => (A.einheitDer(a) === d.meine ? 0 : 1) - (A.einheitDer(b) === d.meine ? 0 : 1));
  const el = abschnitt("Überfällige Aufgaben");
  if (!l.length) return anhaengen(el, h("div", {}, "Zurzeit ist keine Aufgabe überfällig."));
  return anhaengen(el, h("div", {}, `${l.length} ${l.length === 1 ? "Aufgabe hat ihre" : "Aufgaben haben ihre"} Frist überschritten${d.meine ? `, davon ${l.filter(a => A.einheitDer(a) === d.meine).length} in Ihrer Einheit` : ""}:`), liste(l.slice(0, 12).map(a => aufgabeZeile(a, { mitEinheit: true })), true), h("div", { class: "zeile" }, knopf("Aufgabentafel öffnen", () => zeige("aufgaben"))));
}

// ------------------------------------------------------------------ Regelantwort zusammenstellen
// Liefert { teile: [Element], treffer, daten, leer: bool, aktionen: [...], kontext: Kurztext für die KI }
// Eine Nachricht mit mehreren Fragen wird zerlegt und Teil für Teil beantwortet. Spätere Teile übernehmen Ort und Art des vorigen Teils.
export async function antwort(frageText) {
  const stuecke = W.teilen(frageText);
  if (stuecke.length <= 1) return antwortKorrigiert(stuecke[0] || frageText);
  const ges = { teile: [], treffer: [], daten: { eigene: [] }, leer: true, kontext: "", aktionen: [] };
  for (const [i, st] of stuecke.entries()) {
    const r = await antwortKorrigiert(st, { gleicheNachricht: i > 0 });
    ges.teile.push(h("div", { class: "asst-teilfrage" }, h("span", {}, `Teil ${i + 1} von ${stuecke.length}`), st.replace(/^(und|sowie|außerdem)\s+/i, "")));
    if (r.leer) ges.teile.push(h("div", { class: "muted" }, "Dazu finde ich nichts. Bitte Art und Ort nennen oder die Frage einzeln stellen."));
    else { ges.teile.push(...r.teile); ges.leer = false; }
    ges.treffer.push(...r.treffer.filter(x => !ges.treffer.includes(x)));
    ges.aktionen.push(...(r.aktionen || []));
    ges.d = r.d;
    ges.daten = { ...ges.daten, ...r.daten, eigene: [...ges.daten.eigene, ...(r.daten.eigene || [])] };
  }
  ges.kontext = ges.treffer.length ? `Das Programm hat die ${stuecke.length} Teilfragen regelbasiert beantwortet aus: ${ges.treffer.join(", ")}.` : "Das Programm hat regelbasiert nichts gefunden.";
  return ges;
}
// Gespräch neu beginnen: Bezug auf frühere Fragen vergessen
export function zuruecksetzen() { kontext = {}; kiVerlauf = []; gestellt.clear(); }

// Tippfehler: Erkennt die berichtigte Fassung mehr (Art, Ort) oder findet die Frage sonst nichts Rechtes, gilt die berichtigte Fassung.
// Die Antwort nennt dann, wie die Frage verstanden wurde.
async function antwortKorrigiert(text, opt = {}) {
  const k = DB.geladen ? L.korrigieren(text) : null;
  if (!k) return antwortEinzeln(text, opt);
  const erkannt = x => artenIn(x).length + orteErkennen(x).length, vorher = { ...kontext };
  const verstanden = r => { r.teile.unshift(h("div", { class: "asst-bezug" }, `Verstanden als: „${k}“`)); r.verstanden = k; return r; };
  if (erkannt(k) > erkannt(text)) { const r = await antwortEinzeln(k, opt); if (!r.leer) return verstanden(r); kontext = vorher; }
  const r = await antwortEinzeln(text, opt);
  if (r.leer || r.schwach) { const nach = { ...kontext }; kontext = vorher; const r2 = await antwortEinzeln(k, opt); if (!r2.leer && !r2.schwach) return verstanden(r2); kontext = nach; }
  return r;
}

async function antwortEinzeln(frageRoh, { gleicheNachricht = false } = {}) {
  const d = await lageDaten();
  const orteLage = await L.lageOrte(d), lageOrt = orteLage[0] || null;   // Orte der laufenden Lage, der wichtigste zuerst
  const teile = [], treffer = [], daten = { eigene: [] }, aktionen = [];
  const dazu = (name, el) => { if (el) { teile.push(el); treffer.push(name); } };
  const merken = w => { kontext = { ...kontext, zuletzt: w.name, ...Object.fromEntries(Object.entries(w.kontext || {}).filter(([, v]) => v !== undefined)) }; if (w.kontext?.ort) kontext.vg = w.kontext.vg; };
  const fertig = (extra = {}) => { if (d.lage) daten.lageOrte = orteLage.map(o => o.name); return { teile, treffer, daten, d, aktionen, leer: !treffer.length, kontext: treffer.length ? `Das Programm hat regelbasiert bereits geantwortet aus: ${treffer.join(", ")}.` : "Das Programm hat regelbasiert nichts gefunden.", ...extra }; };

  // 1 Gruß, Dank, „Was kannst du?“
  const gs = gleicheNachricht ? null : L.gespraech(frageRoh, { lage: !!d.lageId, ort: lageOrt });
  if (gs) { dazu("gespraech", teilWissen(gs)); daten.eigene.push(...(gs.folge || [])); return fertig(); }
  // 2 Befehl: Karte zeigen, Datenblatt öffnen, Aufgabe anlegen oder öffnen, Seite wechseln. Ausgeführt wird im Fenster (frage).
  const bf = L.befehl(frageRoh, { ctx: kontext, d, lageOrt });
  if (bf) { dazu("aktion", teilWissen(bf)); daten.eigene.push(...(bf.folge || [])); if (bf.aktion) aktionen.push(bf.aktion); merken(bf); return fertig(); }

  const erg = W.ergaenzen(frageRoh, kontext, { gleicheNachricht }), frageText = erg.text;
  const t = norm(frageText);
  let bezugGenutzt = false;

  // 3 bestimmte Aufgabe: "#3", "Aufgabe 3"
  const nr = /#\s*(\d+)/.exec(frageText)?.[1] || /\baufgabe (?:nr\.? ?|nummer )?(\d+)\b/.exec(t)?.[1];
  const aufgabe = nr ? d.aufg.find(a => String(a.nr) === nr) : null;
  if (nr && !aufgabe && d.lageId) dazu("aufgabe", abschnitt("Aufgabe", h("div", {}, `Eine Aufgabe #${nr} gibt es in dieser Lage nicht.`)));
  if (aufgabe) {
    if (RE.kosten.test(t)) dazu("kosten", await teilKosten(d, aufgabe));
    dazu("aufgabe", teilAufgabe(aufgabe, !RE.kosten.test(t), RE.ablauf.test(t)));
    daten.aufgabe = aufgabe; daten.aufgabeOrt = aufgabe.ort?.ortsgemeinde || aufgabe.ort?.name && orteErkennen(aufgabe.ort.name)[0]?.name || orteErkennen(`${aufgabe.titel} ${aufgabe.beschreibung || ""}`)[0]?.name || null;
    kontext = { ...kontext, aufgabeNr: aufgabe.nr, zuletzt: "aufgabe", ...(daten.aufgabeOrt ? { ort: orteErkennen(daten.aufgabeOrt)[0] || kontext.ort, vg: undefined } : {}) };
  }
  // Bedienfrage? „Wie lege ich …“ immer; „Wo ist …“ nur, wenn weder eine Art noch ein Ort gemeint ist („Wo ist die nächste Feuerwehr?“ ist keine Bedienfrage)
  const arten0 = DB.geladen ? artenIn(frageText) : [], orte0 = DB.geladen ? orteErkennen(frageText) : [];
  const willHilfe = RE.hilfeWie.test(t) || (RE.hilfeWo.test(t) && !arten0.length && !orte0.length);

  // 4 und 5 Wissen mit eigener Rechnung. Zuerst Fragen zum Gebiet der Lage, dann Einsatzplan, Bedarf, Personal, Hochwassergefahr, Zuständigkeit
  const wissen = [];
  if (!aufgabe && !willHilfe) {
    const ko = { ctx: { ...kontext, lageTitel: d.lage?.titel || "" }, lageOrt, orteLage, d };
    const eigen = L.versorgerAntwort(frageRoh, ko) || L.betroffeneAntwort(frageRoh, ko) || L.reserveAntwort(frageRoh, ko) || await L.satzAntwort(frageRoh) || await L.satzFehlt(frageRoh) || await L.brueckenAntwort(frageRoh, ko);
    if (eigen) wissen.push(eigen);
    else {
      const bedarf = await W.bedarfAntwort(frageText), mitZahl = bedarf && bedarf.bloecke.some(b => b.tabelle);
      const plan = mitZahl ? null : await W.planAntwort(frageText, kontext, d.meine, lageOrt);
      if (plan) wissen.push(plan);
      else for (const w of [bedarf, await W.personalAntwort(frageText), W.gefahrAntwort(frageText, kontext), W.betriebeAntwort(frageText, { ...kontext, ort: kontext.ort || lageOrt }), W.zustaendigAntwort(frageText)]) if (w) wissen.push(w);
      if (wissen.length) bezugGenutzt = true;
    }
  }
  const hat = n => wissen.some(w => w.name === n);
  const nurWissen = ["plan", "bedarf", "versorger", "betroffene", "reserve", "satz"].some(hat);

  for (const w of wissen) { dazu(w.name, teilWissen(w)); daten.eigene.push(...(w.folge || [])); merken(w); }
  // 6 Fragen an das Programm: eigene Aufgaben, Hinweise, Stand, Kosten, Messwerte
  if (!aufgabe && !nurWissen) {
    if (RE.tun.test(t)) { dazu("tun", teilTun(d)); daten.topAufgabe = d.meine ? A.ordnen(d.aufg.filter(a => A.einheitDer(a) === d.meine && A.offen(a)))[0] : null; }
    if (RE.getan.test(t)) dazu("getan", await teilGetan(d));
    if (RE.vorschau.test(t)) dazu("vorschau", teilVorschau(d));
    if (RE.sperr.test(t) && !hat("gefahr")) dazu("sperrungen", teilSperrungen(d));
    if (RE.hinweis.test(t) && !hat("gefahr") && !hat("bruecken")) dazu("hinweise", teilHinweise(d));
    if (RE.ueber.test(t)) dazu("ueberfaellig", teilUeberfaellig(d));
    if (RE.alle.test(t)) dazu("alle", teilAlle(d));
    if (RE.einheit.test(t) && !hat("personal")) { const id = Object.keys(EINHEIT_RE).find(k => EINHEIT_RE[k].test(t)); if (id) dazu("einheit", teilEinheit(d, id)); }
    if (RE.stand.test(t) || /^(lage|stand|status|lagestand|sachstand|lageueberblick)\??$/.test(t.trim())) dazu("stand", await teilStand(d));
    if (RE.kosten.test(t) && !willHilfe) dazu("kosten", await teilKosten(d, null));
    if (RE.empf.test(t) && d.meine && d.lageId && !treffer.includes("tun") && !wissen.length && !arten0.length && !willHilfe) { const top = A.ordnen(d.aufg.filter(a => A.einheitDer(a) === d.meine && A.offen(a)))[0]; if (top) { dazu("aufgabe", teilAufgabe(top)); daten.aufgabe = top; } }
    if (RE.extern.test(t) && !willHilfe && !hat("gefahr")) dazu("extern", await teilExtern(d));
  }
  // 7 Programmhilfe
  if (willHilfe) dazu("hilfe", teilHilfe(frageText));

  const APP = ["tun", "getan", "vorschau", "hinweise", "sperrungen", "alle", "einheit", "stand", "kosten", "extern", "ueberfaellig", "plan", "bedarf", "personal", "zustaendig", "gefahr", "betriebe", "versorger", "betroffene", "reserve", "satz", "bruecken"];
  const appFrage = treffer.some(x => APP.includes(x));
  // Lagewissen wird immer mitgesucht (außer bei Bedienfragen), steht aber hinter der eigentlichen Antwort
  // Gesucht wird ohne den Ortsnamen, sonst träfe jede Frage mit „Weitefeld“ alle Meldungen aus Weitefeld.
  const ortsWorte0 = new Set(orte0.flatMap(o => L.worte(o.name))), lwFrage = L.worte(frageText).filter(w => !ortsWorte0.has(w)).join(" ");
  const lwErlaubt = !willHilfe && !aufgabe && (!appFrage || treffer.includes("sperrungen"));
  let lwEl = lwErlaubt && lwFrage ? await teilLagewissen(d, lwFrage) : null;

  // 8 Datenbasis: gezielte Treffer (Art, Ort, Eigenschaft) immer; freie Namenssuche nur, wenn sonst nichts passt
  const liefern = hat("bedarf") && arten0.length > 0 && /\bwer\b|lieferant|woher|wo bekomm|caterer|catering/.test(t);   // „Wer liefert Essen für 80 Leute?“: Bedarf und Anbieter
  let nurFrei = true;
  if (!aufgabe && !willHilfe && (liefern || !wissen.some(w => ["plan", "bedarf", "gefahr", "personal", "betriebe", "zustaendig", "versorger", "betroffene", "reserve", "satz", "bruecken"].includes(w.name)))) {
    const arten = arten0;
    for (const a of antwortenAlle(frageText, { lageOrt })) {
      const frei = !!a.frei || /^(Treffer in der Datenbasis|Keine Antwort aus der Datenbasis)/.test(a.titel), fehlt = /^Datenbasis fehlt/.test(a.titel);
      if (!(fehlt ? !appFrage : (a.zeilen?.length || a.text) && !/^Keine Antwort/.test(a.titel) && !(frei && (appFrage || lwEl)))) continue;
      if (liefern && !a.bezug?.art) continue;
      if (a.ortsprofil && appFrage) continue;   // „Pegel Betzdorf“: gefragt sind Messwerte, nicht das Ortsprofil
      const el = teilDatenbasis(a);
      if (a.ortsprofil && a.bezug?.ort) {
        for (const b of W.ortGefahrBloecke(a.bezug.ort.ags)) { const x = blockHtml(b); if (x) el.insertBefore(x, el.querySelector(".tabellenbox")); }
        const ags = a.bezug.ort.ags;
        el.insertBefore(h("div", { class: "zeile", style: "margin:6px 0" }, knopf("Ortsblatt (DIN A4)", () => window.stabsportal?.blatt("g/" + ags), "klein primaer"), knopf("Auf der Karte zeigen", () => zeige("karte", { gemeinde: ags })), knopf("Versorger und Störungsnummern", () => frage(`Versorger in ${a.bezug.ort.name}`))), el.querySelector(".tabellenbox"));
      }
      if (a.einrichtung) {
        try { const dok = await (await import("./dokumente.js")).poiDok(a.einrichtung); const i = dok.bloecke.findIndex(b => b.h === "Lage und Gefährdung"); const kv = i >= 0 ? dok.bloecke.slice(i + 1).find(b => b.kv) : null;
          if (kv) anhaengen(el, h("div", { style: "margin-top:6px" }, h("b", {}, `Lage und Gefährdung: ${a.einrichtung.name}`)), blockHtml(kv), h("div", { class: "zeile" }, knopf("Datenblatt (DIN A4)", () => window.stabsportal?.blatt(blattRef(a.einrichtung)), "klein primaer"), knopf("Karteikarte öffnen", async () => (await import("./karteikarte.js")).karteikarteFenster(a.einrichtung)))); } catch (e) { console.warn(e); }
        daten.einrichtung = a.einrichtung;
      }
      dazu("datenbasis", el);
      if (!frei) nurFrei = false;
      bezugGenutzt = true;
      if (a.bezug?.art) {
        const lesbar = x => (/^(unterbring|unterkomm|liefer|essen|baeume|baum|bringt|kocht|tanken)/.test(x.wort) ? null : frageRoh.split(/[\s,;:?!()]+/).find(w => norm(w).includes(x.wort) && norm(w).length <= x.wort.length + 4)) || x.a.name.split(/[,(]/)[0].trim();
        daten.bezug = a.bezug; daten.anzahl = a.zeilen?.length || 0; daten.artWort = lesbar(arten.find(x => x.a.name === a.bezug.art) || arten[0] || { wort: "", a: { name: a.bezug.art } });
        kontext = { ...kontext, zuletzt: "datenbasis", artWort: arten.map(lesbar).join(" und ") || kontext.artWort, artName: arten.map(x => x.a.name).join(", ") || kontext.artName, ort: a.bezug.ort || (a.bezug.vg || a.bezug.kreis ? null : kontext.ort), vg: a.bezug.vg || (a.bezug.ort || a.bezug.kreis ? null : kontext.vg), radius: a.bezug.radius };
      } else if (a.bezug?.ort) { daten.bezug = a.bezug; daten.ortsprofil = !!a.ortsprofil; kontext = { ...kontext, zuletzt: "datenbasis", ort: a.bezug.ort, vg: null }; }
    }
  }
  // 9 Lagewissen der aktiven Lage, hinter der eigentlichen Antwort. Gibt es sonst nichts, auch mit dem Ortsnamen suchen.
  if (!lwEl && lwErlaubt && !teile.length) lwEl = await teilLagewissen(d, frageText);
  if (lwEl) dazu("lagewissen", lwEl);
  let notHilfe = false;
  if (!teile.length) { const el = teilHilfe(frageText, 6); if (el) { dazu("hilfe", el); notHilfe = true; } }   // letzte Möglichkeit: Bedienhilfe, nur bei deutlichem Stichwort
  if (erg.bezug && bezugGenutzt) teile.unshift(h("div", { class: "asst-bezug" }, erg.bezug));
  // schwach: nur Zufallstreffer (freie Namenssuche, Lagewissen, Hilfe nach Stichwort). Dann lohnt der Versuch mit berichtigten Tippfehlern.
  const schwach = treffer.length > 0 && treffer.every(x => x === "lagewissen" || (x === "hilfe" && notHilfe) || (x === "datenbasis" && nurFrei));
  return fertig({ schwach });
}

// Befehl aus einer Antwort ausführen (Dialog, Datenblatt, Seite)
function ausfuehren(ak) {
  try {
    if (ak.typ === "aufgabeNeu") neueAufgabeDialog({ titel: ak.titel || "" });
    else if (ak.typ === "aufgabe") aufgabeOeffnen(ak.id);
    else if (ak.typ === "blatt") window.stabsportal?.blatt(ak.ref);
    else if (ak.typ === "seite") zeige(ak.key, ak.opts || {});
    else if (ak.typ === "profil") window.stabsportal?.profil();
  } catch (e) { console.warn("Befehl nicht ausgeführt", e); }
}

// ------------------------------------------------------------------ Fenster
function blase(rolle, ...kinder) {
  const el = anhaengen(h("div", { class: "asst-msg " + rolle }), ...kinder);
  protokoll.push({ rolle, el });
  if (verlaufEl) { verlaufEl.append(el); verlaufEl.scrollTop = verlaufEl.scrollHeight; }
  return el;
}
const uebungMarke = () => uebung() ? h("div", { class: "uebung", style: "position:static;margin:-2px 0 6px;font-size:13px;padding:2px 8px" }, "ÜBUNG") : null;

async function kiDa() { try { return (await import("./ki.js")).kiVerfuegbar(); } catch { return false; } }

function vorschlaege() {
  const lage = !!aktiveLageId(), einh = !!A.meineEinheit();
  const v = lage && einh ? ["Was muss ich jetzt tun?", "Was kommt auf mich zu?", "Welche Einrichtungen sind betroffen?", "Wer ist der Netzbetreiber?", "Wo ist die nächste Feuerwehr?", "Welche Hinweise gibt es für mich?", "Wie ist der Stand der Lage?", "Was kostet die Lage bisher?", "Was habe ich getan?"]
    : ["Was kannst du?", "Wie lege ich eine Aufgabe an?", "Wie starte ich eine Übung?"];
  v.push(uebung() ? "Wie sind die fiktiven Pegel- und Wetterwerte?" : "Wie lege ich eine Aufgabe an?", "Einsatzplan Hochwasser Sieg in Betzdorf", "Wer hat jetzt Dienst?", "Versorgungsbedarf für 200 Personen für 2 Tage", "Pflegeheime in Betzdorf", "Wer hat Bagger in Daaden und 10 km Umkreis?", "Datenblatt Betzdorf", "Zeige Daaden auf der Karte", "Notrufnummern", "Was kannst du?");
  return [...new Set(v)];
}

async function modusZeigen() {
  if (!modusEl) return;
  const ki = await kiDa(), n = DB.geladen ? Object.values(DB.kat).reduce((s, a) => s + a.length, 0) : 0;
  modusEl.innerHTML = "";
  const immer = h("input", { type: "checkbox", id: "asstKiImmer" }); immer.checked = !!einstellung("assistentKI", false);
  immer.onchange = () => setzeEinstellung("assistentKI", immer.checked);
  anhaengen(modusEl, `Quellen: Programmhilfe, Aufgaben, Lagewissen, ${uebung() ? "fiktive Übungswerte" : "Mess- und Warnwerte"}, Datenbasis${n ? " (" + n.toLocaleString("de-DE") + " Einträge)" : " (nicht geladen)"}. `,
    ki ? h("label", { style: "white-space:nowrap" }, immer, ` KI (${einstellung("modell", "claude-fable-5-2").replace("claude-", "")}) immer vertiefen`) : h("span", {}, "KI nicht eingerichtet: Antworten nach festen Regeln und Suche. ", h("a", { href: "#", onclick: e => { e.preventDefault(); zeige("einstellungen"); } }, "Einrichten")));
}

function begruessen() {
  const n = DB.geladen ? Object.values(DB.kat).reduce((s, a) => s + a.length, 0) : 0;
  blase("er", uebungMarke(), h("div", {}, h("b", {}, "Guten Tag. "), "Fragen Sie mich nach Ihren Aufgaben, dem Stand der Lage, Kosten, Sperrungen, Mess- und Warnwerten, nach betroffenen Einrichtungen, Versorgern und Störungsnummern, nach Einsatzplänen, dem Versorgungsbedarf, dem Schichtplan des Stabes, nach Einrichtungen und Betrieben im Kreis oder nach der Bedienung des Programms. Nennen Sie keinen Ort, nehme ich den Ort der laufenden Lage. Ich führe auch Befehle aus: „Zeige Daaden auf der Karte“, „Datenblatt Betzdorf“, „Neue Aufgabe: Kraftstoff bestellen“."),
    h("div", { style: "margin-top:4px" }, "Namen in meinen Antworten sind Verknüpfungen zum Datenblatt (DIN A4, auch als PDF). Tippfehler gleiche ich aus. Mehrere Fragen in einer Nachricht beantworte ich nacheinander. Unter jeder Antwort schlage ich Ergänzungsfragen vor."),
    h("div", { class: "muted", style: "margin-top:4px" }, `Ich kenne alle Programmfunktionen, das Lagewissen der aktiven Lage, die Aufgaben aller Einheiten und die Datenbasis des Kreises${n ? " mit " + n.toLocaleString("de-DE") + " Einträgen" : ""}. Was dort nicht steht, nenne ich als Lücke und erfinde es nicht. Meine Antworten sind Vorschläge an den Stab. Bei akuter Gefahr: 112 oder 110.`));
}

function chipsZeigen() {
  if (!chipsEl) return;
  chipsEl.innerHTML = "";
  chipsEl.classList.toggle("kompakt", protokoll.length > 1);
  for (const v of vorschlaege()) chipsEl.append(h("button", { type: "button", onclick: () => frage(v) }, v));
}

export function oeffnen(frageText = "") {
  let f = fensterOffen("assistent");
  if (!f) {
    verlaufEl = h("div", { class: "asst-verlauf", "aria-live": "polite" });
    modusEl = h("div", { class: "asst-modus" });
    chipsEl = h("div", { class: "asst-vorschlaege" });
    eingabeEl = h("textarea", { rows: 2, placeholder: "Frage oder Befehl, z. B. „Was muss ich jetzt tun?“, „Welche Einrichtungen sind betroffen?“, „Kitas in Wissen“, „Datenblatt Betzdorf“ (Enter sendet)", "aria-label": "Frage an den Assistenten" });
    eingabeEl.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); frage(); } });
    const mikro = sprachKnopf(eingabeEl);
    const inhalt = h("div", { class: "asst" }, modusEl, verlaufEl, chipsEl,
      h("div", { class: "asst-eingabe" }, eingabeEl, h("div", { class: "spalte", style: "display:flex;flex-direction:column;gap:6px" }, h("button", { class: "primaer", type: "button", onclick: () => frage() }, "Senden"), mikro,
        h("button", { class: "klein", type: "button", title: "Gespräch leeren und neu beginnen", onclick: () => { protokoll = []; zuruecksetzen(); verlaufEl.innerHTML = ""; begruessen(); chipsZeigen(); } }, "Neu"))));
    f = fenster({ id: "assistent", titel: "Assistent", breite: 620, hoehe: Math.min(820, window.innerHeight - 110), klasse: "asst-fenster", inhalt, onClose: () => { verlaufEl = eingabeEl = modusEl = chipsEl = null; } });
    for (const p of protokoll) verlaufEl.append(p.el);
    if (!protokoll.length) begruessen();
    verlaufEl.scrollTop = verlaufEl.scrollHeight;
  }
  modusZeigen(); chipsZeigen();
  if (frageText) frage(frageText); else setTimeout(() => eingabeEl?.focus(), 50);
  return f;
}

export async function frage(text) {
  if (!verlaufEl) { oeffnen(text); return; }
  const q = (text ?? eingabeEl.value).trim();
  if (!q || laeuft) return;
  if (text == null) eingabeEl.value = "";
  laeuft = true;
  const meins = blase("ich", q);
  const box = blase("er", uebungMarke());
  try {
    gestellt.add(norm(q));
    const a = await antwort(q);
    for (const el of a.teile) box.append(el);
    const ki = await kiDa();
    if (a.leer) anhaengen(box, h("div", {}, "Dazu finde ich in Aufgaben, Lagewissen, Datenbasis und Programmhilfe nichts Passendes. Ich rate nicht. So finde ich etwas: Einrichtungsart und Ort nennen („Kitas in Wissen“), eine Aufgabennummer („#3“), einen Befehl („Datenblatt Betzdorf“) oder eine Frage zur Bedienung („Wie schließe ich eine Aufgabe ab?“)."),
      h("div", { class: "asst-folge nicht-drucken" }, h("span", { class: "asst-folge-titel" }, "Versuchen Sie:"), ...(a.d?.lageId ? ["Was muss ich jetzt tun?", "Welche Einrichtungen sind betroffen?", "Was kannst du?"] : ["Was kannst du?", "Pflegeheime in Betzdorf", "Wie starte ich eine Übung?"]).map(f => h("button", { type: "button", onclick: () => frage(f) }, f))),
      ki ? null : h("div", { class: "muted", style: "margin-top:4px" }, "Freie Fragen beantwortet die KI, sobald sie in den Einstellungen eingerichtet ist."));
    for (const ak of a.aktionen || []) ausfuehren(ak);
    if (ki) {
      const kiBox = h("div", { class: "abschnitt" }, h("div", { class: "quelle" }, "KI-Vertiefung"));
      box.append(kiBox);
      if (a.leer || einstellung("assistentKI", false)) kiFragen(q, a, kiBox);
      else kiBox.append(knopf("Mit KI vertiefen", () => kiFragen(q, a, kiBox)));
    }
    // Ergänzungsfragen, die bei der Aufgabe weiterhelfen, und PDF dieser Antwort
    const folge = a.leer ? [] : W.folgefragen({ treffer: a.treffer, daten: a.daten, d: a.d, gestellt });
    const fuss = h("div", { class: "asst-folge nicht-drucken" });
    if (folge.length) anhaengen(fuss, h("span", { class: "asst-folge-titel" }, "Dazu passend:"), ...folge.map(f => h("button", { type: "button", onclick: () => frage(f) }, f)));
    if (!a.leer) fuss.append(h("button", { type: "button", class: "asst-pdf", title: "Diese Antwort als PDF mit Wappen und Datum", onclick: () => pdfAusElement(box, q.length > 90 ? q.slice(0, 90) + " …" : q, { art: "Antwort des Assistenten" }) }, "PDF"));
    if (fuss.children.length) box.append(fuss);
  } catch (e) { console.error(e); box.append(h("div", { class: "warnung" }, "Bei der Antwort ist ein Fehler aufgetreten: " + (e.message || e))); }
  laeuft = false;
  if (verlaufEl) verlaufEl.scrollTop = meins.offsetTop - 8;
  chipsZeigen();
}

async function kiFragen(q, regel, box) {
  box.innerHTML = ""; box.append(h("div", { class: "quelle" }, `KI-Vertiefung (${einstellung("modell", "claude-fable-5-2").replace("claude-", "")})`));
  const wz = h("div", { class: "muted" }, "KI arbeitet …"), out = h("div", {});
  box.append(wz, out);
  try {
    const ki = await import("./ki.js");
    const r = await ki.fragen(kiVerlauf, `${q}\n\n(${regel.kontext} Antworte kurz und prüfe mit deinen Werkzeugen. Fehlende Angaben als Lücke mit Beschaffungsweg.)`, {
      onText: t => { out.innerHTML = md(t); if (verlaufEl) verlaufEl.scrollTop = verlaufEl.scrollHeight; },
      onWerkzeug: n => { wz.textContent = "Die KI liest: " + ({ datenbasis_suchen: "Datenbasis", lagewissen_lesen: "Lagewissen", aufgaben_lesen: "Aufgaben", hinweise_und_vorschau: "Hinweise und Vorschau", empfehlung_zu_aufgabe: "Empfehlungen", externe_lage_abrufen: uebung() ? "fiktive Übungswerte" : "amtliche Mess- und Warnwerte", lagestand_lesen: "Lagestand", web_search: "Internet" }[n] || n) + " …"; } });
    out.innerHTML = md(r.text); wz.textContent = "";
    if (r.vorschlaege?.length) {
      const meine = A.meineEinheit();
      box.append(h("div", { style: "margin-top:6px" }, h("b", {}, "Aufgabenvorschläge der KI:")), liste(r.vorschlaege.map(v => {
        const e = einheitVon(v.einheit || v.funktion)?.id || "";
        return [h("b", {}, v.titel), " ", e ? einheitBadge(e, true) : null, v.beschreibung ? h("div", { class: "muted" }, v.beschreibung) : null,
          e && e === meine ? knopf("Als Aufgabe meiner Einheit anlegen", () => neueAufgabeDialog({ titel: v.titel, beschreibung: v.beschreibung || "", prio: v.prio || "2h", schutzziel: v.schutzziel || 4 }))
            : knopf(e ? `Als Anfrage an ${einheitVon(e)?.kurz || e}` : "Als Anfrage an eine Einheit", () => anfrageDialog({ an: e || undefined, titel: v.titel, text: v.beschreibung || "", prio: v.prio || "2h", schutzziel: v.schutzziel || 4, art: "Vorschlag" }))].filter(Boolean);
      })));
    }
  } catch (e) { wz.textContent = ""; out.textContent = "KI nicht erreichbar: " + (e.message || e); toast("KI nicht erreichbar", "warn"); }
}
