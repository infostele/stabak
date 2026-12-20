// Assistent, Verständnis und Lagebezug. Dieses Modul sorgt dafür, dass der Assistent Fragen so versteht, wie sie im
// Stab gestellt werden: mit Tippfehlern, ohne Ortsangabe (dann gilt der Ort der laufenden Lage), als Befehl
// („Zeige Weitefeld auf der Karte“, „Neue Aufgabe: …“, „Datenblatt …“) oder als Frage nach dem Gebiet der Lage
// („Welche Einrichtungen sind betroffen?“, „Wer ist der Netzbetreiber?“). Alles läuft nach festen Regeln, ohne KI und
// ohne Internet. Fehlt eine Angabe in der Datenbasis, steht sie als Lücke da; nichts wird geschätzt.
import { DB, orteErkennen, gemeinde, KATEGORIEN, gemeindeVonPunkt } from "./datenbasis.js";
import { norm, kontaktWert, eintragWert, einheitWert, blattRef } from "./util.js";
import { hilfeText } from "./hilfe.js";
import { artenIn, gebietErkennen, stichworte, einrichtungFinden } from "./antworten.js";
import { EINHEITEN } from "./analyse.js";
import { alle } from "./store.js";
import { kaskaden } from "./kaskaden.js";

const n0 = v => Math.round(+v || 0).toLocaleString("de-DE");
export const worte = stichworte;
const eur = v => (+v).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
const vgVon = ags => gemeinde(ags)?.verbandsgemeinde || "";

// ---------------------------------------------------------------- Orte der laufenden Lage
// Aus Titel und Beschreibung der Lage, den Meldungen und den Orten der Aufgaben. Der wichtigste Ort steht vorn.
export async function lageOrte(d) {
  if (!d?.lageId || !DB.geladen) return [];
  const punkte = new Map(), dazu = (ags, p) => { if (ags && gemeinde(ags)) punkte.set(ags, (punkte.get(ags) || 0) + p); };
  orteErkennen(d.lage?.titel || "").forEach((o, i) => dazu(o.ags, 6 - Math.min(i, 2)));
  orteErkennen(d.lage?.beschreibung || "").forEach(o => dazu(o.ags, 3));
  let meld = []; try { meld = await alle("meldung", d.lageId); } catch { /* ohne Meldungen */ }
  for (const m of meld) { const l = [].concat(m.ags || []); l.forEach(a => dazu(a, 2)); if (!l.length) orteErkennen(m.inhalt || "").forEach(o => dazu(o.ags, 2)); }
  for (const a of d.aufg || []) { if (a.ort?.ags) dazu(a.ort.ags, 1); else if (a.ort?.lat != null) dazu(gemeindeVonPunkt(+a.ort.lat, +a.ort.lon)?.ags, 1); }
  return [...punkte].sort((a, b) => b[1] - a[1]).map(([ags]) => ({ ags, name: gemeinde(ags).name }));
}

// ---------------------------------------------------------------- Tippfehler
// Unbekannte Wörter werden mit Ortsnamen und Fachwörtern verglichen. Weicht ein Wort nur um einen Buchstaben ab
// (bei langen Wörtern um zwei), gilt das bekannte Wort. Genutzt wird das nur, wenn die Frage sonst keine Antwort findet,
// und die Antwort nennt dann, wie die Frage verstanden wurde.
const FACHWORTE = ("Pflegeheim Pflegeheime Altenheim Altenheime Seniorenheim Seniorenheime Krankenhaus Krankenhäuser Klinik Kliniken Feuerwehr Feuerwehren Tankstelle Tankstellen " +
  "Apotheke Apotheken Schule Schulen Grundschule Gymnasium Kindergarten Kindergärten Kindertagesstätte Halle Hallen Turnhalle Sporthalle Bürgerhaus Unterkunft Unterkünfte Notunterkunft " +
  "Notunterkünfte Bagger Radlader Stapler Notstrom Notstromaggregat Notstromaggregate Aggregat Aggregate Stromausfall Hochwasser Starkregen Trinkwasser Netzbetreiber Störungsnummer " +
  "Bürgermeister Ortsbürgermeister Einwohner Polizei Dialyse Hotels Bäckerei Metzgerei Catering Verpflegung Sandsäcke Bauunternehmen Dachdecker Elektriker Spedition Betriebe Firmen " +
  "Unternehmen Einsatzplan Versorgungsbedarf Schichtplan Aufgabe Aufgaben Lagebericht Datenblatt Ortsblatt Karte Umkreis Telefon Telefonnummer Sperrung Sperrungen Brücke Brücken Pegel " +
  "Wetter Warnung Heizöl Diesel Kraftstoff Lichtmast Betreuungsstelle Anlaufstelle Versorger Wasserwerk Kläranlage Landwirtschaft Hilfsorganisation Verbandsgemeinde Landkreis " +
  "Hochwassergebiet zuständig Lieferant Treibstoff Feuerwehrhaus Pflegedienst Pflegedienste Arztpraxis Supermarkt Hinweise Stabspersonal Lagewissen Aufgabentafel betroffen gefährdet").split(" ");
const HAEUFIG = new Set(("welche welcher welches welchen gibts haben hatte hatten sind wird werden koennen kannst muessen sollen sollte nicht keine keinen einen einer eines dieser diese dieses diesem unsere unserer " +
  "meine meiner deine bitte danke heute morgen gestern jetzt gerade immer wieder schon nochmal oder aber wenn dann weil dass ueber unter zwischen neben gegen ohne nach beim viele wieviel " +
  "mehr weniger allen jeden jeder naechste naechsten naechster naechstes naehe liegen liegt stehen steht machen macht mache zeige zeigen oeffne oeffnen suche suchen finde finden brauche " +
  "brauchen braucht bekomme bekommen liefert liefern leute personen menschen stunden stunde woche wochen bisher derzeit aktuell wichtig erstes zuerst helfen hilft genau etwas alles " +
  "wirklich besonders eigentlich vielleicht ungefaehr koennte muesste waere haette lange halten haelt reicht reichen ausgefallen strasse strassen baeume raeumen bringen holen sagen " +
  "nennen nenne liste zeigt hallo guten abend wissen weisst weiter weitere anderen andere erste ersten letzte letzten").split(" "));
