// Lage, Logbuch (Stabstagebuch) und Aufgabenhilfen
import { alle, speichern, einstellung, setzeEinstellung, frisch } from "./store.js";

export function aktiveLageId() { return einstellung("aktiveLage") || null; }

export async function aktiveLage() {
  const id = aktiveLageId();
  return id ? (await alle("lage")).find(l => l.id === id) || null : null;
}

export async function neueLage(titel, beschreibung = "", betriebsart = einstellung("betriebsart", "Einsatz")) {
  const l = await speichern({ typ: "lage", titel, beschreibung, betriebsart, beginn: new Date().toISOString(), status: "laufend" });
  setzeEinstellung("aktiveLage", l.id);
  await log(`Lage angelegt: ${titel}`, { art: "Lage", lageId: l.id });
  return l;
}

// Jeder Eintrag erhält Nummer, Zeitstempel und Verfasser. Einträge werden nie gelöscht.
export async function log(inhalt, { art = "Vermerk", quelle = "", entscheidung = "", auftragAn = "", frist = "", lageId = aktiveLageId(), bezug = null, zeit = null } = {}) {
  if (!lageId) return null;
  const vorhanden = await alle("logbuch", lageId);
  const nr = vorhanden.reduce((m, e) => Math.max(m, e.nr || 0), 0) + 1;
  return speichern({ typ: "logbuch", lageId, nr, zeit: zeit || new Date().toISOString(), verfasser: einstellung("nutzer", ""), art, quelle, inhalt, entscheidung, auftragAn, frist, bezug });
}

export async function naechsteAufgabenNr(lageId) {
  await frisch();
  const a = await alle("aufgabe", lageId);
  return a.reduce((m, e) => Math.max(m, e.nr || 0), 0) + 1;
}

// Lage mit allen zugehörigen Datensätzen löschen (z. B. Übungen). Löschen = Markierung, damit der Stabsserver
// die Löschung an alle Plätze weitergibt. Vorher wird eine Sicherungsdatei angeboten.
export async function lageLoeschen(lage) {
  const { exportAlles, loeschen } = await import("./store.js");
  const rows = (await exportAlles()).datensaetze.filter(r => r.lageId === lage.id && !r._geloescht);
  for (const r of rows) await loeschen(r);
  await loeschen(lage);
  if (aktiveLageId() === lage.id) setzeEinstellung("aktiveLage", null);
  return rows.length;
}
