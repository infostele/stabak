// Aufgaben: Regeln und Vorgänge (ohne Oberfläche).
// Grundsatz: Jede Stabseinheit legt Aufgaben nur für sich selbst an und bearbeitet nur die eigenen.
// Alle sehen alles. Was eine andere Einheit tun soll, geht als Anfrage an diese Einheit; sie nimmt an
// oder lehnt ab. Jede Aufgabe hat einen Ablauf in Schritten, eine Chronik und eine Kostenrechnung.
import { alle, speichern, einstellung, frisch, server, onChange } from "./store.js";
import { log, naechsteAufgabenNr, aktiveLageId } from "./lagebuch.js";
import { einheitVon, PRIO } from "./analyse.js";
import { vorlage, vorlageErkennen, schritteNeu, mengenStandard, mengenAusText, kostenRechnen, eur } from "./vorlagen.js";
import { datumZeit, zeit as uhr, norm } from "./util.js";
import { DB } from "./datenbasis.js";
import { eintragAufheben, gilt, AUFHEBBAR } from "./lagekarte.js";

export const meineEinheit = () => einstellung("meineEinheit", "");
export const ich = () => einstellung("nutzer", "");
export const einheitDer = a => a.einheit || einheitVon(a.funktion)?.id || "";
export const einheitName = id => einheitVon(id)?.name || "ohne Einheit";
export const offen = a => !["Abgeschlossen", "Verworfen"].includes(a.status);
export const darfBearbeiten = a => !!meineEinheit() && einheitDer(a) === meineEinheit();
export const beginn = a => a.erteilt || a.erstellt || a.chronik?.[0]?.zeit;
export const ueberfaellig = a => offen(a) && a.frist && new Date(a.frist) < Date.now();
const jetzt = () => new Date().toISOString();

class Rechtefehler extends Error {}
function pruefeRecht(a) {
  if (!meineEinheit()) throw new Rechtefehler("Bitte zuerst oben rechts die eigene Stabseinheit festlegen.");
  if (!darfBearbeiten(a)) throw new Rechtefehler(`Diese Aufgabe gehört der Einheit „${einheitName(einheitDer(a))}“. Ändern kann sie nur diese Einheit. Sie können der Einheit einen Hinweis senden.`);
}

// Ältere Aufgaben (ohne Ablauf) bekommen Vorlage, Schritte, Mengen und Kosten. Ändert nur das Objekt.
export function vorbereiten(a) {
  if (!a.vorlage) a.vorlage = vorlageErkennen(a.titel, a.beschreibung || "").id;
  const v = vorlage(a.vorlage);
  if (!Array.isArray(a.schritte) || !a.schritte.length) {
    a.schritte = schritteNeu(v);
    const start = (a.verlauf || []).find(x => x.neu === "In Bearbeitung");
    if (start || a.status === "In Bearbeitung") Object.assign(a.schritte[0], { erledigt: start?.zeit || a.geaendert || jetzt(), von: start?.von || a.zustaendig || "" });
    if (a.status === "Abgeschlossen") for (const s of a.schritte) if (!s.erledigt) Object.assign(s, { erledigt: a.erledigt || a.geaendert || jetzt(), von: a.zustaendig || "" });
  }
  if (!a.mengen) a.mengen = mengenStandard(v);
  if (!a.kosten) a.kosten = kostenRechnen(a);
  if (!Array.isArray(a.chronik)) a.chronik = [];
  if (!Array.isArray(a.abhaengig)) a.abhaengig = [];
  if (!Array.isArray(a.betrifft)) a.betrifft = [];
  return a;
}

export const naechsterSchritt = a => (a.schritte || []).find(s => !s.erledigt) || null;
export const letzterSchritt = a => (a.schritte || []).filter(s => s.erledigt).sort((x, y) => x.erledigt.localeCompare(y.erledigt)).at(-1) || null;
export const fortschritt = a => ({ erledigt: (a.schritte || []).filter(s => s.erledigt).length, gesamt: (a.schritte || []).length });
// Kurzer Stand in Worten, z. B. "bestellt 14:32" oder "noch nicht begonnen"
export function standKurz(a) {
  if (a.status === "Abgeschlossen") return `abgeschlossen ${a.erledigt ? uhr(a.erledigt) : ""}`.trim();
  if (a.status === "Verworfen") return "verworfen";
  const l = letzterSchritt(a);
  const zusatz = ["In Klärung", "Wartet auf Rückmeldung"].includes(a.status) ? ` · ${a.status.toLowerCase()}` : "";
  return (l ? `${l.kurz || l.titel} ${uhr(l.erledigt)}` : "noch nicht begonnen") + zusatz;
}