let vokabel = null, vokabelFuer = null;
function vokabular() {
  if (vokabel && vokabelFuer === DB.gemeinden) return vokabel;
  const v = new Map(), dazu = (wort, zeigen) => { const k = norm(wort); if (k.length >= 4 && !v.has(k)) v.set(k, zeigen || wort); };
  for (const w of FACHWORTE) dazu(w);
  const namen = s => String(s).replace(/\(.*?\)/g, " ").split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean);
  for (const g of DB.gemeinden || []) namen(g.name).forEach(w => dazu(w));
  for (const t of DB.teile || []) namen(t.name).forEach(w => dazu(w));
  for (const x of DB.vgs || []) namen(x.name).forEach(w => dazu(w));
  vokabel = v; vokabelFuer = DB.gemeinden;
  return v;
}
// Wörter, die in Namen der Datenbasis oder in der Programmhilfe vorkommen, gelten als richtig geschrieben („Kirche“ wird nicht zu „Kirchen“)
let bekannt = null, bekanntFuer = null;
function bekannteWoerter() {
  if (bekannt && bekanntFuer === DB.kat) return bekannt;
  const s = new Set(), dazu = text => { for (const w of norm(text).split(/[^a-z0-9]+/)) if (w.length >= 5) s.add(w); };
  for (const l of Object.values(DB.kat || {})) for (const r of l) dazu(`${r.name || ""} ${r.unterkategorie || ""} ${r.ressourcenart || ""} ${r.unternehmen || ""}`);
  dazu(hilfeText());
  for (const e of EINHEITEN) dazu(`${e.name} ${e.zweck || ""}`);
  bekannt = s; bekanntFuer = DB.kat;
  return s;
}
// Abstand zweier Wörter in Tippfehlern (ersetzen, einfügen, löschen, zwei Nachbarn vertauschen), abgebrochen über max
function abstand(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let vv = null, v = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const n = [i]; let klein = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (vv && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, vv[j - 2] + 1);
      n[j] = d; if (d < klein) klein = d;
    }
    if (klein > max) return max + 1;
    vv = v; v = n;
  }
  return v[b.length];
}
export function korrigieren(text) {
  if (!DB.geladen) return null;
  const v = vokabular(), bek = bekannteWoerter(); let geaendert = false;
  const neu = String(text).replace(/[A-Za-zÄÖÜäöüß]{5,}/g, wort => {
    const w = norm(wort);
    if (v.has(w) || HAEUFIG.has(w) || bek.has(w)) return wort;
    for (const end of ["s", "n", "en", "e", "es", "er", "ern"]) if (w.endsWith(end) && v.has(w.slice(0, -end.length))) return wort;
    const max = w.length >= 9 ? 2 : 1; let best = null, bd = max + 1, doppelt = false;
    for (const [k, zeigen] of v) {
      if (k[0] !== w[0]) continue;
      const d = abstand(w, k, max);
      if (d < bd) { bd = d; best = zeigen; doppelt = false; } else if (d === bd && d <= max && zeigen !== best) doppelt = true;
    }
    if (best && !doppelt) { geaendert = true; return best; }
    return wort;
  });
  return geaendert ? neu : null;
}

// ---------------------------------------------------------------- Gruß, Dank, „Was kannst du?“
export function gespraech(frage, { lage = false, ort = null } = {}) {
  const t = norm(frage).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const quelle = "Assistent";
  if (/^(hallo|hi|hey|moin|servus|tach|guten (tag|morgen|abend)|gruess (gott|dich))( zusammen| assistent)?$/.test(t))
    return { name: "gespraech", quelle, bloecke: [{ p: "Guten Tag. Womit kann ich helfen?" }], folge: lage ? ["Was muss ich jetzt tun?", "Wie ist der Stand der Lage?", ort ? `Welche Einrichtungen in ${ort.name} sind betroffen?` : "Was kannst du?"] : ["Was kannst du?", "Wie starte ich eine Übung?"], kontext: {} };
  if (/^(danke|dankeschoen|danke schoen|vielen dank|besten dank|herzlichen dank|super|prima|perfekt|alles klar|passt|ok|okay|gut)( dir| sehr| danke| so)?$/.test(t))
    return { name: "gespraech", quelle, bloecke: [{ p: "Gern. Wenn noch etwas offen ist, fragen Sie einfach weiter." }], folge: lage ? ["Was muss ich jetzt tun?", "Was kommt auf mich zu?"] : [], kontext: {} };
  if (/wie spaet|wieviel uhr|wie viel uhr|welches datum|welcher tag ist heute|der wievielte/.test(t))
    return { name: "gespraech", quelle, bloecke: [{ p: `Es ist ${new Date().toLocaleString("de-DE", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} Uhr (Uhr dieses Rechners).` }], folge: [], kontext: {} };
  if (/^(hilfe|help|\?+)$|^(wer|was) bist du|wie heisst du|bist du (eine |ein )?(ki|mensch|roboter|bot)|was kannst du|was koennen sie|was kann (der|dieser) (assistent|chat|chatbot)|was kann ich (dich|sie|hier) fragen|wobei kannst du|welche fragen (kann|darf)|was weisst du( alles)?$|wie funktionierst du/.test(t)) {
    const o = ort?.name || "Betzdorf";
    return { name: "gespraech", quelle, bloecke: [
      { p: "Ich bin der Assistent des Stabsportals. Ich antworte nach festen Regeln aus dem, was das Programm weiß. Eine KI kommt nur dazu, wenn sie in den Einstellungen eingerichtet ist." },
      { tabelle: { kopf: ["Thema", "Beispiele zum Fragen"], anteile: [28, 72], zeilen: [
        [{ text: "Meine Arbeit", fett: true }, "Was muss ich jetzt tun? · Was kommt auf mich zu? · Was fehlt noch bei Aufgabe #2? · Welche Aufgaben sind überfällig?"],
        [{ text: "Stand der Lage", fett: true }, "Wie ist der Stand der Lage? · Was kostet die Lage bisher? · Welche Sperrungen gibt es? · Wer hat jetzt Dienst?"],
        [{ text: "Gebiet der Lage", fett: true }, `Welche Einrichtungen sind betroffen? · Wer ist der Netzbetreiber in ${o}? · Wo ist die nächste Feuerwehr? · Wo kann ich 50 Personen unterbringen?`],
        [{ text: "Datenbasis des Kreises", fett: true }, `Pflegeheime in ${o} · Wer hat Notstromaggregate? · Tankstellen in ${o} und 10 km Umkreis · Telefon Bürgermeister ${o}`],
        [{ text: "Planung", fett: true }, `Einsatzplan Stromausfall für ${o} · Versorgungsbedarf für 200 Personen für 2 Tage · Was kostet ein Radlader?`],
        [{ text: "Befehle", fett: true }, `Zeige ${o} auf der Karte · Datenblatt ${o} · Neue Aufgabe: Kraftstoff für Aggregate bestellen · Öffne den Lagebericht`],
        [{ text: "Bedienung", fett: true }, "Wie schließe ich eine Aufgabe ab? · Wie mache ich einen Kasten größer? · Wie erzeuge ich ein Datenblatt?"]] } },
      { p: "Namen von Einrichtungen, Orten, Aufgaben und Einheiten in meinen Antworten sind Verknüpfungen: Ein Klick öffnet das Datenblatt im Format DIN A4. Tippfehler gleiche ich aus. Nenne ich keinen Ort, gilt der Ort der laufenden Lage. Was nicht in den Daten steht, nenne ich als Lücke. Meine Antworten sind Vorschläge an den Stab. Bei akuter Gefahr: 112 oder 110.", klein: true }],
      folge: lage ? ["Was muss ich jetzt tun?", "Welche Einrichtungen sind betroffen?", "Wie ist der Stand der Lage?"] : ["Wie lege ich eine Aufgabe an?", "Wie starte ich eine Übung?"], kontext: {} };
  }
  return null;
}

