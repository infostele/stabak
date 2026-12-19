// Stabspersonal: Mitgliederdatenbank des Verwaltungsstabes und Einsatzplanung (Schichtplan) je Lage.
// Mitglieder (typ "mitglied") gelten für alle Lagen. Schichten (typ "schicht") gehören zu einer Lage.
// Die Daten bleiben im Browser dieses Arbeitsplatzes oder auf dem Stabsserver. Sie gehören nie in das veröffentlichte Paket.
import { alle, speichern, loeschen, einstellung, setzeEinstellung } from "./store.js";
import { EINHEITEN } from "./analyse.js";
import { zahl } from "./planungswerte.js";
import { datumZeit, datum, zeit, parseCSV, toCSV, telefonLesbar } from "./util.js";

export const FELDER = [
  { id: "name", name: "Name", pflicht: true, breit: true },
  { id: "einheit", name: "Stabseinheit", art: "einheit", pflicht: true },
  { id: "weitereEinheiten", name: "Kann auch eingesetzt werden in", art: "einheiten", breit: true },
  { id: "rolle", name: "Aufgabe im Stab", hilfe: "z. B. Leitung der Einheit, Sachbearbeitung, Vertretung" },
  { id: "leitung", name: "Kann die Einheit leiten", art: "ja" },
  { id: "dienststelle", name: "Dienststelle, Abteilung" },
  { id: "telefonDienst", name: "Telefon dienstlich", art: "tel" },
  { id: "mobilDienst", name: "Mobil dienstlich", art: "tel" },
  { id: "telefonPrivat", name: "Telefon privat (nur mit Einwilligung)", art: "tel", privat: true },
  { id: "email", name: "E-Mail dienstlich", art: "mail" },
  { id: "qualifikationen", name: "Qualifikationen", hilfe: "z. B. Stabsausbildung, Funk, Erste Hilfe, Sprachen, Führerschein C", breit: true },
  { id: "wohnort", name: "Wohnort" },
  { id: "anfahrtMin", name: "Anfahrt zum Stabsraum in Minuten", art: "zahl" },
  { id: "erreichbarkeit", name: "Erreichbarkeit außerhalb der Dienstzeit", hilfe: "z. B. jederzeit, nur werktags, nicht nachts", breit: true },
  { id: "abwesenVon", name: "Abwesend von", art: "datum" },
  { id: "abwesenBis", name: "Abwesend bis", art: "datum" },
  { id: "bemerkung", name: "Bemerkung", breit: true, lang: true },
  { id: "aktiv", name: "Steht für Einsätze zur Verfügung", art: "ja" },
];
export const STATUS = ["geplant", "bestätigt", "im Dienst", "beendet", "ausgefallen"];
const einheitName = id => EINHEITEN.find(e => e.id === id)?.name || id || "ohne Einheit";
const rang = id => { const i = EINHEITEN.findIndex(e => e.id === id); return i < 0 ? 99 : i; };
const ms = t => new Date(t).getTime();
export const stunden = s => Math.max(0, (ms(s.bis) - ms(s.von)) / 3600e3);

// Wer darf ändern: Leitung und Innerer Dienst alles, jede andere Einheit die eigenen Mitglieder und die eigene Zeile im Plan.
// Das ist eine Arbeitsregel, kein Zugriffsschutz: Die Einheit ist eine Einstellung des Arbeitsplatzes.
export const meine = () => einstellung("meineEinheit", "");
export const darfAlles = () => ["LTG", "INNEN"].includes(meine());
export const darfEinheit = id => !!meine() && (darfAlles() || meine() === id);

