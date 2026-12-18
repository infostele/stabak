// Lagewissen: alles, was der Stab in dieser Lage weiß, als ein zeitlich geordneter Bestand.
// Quellen: Meldungen, Beschreibungen zu Zeichnungen der Lagekarte, erledigte Aufgaben mit Ergebnis, Stand der
// laufenden Aufgaben, Entscheidungen, Brückenstatus, externe Werte, Veröffentlichungen, Unterkünfte, Anforderungen.
// Daraus bedienen sich Lagebericht, Assistent und Arbeitsplatz. Tatsachen, unbestätigte Meldungen und Annahmen
// bleiben getrennt gekennzeichnet.
import { alle } from "./store.js";
import { aktiveLageId } from "./lagebuch.js";
import { auswerten as lkAuswerten } from "./lagekarte.js";
import { einheitDer, einheitName, offen, vorbereiten, standKurz, beginn } from "./aufgabe.js";
import { einheitVon } from "./analyse.js";
import { eur, vorlage } from "./vorlagen.js";
import { datumZeit, zeit as uhr, dauerText, norm } from "./util.js";

export const ARTEN = ["Meldung", "Lagekarte", "Erledigte Aufgabe", "Aufgabenstand", "Entscheidung", "Brücke", "Externe Werte", "Veröffentlichung", "Unterkunft", "Anforderung", "Lageauswertung", "Lagebericht"];

