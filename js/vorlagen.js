// Aufgabenvorlagen: Jede Aufgabe folgt einem festen Ablauf in Schritten. Die Vorlage bestimmt die Schritte,
// die Mengenfelder und die automatische Kostenberechnung. Sätze sind Planungsannahmen aus kosten.js
// (änderbar unter Stab › Kosten) und ersetzen kein Angebot.
import { saetze } from "./kosten.js";
import { norm } from "./util.js";
import { zahl as planungswert, mitStatus as planungswertText } from "./planungswerte.js";

const pos = (text, menge, einheit, satz) => ({ text, menge, einheit, satz, summe: Math.round(menge * satz * 100) / 100 });
const zahl = v => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isNaN(n) ? 0 : n; };
const ZUSCHLAG = s => [{ id: "kein", name: "werktags tagsüber" }, { id: "nacht", name: `Nacht (+${s.nacht} %)` }, { id: "sonntag", name: `Sonntag (+${s.sonntag} %)` }, { id: "feiertag", name: `Feiertag (+${s.feiertag} %)` }];
const zuschlagProzent = (m, s) => ({ nacht: s.nacht, sonntag: s.sonntag, feiertag: s.feiertag }[m.zuschlag] || 0);
// Leistung nach Stunden mit Zuschlag sowie Wagnis und Gewinn (wie im Kostenrechner für Fremdleistungen)
function stundenLeistung(m, s, liste, feld, wort) {
  const eintrag = liste.find(x => x.id === m[feld]) || liste[0];
  const anzahl = zahl(m.anzahl) || 1, std = zahl(m.stunden);
  if (!eintrag || !std) return [];
  const out = [pos(`${anzahl} × ${eintrag.name}`, anzahl * std, "h", eintrag.satz)];
  const z = zuschlagProzent(m, s);
  if (z) out.push(pos(`Zuschlag ${ZUSCHLAG(s).find(x => x.id === m.zuschlag)?.name}`, 1, "pauschal", out[0].summe * z / 100));
  const zw = out.reduce((a, b) => a + b.summe, 0);
  if (s.wg) out.push(pos(`Wagnis und Gewinn ${s.wg} % (${wort})`, 1, "pauschal", zw * s.wg / 100));
  return out;
}