// ---------------------------------------------------------------- Mitglieder
export async function mitglieder() {
  return (await alle("mitglied")).sort((a, b) => rang(a.einheit) - rang(b.einheit) || String(a.name).localeCompare(String(b.name), "de"));
}
export async function mitgliedSpeichern(m) {
  if (!String(m.name || "").trim()) throw new Error("Bitte einen Namen eintragen.");
  if (!EINHEITEN.some(e => e.id === m.einheit)) throw new Error("Bitte eine Stabseinheit wählen.");
  const satz = { typ: "mitglied", aktiv: true, ...m, name: String(m.name).trim(), weitereEinheiten: (m.weitereEinheiten || []).filter(x => x !== m.einheit), geaendert: new Date().toISOString(), geaendertVon: einstellung("nutzer", "") };
  for (const f of FELDER) if (f.art === "tel" && satz[f.id]) satz[f.id] = telefonLesbar(satz[f.id]);
  return speichern(satz);
}
export const mitgliedLoeschen = m => loeschen(m);
export const abwesend = (m, von, bis) => !!(m.abwesenVon || m.abwesenBis) && ms(m.abwesenVon || "1970-01-01") < ms(bis) && ms((m.abwesenBis || "2999-12-31") + (String(m.abwesenBis || "").length === 10 ? "T23:59:59" : "")) > ms(von);
export function verfuegbarText(m, jetzt = new Date()) {
  if (m.aktiv === false) return "steht nicht zur Verfügung";
  if (abwesend(m, jetzt, jetzt)) return `abwesend${m.abwesenBis ? " bis " + datum(m.abwesenBis) : ""}`;
  if (m.abwesenVon && ms(m.abwesenVon) > jetzt.getTime()) return `verfügbar, abwesend ab ${datum(m.abwesenVon)}`;
  return "verfügbar";
}
export const passt = (m, einheit) => m.einheit === einheit || (m.weitereEinheiten || []).includes(einheit);

// CSV: Spaltenüberschriften sind die Feldnamen der Maske
export function csvVorlage() { return toCSV([Object.fromEntries(FELDER.map(f => [f.name, f.id === "einheit" ? "z. B. " + EINHEITEN.map(e => e.name).slice(0, 2).join(" oder ") : ""]))]); }
export function csvExport(liste, { mitPrivat = false } = {}) {
  return toCSV(liste.map(m => Object.fromEntries(FELDER.filter(f => mitPrivat || !f.privat).map(f => [f.name, f.art === "einheit" ? einheitName(m.einheit) : f.art === "einheiten" ? (m.weitereEinheiten || []).map(einheitName).join("; ") : f.art === "ja" ? (m[f.id] === false ? "nein" : m[f.id] ? "ja" : f.id === "aktiv" ? "ja" : "nein") : m[f.id] ?? ""]))));
}
const einheitAusText = t => { const s = String(t || "").trim().toLowerCase(); if (!s) return ""; return EINHEITEN.find(e => e.id.toLowerCase() === s || e.name.toLowerCase() === s || e.kurz.toLowerCase() === s)?.id || EINHEITEN.find(e => s.includes(e.kurz.toLowerCase()) || e.name.toLowerCase().includes(s))?.id || ""; };
export async function csvImport(text) {
  const zeilen = parseCSV(text), vorhanden = await mitglieder(), out = { neu: 0, geaendert: 0, fehler: [] };
  for (const [i, z] of zeilen.entries()) {
    const m = {};
    for (const f of FELDER) {
      const v = z[f.name] ?? z[f.id]; if (v == null) continue;
      if (f.art === "einheit") m.einheit = einheitAusText(v);
      else if (f.art === "einheiten") m.weitereEinheiten = String(v).split(/[;,]/).map(einheitAusText).filter(Boolean);
      else if (f.art === "ja") m[f.id] = !/^(nein|0|false|n)$/i.test(String(v).trim() || (f.id === "aktiv" ? "ja" : "nein"));
      else if (f.art === "zahl") m[f.id] = String(v).trim() === "" ? "" : +String(v).replace(",", ".") || "";
      else m[f.id] = String(v).trim();
    }
    if (!m.name || /^z\. B\./.test(m.name)) continue;
    if (!m.einheit) { out.fehler.push(`Zeile ${i + 2}: „${m.name}“ ohne erkennbare Stabseinheit, nicht übernommen.`); continue; }
    const alt = vorhanden.find(x => x.name.toLowerCase() === m.name.toLowerCase());
    try { await mitgliedSpeichern(alt ? { ...alt, ...m } : m); alt ? out.geaendert++ : out.neu++; } catch (e) { out.fehler.push(`Zeile ${i + 2}: ${e.message}`); }
  }
  return out;
}