function ereignis(a, art, text) { (a.chronik ||= []).push({ zeit: jetzt(), von: ich(), art, text }); }

// Chronik einer Aufgabe: Anlage, Schritte, Statuswechsel, Sachstände, Hinweise, Abschluss (zeitlich geordnet)
export function chronik(a) {
  const ev = [];
  const b = beginn(a);
  if (b) ev.push({ zeit: b, von: a.erteiltVon || "", art: "start", text: `${a.art || "Aufgabe"} angelegt${a.quelle ? " (" + a.quelle + ")" : ""}` });
  if (a.quittiert) ev.push({ zeit: a.quittiert.zeit, von: a.quittiert.von, art: "status", text: "Empfang bestätigt" });
  for (const x of a.verlauf || []) if (!x.c) ev.push({ zeit: x.zeit, von: x.von, art: x.neu === "Abgeschlossen" ? "abschluss" : "status", text: `Status ${x.alt} → ${x.neu}` });
  for (const x of a.sachstand || []) if (!x.c) ev.push({ zeit: x.zeit, von: x.von, art: "sachstand", text: x.text });
  ev.push(...(a.chronik || []));
  return ev.sort((x, y) => (x.zeit || "").localeCompare(y.zeit || ""));
}

// ---------------------------------------------------------------- Anlegen
// ---------------------------------------------------------------- Vorschläge aus dem Text: Schutzziel und Ort
// Schutzziel nach der Rangfolge der Rolle (Leben, Hilflose, Versorgung, Handlungsfähigkeit, Tiere/Umwelt/Sachwerte, Normalbetrieb).
// Nur ein Vorschlag aus Schlüsselwörtern; im Aufgabenfenster jederzeit änderbar. Text wird mit norm() verglichen (klein, ä → ae).
const SZ_REGELN = [
  [1, /menschenrettung|\bretten\b|eingeschlossen|vermisst|verletzt|evakuier|lebensgefahr|eingeklemmt|\bbergen\b|dialyse|beatmung|sauerstoff|notarzt/],
  [2, /pflegeheim|altenheim|seniorenheim|altenzentrum|seniorenzentrum|seniorenresidenz|\bpflege|krankenhaus|\bklinik|\bkita\b|kindergarten|kindertag|\bschule|schueler|behinder|wohnheim|hospiz|bewohner|hilfsbeduerftig|bettlaegerig|foerderschule|lebenshilfe/],
  [3, /trinkwasser|wasserversorgung|\bstrom|notstrom|aggregat|verpflegung|\bessen\b|getraenke|lebensmittel|kraftstoff|\bdiesel|tankstelle|heizung|waerme|notunterkunft|unterkunft|betreuung|abwasser|klaeranlage|mobilfunk|medikament|apotheke|hochbehaelter/],
  [5, /\btiere?\b|tierhaltung|\bvieh|\bstall|rinder|pferde|umwelt|gewaesser|\b(heiz)?oel|gefahrstoff|kulturgut|sachwert|\barchiv/],
  [6, /aufraeum|normalbetrieb|rueckbau|abrechnung|schadensaufnahme|schadenerfassung|wiederaufbau|nachsorge/],
];
export function schutzzielAusText(text) { const t = norm(text); for (const [z, re] of SZ_REGELN) if (re.test(t)) return z; return 4; }