export async function sammeln(lageId = aktiveLageId()) {
  if (!lageId) return { lage: null, eintraege: [] };
  const typen = ["lage", "meldung", "karteneintrag", "aufgabe", "logbuch", "brueckenstatus", "lagedaten", "kommunikation", "kapazitaet", "anforderung", "auswertung", "bericht"];
  const [lagen, meld, eintr, aufgRoh, logb, brst, daten, komm, kap, anf, ausw, ber] = await Promise.all(typen.map((t, i) => alle(t, i ? lageId : undefined)));
  const lage = lagen.find(l => l.id === lageId) || null;
  const E = [];
  const push = e => E.push({ verlaesslichkeit: "", einheit: "", quelle: "", ...e });

  for (const m of meld) push({ zeit: m.zeit, art: "Meldung", titel: String(m.inhalt || "").replace(/\s+/g, " ").slice(0, 110), text: m.inhalt || "", verlaesslichkeit: m.verlaesslichkeit || "unbestätigt", quelle: m.quelle || "", bezug: { typ: "meldung", id: m.id }, uebung: !!m.uebung });

  for (const a of lkAuswerten(eintr, { mitAufgehobenen: true })) {
    const e = a.e, hil = a.hilflos.slice(0, 6).map(r => r.name).join(", ");
    const auf = e.aufgehoben ? `AUFGEHOBEN ${datumZeit(e.aufgehoben.zeit)}${e.aufgehoben.von ? " durch " + e.aufgehoben.von : ""}${e.aufgehoben.grund ? ": " + e.aufgehoben.grund : ""}. Gilt nicht mehr.` : "";
    push({ zeit: e.aufgehoben ? e.aufgehoben.zeit : e.geaendert && e.notiz ? e.geaendert : (e.zeit || e.erstellt), art: "Lagekarte", titel: `${a.typ}: ${e.name || a.typ}${a.masse ? " (" + a.masse + ")" : ""}${e.aufgehoben ? " · aufgehoben" : ""}`,
      text: [auf, e.notiz, a.ew?.wohnplaetze ? `Im Gebiet ${a.ew.wohnplaetze} Wohnplätze mit rund ${a.ew.einwohner} Einwohnern (Näherung).` : "", a.einrichtungen.length ? `${a.einrichtungen.length} Einrichtungen im Bereich${hil ? ", besonders schutzbedürftig: " + hil : ""}.` : ""].filter(Boolean).join(" "),
      verlaesslichkeit: e.verlaesslichkeit || "unbestätigt", einheit: einheitVon(e.einheit)?.id || "", quelle: e.von || "", bezug: { typ: "karteneintrag", id: e.id }, entscheidung: !!e.entscheidung, fuerBericht: e.fuerBericht !== false, ohneBeschreibung: !e.notiz });
  }

  const aufg = aufgRoh.map(vorbereiten);
  for (const a of aufg) {
    const e = einheitDer(a);
    if (a.status === "Abgeschlossen") push({ zeit: a.erledigt || a.geaendert, art: "Erledigte Aufgabe", titel: `#${a.nr} ${a.titel}`, einheit: e, verlaesslichkeit: "bestätigt", quelle: a.abgeschlossen?.von || a.zustaendig || "",
      text: `${a.ergebnis ? "Ergebnis: " + a.ergebnis + " " : "Ohne Ergebnistext abgeschlossen. "}Dauer ${dauerText(beginn(a), a.erledigt)}. Kosten ${a.istKosten != null ? eur(a.istKosten) + " netto laut Rechnung" : eur(a.kosten?.netto) + " netto geschätzt"}.${a.ort?.name ? " Ort: " + a.ort.name + "." : ""}`, bezug: { typ: "aufgabe", id: a.id }, fuerBericht: true });
    else if (offen(a) && a.schritte.some(s => s.erledigt)) { const l = a.schritte.filter(s => s.erledigt).sort((x, y) => x.erledigt.localeCompare(y.erledigt)).at(-1);
      push({ zeit: l.erledigt, art: "Aufgabenstand", titel: `#${a.nr} ${a.titel}: ${l.kurz || l.titel}`, einheit: e, verlaesslichkeit: "bestätigt", quelle: l.von || "", text: `Stand ${standKurz(a)} (Ablauf „${vorlage(a.vorlage).name}“, ${a.schritte.filter(s => s.erledigt).length} von ${a.schritte.length} Schritten).${l.notiz ? " " + l.notiz : ""}${a.ort?.name ? " Ort: " + a.ort.name + "." : ""}`, bezug: { typ: "aufgabe", id: a.id } }); }
  }

  for (const l of logb) if (l.entscheidung || l.art === "Entscheidung") push({ zeit: l.zeit, art: "Entscheidung", titel: (l.entscheidung || l.inhalt || "").replace(/\s+/g, " ").slice(0, 110), text: l.inhalt || "", verlaesslichkeit: "bestätigt", quelle: l.verfasser || "", bezug: { typ: "logbuch", id: l.id }, fuerBericht: true });

  const br = new Map(); for (const b of brst.slice().sort((a, b) => (a.zeit || "").localeCompare(b.zeit || ""))) br.set(b.brueckeId, b);
  for (const b of br.values()) push({ zeit: b.zeit, art: "Brücke", titel: `Brücke ${b.name || ""}: ${b.status}`, text: b.grund || "", verlaesslichkeit: "bestätigt", quelle: b.von || "", bezug: { typ: "brueckenstatus", id: b.id } });

  const ext = daten.filter(d => d.art === "Externe Lage").sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
  if (ext) push({ zeit: ext.zeit, art: "Externe Werte", titel: ext.fiktiv ? "ÜBUNG: fiktive Mess- und Warnwerte" : "Amtliche Mess- und Warnwerte", text: (ext.daten?.bewertung || []).map(b => b.text).join(" ") || "Keine Schwelle erreicht.", verlaesslichkeit: ext.fiktiv ? "Annahme" : "bestätigt", quelle: ext.fiktiv ? "Übungsleitung (fiktiv)" : "Amtliche Dienste", bezug: { typ: "lagedaten", id: ext.id }, uebung: !!ext.fiktiv });
  for (const d of daten.filter(d => d.art !== "Externe Lage" && (d.text || d.titel))) push({ zeit: d.zeit, art: "Externe Werte", titel: d.titel || d.art, text: d.text || "", quelle: d.quelle || "", bezug: { typ: "lagedaten", id: d.id } });

  for (const k of komm) if (k.status === "Freigegeben") push({ zeit: k.freigabe?.zeit || k.zeit, art: "Veröffentlichung", titel: `${k.art?.label || k.art || "Text"}: ${k.titel || ""}`, text: String(k.text || "").slice(0, 500), einheit: "PRESSE", verlaesslichkeit: "bestätigt", quelle: k.freigabe?.von || k.von || "", bezug: { typ: "kommunikation", id: k.id } });
  for (const k of kap) push({ zeit: k.geaendert || k.erstellt, art: "Unterkunft", titel: `${k.name}: ${k.status}`, text: `${k.ort || ""}. Plätze ${k.plaetze || "–"}, belegt ${k.belegt || 0}.`, einheit: "GESUND", verlaesslichkeit: "bestätigt", bezug: { typ: "kapazitaet", id: k.id } });
  for (const a of anf) push({ zeit: a.verlauf?.at(-1)?.zeit || a.geaendert || a.erstellt, art: "Anforderung", titel: `A${a.nr} ${a.was || ""}: ${a.status}`, text: [a.menge, a.wo, a.bei, a.auftrag ? `Auftrag an ${a.auftrag.anbieter}, ${a.auftrag.wert_brutto} € brutto` : ""].filter(Boolean).join(", "), einheit: "VERSORG", verlaesslichkeit: "bestätigt", bezug: { typ: "anforderung", id: a.id } });
  const la = ausw.filter(a => a.ergebnis?.lagesatz).sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
  if (la) push({ zeit: la.zeit, art: "Lageauswertung", titel: la.ergebnis.lagesatz.slice(0, 140), text: [la.ergebnis.lagesatz, la.ergebnis.oertlich?.text].filter(Boolean).join(" "), verlaesslichkeit: "Annahme", quelle: "Regelwerk", einheit: "LAGE", bezug: { typ: "auswertung", id: la.id } });
  for (const b of ber.filter(b => b.art === "Lagebericht")) push({ zeit: b.zeit, art: "Lagebericht", titel: `Lagebericht Nr. ${b.nr}`, text: b.vorgetragenVon ? `vorgetragen von ${b.vorgetragenVon}` : "", einheit: "LAGE", verlaesslichkeit: "bestätigt", bezug: { typ: "bericht", id: b.id } });

  E.sort((a, b) => (b.zeit || "").localeCompare(a.zeit || ""));
  return { lage, eintraege: E, aufgaben: aufg };
}