// ---------------------------------------------------------------- Schichtplan
export const schichten = async lageId => lageId ? (await alle("schicht", lageId)).sort((a, b) => a.von.localeCompare(b.von)) : [];
export function planEinstellung(lageId) {
  const std = zahl("schichtStunden") || 8, d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1);
  return { beginn: d.toISOString(), stunden: std, anzahl: Math.max(3, Math.round(48 / std)), jeEinheit: 1, ...(einstellung("schichtplan." + lageId, null) || {}) };
}
export const planEinstellungSetzen = (lageId, o) => setzeEinstellung("schichtplan." + lageId, { ...planEinstellung(lageId), ...o });
export function zeitfenster({ beginn, stunden: std, anzahl }) {
  const t0 = ms(beginn);
  return Array.from({ length: Math.max(1, Math.min(60, +anzahl || 1)) }, (_, i) => ({ nr: i + 1, von: new Date(t0 + i * std * 3600e3).toISOString(), bis: new Date(t0 + (i + 1) * std * 3600e3).toISOString() }));
}
const ueberlappt = (a, b) => ms(a.von) < ms(b.bis) && ms(b.von) < ms(a.bis);
export const inFenster = (liste, f, einheit = null) => liste.filter(s => s.status !== "ausgefallen" && ueberlappt(s, f) && (!einheit || s.einheit === einheit));

export async function einteilen({ lageId, mitglied, einheit, von, bis, status = "geplant", bemerkung = "" }) {
  return speichern({ typ: "schicht", lageId, mitgliedId: mitglied.id, name: mitglied.name, einheit, von, bis, status, bemerkung, erstellt: new Date().toISOString(), von_nutzer: einstellung("nutzer", "") });
}
export const schichtLoeschen = s => loeschen(s);
export async function schichtAendern(s, felder) { return speichern({ ...s, ...felder }); }

// Warum eine Person für ein Zeitfenster nicht oder nur eingeschränkt in Frage kommt
export function hindernis(m, f, alleSchichten, ruheStd = zahl("ruhezeitStunden") || 11) {
  if (m.aktiv === false) return "steht nicht zur Verfügung";
  if (abwesend(m, f.von, f.bis)) return "abwesend";
  const eigene = alleSchichten.filter(s => s.mitgliedId === m.id && s.status !== "ausgefallen");
  if (eigene.some(s => ueberlappt(s, f))) return "in diesem Zeitraum schon eingeteilt";
  for (const s of eigene) {
    const davor = (ms(f.von) - ms(s.bis)) / 3600e3, danach = (ms(s.von) - ms(f.bis)) / 3600e3;
    if (davor >= 0 && davor < ruheStd) return `Ruhezeit: nur ${Math.round(davor)} h nach der vorigen Schicht`;
    if (danach >= 0 && danach < ruheStd) return `Ruhezeit: nur ${Math.round(danach)} h bis zur nächsten Schicht`;
  }
  return "";
}