// Ort aus dem Text: Name einer Ortsgemeinde des Kreises als ganzes Wort (Groß- und Kleinschreibung zählt).
// Gesetzt wird die Ortsmitte aus der Stammliste der Gemeinden, gekennzeichnet als „aus dem Text erkannt“.
// Namen, die auch gewöhnliche Wörter sind (Wissen, Forst, Kirchen …), zählen nur mit Ortsangabe oder Einrichtung davor.
const MEHRDEUTIG = new Set(["Wissen", "Forst", "Eichen", "Seifen", "Pracht", "Kirchen", "Mehren", "Roth", "Rott"]);
const ORTSWORT = /(?:^|\s)(?:in|bei|nach|aus|von|um|vor|zwischen|und|Raum|Stadt|Gemeinde|Ortsgemeinde|Ortslage|Ortsmitte|Richtung|[A-ZÄÖÜ][a-zäöüß]*(?:haus|heim|schule|halle|wehr|zentrum|bahnhof|kita|platz|markt|brücke|werk|punkt|wache|klinik|bad|hof|station|stelle))\s+$/;
let ortsNamen = null, ortsStand = null;
function ortsListe() {
  if (ortsNamen && ortsStand === DB.gemeinden) return ortsNamen;
  const kurz = g => g.name.replace(/\s*\(.*?\)/g, "").replace(/\s+bei\s+.*$/, "").trim();
  const anzahl = {}; for (const g of DB.gemeinden) anzahl[kurz(g)] = (anzahl[kurz(g)] || 0) + 1;
  ortsNamen = []; ortsStand = DB.gemeinden;
  for (const g of DB.gemeinden) {
    if (isNaN(g.lat) || isNaN(g.lon)) continue;
    ortsNamen.push([g.name, g]);
    const voll = g.name.replace(/\s*\(.*?\)/g, "").trim(); if (voll !== g.name) ortsNamen.push([voll, g]);
    if (anzahl[kurz(g)] === 1 && kurz(g) !== voll) ortsNamen.push([kurz(g), g]);
  }
  ortsNamen.sort((a, b) => b[0].length - a[0].length);
  return ortsNamen;
}
export function ortAusText(text) {
  if (!DB.geladen || !text) return null;
  const t = String(text);
  for (const [name, g] of ortsListe()) {          // längste Namen zuerst
    let i = -1;
    while ((i = t.indexOf(name, i + 1)) >= 0) {
      const davor = t[i - 1] || " ", danach = t[i + name.length] || " ";
      if (/[A-Za-zÄÖÜäöüß-]/.test(davor) || /[A-Za-zÄÖÜäöüß-]/.test(danach)) continue;
      if (MEHRDEUTIG.has(name) && !ORTSWORT.test(t.slice(0, i))) continue;
      return { name: `${g.name}, Ortsmitte`, lat: g.lat, lon: g.lon, ags: g.ags, ausText: true };
    }
  }
  return null;
}

export async function anlegen({ titel, beschreibung = "", prio = "2h", schutzziel = null, frist = null, vorlageId = null, ort = null, vonOrt = null, quelle = "manuell", art = "Aufgabe", lageId = aktiveLageId(), mengen = null, abhaengig = [], betrifft = [], bezug = [], rechtsgrundlage = "", ressourcen = "", zustaendig = "", hebtAuf = [] }) {
  const einheit = meineEinheit();
  if (!einheit) throw new Rechtefehler("Bitte zuerst oben rechts die eigene Stabseinheit festlegen.");
  if (!lageId) throw new Error("Keine Lage aktiv. Bitte zuerst eine Lage anlegen oder wählen.");
  if (!titel?.trim()) throw new Error("Bitte kurz eintragen, was zu tun ist.");
  const v = vorlageId ? vorlage(vorlageId) : vorlageErkennen(titel, quelle === "manuell" ? beschreibung : "")   // Begründungstexte aus Regelwerk und Musterplänen entscheiden nicht über den Ablauf;
  if (!PRIO[prio]) prio = "2h";
  if (!ort) ort = ortAusText(titel) || (quelle === "manuell" ? ortAusText(beschreibung) : null);   // fremde Begründungstexte nennen oft andere Orte
  const a = {
    typ: "aufgabe", lageId, nr: await naechsteAufgabenNr(lageId), art, titel: titel.trim(), beschreibung: beschreibung.trim(), schutzziel: +schutzziel || schutzzielAusText(`${titel} ${beschreibung}`), prio,
    einheit, funktion: einheitVon(einheit)?.funktionen?.[0] || "noch nicht zugewiesen", zustaendig, erteiltVon: ich(), erteilt: jetzt(),
    frist: frist || new Date(Date.now() + (PRIO[prio]?.min || 120) * 60000).toISOString(), status: "Offen", sachstand: [], quelle, bezug, rechtsgrundlage, ressourcen,
    vorlage: v.id, schritte: schritteNeu(v), mengen: { ...mengenStandard(v), ...mengenAusText(v, titel), ...(mengen || {}) }, ort, vonOrt, abhaengig, betrifft, chronik: [],
    hebtAuf: [...new Set([...(hebtAuf || []), ...(ort?.eintrag && v.id === "raeumen" ? [ort.eintrag] : [])])],   // Einträge der Lagekarte, die diese Aufgabe beseitigen soll
  };
  a.kosten = kostenRechnen(a);
  await speichern(a);
  await log(`Aufgabe #${a.nr} angelegt von ${ich() || "–"} für ${einheitName(einheit)}: ${a.titel} (Ablauf „${v.name}“, Frist ${datumZeit(a.frist)})`, { art: "Aufgaben", auftragAn: einheitName(einheit), frist: a.frist, bezug: a.id });
  return a;
}