// ---------------------------------------------------------------- Befehle
// Liefert die Antwort und eine Beschreibung dessen, was auszuführen ist. Ausgeführt wird im Fenster des Assistenten
// (assistent.js), nicht hier. So bleibt die Regel prüfbar, ohne dass sich beim Prüfen etwas öffnet.
const SEITEN = [["arbeitsplatz", "Mein Arbeitsplatz", /mein(en)? arbeitsplatz|arbeitsplatz|startseite/], ["aufgaben", "Aufgabentafel", /aufgabentafel|\btafel\b/], ["lagebericht", "Lagebericht", /lagebericht/],
  ["lagewissen", "Lagewissen", /lagewissen/], ["lage", "Lagebild, Meldungen", /lagebild|meldungen/], ["extern", "Wetter und Pegel", /wetter und pegel|\bwetter\b|\bpegel\b/], ["logbuch", "Stabstagebuch", /stabstagebuch|tagebuch|logbuch/],
  ["kommunikation", "Warnung und Presse", /warnung und presse|\bpresse\b|warnungen/], ["anforderungen", "Anforderungen, Kosten", /anforderungen|kostenrechner|kostensaetze/], ["stabsbetrieb", "Stabsbetrieb", /stabsbetrieb|telefonbuch/],
  ["personal", "Stabspersonal", /stabspersonal|schichtplan/], ["einsatzplan", "Einsatzpläne", /einsatzplaene|einsatzplan\b|musterszenarien/], ["uebung", "Übungen", /uebungen|uebung\b/], ["szenarien", "Was-wäre-wenn", /was waere wenn/],
  ["daten", "Datenbasis", /datenbasis/], ["fragen", "Abfragen", /abfragen/], ["einstellungen", "Einstellungen", /einstellungen/], ["hilfe", "Hilfe", /\bhilfe\b|anleitung/], ["karte", "Karte", /\bkarte\b|lagekarte/]];
