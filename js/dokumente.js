// Dokumente für alles, wozu Informationen vorliegen: Einrichtung (POI), Aufgabe, Einheit, Lagewissen.
// Jede Funktion liefert eine Dokumentbeschreibung für pdf.js (Anzeige im Programm und PDF mit Wappen und Datum).
import { datumZeit, dauerText, kontaktText, distKm, kontaktWert, eintragWert, aufgabeWert, einheitWert, gemeindeWert, telWert, mailWert, urlWert, blattRef } from "./util.js";
import { alle, einstellung } from "./store.js";
import { aktiveLageId } from "./lagebuch.js";
import { DB, KATEGORIEN, imUmkreis, eintragVon, hqLage } from "./datenbasis.js";
import { EINHEITEN, einheitVon, PRIO, SCHUTZZIELE } from "./analyse.js";
import { vorlage, kostenRechnen, eur } from "./vorlagen.js";
import * as A from "./aufgabe.js";
import { ablaufBloecke } from "./ablaufplan.js";
import { empfehlungen } from "./empfehlung.js";
import { fuerAufgabe, aktuell } from "./auswirkungen.js";
import { feldName, STAMMFELDER, QUELLFELDER, amtstraeger, imEintrag } from "./karteikarte.js";
import { TIEFEN_EBENEN, tiefeText } from "./live.js";