// ---------------------------------------------------------------- Schritte, Sachstand, Status
export async function schrittSetzen(a, schrittId, erledigt = true, notiz = "") {
  pruefeRecht(a); vorbereiten(a);
  const s = a.schritte.find(x => x.id === schrittId); if (!s) return a;
  if (erledigt) {
    Object.assign(s, { erledigt: jetzt(), von: ich(), notiz: notiz || s.notiz || "" });
    ereignis(a, "schritt", `Schritt erledigt: ${s.titel}${notiz ? " – " + notiz : ""}`);
    if (a.status === "Offen" || ["In Klärung", "Wartet auf Rückmeldung"].includes(a.status)) { (a.verlauf ||= []).push({ zeit: jetzt(), von: ich(), alt: a.status, neu: "In Bearbeitung", c: 1 }); a.status = "In Bearbeitung"; }
    if (!a.zustaendig) a.zustaendig = ich();
  } else {
    ereignis(a, "schritt", `Schritt zurückgenommen: ${s.titel}`);
    Object.assign(s, { erledigt: null, von: "" });
  }
  await speichern(a);
  await log(`Aufgabe #${a.nr} (${einheitName(einheitDer(a))}): ${erledigt ? "Schritt erledigt" : "Schritt zurückgenommen"}: ${s.titel}${notiz ? " – " + notiz : ""}`, { art: "Aufgabenschritt", bezug: a.id });
  return a;
}

// Unterpunkt eines Schritts abhaken (Merkhilfe im Ablaufplan). Ohne Eintrag in Chronik und Stabstagebuch,
// damit die Chronik lesbar bleibt; der Haken selbst trägt Zeit und Namen.
export async function unterpunktSetzen(a, schrittId, index, an = true) {
  pruefeRecht(a); vorbereiten(a);
  const liste = ((a.unter ||= {})[schrittId] ||= []);
  liste[index] = an ? { zeit: jetzt(), von: ich() } : null;
  await speichern(a); return a;
}

export async function schrittDazu(a, titel) {
  pruefeRecht(a); vorbereiten(a);
  a.schritte.push({ id: "eigen" + Date.now().toString(36), titel: titel.trim(), kurz: titel.trim().slice(0, 28), erledigt: null, von: "", notiz: "", eigen: true });
  ereignis(a, "aenderung", `Schritt ergänzt: ${titel.trim()}`);
  await speichern(a); return a;
}

export async function sachstand(a, text) {
  pruefeRecht(a); vorbereiten(a);
  (a.sachstand ||= []).push({ zeit: jetzt(), von: ich(), text: text.trim(), c: 1 });
  ereignis(a, "sachstand", text.trim());
  await speichern(a);
  await log(`Aufgabe #${a.nr} Sachstand: ${text.trim()}`, { art: "Sachstand", bezug: a.id });
  return a;
}