const BLATT_WORT = /\b(datenblatt|datenblaetter|ortsblatt|steckbrief|karteikarte|infoblatt|stammblatt|aufgabenblatt|einheitenblatt)\b/;
export function befehl(frageRoh, { ctx = {}, d = {}, lageOrt = null } = {}) {
  const t = norm(frageRoh).replace(/\s+/g, " ").trim(), quelle = "Ausgeführt";
  if (/^(wie|wo|warum|wieso|weshalb|kann ich|kann man|was ist ein|was bedeutet)\b/.test(t)) return null;   // Frage zur Bedienung, kein Befehl
  const orte = DB.geladen ? orteErkennen(frageRoh) : [];
  const fertig = (text, aktion, extra = {}) => ({ name: "aktion", quelle, bloecke: [{ p: text }], aktion, folge: [], kontext: {}, ...extra });

  // Neue Aufgabe: „Neue Aufgabe: Kraftstoff bestellen“, „Lege eine Aufgabe an: …“
  const na = /^(?:bitte )?(?:neue aufgabe|aufgabe anlegen|aufgabe erstellen|aufgabe erfassen|leg(?:e)? (?:bitte )?(?:eine |die )?(?:neue )?aufgabe an|erstell(?:e)? (?:bitte )?(?:eine )?(?:neue )?aufgabe|notiere (?:als |die )?aufgabe)\b\s*[:\-–,]?\s*/i.exec(String(frageRoh).trim().replace(/ä/g, "ä"));
  if (na) {
    const titel = String(frageRoh).trim().slice(na[0].length).trim().replace(/^["„“]|["“”]$/g, "");
    if (!d.lageId) return fertig("Dafür muss eine Lage aktiv sein. Oben in der Kopfzeile unter „Lage“ eine Lage anlegen oder wählen.", null);
    if (!d.meine) return fertig("Bitte zuerst oben rechts Name und Stabseinheit festlegen. Aufgaben legt jede Einheit für sich selbst an.", { typ: "profil" });
    return fertig(titel ? `Ich habe den Dialog „Neue Aufgabe“ für Ihre Einheit geöffnet und den Titel „${titel}“ eingetragen. Bitte Ablauf, Zeitfenster und Ort prüfen und speichern.` : "Ich habe den Dialog „Neue Aufgabe“ für Ihre Einheit geöffnet.", { typ: "aufgabeNeu", titel },
      { folge: ["Was muss ich jetzt tun?"] });
  }
  // Aufgabe öffnen: „Öffne Aufgabe 2“
  const ao = /^(?:bitte )?(?:oeffne|oeffnen|zeig|zeige|bearbeite)\w* (?:mir )?(?:die |bitte )?aufgabe (?:nr\.? ?|nummer |#)?(\d+)\b/.exec(t);
  if (ao && !BLATT_WORT.test(t)) {
    const a = (d.aufg || []).find(x => String(x.nr) === ao[1]);
    return a ? fertig(`Aufgabe #${a.nr} „${a.titel}“ ist geöffnet.`, { typ: "aufgabe", id: a.id }, { folge: [`Was fehlt noch bei Aufgabe #${a.nr}?`] }) : fertig(`Eine Aufgabe #${ao[1]} gibt es in dieser Lage nicht.`, null);
  }
  // Datenblatt: „Datenblatt Weitefeld“, „Ortsblatt Daaden“, „Datenblatt Aufgabe 2“, „Datenblatt Einheit Versorgung“
  if (BLATT_WORT.test(t)) {
    const nr = /#\s*(\d+)/.exec(t)?.[1] || /\baufgabe (?:nr\.? ?|nummer )?(\d+)\b/.exec(t)?.[1];
    if (nr) { const a = (d.aufg || []).find(x => String(x.nr) === nr); return a ? fertig(`Das Aufgabenblatt zu #${a.nr} „${a.titel}“ ist geöffnet. Oben am Blatt: PDF speichern, HTML speichern, Drucken.`, { typ: "blatt", ref: "a/" + a.id }) : fertig(`Eine Aufgabe #${nr} gibt es in dieser Lage nicht.`, null); }
    const einheit = /\beinheit|einheitenblatt/.test(t) ? EINHEITEN.find(e => new RegExp(`\\b(${norm(e.kurz || e.id)}|${norm(e.name).split(/[ ,]+/)[0]})\\b`).test(t)) || (/\bmeine[rn]? einheit\b/.test(t) ? EINHEITEN.find(e => e.id === d.meine) : null) : null;
    if (einheit) return fertig(`Das Einheitenblatt „${einheit.name}“ ist geöffnet.`, { typ: "blatt", ref: "u/" + einheit.id });
    if (!DB.geladen) return fertig("Die Datenbasis ist an diesem Arbeitsplatz nicht geladen (Menü Vorbereitung › Datenbasis).", null);
    const rest = stichworte(frageRoh).filter(w => !BLATT_WORT.test(w) && !/^(oeffne|oeffnen|zeige|zeig|erstelle|erzeuge|drucke|bitte|mir|pdf|html)$/.test(w));
    const ortsWorte = new Set(orte.flatMap(o => stichworte(o.name)));
    if (orte.length && rest.every(w => ortsWorte.has(w))) { const o = orte[0]; return fertig(`Das Ortsblatt ${o.name} ist geöffnet: Stammdaten, Amtsträger, Gefährdung und alle Einrichtungen der Gemeinde. Oben am Blatt: PDF speichern, HTML speichern, Drucken.`, { typ: "blatt", ref: "g/" + o.ags }, { kontext: { ort: { ags: o.ags, name: o.name } }, folge: [`Welche Einrichtungen in ${o.name} sind betroffen?`, `Wer ist der Netzbetreiber in ${o.name}?`] }); }
    if (rest.length) {
      const kand = einrichtungFinden(rest.join(" "), [], null, { nurBeste: true }).filter(r => blattRef(r)).slice(0, 8);
      if (kand.length === 1) return fertig(`Das Datenblatt „${kand[0].name}“ ist geöffnet. Oben am Blatt: PDF speichern, HTML speichern, Drucken.`, { typ: "blatt", ref: blattRef(kand[0]) });
      if (kand.length > 1) return { name: "aktion", quelle: "Datenblätter", bloecke: [{ p: "Dazu passen mehrere Einträge. Ein Klick auf den Namen öffnet das Datenblatt:" }, { tabelle: { kopf: ["Name", "Art", "Ort"], anteile: [50, 28, 22], zeilen: kand.map(r => [eintragWert(r, { fett: true }), KATEGORIEN[r._kat]?.label || "", r.ortsgemeinde || r.ort || ""]) } }], folge: [], kontext: {} };
      return fertig(`Zu „${rest.join(" ")}“ finde ich keinen Eintrag in der Datenbasis. Nennen Sie bitte den Namen der Einrichtung oder des Ortes, zum Beispiel „Datenblatt ${lageOrt?.name || "Betzdorf"}“.`, null);
    }
    if (lageOrt || ctx.ort) { const o = ctx.ort || lageOrt; return fertig(`Das Ortsblatt ${o.name} ist geöffnet (Ort der ${ctx.ort ? "vorigen Frage" : "Lage"}).`, { typ: "blatt", ref: "g/" + o.ags }); }
    return null;
  }
  // Karte: „Zeige Weitefeld auf der Karte“, „Karte von Daaden“, „Wo liegt … (auf der Karte)“
  if (/\b(auf|in) der karte\b|^(?:zeige? (?:mir )?(?:die )?)?karte (von|zu|fuer|um)\b/.test(t) && DB.geladen) {
    const ortsWorte = new Set(orte.flatMap(o => stichworte(o.name)));
    const rest = stichworte(frageRoh).filter(w => !ortsWorte.has(w) && !/^(karte|zeige|zeig|zeigen|anzeigen|oeffne|bitte|mir|liegt|markiere|markieren|finde|suche)$/.test(w));
    if (rest.length) { let kand = einrichtungFinden(frageRoh.replace(/karte/gi, ""), [/^(zeig|zeige|zeigen|anzeigen|oeffne|bitte|liegt|markier)/], null, { nurBeste: true }).filter(r => r._lat != null);
      if (kand.length > 1 && orte.length) { const imOrt = kand.filter(r => r.ags === orte[0].ags); if (imOrt.length) kand = imOrt; }
      if (kand.length === 1) return fertig(`Die Karte zeigt jetzt „${kand[0].name}“ mit rotem Ring. Die Karteikarte steht rechts daneben.`, { typ: "seite", key: "karte", opts: { kennung: kand[0].kennung || `~${kand[0]._kat}~${kand[0]._nr}` } }); }
    const o = orte[0] || (rest.length ? null : ctx.ort || lageOrt);
    if (o) return fertig(`Die Karte zeigt jetzt ${o.name}. Darunter steht die Liste der Einrichtungen der Gemeinde.`, { typ: "seite", key: "karte", opts: { gemeinde: o.ags } }, { kontext: { ort: { ags: o.ags, name: o.name } }, folge: [`Datenblatt ${o.name}`, `Welche Einrichtungen in ${o.name} sind betroffen?`] });
    if (!rest.length) return fertig("Die Karte ist geöffnet.", { typ: "seite", key: "karte", opts: {} });
    return null;
  }
  // Seite öffnen: „Öffne den Lagebericht“, „Gehe zur Aufgabentafel“
  if (/^(?:bitte )?(oeffne|oeffnen|gehe? zu[rm]?|wechsle? zu[rm]?|springe? zu[rm]?|bring mich zu[rm]?)\b/.test(t)) {
    const s = SEITEN.find(x => x[2].test(t));
    if (s) return fertig(`Die Seite „${s[1]}“ ist geöffnet.`, { typ: "seite", key: s[0], opts: {} });
  }
  return null;
}

// ---------------------------------------------------------------- Versorger und Störungsnummern eines Ortes
const VERSORGER_RE = /netzbetreiber|stoerungsnummer|stoerungs(stelle|dienst|annahme|hotline|meldung)|entstoer|(strom|wasser|gas|energie)versorg|\bversorger\b|stadtwerke|stromnetz|gasnetz|wassernetz|wer (liefert|versorgt)\b.*\b(strom|wasser|gas)\b|stoerung (strom|gas|wasser)|(strom|gas|wasser)stoerung/;
const firma = n => norm(String(n || "").replace(/\(.*?\)/g, "")).replace(/\b(gmbh|ag|co|kg|mbh|se|ohg|e v|ev)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(" ")[0] || "";
export function versorgerAntwort(frage, { ctx = {}, lageOrt = null } = {}) {
  if (!DB.geladen) return null;
  const t = norm(frage), orte = orteErkennen(frage), ortsWorte = new Set(orte.flatMap(o => stichworte(o.name)));
  const rest = stichworte(frage).filter(w => !ortsWorte.has(w));
  const nurSparte = rest.length >= 1 && rest.every(w => /^(strom|gas|erdgas|wasser|trinkwasser|abwasser|stoerung|telefonnummer|nummer|telefon)$/.test(w)) && rest.some(w => /^(strom|gas|erdgas|wasser|trinkwasser|abwasser)$/.test(w));
  if (!VERSORGER_RE.test(t) && !nurSparte) return null;
  if (/anlage|umspann|trafo|hochbehaelter|pumpwerk|hochwasser|ueberschwemm|zustaendig|welche einheit|\baufgabe|#\d|einsatzplan|ausfall|ausgefallen|wie lange|wie ?viel|bedarf|\d\s*(personen|menschen|einwohner|leute)/.test(t)) return null;   // andere Fragen: Anlagen, Gefahrenkarte, Zuständigkeit, Plan, Bedarf
  const o = orte[0] || ctx.ort || lageOrt, quelle = "Versorger und Störungsnummern (Datenbasis)";
  if (!o) return { name: "versorger", quelle, bloecke: [{ p: "Für welchen Ort? Netzbetreiber und Wasserversorger unterscheiden sich je Gemeinde." }], folge: ["Netzbetreiber in Betzdorf", "Netzbetreiber in Wissen", "Netzbetreiber in Altenkirchen (Westerwald)"], kontext: {} };
  const g = gemeinde(o.ags), vg = g?.verbandsgemeinde || "", VER = DB.kat.VER || [];
  const will = { strom: /strom|netzbetreiber|energie/.test(t), gas: /\bgas|erdgas|energie/.test(t), wasser: /wasser/.test(t) };
  const alles = !will.strom && !will.gas && !will.wasser || /\bversorger\b|stadtwerke|stoerungsnummern/.test(t) && !/(strom|gas|wasser)/.test(t);
  const zeilen = [], luecken = [], fuss = [];
  const stoer = r => r.stoerungsnummer_24h || r.telefon_24h || { text: "nicht erfasst (Lücke)", farbe: "#b00014" };
  const zeile = (sparte, r, hinweis) => zeilen.push([{ text: sparte, fett: true }, eintragWert(r, { text: r.unternehmen || r.name }), stoer(r), [r.telefon, r.funktions_email].filter(Boolean).join(" · "), hinweis || r.pruefstatus || ""]);
  if (alles || will.strom) {
    const nb = String(g?._netz?.netzbetreiber_strom_haeufigster || "").replace(/\s*\(SNB\d+\)/, "").trim();
    const imGebiet = VER.filter(r => r.unterkategorie === "Netzbetreiber Strom" && String(r.netzgebiet_ags || "").includes(o.ags));
    const nachName = imGebiet.length || !nb ? [] : VER.filter(r => r.unterkategorie === "Netzbetreiber Strom" && firma(r.unternehmen || r.name) === firma(nb));
    for (const r of imGebiet) zeile("Strom", r, "Netzgebiet laut Datenbasis");
    for (const r of nachName.slice(0, 1)) zeile("Strom", r, "Nummer des Unternehmens, erfasst für ein anderes Netzgebiet. Beim Betreiber bestätigen.");
    if (nb) fuss.push(`Stromnetzbetreiber in ${o.name} laut Marktstammdatenregister: ${nb} (${g._netz.anteil_einheiten || "?"} der gemeldeten Erzeugungsanlagen). Das ist eine Ableitung, keine amtliche Auskunft über das Netzgebiet.`);
    if (!imGebiet.length && !nachName.length) luecken.push(nb ? `Strom: Für ${nb} ist keine Störungsnummer erfasst.` : `Strom: Der Netzbetreiber für ${o.name} ist nicht erfasst.`);
  }
  if (alles || will.wasser) {
    const werke = VER.filter(r => /^(Wasserversorger \/ Abwasser|Wasser\/Abwasser)/.test(r.unterkategorie || "") && r.verbandsgemeinde === vg);
    const oertlich = VER.filter(r => r.unterkategorie === "Wasserversorger" && (r.ags === o.ags || norm(r.name).includes(norm(o.name).split(/[ (]/)[0])));
    for (const r of oertlich) zeile("Wasser (örtlich)", r);
    for (const r of werke) zeile("Wasser, Abwasser", r);
    if (!werke.length && !oertlich.length) luecken.push(`Wasser: Für die Verbandsgemeinde ${vg} ist kein Wasserversorger erfasst.`);
    else if (![...werke, ...oertlich].some(r => r.stoerungsnummer_24h || r.telefon_24h)) luecken.push(`Wasser: Eine Störungsnummer außerhalb der Dienstzeit ist für ${vg} nicht erfasst.`);
  }
  if (alles || will.gas) {
    const gas = VER.filter(r => r.unterkategorie === "Netzbetreiber Gas" && String(r.netzgebiet_ags || "").includes(o.ags));
    for (const r of gas) zeile("Gas", r, "Netzgebiet laut Datenbasis");
    if (!gas.length && will.gas) luecken.push(`Gas: Für ${o.name} ist kein Gasnetzbetreiber erfasst. Nicht jeder Ort hat ein Gasnetz.`);
  }
  if (/telekom|mobilfunk|festnetz|internet/.test(t)) luecken.push("Telefon- und Mobilfunknetze: Störungskontakte der Netzbetreiber sind nicht erfasst.");
  const b = [{ p: `Versorger für ${o.name} (Verbandsgemeinde ${vg})`, fett: true }];
  if (!orte.length) b.push({ p: lageOrt && o.ags === lageOrt.ags ? "Bezogen auf den Ort der laufenden Lage." : "Bezogen auf den zuletzt genannten Ort.", klein: true });
  if (zeilen.length) b.push({ tabelle: { kopf: ["Sparte", "Unternehmen", "Störung rund um die Uhr", "Weitere Erreichbarkeit", "Hinweis"], anteile: [13, 25, 26, 20, 16], zeilen } });
  for (const l of luecken) b.push({ hinweis: "Lücke: " + l, art: "warn" });
  for (const f of fuss) b.push({ p: f, klein: true });
  b.push({ p: "Angaben aus der Datenbasis. Vor einer Entscheidung beim Unternehmen bestätigen.", klein: true });
  return { name: "versorger", quelle, bloecke: b, folge: [`Welche Einrichtungen in ${o.name} sind betroffen?`, `Wer hat Notstromaggregate in ${o.name} und 20 km Umkreis?`, `Tankstellen in ${o.name} und 10 km Umkreis`, `Einsatzplan Stromausfall für ${o.name}`],
    knoepfe: [{ text: `Ortsblatt ${o.name}`, blatt: "g/" + o.ags }], kontext: { ort: { ags: o.ags, name: o.name } } };
}

// ---------------------------------------------------------------- Schutzbedürftige Einrichtungen im Gebiet der Lage
const BETROFFEN_RE = /\bbetroffen\w*|\bgefaehrdet\w*|hilflos\w*|schutzbeduerftig\w*|hilfsbeduerftig\w*|pflegebeduerftig\w*|verletzlich\w*|vulnerab\w*|wer braucht hilfe|(kritische|sensible|empfindliche) einrichtungen|beatm\w*|heimbeatm\w*|sauerstoff\w*|\bhilflose\b/;
const BEATMUNG_RE = /beatm|sauerstoff|hausnotruf|dialysepatient|lebenserhaltend/;
export function betroffeneAntwort(frage, { ctx = {}, orteLage = [] } = {}) {
  if (!DB.geladen) return null;
  const t = norm(frage);
  if (!BETROFFEN_RE.test(t)) return null;
  if (/hochwasser|ueberschwemm|ueberflut|wassertiefe|gefahrenflaeche|aufgabe|#\d|hinweis|lieferweg|betrifft mich|einsatzplan|musterplan|szenario|\d\s*(betroffene|personen|menschen|leute|einwohner)|bedarf|verpflegung|trinkwasser|strasse|bruecke|sperrung|gesperrt|wie viele (einwohner|menschen|personen)/.test(t)) return null;   // dafür gibt es eigene Antworten
  const orte = orteErkennen(frage), gebiet = gebietErkennen(frage), arten = artenIn(frage), quelle = "Schutzbedürftige Einrichtungen im Gebiet (Datenbasis)";
  let ags, gebietName, woher = "";
  if (gebiet?.vg) { ags = [...gebiet.ags]; gebietName = `Verbandsgemeinde ${gebiet.vg}`; }
  else if (orte.length) { ags = orte.map(o => o.ags); gebietName = orte.map(o => o.name).join(", "); }
  else if (orteLage.length) { ags = orteLage.slice(0, 8).map(o => o.ags); gebietName = orteLage.slice(0, 8).map(o => o.name).join(", "); woher = "Gebiet der laufenden Lage (aus Titel, Meldungen und Orten der Aufgaben)."; }
  else if (ctx.ort) { ags = [ctx.ort.ags]; gebietName = ctx.ort.name; woher = "Bezogen auf den Ort der vorigen Frage."; }
  else return { name: "betroffene", quelle, bloecke: [{ p: "Für welchen Ort oder welche Verbandsgemeinde? Der laufenden Lage ist noch kein Ort zugeordnet." }], folge: ["Welche Einrichtungen in Betzdorf sind betroffen?", "Welche Einrichtungen in der Verbandsgemeinde Wissen sind betroffen?"], kontext: {} };
  const set = new Set(ags), b = [];
  let rows;
  if (arten.length) rows = arten.flatMap(a => a.a.rows()).filter(r => set.has(r.ags));
  else rows = [...(DB.kat.KRH || []), ...(DB.kat.PFL || []), ...(DB.kat.EGH || []), ...(DB.kat.GES || []).filter(r => /dialyse|nephro/i.test(`${r.name} ${r.unterkategorie} ${r.fachrichtung || ""}`)), ...(DB.kat.KIT || []), ...(DB.kat.SCH || [])].filter(r => set.has(r.ags));
  const gesehen = new Set(); rows = rows.filter(r => { const k = r.kennung || r.name; if (gesehen.has(k)) return false; gesehen.add(k); return true; });
  rows.sort((x, y) => (KATEGORIEN[x._kat]?.schutz || 9) - (KATEGORIEN[y._kat]?.schutz || 9) || String(x._kat).localeCompare(String(y._kat)) || String(x.ortsgemeinde || "").localeCompare(String(y.ortsgemeinde || ""), "de") || String(x.name).localeCompare(String(y.name), "de"));
  const groesse = r => [r.plaetze && `${r.plaetze} Plätze`, r.betten && `${r.betten} Betten`, r.schuelerzahl && `${r.schuelerzahl} Schüler`].filter(Boolean).join(", ");
  const ew = ags.reduce((s, a) => s + (+gemeinde(a)?.einw || +gemeinde(a)?.einwohner || 0), 0), ue80 = ags.reduce((s, a) => s + (+gemeinde(a)?._bev?.personen_80plus_geschaetzt || 0), 0);
  b.push({ p: `${arten.length ? arten.map(a => a.a.name).join(", ") : "Schutzbedürftige Einrichtungen"} in ${gebietName}: ${rows.length}`, fett: true });
  if (woher) b.push({ p: woher, klein: true });
  if (BEATMUNG_RE.test(t)) b.push({ hinweis: "Lücke: Menschen mit Heimbeatmung, Sauerstoffgerät oder anderem lebenswichtigem Strombedarf in Privatwohnungen stehen nicht in der Datenbasis. Vorschlag an den Stab: die ambulanten Pflegedienste und Heime im Gebiet abfragen lassen und das Gesundheitsamt einbinden (Einheit Gesundheit, Soziales, Betreuung).", art: "warn" });
  b.push({ kv: [["Einwohner im Gebiet", ew ? n0(ew) : ""], ["Menschen über 80 Jahre (Schätzung)", ue80 ? n0(ue80) : ""], ["Gemeinden", ags.length > 1 ? { teile: ags.flatMap((a, i) => [i ? ", " : "", { text: gemeinde(a).name, blatt: "g/" + a }]) } : { text: gemeinde(ags[0]).name, blatt: "g/" + ags[0] }]] });
  if (rows.length) b.push({ tabelle: { kopf: ["Einrichtung", "Art", "Ort", "Größe", "Erreichbarkeit"], anteile: [30, 17, 14, 12, 27], zeilen: rows.slice(0, 60).map(r => [eintragWert(r, { fett: (KATEGORIEN[r._kat]?.schutz || 9) <= 2 }), r.unterkategorie || KATEGORIEN[r._kat]?.label || "", r.ortsgemeinde || r.ort || "", groesse(r) || "nicht erfasst", kontaktWert(r) || "fehlt"]) } });
  else b.push({ p: "In diesem Gebiet ist keine Einrichtung dieser Art in der Datenbasis erfasst." });
  if (rows.length > 60) b.push({ p: `Gezeigt sind 60 von ${rows.length}. Bitte auf einen Ort oder eine Art eingrenzen.`, klein: true });
  const strom = /strom|blackout/.test(t) || /strom|blackout/.test(norm(ctx.lageTitel || ""));
  if (strom && !arten.length) { const k = kaskaden({ szIds: ["strom"], ags }).filter(x => x.schutzziel <= 2).slice(0, 4);
    if (k.length) b.push({ h: "Bei Stromausfall zuerst zu klären", stufe: 2 }, { tabelle: { kopf: ["Zeitfenster", "Bereich", "Mögliche Folge", "Bezug zur Datenbasis"], anteile: [13, 16, 38, 33], zeilen: k.map(x => [x.phase, x.bereich, x.folge, x.daten]) } }, { p: "Zeitfenster sind Prüfzeitpunkte des Programms, keine Aussagen über tatsächliche Reserven.", klein: true }); }
  b.push({ p: "„Betroffen“ heißt hier: Die Einrichtung liegt in einer Gemeinde des Gebiets. Ob sie tatsächlich betroffen ist, klärt der Anruf. Reihenfolge nach Schutzziel: zuerst Kliniken, dann Pflege und Betreuung, Kitas und Schulen.", klein: true });
  const o1 = gemeinde(ags[0]);
  return { name: "betroffene", quelle, bloecke: b, folge: gebiet?.vg ? [`Einsatzplan Stromausfall in der Verbandsgemeinde ${gebiet.vg}`, `Hallen in der Verbandsgemeinde ${gebiet.vg}`, "Was muss ich jetzt tun?"] : [`Wer ist der Netzbetreiber in ${o1.name}?`, `Hallen in ${o1.name} und 10 km Umkreis`, `Einsatzplan Stromausfall für ${o1.name}`, "Was muss ich jetzt tun?"],
    knoepfe: [{ text: "Auf der Karte zeigen", ziel: ["karte", { gemeinde: ags[0] }] }, { text: `Ortsblatt ${o1.name}`, blatt: "g/" + ags[0] }], kontext: { ort: ags.length === 1 ? { ags: ags[0], name: o1.name } : undefined } };
}

// ---------------------------------------------------------------- Fragen ohne Datengrundlage: Reserven, Laufzeiten
const RESERVE_RE = /wie lange (haelt|halten|reicht|reichen|laeuft|laufen|funktionier\w*|geht|gehen|arbeite\w*|ueberbrueck\w*|kommt|kommen)|notstromreserve|\breserven?\b|ueberbrueckungszeit|akkulaufzeit|pufferzeit|wann (faellt|fallen) .* aus/;
const RESERVE_THEMA = [[/mobilfunk|handy|telefon|festnetz|notruf|internet|sendemast|funkmast|funk/, /Kommunikation/], [/wasser|pumpe|hochbehaelter|druck/, /Trinkwasser|Abwasser/], [/klinik|krankenhaus|praxis|dialyse|apothek|pflege|heim|beatm/, /Medizin|Menschen/],
  [/tankstelle|supermarkt|kuehl|lebensmittel|kasse/, /Versorgung|Grundversorgung/], [/heizung|waerme|kaelte/, /Wärme/], [/aggregat|notstrom|diesel|kraftstoff/, /Notstrom/], [/stall|tier|melk/, /Tiere/], [/ampel|schranke|verkehr/, /Verkehr/]];
export function reserveAntwort(frage, { ctx = {}, lageOrt = null, orteLage = [] } = {}) {
  const t = norm(frage);
  if (!RESERVE_RE.test(t) || /aufgabe|#\d|schicht|dienst\b|frist/.test(t)) return null;
  const thema = RESERVE_THEMA.filter(x => x[0].test(t)).map(x => x[1]);
  const o = (DB.geladen && orteErkennen(frage)[0]) || ctx.ort || lageOrt;
  const ags = orteLage.length && !orteErkennen(frage).length ? orteLage.slice(0, 8).map(x => x.ags) : o ? [o.ags] : [];
  const k = DB.geladen ? kaskaden({ szIds: ["strom"], ags }).filter(x => !thema.length || thema.some(re => re.test(x.bereich))) : [];
  const b = [{ p: "Dazu liegt dem Programm kein belastbarer Wert vor (Lücke).", fett: true },
    { p: "Wie lange eine Anlage ohne Netzstrom weiterläuft, hängt vom Standort und von der Ausstattung ab (Akku, Aggregat, Kraftstoffvorrat). Verlässlich ist nur die Auskunft des Betreibers. Ich nenne deshalb keine Stundenzahl." }];
  if (k.length) b.push({ h: "Prüfzeitpunkte des Programms bei einem Stromausfall", stufe: 2 }, { tabelle: { kopf: ["Zeitfenster", "Bereich", "Mögliche Folge", "Bezug zur Datenbasis"], anteile: [13, 16, 38, 33], zeilen: k.slice(0, 8).map(x => [x.phase, x.bereich, x.folge, x.daten]) } },
    { p: "Die Zeitfenster sagen, wann der Stab nachfragen sollte. Sie sind keine Aussage über tatsächliche Reserven.", klein: true });
  return { name: "reserve", quelle: "Keine Datengrundlage", bloecke: b, folge: [o ? `Wer ist der Netzbetreiber in ${o.name}?` : "Netzbetreiber in Betzdorf", o ? `Einsatzplan Stromausfall für ${o.name}` : "Einsatzplan Stromausfall im gesamten Landkreis", "Wer ist zuständig für Telekommunikation?"], kontext: {} };
}

// ---------------------------------------------------------------- Planungssätze: „Was kostet ein Radlader?“
const SATZ_RE = /was kostet|was kosten|wie teuer|kosten (fuer|von|eines|einer|pro|je)\b|preis\w*|stundensatz|tagessatz|mietpreis|miete fuer|satz fuer|verrechnungssatz/;
const SATZ_SYNONYM = [[/aggregat|stromerzeuger|notstrom/, "notstrom"], [/lkw|lastwagen/, "kipper"], [/essen|verpflegung|mahlzeit/, "mahlzeit"], [/schlepper|trecker/, "traktor"], [/arbeiter|arbeitskraft|mann\b|personal|stunde arbeit/, "personal"], [/winterdienst|raeumfahrzeug/, "schneepflug"]];
export async function satzAntwort(frage) {
  const t = norm(frage);
  if (!SATZ_RE.test(t) || /aufgabe|#\d|\blage\b|bisher|insgesamt|ausgegeben/.test(t)) return null;
  const { saetze } = await import("./kosten.js"), s = saetze();
  const alleS = [...(s.maschinen || []).map(x => ({ ...x, gruppe: "Maschine", einheit: "je Stunde" })), ...(s.personal || []).map(x => ({ ...x, gruppe: "Personal", einheit: "je Stunde" })), ...(s.mahlzeiten || []).map(x => ({ ...x, gruppe: "Verpflegung", einheit: "je Person" }))];
  const worte = stichworte(frage).filter(w => !/^(kostet|kosten|teuer|preis|preise|stundensatz|tagessatz|mietpreis|miete|satz|stunde|pro|tag)$/.test(w));
  for (const [re, zu] of SATZ_SYNONYM) if (re.test(t)) worte.push(zu);
  const passt = x => { const n = norm(`${x.id} ${x.name}`), tok = n.split(/[^a-z0-9]+/); return worte.some(w => w === "personal" ? x.gruppe === "Personal" : w === "mahlzeit" ? x.gruppe === "Verpflegung" : tok.some(k => k.length >= 4 && (k.startsWith(w) || w.startsWith(k) || k.includes(w)))); };
  const tr = alleS.filter(passt);
  if (!tr.length) return null;
  const b = [{ p: "Planungssätze dieses Arbeitsplatzes (netto)", fett: true },
    { tabelle: { kopf: ["Posten", "Gruppe", "Satz netto", "Bezug"], anteile: [50, 16, 16, 18], rechts: [2], zeilen: tr.map(x => [{ text: x.name, fett: true }, x.gruppe, eur(x.satz), x.einheit]) } },
    { p: `Zuschläge laut Kostensätzen: Wagnis und Gewinn ${s.wg} %, Nacht ${s.nacht} %, Sonntag ${s.sonntag} %, Feiertag ${s.feiertag} %, Umsatzsteuer ${s.ust} %${s.diesel ? `, Diesel ${String(s.diesel.toFixed(2)).replace(".", ",")} € je Liter` : ""}.`, klein: true },
    { p: "Die Sätze sind Planungsannahmen zum Abschätzen und ersetzen kein Angebot. Ändern lassen sie sich unter Stab › Anforderungen, Kosten.", klein: true }];
  return { name: "satz", quelle: "Kostensätze (Planungsannahmen)", bloecke: b, folge: ["Was kostet die Lage bisher?", "Wie nutze ich den Kostenrechner?"], knoepfe: [{ text: "Kostenrechner öffnen", ziel: ["anforderungen"] }], kontext: {} };
}

// ---------------------------------------------------------------- Fehlt ein Satz: ehrlich sagen, welche es gibt
export async function satzFehlt(frage) {
  const t = norm(frage);
  if (!/\b(was|wieviel|wie viel) koste(t|n) (ein|eine|einen|1|der|die|das|pro|je)\b|stundensatz|tagessatz|mietpreis/.test(t) || /aufgabe|#\d|\blage\b|bisher|insgesamt|ausgegeben/.test(t)) return null;
  const { saetze } = await import("./kosten.js"), s = saetze();
  return { name: "satz", quelle: "Kostensätze (Planungsannahmen)", bloecke: [{ p: "Dafür ist an diesem Arbeitsplatz kein Planungssatz hinterlegt (Lücke). Ich nenne deshalb keinen Preis.", fett: true },
    { p: `Hinterlegt sind Sätze für: ${[...(s.maschinen || []), ...(s.personal || [])].map(x => x.name.replace(/\s*\(.*$/, "").replace(/,? (mit Fahrer|inkl\.).*$/, "").trim()).join(", ")} sowie Verpflegung je Person.`, klein: true },
    { p: "Verbindlich ist das Angebot des Anbieters. Angebote lassen sich unter Stab › Anforderungen, Kosten erfassen und vergleichen.", klein: true }],
    folge: ["Was kostet ein Radlader?", "Was kostet die Lage bisher?"], knoepfe: [{ text: "Kostenrechner öffnen", ziel: ["anforderungen"] }], kontext: {} };
}

// ---------------------------------------------------------------- Brücken eines Ortes
const KLASSE = { A: 0, B: 1, L: 2, K: 3, G: 4, W: 6 }, HQ_NAME = { hq10: "ab häufigem Hochwasser (HQ10)", hq100: "ab mittlerem Hochwasser (HQ100)", hqextrem: "bei extremem Hochwasser" };
export async function brueckenAntwort(frage, { ctx = {}, lageOrt = null, d = {} } = {}) {
  const t = norm(frage);
  if (!/\bbruecken?\b|durchfahrtshoehe|tragfaehigkeit|unterfuehrung\w*/.test(t) || /\baufgabe|#\d|^wie (trage|zeichne|setze|aendere|kann|melde)/.test(t) || !DB.geladen || !DB.bruecken?.length) return null;
  const orte = orteErkennen(frage), gebiet = gebietErkennen(frage);
  if (!orte.length && !gebiet && /gesperrt|sperrung|befund|befahrbar|\bfrei\b|\bzu\b|offen/.test(t)) return null;   // Frage nach dem Zustand: Abschnitt „Sperrungen und Brücken laut Lagekarte“
  const o = gebiet ? null : orte[0] || ctx.ort || lageOrt;
  if (!o && !gebiet?.vg) return null;
  const ags = gebiet?.vg ? gebiet.ags : new Set([o.ags]), wo = gebiet?.vg ? `in der Verbandsgemeinde ${gebiet.vg}` : `in ${o.name}`;
  const br = [];
  for (const b of DB.bruecken) {
    if (!b.im_kreis) continue;
    if (b._ags === undefined) { const g = gemeindeVonPunkt(b.lat, b.lon); b._ags = g?.ags || null; b._ort = g?.name || ""; }
    if (ags.has(b._ags)) br.push(b);
  }
  let status = new Map();
  if (d.lageId) try { for (const s of (await alle("brueckenstatus", d.lageId)).sort((a, c) => String(a.zeit || "").localeCompare(String(c.zeit || "")))) status.set(s.brueckeId, s); } catch { /* ohne Befunde */ }
  const hqRang = { hq10: 0, hq100: 1, hqextrem: 2 };
  br.sort((a, c) => (status.has(c.id) ? 1 : 0) - (status.has(a.id) ? 1 : 0) || (KLASSE[a.traegt?.klasse] ?? 5) - (KLASSE[c.traegt?.klasse] ?? 5) || (hqRang[a.hq] ?? 3) - (hqRang[c.hq] ?? 3) || (c.l || 0) - (a.l || 0));
  const grenze = x => [x.gewicht ? `${String(x.gewicht).replace(".", ",")} t` : "", x.hoehe ? `Höhe ${String(x.hoehe).replace(".", ",")} m` : ""].filter(Boolean).join(", ");
  const b = [{ p: `Brücken ${wo}: ${br.length}`, fett: true }];
  if (!orte.length && !gebiet) b.push({ p: lageOrt && o.ags === lageOrt.ags ? "Bezogen auf den Ort der laufenden Lage." : "Bezogen auf den zuletzt genannten Ort.", klein: true });
  if (br.length) {
    const hq = br.filter(x => x.hq).length, befund = br.filter(x => status.has(x.id) && status.get(x.id).status !== "befahrbar").length;
    b.push({ kv: [["davon an klassifizierten Straßen (A, B, L, K)", String(br.filter(x => (KLASSE[x.traegt?.klasse] ?? 5) <= 3).length)], ["in einer Hochwassergefahrenfläche", String(hq)], ["mit Gewichts- oder Höhenangabe (ungeprüft)", String(br.filter(x => x.gewicht || x.hoehe).length)], ["mit Befund in dieser Lage", d.lageId ? String(befund) : ""]] });
    b.push({ tabelle: { kopf: ["Straße oder Weg", "quert", "Länge", "Hochwasserfläche", "Beschränkung (ungeprüft)", "Befund in dieser Lage"], anteile: [24, 20, 9, 19, 14, 14], rechts: [2],
      zeilen: br.slice(0, 40).map(x => [{ text: [x.traegt?.bez, x.traegt?.nam].filter(Boolean).join(" ") || x.art || "Brücke", fett: (KLASSE[x.traegt?.klasse] ?? 5) <= 3 }, (x.quert || []).join(", "), x.l ? `${Math.round(x.l)} m` : "", HQ_NAME[x.hq] || "", grenze(x), status.get(x.id)?.status ? { text: status.get(x.id).status, farbe: status.get(x.id).status === "befahrbar" ? undefined : "#b00014" } : ""]) } });
    if (br.length > 40) b.push({ p: `Gezeigt sind 40 von ${br.length}, die wichtigsten Straßen zuerst.`, klein: true });
  } else b.push({ p: "Im amtlichen Landschaftsmodell ist dort keine Brücke verzeichnet." });
  b.push({ p: "Quelle: amtliches Landschaftsmodell (ATKIS) und Hochwassergefahrenkarten. Gewicht und Höhe stammen aus OpenStreetMap und sind ungeprüft. Amtliche Tragfähigkeit und Zustand stehen im Brückenbuch des Baulastträgers und liegen dem Programm nicht vor (Lücke). Befunde trägt der Stab auf der Karte ein.", klein: true });
  return { name: "bruecken", quelle: "Brücken (Landschaftsmodell und Lagekarte)", bloecke: b, folge: ["Welche Sperrungen gibt es?", o ? `Feuerwehr in ${o.name} und 10 km Umkreis` : null].filter(Boolean),
    knoepfe: [{ text: "Auf der Karte zeigen", ziel: ["karte", o ? { gemeinde: o.ags } : {}] }], kontext: o ? { ort: { ags: o.ags, name: o.name } } : {} };
}