const leer = v => v == null || String(v).trim() === "";
const km = d => d == null ? "" : d.toFixed(1).replace(".", ",") + " km";
const anschrift = r => [r.strasse, [r.plz, r.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
// Amtsträger: Name als Verweis auf sein Datenblatt, dahinter die Erreichbarkeit
const person = a => { const k = kontaktWert(a); return { teile: [eintragWert(a, { text: a.name_amtstraeger || a.name }), ...(k ? [", ", k] : [])] }; };
// Ort einer Aufgabe: Verweis auf das Datenblatt, wenn der Ort ein Eintrag der Datenbasis ist
const ortWert = o => !o?.name ? "" : o.kennung && eintragVon(o.kennung) ? { text: o.name, blatt: blattRef(eintragVon(o.kennung)) } : o.name;

// ---------------------------------------------------------------- Einrichtung, Betrieb, Standort (POI)
export async function poiDok(r) {
  const k = KATEGORIEN[r._kat] || { label: r._kat || "Eintrag" }, bl = [];
  const { ob, vg } = amtstraeger(r), einheit = einheitVon(r.zustaendige_stabsfunktion);
  bl.push({ h: "Stammdaten und Erreichbarkeit", stufe: 1 }, { kv: [
    ["Art", r.unterkategorie || r.art || r.schulart], ["Anschrift", anschrift(r) || "Lücke: Anschrift nicht erfasst"], ["Ortsteil", r.ortsteil],
    ["Gemeinde", r.ortsgemeinde ? { teile: [gemeindeWert(r._kat === "GEM" ? "" : r.ags, r.ortsgemeinde), r.verbandsgemeinde ? " (VG " + r.verbandsgemeinde + ")" : ""] } : r.verbandsgemeinde ? "VG " + r.verbandsgemeinde : ""],
    ["Telefon", telWert(r.telefon) || "nicht erfasst"], ["24 Stunden erreichbar", telWert(r.telefon_24h || r.stoerungsnummer_24h)], ["E-Mail", mailWert(r.funktions_email)], ["Internet", urlWert(r.internet)],
    ["Träger / Betreiber", r.traeger_betreiber || r.traeger || r.unternehmen],
    ["Verantwortlich", r.leitung || r.name_amtstraeger ? `${r.name_amtstraeger || r.leitung}${r.funktion ? " (" + r.funktion + ")" : ""}` : "nicht erfasst"],
    ["Ortsbürgermeister/in", ob ? person(ob) : ""],
    ["Bürgermeister/in der Verbandsgemeinde", vg ? person(vg) : ""],
    ["Zuständig im Stab", einheit ? einheitWert(einheit.id, einheit.name) : r.zustaendige_stabsfunktion]] });
  const felder = Object.keys(r).filter(f => !f.startsWith("_") && !STAMMFELDER.has(f) && !QUELLFELDER.has(f) && !leer(r[f]));
  if (felder.length) bl.push({ h: "Kapazität und Betrieb", stufe: 1 }, { kv: felder.map(f => [feldName(f), r[f] + (f === "personenkapazitaet" && r.kapazitaet_rechenweg ? ` (${r.kapazitaet_rechenweg})` : "") + (f === "betten" && r.betten_quelle ? ` (${r.betten_quelle})` : "")]) });
  if (r.luecken) bl.push({ hinweis: "Noch offen (Lücken): " + String(r.luecken).split(/\s*[;,]\s*/).filter(Boolean).map(f => /^[a-z0-9_]+$/.test(f) ? feldName(f) : f).join(", "), art: "warn" });
  const lageId = aktiveLageId();
  if (lageId) { const kp = (await alle("kapazitaet", lageId)).find(x => x.kennung === r.kennung || x.name === r.name); if (kp) bl.push({ hinweis: `In der laufenden Lage: ${kp.status}, belegt ${kp.belegt || 0} von ${kp.plaetze || "?"} Plätzen${kp.leitung ? ", Leitung " + kp.leitung : ""}`, art: "info" }); }

  bl.push({ h: "Lage und Gefährdung", stufe: 1 });
  const wt = (DB.auswertungen?.Wassertiefen_Einrichtungen || []).find(x => x.kennung === r.kennung);
  const hq = (DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || []).find(x => x.kennung === r.kennung);
  bl.push({ kv: [["In Hochwassergefahrenfläche", hqLage(hq).text],
    ...(wt ? TIEFEN_EBENEN.filter(e => !leer(wt[e.k])).map(e => ["Wassertiefe " + e.n, tiefeText(+wt[e.k])]) : [["Wassertiefen", "nicht vorberechnet"]])] });
  if (r._lat != null) {
    const nah = (kat, n) => imUmkreis(r._lat, r._lon, 25, [kat]).filter(x => x.kennung !== r.kennung).slice(0, n);
    const zeilen = [...nah("FW", 2).map(x => ["Feuerwehr", x]), ...nah("KRH", 2).map(x => ["Krankenhaus", x]), ...nah("ANL", 1).map(x => ["Notfall-Infostelle", x]), ...nah("UNT", 2).map(x => ["Mögliche Unterkunft", x])];
    if (zeilen.length) bl.push({ h: "Nächste Hilfe (Luftlinie)", stufe: 2 }, { tabelle: { kopf: ["Art", "Name", "Ort", "Entfernung", "Erreichbarkeit"], anteile: [16, 30, 16, 12, 26], zeilen: zeilen.map(([art, x]) => [art, eintragWert(x), x.ortsgemeinde || x.ort || "", km(x._dist), kontaktWert(x)]) } });
    if (lageId) { const treffer = (await alle("karteneintrag", lageId)).filter(e => !e.aufgehoben && e.punkte?.length && imEintrag(e, r._lat, r._lon)); bl.push({ hinweis: treffer.length ? "Liegt in Einträgen der Lagekarte: " + treffer.map(e => `${e.name} (${datumZeit(e.zeit || e.erstellt)})`).join("; ") : "Liegt in keinem eingezeichneten Gebiet der Lagekarte.", art: treffer.length ? "rot" : "info" }); }
    bl.push({ kv: [["Koordinate (WGS 84)", `${(+r._lat).toFixed(5)}, ${(+r._lon).toFixed(5)}`]] });
  } else bl.push({ hinweis: "Ohne Kartenposition: Entfernungen und Gefährdung können nicht berechnet werden.", art: "warn" });
  // Offene Aufgaben mit Bezug zu dieser Einrichtung
  if (lageId) { const auf = (await A.aufgabenDerLage(lageId)).filter(a => a.ort?.kennung === r.kennung || a.vonOrt?.kennung === r.kennung); if (auf.length) bl.push({ h: "Aufgaben der Lage mit Bezug", stufe: 2 }, { tabelle: { kopf: ["Nr.", "Aufgabe", "Einheit", "Stand"], anteile: [8, 50, 22, 20], zeilen: auf.map(a => [aufgabeWert(a), a.titel, A.einheitName(A.einheitDer(a)), A.offen(a) ? A.standKurz(a) : a.status]) } }); }

  bl.push({ h: "Quelle und Prüfstatus", stufe: 1 }, { kv: [["Kennung", r.kennung], ["Prüfstatus", r.pruefstatus], ["Sicherheitsgrad", r.sicherheitsgrad], ["Quelle", r.quelle_stelle], ["Quelle (Adresse)", urlWert(r.quelle_url)], ["Stand", r.quelle_stand || r.abrufdatum],
    ["Koordinate", [r.koord_quelle, r.koord_genauigkeit].filter(Boolean).join(", ")], ["Zweitquelle", urlWert(r.zweitquelle_url)], ["Bemerkung", r.bemerkung], ["Stand der Datenbasis", DB.meta?.stand || ""]] });
  return { titel: r.name || "Eintrag", art: `Karteikarte · ${k.label}`, dateiname: `Karteikarte_${r.name || r.kennung}`, bloecke: bl };
}

// ---------------------------------------------------------------- Aufgabe
export async function aufgabeDok(a) {
  A.vorbereiten(a);
  const v = vorlage(a.vorlage), b = A.beginn(a), bl = [], k = a.kosten || kostenRechnen(a);
  bl.push({ h: "Überblick", stufe: 1 }, { kv: [
    ["Einheit", einheitWert(A.einheitDer(a), A.einheitName(A.einheitDer(a)))], ["Status", a.status + (A.offen(a) ? ` · ${A.standKurz(a)}` : "")], ["Schutzziel", `${a.schutzziel} · ${SCHUTZZIELE[a.schutzziel] || ""}`], ["Zeitfenster", PRIO[a.prio]?.label || a.prio],
    ["Frist", a.frist ? datumZeit(a.frist) + (A.ueberfaellig(a) ? " (überfällig)" : "") : "ohne Frist"], ["Angelegt", `${datumZeit(b)}${a.erteiltVon ? " von " + a.erteiltVon : ""}`], ["Besteht seit", A.offen(a) ? dauerText(b) : `erledigt nach ${dauerText(b, a.erledigt || a.geaendert)}`],
    ["Bearbeiter", a.zustaendig], ["Ablauf", v.name], ["Ort", a.ort?.name ? { teile: [ortWert(a.ort), a.ort.ausText ? " (ungefähre Lage, aus dem Text erkannt)" : ""] } : "nicht eingetragen"], ["Lieferung oder Anfahrt von", ortWert(a.vonOrt)], ["Herkunft", a.quelle && a.quelle !== "manuell" ? a.quelle : ""]] });
  if (a.beschreibung) bl.push({ h: "Beschreibung", stufe: 2 }, { p: a.beschreibung });
  if (a.ergebnis) bl.push({ hinweis: "Ergebnis: " + a.ergebnis, art: "info" });
  const hin = fuerAufgabe(a.id);
  if (hin.length) { bl.push({ h: "Hinweise und Auswirkungen", stufe: 1 }); for (const x of hin) bl.push({ hinweis: `${x.titel}: ${x.text}`, art: x.stufe >= 3 ? "rot" : x.stufe === 2 ? "warn" : "info" }); }
  const weg = aktuell().wege?.get(a.id);
  if (weg?.von && ["frei", "umweg"].includes(weg.art)) bl.push({ p: `Weg von ${weg.von.name}: rund ${weg.nachherMin} Minuten, ${String(weg.km).replace(".", ",")} km${weg.art === "umweg" ? ` (Umweg, sonst ${weg.vorherMin} Minuten)` : ", frei"}. Näherung auf dem amtlichen Straßennetz.`, klein: true });

  bl.push({ h: `Ablaufplan (${A.fortschritt(a).erledigt} von ${a.schritte.length} Schritten erledigt)`, stufe: 1 }, ...ablaufBloecke(a));

  bl.push({ h: "Mengen und Kosten", stufe: 1 });
  if (k.positionen?.length) bl.push({ tabelle: { kopf: ["Position", "Menge", "Satz", "Summe"], anteile: [52, 18, 14, 16], rechts: [1, 2, 3], zeilen: [
    ...k.positionen.map(p => [p.text, `${(+p.menge).toLocaleString("de-DE")} ${p.einheit}`, p.einheit === "pauschal" ? "" : eur(p.satz), eur(p.summe)]),
    [{ text: "Summe netto", fett: true }, "", "", { text: eur(k.netto), fett: true }], [`Umsatzsteuer ${k.ust} %`, "", "", eur(k.brutto - k.netto)], [{ text: "Schätzwert brutto", fett: true }, "", "", { text: eur(k.brutto), fett: true }]] } });
  else bl.push({ p: v.felder.length ? "Noch keine Kosten: Mengen sind nicht eingetragen." : "Für diesen Ablauf fallen in der Regel keine Fremdkosten an.", klein: true });
  if (a.istKosten != null) bl.push({ kv: [["Tatsächliche Kosten netto (nach Rechnung)", eur(a.istKosten)]] });
  if (k.merke) bl.push({ hinweis: k.merke, art: "info" });
  bl.push({ p: "Sätze sind Planungsannahmen und ersetzen kein Angebot.", klein: true });

  const andere = (await A.aufgabenDerLage(a.lageId)).filter(x => x.id !== a.id), abh = (a.abhaengig || []).map(id => andere.find(y => y.id === id)).filter(Boolean);
  if (abh.length || a.betrifft?.length) bl.push({ h: "Abhängigkeiten", stufe: 1 }, { kv: [["Wartet auf", abh.length ? { teile: abh.flatMap((x, i) => [i ? "; " : "", aufgabeWert(x), ` ${x.titel} (${A.einheitName(A.einheitDer(x))}, ${A.standKurz(x)})`]) } : ""], ["Betrifft auch", (a.betrifft || []).length ? { teile: a.betrifft.flatMap((id, i) => [i ? ", " : "", einheitWert(id, A.einheitName(id))]) } : ""]] });

  const empf = A.offen(a) ? empfehlungen(a).filter(e => e.zeilen?.length) : [];
  if (empf.length) { bl.push({ h: "Ansprechstellen aus der Datenbasis", stufe: 1 }); for (const e of empf) bl.push({ h: e.titel, stufe: 3 }, { tabelle: { kopf: ["Name", "Ort", "Entfernung", "Telefon und E-Mail"], anteile: [36, 18, 12, 34], zeilen: e.zeilen.map(z => [z.r && blattRef(z.r) ? { teile: [eintragWert(z.r, { text: z.name }), z.zusatz ? ` (${z.zusatz})` : ""] } : z.name + (z.zusatz ? ` (${z.zusatz})` : ""), z.ort, km(z.dist), z.r ? kontaktWert(z.r) || "Lücke" : telWert(z.telefon) || "Lücke"]) } }); bl.push({ p: "Angaben aus der Datenbasis mit unterschiedlichem Prüfstatus. Verfügbarkeit telefonisch bestätigen.", klein: true }); }

  const ev = A.chronik(a);
  bl.push({ h: `Chronik (${ev.length} ${ev.length === 1 ? "Eintrag" : "Einträge"})`, stufe: 1 }, { tabelle: { kopf: ["Zeit", "nach", "Vorgang", "von"], anteile: [19, 10, 53, 18], zeilen: ev.map(e => [datumZeit(e.zeit), e.art === "start" ? "" : dauerText(b, e.zeit), e.text, e.von || ""]) } });
  return { titel: `Aufgabe #${a.nr}: ${a.titel}`, art: `Aufgabenblatt · ${A.einheitName(A.einheitDer(a))}`, dateiname: `Aufgabe_${a.nr}_${a.titel.slice(0, 40)}`, bloecke: bl };
}

// ---------------------------------------------------------------- Einheit: Auftrag, Besetzung, Aufgaben, Anfragen, Kosten
export async function einheitDok(einheitId, lageId = aktiveLageId()) {
  const e = einheitVon(einheitId) || EINHEITEN[0], bl = [];
  bl.push({ h: "Auftrag der Einheit", stufe: 1 }, { p: e.zweck }, { kv: [["Funktionen", (e.funktionen || []).join(", ")]] });
  // Besetzung aus der Mitgliederdatenbank und dem Einsatzplan
  const [mitglieder, schichten] = await Promise.all([alle("mitglied"), lageId ? alle("schicht", lageId) : []]);
  const meine = mitglieder.filter(m => m.einheit === e.id || (m.weitereEinheiten || []).includes(e.id));
  if (meine.length) bl.push({ h: "Mitglieder laut Stabspersonal", stufe: 2 }, { tabelle: { kopf: ["Name", "Rolle", "Dienststelle", "Telefon dienstlich", "E-Mail"], anteile: [22, 20, 20, 18, 20], zeilen: meine.map(m => [{ text: m.name, blatt: "m/" + m.id }, m.rolle || "", m.dienststelle || "", telWert(m.telefonDienst), mailWert(m.email)]) } });
  const jetzt = Date.now(), laufend = schichten.filter(s => s.einheit === e.id && new Date(s.von) <= jetzt && new Date(s.bis) > jetzt);
  if (laufend.length) bl.push({ kv: [["Derzeit eingeteilt", laufend.map(s => `${mitglieder.find(m => m.id === s.mitgliedId)?.name || "?"} (bis ${datumZeit(s.bis)})`).join(", ")]] });
  if (!lageId) { bl.push({ hinweis: "Keine Lage gewählt: Aufgaben, Anfragen und Kosten erscheinen, sobald eine Lage aktiv ist.", art: "info" }); return { titel: `Einheit ${e.name}`, art: "Einheitenblatt", bloecke: bl }; }
  const auf = (await A.aufgabenDerLage(lageId)).filter(a => A.einheitDer(a) === e.id), offen = A.ordnen(auf.filter(A.offen)), fertig = auf.filter(a => !A.offen(a));
  const zeile = a => [aufgabeWert(a), a.titel, PRIO[a.prio]?.label || a.prio, a.frist ? datumZeit(a.frist) : "–", A.offen(a) ? A.standKurz(a) : a.status, eur(a.istKosten ?? a.kosten?.netto ?? 0)];
  bl.push({ h: "Kennzahlen", stufe: 1 }, { kv: [["Offene Aufgaben", offen.length], ["davon überfällig", offen.filter(A.ueberfaellig).length], ["Abgeschlossen oder verworfen", fertig.length], ["Kosten netto geschätzt", eur(auf.reduce((s, a) => s + (a.kosten?.netto || 0), 0))], ["Kosten laut Rechnungen", eur(auf.reduce((s, a) => s + (+a.istKosten || 0), 0))]] });
  bl.push({ h: `Offene Aufgaben (${offen.length})`, stufe: 1 });
  bl.push(offen.length ? { tabelle: { kopf: ["Nr.", "Aufgabe", "Zeitfenster", "Frist", "Stand", "Kosten netto"], anteile: [7, 40, 13, 14, 14, 12], zeilen: offen.map(zeile) } } : { p: "Keine offenen Aufgaben.", klein: true });
  for (const a of offen.slice(0, 40)) bl.push({ h: `#${a.nr} ${a.titel}`, stufe: 3 }, ...ablaufBloecke(a));
  if (fertig.length) bl.push({ h: `Erledigte Aufgaben (${fertig.length})`, stufe: 1 }, { tabelle: { kopf: ["Nr.", "Aufgabe", "Erledigt", "Ergebnis", "Kosten netto"], anteile: [7, 33, 15, 33, 12], zeilen: fertig.map(a => [aufgabeWert(a), a.titel, a.erledigt ? datumZeit(a.erledigt) : a.status, a.ergebnis || "", eur(a.istKosten ?? a.kosten?.netto ?? 0)]) } });
  const anfragen = (await alle("anfrage", lageId)).filter(q => q.an === e.id || q.von === e.id);
  if (anfragen.length) bl.push({ h: `Anfragen (${anfragen.length})`, stufe: 1 }, { tabelle: { kopf: ["Nr.", "Richtung", "Anfrage", "Status", "Zeit"], anteile: [8, 22, 40, 14, 16], zeilen: anfragen.map(q => ["Q" + (q.nr || ""), q.an === e.id ? `von ${A.einheitName(q.von)}` : `an ${A.einheitName(q.an)}`, q.titel, q.status + (q.grund ? ": " + q.grund : ""), datumZeit(q.zeit || q.erstellt)]) } });
  return { titel: `Einheit ${e.name}`, art: "Einheitenblatt mit Aufgaben, Ablaufplänen und Kosten", dateiname: `Einheit_${e.kurz || e.id}`, quer: true, bloecke: bl };
}

// ---------------------------------------------------------------- Aufgabenliste (Tafel)
export function aufgabenDok(aufgaben, titel = "Aufgaben") {
  const bl = [], je = new Map();
  for (const a of aufgaben) { const e = A.einheitDer(a) || ""; if (!je.has(e)) je.set(e, []); je.get(e).push(a); }
  bl.push({ kv: [["Aufgaben in dieser Liste", aufgaben.length], ["davon offen", aufgaben.filter(A.offen).length], ["davon überfällig", aufgaben.filter(A.ueberfaellig).length], ["Kosten netto (Rechnung, sonst Schätzung)", eur(aufgaben.reduce((s, a) => s + (a.istKosten ?? a.kosten?.netto ?? 0), 0))]] });
  for (const e of EINHEITEN.map(x => x.id).concat("")) { const l = je.get(e); if (!l?.length) continue;
    bl.push({ h: `${e ? A.einheitName(e) : "Ohne Einheit"} (${l.length})`, stufe: 1 }, { tabelle: { kopf: ["Nr.", "Aufgabe", "Status", "Stand im Ablauf", "Frist", "Schutzziel", "Bearbeiter", "Ort", "Kosten netto"], anteile: [5, 27, 10, 13, 10, 6, 10, 11, 8], rechts: [8],
      zeilen: l.map(a => [aufgabeWert(a), a.titel, a.status, A.standKurz(a), a.frist ? datumZeit(a.frist) : "–", a.schutzziel, a.zustaendig || "–", ortWert(a.ort) || "–", eur(a.istKosten ?? a.kosten?.netto ?? 0)]) } }); }
  return { titel, art: "Aufgabenübersicht", quer: true, bloecke: bl };
}

// Wer hat das Dokument angefordert (für Fußzeilen)
export const ersteller = () => einstellung("nutzer", "");
export { distKm };