export async function statusSetzen(a, neu, grund = "") {
  pruefeRecht(a); vorbereiten(a);
  if (neu === a.status) return a;
  const alt = a.status; a.status = neu;
  (a.verlauf ||= []).push({ zeit: jetzt(), von: ich(), alt, neu, c: 1 });
  ereignis(a, neu === "Verworfen" ? "abschluss" : "status", `Status ${alt} → ${neu}${grund ? ": " + grund : ""}`);
  if (neu === "Verworfen") { a.erledigt = jetzt(); a.ergebnis = grund ? "Verworfen: " + grund : "Verworfen"; }
  if (neu === "Offen" || neu === "In Bearbeitung") { delete a.erledigt; delete a.abgeschlossen; }
  await speichern(a);
  await log(`Aufgabe #${a.nr} Status: ${alt} → ${neu}${grund ? " (" + grund + ")" : ""} (${a.titel})`, { art: "Aufgabenstatus", bezug: a.id });
  return a;
}

// Stammdaten ändern (Titel, Beschreibung, Frist, Priorität, Schutzziel, Person, Ort, Abhängigkeiten …)
export async function aendern(a, felder, vermerk = "") {
  pruefeRecht(a); vorbereiten(a);
  const namen = { titel: "Titel", beschreibung: "Beschreibung", frist: "Frist", prio: "Priorität", schutzziel: "Schutzziel", zustaendig: "Bearbeiter", ort: "Ort", vonOrt: "Lieferung von", abhaengig: "Abhängigkeiten", betrifft: "Betroffene Einheiten", mengen: "Mengen", istKosten: "Tatsächliche Kosten", vorlage: "Ablauf" };
  const geaendert = Object.keys(felder).filter(k => JSON.stringify(a[k] ?? null) !== JSON.stringify(felder[k] ?? null));
  if (!geaendert.length) return a;
  const kostenAlt = a.kosten?.netto || 0;
  if (felder.vorlage && felder.vorlage !== a.vorlage) {
    const v = vorlage(felder.vorlage), erledigt = a.schritte.filter(s => s.erledigt);
    a.schritte = [...schritteNeu(v), ...a.schritte.filter(s => s.eigen)];
    if (erledigt.length) ereignis(a, "aenderung", `Ablauf gewechselt auf „${v.name}“. Bisher erledigte Schritte: ${erledigt.map(s => s.titel).join("; ")}`);
    a.mengen = { ...mengenStandard(v), ...(felder.mengen || {}) };
  }
  Object.assign(a, felder);
  a.kosten = kostenRechnen(a);
  const text = `Geändert: ${geaendert.map(k => namen[k] || k).join(", ")}${vermerk ? " – " + vermerk : ""}${Math.abs(a.kosten.netto - kostenAlt) >= 0.01 ? `. Kosten neu berechnet: ${eur(a.kosten.netto)} netto` : ""}`;
  ereignis(a, geaendert.every(k => k === "mengen") ? "kosten" : "aenderung", text);
  await speichern(a);
  await log(`Aufgabe #${a.nr}: ${text}`, { art: "Aufgaben", bezug: a.id });
  return a;
}

// Abschluss: nur nach Rückfrage in der Oberfläche. Das Ergebnis fließt ins Lagewissen und in den Lagebericht.
// Einträge der Lagekarte, die mit dem Abschluss dieser Aufgabe enden können: ausdrücklich verknüpfte (hebtAuf, Ort aus der
// Lagekarte) und bei Räumaufgaben Sperrungen im Umkreis von 300 m um den Ort. vorschlag = im Abschlussfenster angekreuzt.
export async function aufhebbareEintraege(a) {
  const alleE = (await alle("karteneintrag", a.lageId)).filter(e => gilt(e) && AUFHEBBAR.has(e.art));
  const ids = new Set([...(a.hebtAuf || []), ...(a.ort?.eintrag ? [a.ort.eintrag] : [])]);
  const nah = e => a.vorlage === "raeumen" && e.art === "sperrung" && a.ort?.lat != null && (e.punkte || []).some(p => Math.hypot((p[0] - a.ort.lat) * 111.2, (p[1] - a.ort.lon) * 111.2 * Math.cos(a.ort.lat * Math.PI / 180)) <= 0.3);
  return alleE.filter(e => ids.has(e.id) || nah(e)).map(e => ({ e, vorschlag: a.vorlage === "raeumen" && e.art === "sperrung" }));
}