// Schritt: [id, Titel, Kurzform für die Statusanzeige]
export const VORLAGEN = [
  { id: "allgemein", name: "Allgemeine Aufgabe", symbol: "▣",
    schritte: [["uebernommen", "Übernommen: Bearbeiter steht fest", "übernommen"], ["arbeit", "In Arbeit", "in Arbeit"], ["ergebnis", "Ergebnis liegt vor", "Ergebnis liegt vor"], ["rueck", "Rückmeldung an die Leitung gegeben", "zurückgemeldet"]],
    felder: [{ id: "fremd", label: "Fremdkosten netto, falls bekannt", typ: "zahl", std: 0, einheit: "€" }],
    kosten: m => zahl(m.fremd) > 0 ? [pos("Fremdkosten laut Eingabe", 1, "pauschal", zahl(m.fremd))] : [] },

  { id: "verpflegung", name: "Verpflegung sicherstellen", symbol: "🍲", einheit: "GESUND", lieferung: ["bestellt", "geliefert"],
    erkennung: /verpfleg|\bessen\b|essensausgabe|mittagessen|abendessen|\bspeisen\b|getraenk|mahlzeit|catering|lunchpaket|trinkwasser fuer (einsatz|helfer)/,
    schritte: [["bedarf", "Bedarf ermittelt: Personenzahl, Ort, Uhrzeit, Besonderheiten", "Bedarf ermittelt"], ["angefragt", "Lieferant angefragt", "angefragt"], ["bestellt", "Speisen und Getränke bestellt", "bestellt"], ["unterwegs", "Lieferung unterwegs", "unterwegs"], ["geliefert", "Geliefert und ausgegeben", "geliefert"], ["abrechnung", "Lieferschein und Rechnung geprüft", "abgerechnet"]],
    felder: [
      { id: "personen", label: "Personen", typ: "zahl", std: 50 },
      { id: "tage", label: "Tage", typ: "zahl", std: 1 },
      { id: "mahlzeiten", label: "Mahlzeiten je Tag", typ: "mehrfach", std: ["mittag", "getraenke"], optionen: s => s.mahlzeiten.map(x => ({ id: x.id, name: `${x.name} (${x.satz} €)` })) },
      { id: "logistik", label: "Zuschlag Ausgabe und Logistik", typ: "zahl", std: 10, einheit: "%" },
      { id: "partner", label: "Lieferant", typ: "text", std: "" }],
    kosten: (m, s) => {
      const p = zahl(m.personen), t = zahl(m.tage) || 1, out = [];
      for (const x of s.mahlzeiten) if ((m.mahlzeiten || []).includes(x.id)) out.push(pos(x.name, p * t, "Portionen", x.satz));
      const zw = out.reduce((a, b) => a + b.summe, 0);
      if (zw && zahl(m.logistik)) out.push(pos(`Zuschlag Ausgabe und Logistik ${zahl(m.logistik)} %`, 1, "pauschal", zw * zahl(m.logistik) / 100));
      return out;
    },
    merke: m => zahl(m.personen) ? `Getränke zusätzlich einplanen: ${Math.round(zahl(m.personen) * planungswert("getraenk")).toLocaleString("de-DE")} Liter je Tag (${planungswertText("getraenk")}).` : "" },

  { id: "geraet", name: "Gerät oder Maschine mit Bediener", symbol: "🚜", einheit: "VERSORG", lieferung: ["zusage", "einsatz"],
    erkennung: /bagger|radlader|kipper|\bkran\b|autokran|mobilkran|maschine|\bgeraete?s?\b|schneepflug|unimog|traktor|haecksler|pumpe|hubsteiger/,
    schritte: [["bedarf", "Bedarf festgelegt: was, wo, wie lange", "Bedarf festgelegt"], ["angefragt", "Unternehmen oder Einheit angefragt", "angefragt"], ["zusage", "Zusage liegt vor, Auftrag erteilt", "zugesagt"], ["unterwegs", "Gerät unterwegs", "unterwegs"], ["einsatz", "Gerät im Einsatz", "im Einsatz"], ["ende", "Einsatz beendet, Gerät zurück", "zurück"], ["abrechnung", "Stundenzettel und Rechnung geprüft", "abgerechnet"]],
    felder: [
      { id: "maschine", label: "Gerät", typ: "wahl", std: "grossbagger", optionen: s => s.maschinen.map(x => ({ id: x.id, name: `${x.name} (${x.satz} €/h)` })) },
      { id: "anzahl", label: "Anzahl", typ: "zahl", std: 1 }, { id: "stunden", label: "Stunden je Gerät", typ: "zahl", std: 8 },
      { id: "zuschlag", label: "Arbeitszeit", typ: "wahl", std: "kein", optionen: ZUSCHLAG },
      { id: "partner", label: "Unternehmen", typ: "text", std: "" }],
    kosten: (m, s) => stundenLeistung(m, s, s.maschinen, "maschine", "Unternehmen") },

  { id: "raeumen", name: "Hindernis beseitigen (Bäume, Geröll, Schlamm)", symbol: "🪓", einheit: "ORDNUNG",
    erkennung: /baum|baeume|windwurf|geroell|schlamm|freischneiden|freiraeumen|raeumen der|hindernis|strasse frei|zufahrt frei/,
    schritte: [["erkundet", "Stelle erkundet: Umfang, Gefahr, Zufahrt", "erkundet"], ["beauftragt", "Kräfte oder Unternehmen beauftragt", "beauftragt"], ["laeuft", "Arbeiten laufen", "Arbeiten laufen"], ["frei", "Weg ist frei", "frei"], ["gemeldet", "Freigabe gemeldet, Karte berichtigt", "Freigabe gemeldet"]],
    felder: [
      { id: "maschine", label: "Gerät", typ: "wahl", std: "radlader", optionen: s => s.maschinen.map(x => ({ id: x.id, name: `${x.name} (${x.satz} €/h)` })) },
      { id: "anzahl", label: "Anzahl Geräte", typ: "zahl", std: 1 }, { id: "stunden", label: "Stunden", typ: "zahl", std: 4 },
      { id: "helfer", label: "Zusätzliche Helfer (Fremdpersonal)", typ: "zahl", std: 0 },
      { id: "zuschlag", label: "Arbeitszeit", typ: "wahl", std: "kein", optionen: ZUSCHLAG },
      { id: "partner", label: "Ausführende Stelle", typ: "text", std: "" }],
    kosten: (m, s) => {
      const out = stundenLeistung(m, s, s.maschinen, "maschine", "Unternehmen");
      const helfer = s.personal.find(x => x.id === "helfer");
      if (zahl(m.helfer) && helfer) out.push(pos(`${zahl(m.helfer)} × ${helfer.name}`, zahl(m.helfer) * zahl(m.stunden), "h", helfer.satz));
      return out;
    } },

  { id: "personal", name: "Helfer oder Fremdpersonal", symbol: "👷", einheit: "INNEN",
    erkennung: /helfer|personal anfordern|fremdpersonal|arbeitskraefte|sandsackfuell|spontanhelfer/,
    schritte: [["bedarf", "Bedarf festgelegt: Anzahl, Tätigkeit, Zeitraum", "Bedarf festgelegt"], ["angefragt", "Angefragt", "angefragt"], ["zusage", "Zusage liegt vor", "zugesagt"], ["einsatz", "Personal eingewiesen und im Einsatz", "im Einsatz"], ["ende", "Einsatz beendet", "beendet"], ["abrechnung", "Stunden erfasst und geprüft", "abgerechnet"]],
    felder: [
      { id: "art", label: "Personal", typ: "wahl", std: "helfer", optionen: s => s.personal.map(x => ({ id: x.id, name: `${x.name} (${x.satz} €/h)` })) },
      { id: "anzahl", label: "Personen", typ: "zahl", std: 10 }, { id: "stunden", label: "Stunden je Person", typ: "zahl", std: 8 },
      { id: "zuschlag", label: "Arbeitszeit", typ: "wahl", std: "kein", optionen: ZUSCHLAG },
      { id: "partner", label: "Stelle oder Unternehmen", typ: "text", std: "" }],
    kosten: (m, s) => stundenLeistung(m, s, s.personal, "art", "Unternehmen") },

  { id: "unterkunft", name: "Notunterkunft einrichten und betreiben", symbol: "🛏", einheit: "GESUND", lieferung: ["offen", "betrieb"],
    erkennung: /unterkunft|unterbring|notquartier|betreuungsstelle|turnhalle oeffnen|feldbett/,
    schritte: [["objekt", "Objekt festgelegt und Verantwortliche erreicht", "Objekt festgelegt"], ["offen", "Geöffnet und eingerichtet (Betten, Sanitär, Heizung)", "geöffnet"], ["betreuung", "Betreuung und Verpflegung geregelt", "Betreuung geregelt"], ["betrieb", "In Betrieb, Belegung wird gemeldet", "in Betrieb"], ["zu", "Geschlossen und übergeben", "geschlossen"], ["abrechnung", "Kosten erfasst und geprüft", "abgerechnet"]],
    felder: [
      { id: "personen", label: "Personen", typ: "zahl", std: 50 }, { id: "tage", label: "Tage", typ: "zahl", std: 1 },
      { id: "sonst", label: "Weitere Kosten netto (Reinigung, Betten, Miete)", typ: "zahl", std: 0, einheit: "€" },
      { id: "partner", label: "Objekt oder Betreiber", typ: "text", std: "" }],
    kosten: (m, s) => {
      const tag = s.mahlzeiten.reduce((a, x) => a + x.satz, 0), p = zahl(m.personen), t = zahl(m.tage) || 1, out = [];
      if (p) out.push(pos("Vollverpflegung je Person und Tag", p * t, "Personentage", tag));
      if (zahl(m.sonst)) out.push(pos("Weitere Kosten laut Eingabe", 1, "pauschal", zahl(m.sonst)));
      return out;
    } },

  { id: "transport", name: "Transport oder Fahrdienst", symbol: "🚐", einheit: "VERSORG", lieferung: ["zusage", "erledigt"],
    erkennung: /transport|fahrdienst|bus |busse|befoerder|abholen|verlegen|shuttle|pendelverkehr/,
    schritte: [["bedarf", "Bedarf geklärt: wer oder was, wie viele, von wo nach wo", "Bedarf geklärt"], ["angefragt", "Fahrzeug angefragt", "angefragt"], ["zusage", "Zusage liegt vor", "zugesagt"], ["unterwegs", "Fahrzeug unterwegs", "unterwegs"], ["erledigt", "Transport durchgeführt", "durchgeführt"], ["abrechnung", "Fahrten erfasst und geprüft", "abgerechnet"]],
    felder: [
      { id: "maschine", label: "Fahrzeug", typ: "wahl", std: "transporter", optionen: s => s.maschinen.filter(x => ["transporter", "kipper", "traktor"].includes(x.id)).map(x => ({ id: x.id, name: `${x.name} (${x.satz} €/h)` })) },
      { id: "anzahl", label: "Fahrzeuge", typ: "zahl", std: 1 }, { id: "stunden", label: "Stunden je Fahrzeug", typ: "zahl", std: 4 },
      { id: "zuschlag", label: "Arbeitszeit", typ: "wahl", std: "kein", optionen: ZUSCHLAG },
      { id: "fremd", label: "Anderes Fahrzeug (z. B. Reisebus): Kosten netto", typ: "zahl", std: 0, einheit: "€" },
      { id: "partner", label: "Unternehmen", typ: "text", std: "" }],
    kosten: (m, s) => { const out = zahl(m.fremd) ? [] : stundenLeistung(m, s, s.maschinen, "maschine", "Unternehmen"); if (zahl(m.fremd)) out.push(pos("Fahrzeugkosten laut Eingabe", 1, "pauschal", zahl(m.fremd))); return out; } },

  { id: "material", name: "Material beschaffen", symbol: "📦", einheit: "INNEN", lieferung: ["bestellt", "geliefert"],
    erkennung: /sandsaecke|sandsack|material|beschaff|kraftstoff|diesel|betten|decken|folie|absperrmaterial|bestellen|einkauf/,
    schritte: [["bedarf", "Bedarf festgelegt: Artikel, Menge, Lieferort", "Bedarf festgelegt"], ["angebot", "Preis oder Angebot eingeholt", "Angebot liegt vor"], ["bestellt", "Bestellt", "bestellt"], ["unterwegs", "Lieferung unterwegs", "unterwegs"], ["geliefert", "Geliefert und übergeben", "geliefert"], ["abrechnung", "Lieferschein und Rechnung geprüft", "abgerechnet"]],
    felder: [
      { id: "artikel", label: "Artikel", typ: "text", std: "" }, { id: "menge", label: "Menge", typ: "zahl", std: 1 },
      { id: "preis", label: "Einzelpreis netto", typ: "zahl", std: 0, einheit: "€" }, { id: "partner", label: "Lieferant", typ: "text", std: "" }],
    kosten: m => zahl(m.menge) && zahl(m.preis) ? [pos(m.artikel || "Material", zahl(m.menge), "Stück", zahl(m.preis))] : [] },

  { id: "notstrom", name: "Notstrom bereitstellen", symbol: "🔌", einheit: "VERSORG", lieferung: ["zusage", "laeuft"],
    erkennung: /notstrom|aggregat|stromerzeuger|einspeis|ersatzstrom/,
    schritte: [["bedarf", "Bedarf geklärt: Leistung, Anschluss, Elektrofachkraft", "Bedarf geklärt"], ["angefragt", "Aggregat angefragt", "angefragt"], ["zusage", "Zusage liegt vor", "zugesagt"], ["unterwegs", "Aggregat unterwegs", "unterwegs"], ["laeuft", "Angeschlossen, Versorgung läuft", "läuft"], ["tanken", "Betankung für die Laufzeit geregelt", "Betankung geregelt"], ["abbau", "Abgebaut und zurückgegeben", "zurück"]],
    felder: [
      { id: "anzahl", label: "Aggregate", typ: "zahl", std: 1 }, { id: "stunden", label: "Laufzeit in Stunden", typ: "zahl", std: 24 },
      { id: "verbrauch", label: "Dieselverbrauch je Stunde (Annahme, laut Typenschild berichtigen)", typ: "zahl", std: 18, einheit: "l" },
      { id: "partner", label: "Eigentümer oder Verleiher", typ: "text", std: "" }],
    kosten: (m, s) => {
      const a = s.maschinen.find(x => x.id === "notstrom"), n = zahl(m.anzahl) || 1, std = zahl(m.stunden), out = [];
      if (a && std) out.push(pos(`${n} × ${a.name}`, n * std, "h", a.satz));
      if (std && zahl(m.verbrauch)) out.push(pos("Diesel", n * std * zahl(m.verbrauch), "l", s.diesel));
      return out;
    },
    merke: m => zahl(m.stunden) && zahl(m.verbrauch) ? `Dieselbedarf rund ${Math.round((zahl(m.anzahl) || 1) * zahl(m.stunden) * zahl(m.verbrauch))} Liter für die Laufzeit. Nachschub früh regeln.` : "" },

  { id: "warnung", name: "Bevölkerung warnen und informieren", symbol: "📣", einheit: "PRESSE",
    erkennung: /warn|presse|mitteilung|bevoelkerung inform|durchsage|buergertelefon|social|soziale medien|verhaltenshinweis/,
    schritte: [["entwurf", "Text entworfen (nur bestätigte Tatsachen)", "Entwurf"], ["freigabe", "Freigabe durch Leitung und Pressestelle", "freigegeben"], ["raus", "Veröffentlicht, Kanäle vermerkt", "veröffentlicht"], ["wirkung", "Rückfragen geprüft, nächste Information terminiert", "nachgehalten"]],
    felder: [{ id: "kanaele", label: "Kanäle", typ: "text", std: "" }], kosten: () => [] },

  { id: "einrichtung", name: "Einrichtung oder Betreiber kontaktieren", symbol: "☎", einheit: "GESUND",
    erkennung: /anrufen|kontaktieren|abfragen|erreichen|rueckruf|heimleitung|betreiber|klinik inform|lage abfragen|unterstuetzungsbedarf/,
    schritte: [["erreicht", "Verantwortliche Person erreicht", "erreicht"], ["lage", "Lage und Bedarf abgefragt", "Lage abgefragt"], ["veranlasst", "Unterstützung veranlasst oder weitergemeldet", "veranlasst"], ["rueck", "Ergebnis an Lage und Leitung gemeldet", "zurückgemeldet"]],
    felder: [{ id: "partner", label: "Einrichtung oder Ansprechstelle", typ: "text", std: "" }], kosten: () => [] },

  { id: "kontrolle", name: "Erkundung oder Kontrolle vor Ort", symbol: "🔎", einheit: "ORDNUNG",
    erkennung: /kontroll|erkund|pruefen vor ort|begeh|beobacht|sichtpruefung|pegel ablesen|bruecke pruef/,
    schritte: [["beauftragt", "Kontrolle beauftragt", "beauftragt"], ["vorort", "Kräfte vor Ort", "vor Ort"], ["ergebnis", "Ergebnis gemeldet", "Ergebnis gemeldet"], ["karte", "Lagekarte und Status berichtigt", "Karte berichtigt"]],
    felder: [{ id: "partner", label: "Wer kontrolliert", typ: "text", std: "" }], kosten: () => [] },

  { id: "sperrung", name: "Straße sperren und Umleitung", symbol: "⛔", einheit: "ORDNUNG",
    erkennung: /sperr|umleit|beschilder|verkehrslenk|vollsperr/,
    schritte: [["abgestimmt", "Mit Polizei und Straßenbaulastträger abgestimmt", "abgestimmt"], ["steht", "Sperrung steht, Beschilderung gesetzt", "gesperrt"], ["umleitung", "Umleitung eingerichtet und geprüft (Brücken, Engstellen)", "Umleitung steht"], ["info", "Bevölkerung und Rettungsdienst informiert", "informiert"], ["auf", "Sperrung aufgehoben", "aufgehoben"]],
    felder: [
      { id: "art", label: "Fremdpersonal für Beschilderung", typ: "wahl", std: "helfer", optionen: s => s.personal.map(x => ({ id: x.id, name: `${x.name} (${x.satz} €/h)` })) },
      { id: "anzahl", label: "Personen", typ: "zahl", std: 0 }, { id: "stunden", label: "Stunden", typ: "zahl", std: 0 },
      { id: "zuschlag", label: "Arbeitszeit", typ: "wahl", std: "kein", optionen: ZUSCHLAG }],
    kosten: (m, s) => zahl(m.anzahl) ? stundenLeistung(m, s, s.personal, "art", "Unternehmen") : [] },

  { id: "raeumung", name: "Räumung oder Evakuierung", symbol: "🚸", einheit: "ORDNUNG",
    erkennung: /evaku|raeumung|raeumen von|verlassen der|in sicherheit bringen/,
    schritte: [["entscheidung", "Entscheidung der Einsatzleitung oder Leitung liegt vor", "entschieden"], ["gebiet", "Gebiet, Sammelstellen und Wege festgelegt", "Gebiet festgelegt"], ["gewarnt", "Bevölkerung gewarnt", "gewarnt"], ["bereit", "Transport und Unterkunft bereit", "bereit"], ["laeuft", "Räumung läuft, Hilflose zuerst", "läuft"], ["fertig", "Gebiet geräumt und gesichert", "geräumt"], ["rueckkehr", "Rückkehr freigegeben", "Rückkehr frei"]],
    felder: [{ id: "personen", label: "Betroffene Personen (Schätzung)", typ: "zahl", std: 0 }], kosten: () => [] },

  { id: "entscheidung", name: "Entscheidung der Leitung herbeiführen", symbol: "⚖", einheit: "LTG",
    erkennung: /entscheid|freigabe einholen|katastrophenfall|vorlage fuer|beschluss/,
    schritte: [["vorlage", "Entscheidungsvorlage mit Optionen erstellt", "Vorlage fertig"], ["vortrag", "Der Leitung vorgetragen", "vorgetragen"], ["entschieden", "Entschieden und im Logbuch vermerkt", "entschieden"], ["bekannt", "Den betroffenen Einheiten bekanntgegeben", "bekanntgegeben"]],
    felder: [], kosten: () => [] },
];