// Prüfung des Plans: unbesetzt, doppelt, Ruhezeit, Abwesenheit, fehlende Mitglieder
export function pruefen(mitgl, liste, fenster, { ruheStd = zahl("ruhezeitStunden") || 11 } = {}) {
  const out = [], akt = liste.filter(s => s.status !== "ausgefallen"), mm = new Map(mitgl.map(m => [m.id, m]));
  for (const e of EINHEITEN) {
    if (!mitgl.some(m => m.aktiv !== false && passt(m, e.id))) out.push({ art: "fehlt", stufe: "rot", einheit: e.id, text: `${e.name}: Im Stabspersonal ist niemand für diese Einheit hinterlegt.` });
    const leer = fenster.filter(f => !inFenster(akt, f, e.id).length);
    if (leer.length) out.push({ art: "leer", stufe: "rot", einheit: e.id, text: `${e.name}: ${leer.length === fenster.length ? "in keiner Schicht besetzt" : `nicht besetzt in ${leer.length} von ${fenster.length} Schichten (${leer.slice(0, 4).map(f => datumZeit(f.von)).join(", ")}${leer.length > 4 ? " …" : ""})`}.` });
  }
  const jePerson = new Map();
  for (const s of akt) { if (!jePerson.has(s.mitgliedId)) jePerson.set(s.mitgliedId, []); jePerson.get(s.mitgliedId).push(s); }
  for (const [id, l] of jePerson) {
    const m = mm.get(id), name = m?.name || l[0].name || "?";
    l.sort((a, b) => a.von.localeCompare(b.von));
    if (!m) out.push({ art: "unbekannt", stufe: "gelb", text: `${name}: steht im Plan, aber nicht mehr im Stabspersonal.` });
    for (let i = 0; i < l.length; i++) {
      if (m && (m.aktiv === false || abwesend(m, l[i].von, l[i].bis))) out.push({ art: "abwesend", stufe: "rot", schichtId: l[i].id, text: `${name}: am ${datumZeit(l[i].von)} eingeteilt, laut Stabspersonal aber ${m.aktiv === false ? "nicht verfügbar" : "abwesend"}.` });
      if (m && !passt(m, l[i].einheit)) out.push({ art: "fremd", stufe: "gelb", schichtId: l[i].id, text: `${name}: in ${einheitName(l[i].einheit)} eingeteilt, dafür im Stabspersonal nicht vorgesehen.` });
      if (i) {
        const pause = (ms(l[i].von) - ms(l[i - 1].bis)) / 3600e3;
        if (pause < 0) out.push({ art: "doppelt", stufe: "rot", schichtId: l[i].id, text: `${name}: doppelt eingeteilt (${einheitName(l[i - 1].einheit)} und ${einheitName(l[i].einheit)}, ${datumZeit(l[i].von)}).` });
        else if (pause < ruheStd) out.push({ art: "ruhe", stufe: "gelb", schichtId: l[i].id, text: `${name}: nur ${Math.round(pause)} h Ruhezeit vor der Schicht am ${datumZeit(l[i].von)} (Planungswert ${ruheStd} h).` });
      }
    }
  }
  return out;
}

// Vorschlag: füllt leere Felder. Erster Durchgang: jede Einheit mit ihren eigenen Mitgliedern. Zweiter Durchgang: verbliebene Lücken
// mit Personen, die dort auch eingesetzt werden können. Wer bisher am wenigsten Stunden hat, kommt zuerst.
export function vorschlag(mitgl, liste, fenster, { lageId, jeEinheit = 1, ruheStd = zahl("ruhezeitStunden") || 11 } = {}) {
  const plan = liste.filter(s => s.status !== "ausgefallen").map(s => ({ ...s })), neu = [];
  const std = id => plan.filter(s => s.mitgliedId === id).reduce((t, s) => t + stunden(s), 0);
  for (const eigene of [true, false]) for (const f of fenster) for (const e of EINHEITEN) {
    let fehlt = jeEinheit - inFenster(plan, f, e.id).length;
    while (fehlt-- > 0) {
      const kand = mitgl.filter(m => (eigene ? m.einheit === e.id : passt(m, e.id)) && !hindernis(m, f, plan, ruheStd)).sort((a, b) => std(a.id) - std(b.id) || String(a.name).localeCompare(String(b.name), "de"));
      if (!kand.length) break;
      const s = { typ: "schicht", lageId, mitgliedId: kand[0].id, name: kand[0].name, einheit: e.id, von: f.von, bis: f.bis, status: "geplant", bemerkung: eigene ? "Vorschlag des Programms" : "Vorschlag des Programms, Aushilfe aus " + einheitName(kand[0].einheit) };
      plan.push(s); neu.push(s);
    }
  }
  return neu;
}