// aufheben: Kennungen von Einträgen der Lagekarte (zum Beispiel Sperrungen), die mit dem Abschluss enden.
export async function abschliessen(a, ergebnis, { istKosten = null, aufheben = [] } = {}) {
  pruefeRecht(a); vorbereiten(a);
  const alt = a.status;
  Object.assign(a, { status: "Abgeschlossen", erledigt: jetzt(), abgeschlossen: { zeit: jetzt(), von: ich() }, ergebnis: (ergebnis || "").trim() });
  if (istKosten != null && istKosten !== "") a.istKosten = +istKosten;
  (a.verlauf ||= []).push({ zeit: jetzt(), von: ich(), alt, neu: "Abgeschlossen", c: 1 });
  const offeneSchritte = a.schritte.filter(s => !s.erledigt).map(s => s.titel);
  ereignis(a, "abschluss", `Aufgabe abgeschlossen${a.ergebnis ? ": " + a.ergebnis : ""}${offeneSchritte.length ? ` (nicht erledigte Schritte: ${offeneSchritte.join("; ")})` : ""}`);
  const frei = [];
  for (const id of aufheben || []) { const e = await eintragAufheben(id, { grund: `Aufgabe #${a.nr} der Einheit ${einheitName(einheitDer(a))} abgeschlossen: ${a.ergebnis || a.titel}`.slice(0, 300), von: ich(), aufgabeId: a.id }); if (e) frei.push(e.name || "Eintrag"); }
  if (frei.length) { a.aufgehobeneEintraege = frei; ereignis(a, "frei", `Auf der Lagekarte aufgehoben: ${frei.join("; ")}`); }
  await speichern(a);
  await log(`Aufgabe #${a.nr} ABGESCHLOSSEN durch ${ich() || "–"} (${einheitName(einheitDer(a))}): ${a.titel}. Ergebnis: ${a.ergebnis || "ohne Angabe"}. Kosten ${a.istKosten != null ? eur(a.istKosten) + " netto laut Rechnung" : eur(a.kosten?.netto) + " netto geschätzt"}.`, { art: "Aufgabe abgeschlossen", bezug: a.id });
  return a;
}

export async function wiederOeffnen(a, grund = "") { return statusSetzen(a, "In Bearbeitung", grund || "wieder geöffnet"); }

// ---------------------------------------------------------------- Anfragen an andere Einheiten
// art: "Bitte" (Zieleinheit entscheidet), "Anweisung" (nur Leitung; Zieleinheit übernimmt oder stellt Rückfrage),
//      "Vorschlag" (aus Regelwerk, Prognose oder Übung), "Hinweis" (nur zur Kenntnis)
export const ANFRAGE_ART = { Bitte: "Bitte um Übernahme", Anweisung: "Anweisung der Leitung", Vorschlag: "Vorschlag", Hinweis: "Hinweis zur Kenntnis" };
export async function anfrageSenden({ an, titel, text = "", art = "Bitte", prio = "2h", schutzziel = null, vorlageId = null, ort = null, frist = null, bezugAufgabe = null, lageId = aktiveLageId(), von = meineEinheit(), vonName = ich(), quelle = "", still = false, hebtAuf = [] }) {
  if (!lageId) throw new Error("Keine Lage aktiv.");
  if (!einheitVon(an)) throw new Error("Bitte die Einheit wählen, an die die Anfrage geht.");
  if (!titel?.trim()) throw new Error("Bitte kurz eintragen, worum es geht.");
  if (art === "Anweisung" && von !== "LTG") art = "Bitte";
  await frisch();
  const vorhanden = await alle("anfrage", lageId);
  const q = await speichern({ typ: "anfrage", lageId, nr: vorhanden.reduce((m, x) => Math.max(m, x.nr || 0), 0) + 1, zeit: jetzt(), von, vonName, an, art, titel: titel.trim(), text: text.trim(), prio: PRIO[prio] ? prio : "2h", schutzziel: +schutzziel || schutzzielAusText(`${titel} ${text}`), vorlage: vorlageId, ort: ort || ortAusText(titel) || (quelle ? null : ortAusText(text)), frist, bezugAufgabe, quelle, hebtAuf: hebtAuf || [], status: "offen" }, { still });
  if (!still) await log(`${ANFRAGE_ART[art] || art} F${q.nr} von ${einheitName(von) || quelle || "–"} an ${einheitName(an)}: ${q.titel}`, { art: "Anfrage", auftragAn: einheitName(an), bezug: q.id, lageId });
  return q;
}