export const vorlage = id => VORLAGEN.find(v => v.id === id) || VORLAGEN[0];

// Vorlage aus dem Titel erkennen (Reihenfolge der Liste = Vorrang bei mehreren Treffern, speziell vor allgemein)
const RANG = ["verpflegung", "notstrom", "unterkunft", "raeumung", "raeumen", "sperrung", "transport", "geraet", "personal", "material", "warnung", "entscheidung", "kontrolle", "einrichtung"];
// Abläufe ohne Fahrt zum Ort der Aufgabe (Schreibtisch, Telefon). Für sie prüft das Programm keinen Anfahrtsweg,
// solange kein Lieferant oder Abfahrtsort eingetragen ist.
export const OHNE_ANFAHRT = new Set(["warnung", "einrichtung", "entscheidung"]);
export function brauchtAnfahrt(a) {
  if (a.vonOrt?.lat != null) return true;
  if (OHNE_ANFAHRT.has(a.vorlage)) return false;
  return !((a.vorlage || "allgemein") === "allgemein" && a.ort?.ausText);
}

// Der Titel sagt, was zu tun ist; er entscheidet über den Ablauf. Die Beschreibung zählt nur, wenn der Titel nichts ergibt
// (Begründungen nennen oft Notstrom, Transport oder Verpflegung, ohne dass die Aufgabe davon handelt).
// Bei mehreren Treffern gilt das Stichwort, das im Titel zuerst steht. Wer nur klären, ermitteln oder jemanden verständigen soll,
// bekommt keinen Ablauf mit Bestellung und Kostenschätzung.
const MIT_BESTELLUNG = new Set(["verpflegung", "geraet", "raeumen", "personal", "unterkunft", "transport", "material", "notstrom", "sperrung"]);
const NUR_KLAEREN = /\b(klaeren|ermitteln|auflisten|pruefen|abstimmen|benennen|feststellen|abgrenzen|erfragen|sichern|melden|umplanen)\b/;
const VERANLASSEN = /\b(bestellen|bestellt|beauftragen|anfordern|beschaffen|einrichten|oeffnen|aufbauen|liefern|lieferung|bereitstellen|besorgen|organisieren|sicherstellen|freiraeumen|beseitigen|vorbereiten|ausschildern|in betrieb nehmen)\b/;
const KONTAKT = /\b(anrufen|verstaendigen|unterrichten|einbinden|vorwarnen|voranfragen|informieren|hinweisen|kontaktieren|benachrichtigen|abfragen|erreichen)\b/;
const OEFFENTLICH = /bevoelkerung|presse|oeffentlich|buerger|medien|durchsage|warnung|verhaltenshinweis/;
function erkenneIn(t) {
  const treffer = RANG.map((id, rang) => { const v = vorlage(id), m = v.erkennung?.exec(t); return m ? { v, pos: m.index, rang } : null; }).filter(Boolean).sort((a, b) => a.pos - b.pos || a.rang - b.rang);
  const veranlassen = VERANLASSEN.test(t);
  if (veranlassen) { const x = treffer.find(x => MIT_BESTELLUNG.has(x.v.id)); if (x) return x.v; }   // „Caterer anrufen und 80 Essen bestellen“ ist eine Bestellung
  if (KONTAKT.test(t) && !OEFFENTLICH.test(t) && !veranlassen) return vorlage("einrichtung");
  const nurKlaeren = NUR_KLAEREN.test(t) && !veranlassen;
  return treffer.find(x => !(nurKlaeren && MIT_BESTELLUNG.has(x.v.id)))?.v || null;
}
export function vorlageErkennen(text, beschreibung = "") {
  for (const t of [norm(text), norm(beschreibung)]) { const v = t && erkenneIn(t); if (v) return v; }
  return VORLAGEN[0];
}