// Kurztext für Assistent und KI (neueste zuerst)
export async function wissenText(lageId = aktiveLageId(), { max = 60, arten = null } = {}) {
  const { lage, eintraege } = await sammeln(lageId);
  if (!lage) return "Keine Lage aktiv.";
  const L = [`Lagewissen zur Lage „${lage.titel}“ (Beginn ${datumZeit(lage.beginn)}), Stand ${datumZeit(new Date())}:`];
  for (const e of eintraege.filter(e => !arten || arten.includes(e.art)).slice(0, max)) L.push(`- ${datumZeit(e.zeit)} [${e.art}${e.verlaesslichkeit ? ", " + e.verlaesslichkeit : ""}${e.einheit ? ", " + einheitName(e.einheit) : ""}] ${e.titel}${e.text && e.text !== e.titel ? " – " + e.text.replace(/\s+/g, " ").slice(0, 400) : ""}`);
  return L.join("\n");
}

// Einfache Suche im Lagewissen für den Assistenten (Wortübereinstimmung, neuere Einträge leicht bevorzugt)
const STOPP = new Set("der die das den dem des ein eine einen einem einer und oder ist sind war was wie wo wer wann welche welcher welches gibt es zu zur zum im in an auf von mit fuer ueber wir uns ich mir bitte noch schon aktuell stand lage wissen".split(" "));
export const suchWoerter = frage => norm(frage).split(/[^a-z0-9]+/).filter(x => x.length > 2 && !STOPP.has(x));
export async function suchen(frage, lageId = aktiveLageId(), limit = 8, { nurTreffer = false, minPunkte = 0 } = {}) {
  const { eintraege } = await sammeln(lageId);
  const w = suchWoerter(frage);
  if (!w.length) return nurTreffer ? [] : eintraege.slice(0, limit);
  const out = [];
  eintraege.forEach((e, i) => {
    const t = norm(`${e.titel} ${e.text} ${e.art} ${einheitName(e.einheit)} ${e.quelle}`);
    let s = 0; for (const x of w) if (t.includes(x)) s += norm(e.titel).includes(x) ? 3 : 1;
    if (s && s >= minPunkte) out.push({ e, s: s - i * 0.01 });
  });
  return out.sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.e);
}

// Abschnitte für den Lagebericht: erledigte Aufgaben mit Ergebnis und Kosten je Einheit
export async function fuerBericht(lageId = aktiveLageId(), seit = "") {
  const { aufgaben = [] } = await sammeln(lageId);
  const fertig = aufgaben.filter(a => a.status === "Abgeschlossen").sort((a, b) => (a.erledigt || "").localeCompare(b.erledigt || ""));
  const kosten = {};
  for (const a of aufgaben.filter(a => a.status !== "Verworfen")) {
    const e = einheitDer(a) || "ohne", k = (kosten[e] ||= { geschaetzt: 0, ist: 0, offen: 0, erledigt: 0 });
    k.geschaetzt += a.kosten?.netto || 0; if (a.istKosten != null) k.ist += +a.istKosten || 0;
    if (offen(a)) k.offen++; else k.erledigt++;
  }
  return {
    fertig: fertig.map(a => ({ a, neu: !!seit && (a.erledigt || "") > seit, zeile: `#${a.nr} ${a.titel} (${einheitName(einheitDer(a))}, ${uhr(a.erledigt)} nach ${dauerText(beginn(a), a.erledigt)}): ${(a.ergebnis || "ohne Ergebnistext").replace(/[.\s]+$/, "")}. Kosten ${a.istKosten != null ? eur(a.istKosten) + " netto laut Rechnung" : eur(a.kosten?.netto) + " netto geschätzt"}.` })),
    kosten: Object.entries(kosten).map(([e, k]) => ({ einheit: e, name: einheitName(e), ...k })).filter(k => k.geschaetzt || k.ist),
    summe: Object.values(kosten).reduce((s, k) => s + k.geschaetzt, 0), summeIst: Object.values(kosten).reduce((s, k) => s + k.ist, 0),
  };
}