export async function anfrageAnnehmen(q, { frist = null } = {}) {
  if (q.an !== meineEinheit()) throw new Rechtefehler(`Annehmen kann nur die Einheit „${einheitName(q.an)}“.`);
  const a = await anlegen({ titel: q.titel, beschreibung: q.text, prio: q.prio, schutzziel: q.schutzziel, vorlageId: q.vorlage, ort: q.ort, frist: frist || q.frist, lageId: q.lageId, hebtAuf: q.hebtAuf || [],
    quelle: `${ANFRAGE_ART[q.art] || q.art} F${q.nr}${q.von ? " von " + einheitName(q.von) : q.quelle ? " (" + q.quelle + ")" : ""}`, art: q.art === "Anweisung" ? "Anweisung" : "Aufgabe" });
  Object.assign(q, { status: "angenommen", aufgabeId: a.id, aufgabeNr: a.nr, antwortZeit: jetzt(), antwortVon: ich() });
  await speichern(q);
  await log(`${ANFRAGE_ART[q.art] || q.art} F${q.nr} angenommen von ${einheitName(q.an)}: wird Aufgabe #${a.nr}`, { art: "Anfrage", bezug: q.id, lageId: q.lageId });
  return a;
}

export async function anfrageAbschliessen(q, status, grund = "") {
  if (q.an !== meineEinheit()) throw new Rechtefehler(`Antworten kann nur die Einheit „${einheitName(q.an)}“.`);
  Object.assign(q, { status, antwort: grund, antwortZeit: jetzt(), antwortVon: ich() });
  await speichern(q);
  await log(`${ANFRAGE_ART[q.art] || q.art} F${q.nr} von ${einheitName(q.an)} ${status}${grund ? ": " + grund : ""}`, { art: "Anfrage", bezug: q.id, lageId: q.lageId });
  return q;
}

export async function anfrageZurueckziehen(q) {
  if (q.von !== meineEinheit()) throw new Rechtefehler("Zurückziehen kann nur die anfragende Einheit.");
  Object.assign(q, { status: "zurückgezogen", antwortZeit: jetzt(), antwortVon: ich() });
  await speichern(q); return q;
}

// Sortierung für Arbeitslisten: überfällig, Schutzziel, bei gleichem Schutzziel das kürzere Zeitfenster, Frist, Nummer
// Vorschläge aus Regelwerk, Prognose oder KI verteilen: Was die eigene Einheit betrifft, wird Aufgabe.
// Alles andere geht als Anfrage (Art „Vorschlag“) an die zuständige Einheit, die annimmt oder ablehnt.
// ort: Ort der ausgewerteten Meldung; gilt für alle Vorschläge, die keinen eigenen Ort tragen.
export async function vorschlaegeUebernehmen(liste, { quelle = "Regelwerk", lageId = aktiveLageId(), ort = null } = {}) {
  const meine = meineEinheit();
  if (!meine) throw new Rechtefehler("Bitte zuerst oben rechts die eigene Stabseinheit festlegen.");
  if (!lageId) throw new Error("Keine Lage aktiv. Bitte zuerst eine Lage anlegen oder wählen.");
  const out = { aufgaben: [], anfragen: [] };
  for (const v of liste) {
    const e = einheitVon(v.einheit || v.funktion)?.id || "LTG";
    if (e === meine) out.aufgaben.push(await anlegen({ titel: v.titel, beschreibung: v.beschreibung || "", prio: v.prio || "2h", schutzziel: v.schutzziel || 4, frist: v.frist || null, quelle, lageId, rechtsgrundlage: v.rechtsgrundlage || "", ressourcen: v.ressourcen || "", ort: v.ort || ort || null }));
    else out.anfragen.push(await anfrageSenden({ an: e, titel: v.titel, text: [v.beschreibung, v.ressourcen && "Mittel: " + v.ressourcen, v.rechtsgrundlage && "Recht: " + v.rechtsgrundlage].filter(Boolean).join(" "), art: "Vorschlag", prio: v.prio || "2h", schutzziel: v.schutzziel || 4, quelle, lageId, ort: v.ort || ort || null }));
  }
  return out;
}
export const uebernahmeText = r => [r.aufgaben.length ? `${r.aufgaben.length} ${r.aufgaben.length === 1 ? "Aufgabe" : "Aufgaben"} für Ihre Einheit angelegt` : "", r.anfragen.length ? `${r.anfragen.length} ${r.anfragen.length === 1 ? "Vorschlag" : "Vorschläge"} als Anfrage an andere Einheiten gesendet` : ""].filter(Boolean).join(", ") || "Nichts übernommen";