// ---------------------------------------------------------------- Dokumente (Anzeige und PDF)
export function mitgliederDok(liste, { titel = "Mitglieder des Verwaltungsstabes" } = {}) {
  const b = [{ hinweis: "Personenbezogene Daten. Nur für den Dienstgebrauch im Verwaltungsstab. Private Rufnummern sind in dieser Liste nicht enthalten.", art: "warn" }];
  for (const e of EINHEITEN) {
    const l = liste.filter(m => m.einheit === e.id); if (!l.length) continue;
    b.push({ h: `${e.name} (${l.length})`, stufe: 2 }, { tabelle: { kopf: ["Name", "Aufgabe im Stab", "Dienststelle", "Telefon dienstlich", "Mobil dienstlich", "E-Mail", "Qualifikationen", "Verfügbarkeit"], anteile: [14, 12, 12, 11, 11, 15, 14, 11], zeilen: l.map(m => [{ text: m.name, fett: true }, [m.rolle, m.leitung ? "kann leiten" : ""].filter(Boolean).join(", "), m.dienststelle || "", m.telefonDienst || "", m.mobilDienst || "", m.email || "", m.qualifikationen || "", verfuegbarText(m)]) } });
  }
  const ohne = EINHEITEN.filter(e => !liste.some(m => m.aktiv !== false && passt(m, e.id)));
  if (ohne.length) b.push({ hinweis: `Ohne hinterlegte Person: ${ohne.map(e => e.name).join(", ")}.`, art: "rot" });
  return { titel, art: "Stabspersonal", quer: true, uebung: false, dateiname: "Stabspersonal", bloecke: b };
}
export function personDok(m, liste, { mitPrivat = false, lageTitel = "" } = {}) {
  const eigene = liste.filter(s => s.mitgliedId === m.id).sort((a, b) => a.von.localeCompare(b.von));
  const b = [{ h: "Stammdaten", stufe: 1 }, { kv: [["Stabseinheit", einheitName(m.einheit)], ["Kann auch eingesetzt werden in", (m.weitereEinheiten || []).map(einheitName).join(", ")], ["Aufgabe im Stab", [m.rolle, m.leitung ? "kann die Einheit leiten" : ""].filter(Boolean).join(", ")], ["Dienststelle", m.dienststelle], ["Telefon dienstlich", m.telefonDienst], ["Mobil dienstlich", m.mobilDienst], ["Telefon privat", mitPrivat ? m.telefonPrivat : m.telefonPrivat ? "hinterlegt, hier nicht gedruckt" : ""], ["E-Mail", m.email], ["Qualifikationen", m.qualifikationen], ["Wohnort", m.wohnort], ["Anfahrt zum Stabsraum", m.anfahrtMin ? `${m.anfahrtMin} Minuten` : ""], ["Erreichbarkeit außerhalb der Dienstzeit", m.erreichbarkeit], ["Verfügbarkeit", verfuegbarText(m)], ["Bemerkung", m.bemerkung]].map(([k, v]) => [k, v || ""]) }];
  b.push({ h: `Einsatzplanung${lageTitel ? ": " + lageTitel : ""}`, stufe: 1 });
  if (eigene.length) b.push({ tabelle: { kopf: ["Beginn", "Ende", "Stunden", "Einheit", "Stand", "Bemerkung"], anteile: [18, 18, 9, 24, 12, 19], rechts: [2], zeilen: eigene.map(s => [datumZeit(s.von), datumZeit(s.bis), String(Math.round(stunden(s) * 10) / 10).replace(".", ","), einheitName(s.einheit), s.status, s.bemerkung || ""]) } }, { p: `Zusammen ${String(Math.round(eigene.filter(s => s.status !== "ausgefallen").reduce((t, s) => t + stunden(s), 0) * 10) / 10).replace(".", ",")} Stunden in ${eigene.filter(s => s.status !== "ausgefallen").length} Schichten.`, fett: true });
  else b.push({ p: "Für diese Lage ist die Person nicht eingeteilt.", klein: true });
  return { titel: `Einsatzplan ${m.name}`, art: "Personenblatt Stabspersonal", dateiname: `Einsatzplan_${m.name}`, bloecke: b };
}
export function schichtplanDok(lage, einst, liste, mitgl) {
  const fenster = zeitfenster(einst), akt = liste.filter(s => s.status !== "ausgefallen"), name = s => mitgl.find(m => m.id === s.mitgliedId)?.name || s.name || "?";
  const b = [{ kv: [["Lage", lage?.titel || ""], ["Zeitraum", `${datumZeit(fenster[0].von)} bis ${datumZeit(fenster.at(-1).bis)}`], ["Schichtlänge", `${einst.stunden} Stunden`], ["Eingeteilte Personen", String(new Set(akt.map(s => s.mitgliedId)).size)]] }];
  // Je Seite höchstens sechs Schichten nebeneinander
  for (let i = 0; i < fenster.length; i += 6) {
    const teil = fenster.slice(i, i + 6);
    b.push({ h: `Schichten ${teil[0].nr} bis ${teil.at(-1).nr}`, stufe: 2 }, { tabelle: { kopf: ["Einheit", ...teil.map(f => `${datum(f.von).slice(0, 6)} ${zeit(f.von)}–${zeit(f.bis)}`)], anteile: [22, ...teil.map(() => 78 / teil.length)], zeilen: EINHEITEN.map(e => [{ text: e.name, fett: true }, ...teil.map(f => { const l = inFenster(akt, f, e.id); return l.length ? l.map(name).join("\n") : { text: "nicht besetzt", farbe: "#b00014" }; })]) } });
  }
  const pr = pruefen(mitgl, liste, fenster);
  b.push({ h: "Prüfung des Plans", stufe: 1 });
  if (pr.length) b.push({ liste: pr.map(x => x.text) }); else b.push({ p: "Keine Lücken und keine Verstöße gegen die Planungswerte gefunden." });
  b.push({ h: "Einsätze je Person", stufe: 1 });
  const personen = [...new Set(akt.map(s => s.mitgliedId))].map(id => ({ m: mitgl.find(x => x.id === id), l: akt.filter(s => s.mitgliedId === id).sort((a, c) => a.von.localeCompare(c.von)) })).sort((a, c) => String(a.m?.name || "").localeCompare(String(c.m?.name || ""), "de"));
  if (personen.length) b.push({ tabelle: { kopf: ["Name", "Telefon dienstlich", "Stunden", "Schichten"], anteile: [20, 16, 9, 55], rechts: [2], zeilen: personen.map(p => [{ text: p.m?.name || p.l[0].name || "?", fett: true }, p.m?.mobilDienst || p.m?.telefonDienst || "", String(Math.round(p.l.reduce((t, s) => t + stunden(s), 0))), p.l.map(s => `${datumZeit(s.von)}–${zeit(s.bis)} ${EINHEITEN.find(e => e.id === s.einheit)?.kurz || s.einheit}`).join("; ")]) } });
  else b.push({ p: "Noch niemand eingeteilt.", klein: true });
  b.push({ p: `Planungswerte: Schichtlänge ${zahl("schichtStunden")} Stunden, Ruhezeit ${zahl("ruhezeitStunden")} Stunden. Beides sind Annahmen des Programms und nach der Dienstanweisung des Kreises anzupassen.`, klein: true });
  return { titel: `Schichtplan des Verwaltungsstabes${lage?.titel ? ": " + lage.titel : ""}`, art: "Einsatzplanung Stabspersonal", quer: true, dateiname: "Schichtplan_Stab", bloecke: b };
}