export function schritteNeu(v) { return v.schritte.map(([id, titel, kurz]) => ({ id, titel, kurz, erledigt: null, von: "", notiz: "" })); }
export function mengenStandard(v) { return Object.fromEntries(v.felder.map(f => [f.id, Array.isArray(f.std) ? [...f.std] : f.std])); }
// Mengen aus dem Aufgabentext lesen ("Verpflegung für 80 Einsatzkräfte", "für drei Tage"), soweit der Ablauf das Feld kennt
export function mengenAusText(v, text) {
  const m = {}, t = String(text || ""), hat = id => v.felder.some(f => f.id === id);
  const pers = t.match(/(\d{1,3}(?:\.\d{3})+|\d{1,5})\s*(?:Einsatzkräfte|Kräfte|Personen|Bewohner\w*|Menschen|Helfer\w*|Reisende|Patienten|Kinder|Betroffene|Gäste|Portionen|Plätze)/i);
  if (pers && hat("personen")) m.personen = +pers[1].replace(/\./g, "");
  const zahlwort = { zwei: 2, drei: 3, vier: 4, fünf: 5 };
  const tage = t.match(/(\d{1,2}|zwei|drei|vier|fünf)\s*Tage/i);
  if (tage && hat("tage")) m.tage = +tage[1] || zahlwort[tage[1].toLowerCase()] || 1;
  return m;
}

// Kosten einer Aufgabe: Positionen, netto, Umsatzsteuer, brutto. Reine Planung, kein Angebot.
export function kostenRechnen(a) {
  const s = saetze(), v = vorlage(a.vorlage);
  let positionen = [];
  try { positionen = v.kosten(a.mengen || {}, s) || []; } catch { positionen = []; }
  const netto = Math.round(positionen.reduce((x, p) => x + p.summe, 0) * 100) / 100;
  return { positionen, netto, ust: s.ust, brutto: Math.round(netto * (1 + s.ust / 100) * 100) / 100, merke: v.merke ? v.merke(a.mengen || {}) : "", stand: new Date().toISOString() };
}

export const eur = n => (Math.round((+n || 0) * 100) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