export function ordnen(liste) {
  const j = Date.now();
  return liste.slice().sort((a, b) => {
    const ua = offen(a) && a.frist && new Date(a.frist) < j, ub = offen(b) && b.frist && new Date(b.frist) < j;
    return (offen(b) - offen(a)) || (ub - ua) || (a.schutzziel - b.schutzziel) || ((PRIO[a.prio]?.rang ?? 9) - (PRIO[b.prio]?.rang ?? 9)) || ((a.frist || "9").localeCompare(b.frist || "9")) || (a.nr - b.nr);
  });
}

export async function aufgabenDerLage(lageId = aktiveLageId()) { return lageId ? (await alle("aufgabe", lageId)).map(vorbereiten) : []; }

// ---------------------------------------------------------------- Mehrplatz: doppelte Nummern bereinigen
// Legen zwei Arbeitsplätze im selben Augenblick eine Aufgabe oder Anfrage an, tragen beide dieselbe Nummer.
// Die später angelegte erhält dann die nächste freie Nummer. Das erledigt der Platz der Einheit, von der sie stammt,
// damit nicht zwei Plätze gleichzeitig umnummerieren. Ohne Stabsserver kann das nicht vorkommen.
async function doppelteNummern(typ, lageId, zeitFeld, meine, vermerk) {
  const l = (await alle(typ, lageId)).filter(x => x.nr).sort((a, b) => String(a[zeitFeld] || "").localeCompare(String(b[zeitFeld] || "")) || String(a.id).localeCompare(String(b.id)));
  const belegt = new Set(); let max = l.reduce((m, x) => Math.max(m, x.nr), 0), n = 0;
  for (const x of l) {
    if (!belegt.has(x.nr)) { belegt.add(x.nr); continue; }
    if (!meine(x)) continue;
    const alt = x.nr; x.nr = ++max; belegt.add(x.nr); vermerk(x, alt);
    await speichern(x); n++;
  }
  return n;
}
export async function nummernBereinigen(lageId = aktiveLageId()) {
  if (!server.aktiv || !lageId || !meineEinheit()) return 0;
  const ich = meineEinheit();
  const a = await doppelteNummern("aufgabe", lageId, "erteilt", x => x.einheit === ich && !x.simuliert,
    (x, alt) => (x.chronik ||= []).push({ zeit: jetzt(), von: "Programm", art: "vermerk", text: `Nummer #${alt} war gleichzeitig an einem anderen Platz vergeben worden. Neue Nummer #${x.nr}.` }));
  const q = await doppelteNummern("anfrage", lageId, "zeit", x => x.von === ich && !x.simuliert, () => {});
  return a + q;
}
let nrTimer = null;
onChange(typ => { if (server.aktiv && (typ === "aufgabe" || typ === "anfrage")) { clearTimeout(nrTimer); nrTimer = setTimeout(() => nummernBereinigen().catch(e => console.error("Nummern", e)), 1500); } });

export { Rechtefehler };
