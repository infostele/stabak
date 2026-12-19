// Empfehlungen zu einer Aufgabe: konkrete Ansprechstellen und Hinweise aus der Datenbasis, passend zum Ablauf
// (Lieferanten in der Nähe, Betriebe mit Gerät, Unterkünfte, schutzbedürftige Einrichtungen, Brücken).
// Nur vorhandene Daten; fehlt etwas, steht es als Lücke da. Vorschläge an den Stab, keine Anweisung.
import { DB, imUmkreis, suche, gemeindeVonPunkt, KATEGORIEN } from "./datenbasis.js";
import { distKm, norm } from "./util.js";
import { vorlage } from "./vorlagen.js";
import { naechsterSchritt } from "./aufgabe.js";
import { fuerAufgabe, aktuell } from "./auswirkungen.js";

const nahe = (ort, km, kats, filter = () => true, n = 5) => imUmkreis(ort.lat, ort.lon, km, kats).filter(filter).slice(0, n);
const zeile = (r, zusatz = "") => ({ r, name: r.name, zusatz: zusatz || r.unterkategorie || r.ressourcenart || KATEGORIEN[r._kat]?.label || "", telefon: r.telefon_24h || r.telefon || "", email: r.funktions_email || "", ort: r.ortsgemeinde || r.ort || "", dist: r._dist, status: r.pruefstatus || "" });
const betrieb = (ort, re, km = 20, n = 5) => nahe(ort, km, ["BTR"], r => re.test(r.ressourcenart || "") || re.test(r.branche || ""), n).map(r => zeile(r, r.ressourcenart));

const GERAET = {
  minibagger: /Garten- und Landschaftsbau|Erdbau|Bauunternehmen|Verleih/i, kompaktbagger: /Erdbau|Bauunternehmen|Garten- und Landschaftsbau|Verleih/i, midibagger: /Erdbau|Bauunternehmen/i, grossbagger: /Erdbau|Bauunternehmen/i,
  radlader: /Erdbau|Bauunternehmen|Baustoffe/i, kipper: /Erdbau|Transport|Bauunternehmen/i, transporter: /Transport|Spedition/i, traktor: /Landwirtschaft/i, schneepflug: /Landwirtschaft|Erdbau|Garten/i, notstrom: /Elektro|Veranstaltungstechnik|Verleih/i,
};

// Ergebnis: [{ titel, text, zeilen: [{name, zusatz, telefon, ort, dist, status, r}], luecke }]
export function empfehlungen(a) {
  const out = [], v = vorlage(a.vorlage), t = norm(`${a.titel} ${a.beschreibung || ""}`);
  const ort = a.ort?.lat != null ? { lat: +a.ort.lat, lon: +a.ort.lon, name: a.ort.name } : null;
  const next = naechsterSchritt(a);
  if (next) out.push({ titel: "Nächster Schritt", text: `${next.titel}. ${{ sofort: "Zeitfenster: sofort, also binnen 30 Minuten.", "2h": "Zeitfenster: binnen 2 Stunden.", "24h": "Zeitfenster: binnen 24 Stunden." }[a.prio] || ""}` });
  const hin = fuerAufgabe(a.id);
  if (hin.some(h => h.stufe >= 3)) out.push({ titel: "Vorrang", text: "Zu dieser Aufgabe liegt ein roter Hinweis vor (siehe oben). Erst diesen klären, dann den Ablauf fortsetzen." });
  if (!DB.geladen) { out.push({ titel: "Datenbasis fehlt", text: "Ohne geladene Datenbasis kann ich keine Ansprechstellen nennen (Menü Vorbereitung › Datenbasis)." }); return out; }
  if (!ort && !["warnung", "entscheidung", "allgemein"].includes(v.id)) out.push({ titel: "Ort fehlt", text: "Tragen Sie unter „Ort, Lieferweg, Abhängigkeiten“ den Ort ein. Dann nenne ich Stellen in der Nähe und prüfe, ob der Weg frei ist.", luecke: true });
  const weg = aktuell().wege?.get(a.id);
  if (weg?.art === "frei" && weg.von) out.push({ titel: "Lieferweg", text: `Von ${weg.von.name} nach ${ort?.name}: rund ${weg.nachherMin} Minuten, ${String(weg.km).replace(".", ",")} km, nach heutigem Stand der Lagekarte frei (Regelgeschwindigkeiten, Näherung).` });

  if (ort) {
    const g = gemeindeVonPunkt(ort.lat, ort.lon);
    if (v.id === "verpflegung") {
      const kueche = nahe(ort, 25, ["VPF"], r => /Catering|Großküche/i.test(r.unterkategorie || ""), 5), hand = nahe(ort, 12, ["VPF"], r => /Metzgerei|Bäckerei/i.test(r.unterkategorie || ""), 5);
      out.push({ titel: "Mögliche Lieferanten in der Nähe", text: kueche.length ? "Großküchen und Caterer zuerst, für kalte Verpflegung Metzgereien und Bäckereien. Leistungsfähigkeit telefonisch klären." : "Keine Großküche im Umkreis von 25 km in der Datenbasis. Metzgereien und Bäckereien für Kaltverpflegung anfragen.", zeilen: [...kueche, ...hand].map(r => zeile(r)) });
      const gross = betrieb(ort, /Großhandel Lebensmittel/i, 30, 3); if (gross.length) out.push({ titel: "Großhandel für Getränke und Lebensmittel", zeilen: gross });
    }
    if (["geraet", "raeumen"].includes(v.id)) {
      const forst = /baum|baeume|windwurf|forst|holz/.test(t);
      const re = forst ? /Forstunternehmen|Garten- und Landschaftsbau/i : GERAET[a.mengen?.maschine] || /Erdbau|Bauunternehmen/i;
      const z = betrieb(ort, re, 20, 6);
      out.push({ titel: forst ? "Betriebe mit Motorsägen, Rückezug oder Häcksler" : "Betriebe mit passendem Gerät in der Nähe", text: "Reihenfolge der Beschaffung: eigene Mittel von Kreis und Kommunen (Bauhof), Feuerwehr und THW über die Einsatzleitung, Nachbarkreise, dann Unternehmen. Angaben aus der Betriebsdatenbank, Gerätebestand telefonisch bestätigen.", zeilen: z, luecke: !z.length });
    }
    if (v.id === "transport") out.push({ titel: "Unternehmen für Personen- und Gütertransport", zeilen: [...betrieb(ort, /Personenbeförderung/i, 25, 4), ...betrieb(ort, /Transport, Spedition/i, 25, 3)] });
    if (v.id === "material") {
      const kraft = /kraftstoff|diesel|benzin|heizoel/.test(t);
      out.push(kraft ? { titel: "Tankstellen und Brennstoffhandel", zeilen: [...nahe(ort, 12, ["TNK"]).map(r => zeile(r)), ...betrieb(ort, /Energie, Brennstoffe/i, 25, 3)] } : { titel: "Baustoffe, Baumärkte, Holzhandel", text: "Für Sandsäcke, Folie, Werkzeug.", zeilen: betrieb(ort, /Baustoffe|Baumarkt/i, 25, 6) });
    }
    if (v.id === "notstrom") out.push({ titel: "Elektrobetriebe und Aggregate", text: "Anschluss an eine Gebäudeinstallation nur durch eine Elektrofachkraft.", zeilen: betrieb(ort, /Elektro \(Notstrom|Veranstaltungstechnik|Geräteverleih/i, 25, 6) }, { titel: "Tankstellen für den Nachschub", zeilen: nahe(ort, 10, ["TNK"], () => true, 4).map(r => zeile(r)) });
    if (v.id === "unterkunft" || v.id === "raeumung") {
      const hallen = nahe(ort, 10, ["UNT"], r => /Halle|Bürgerhaus|Gemeindehaus/i.test(r.unterkategorie || ""), 6);
      out.push({ titel: "Hallen und Gemeindehäuser in der Nähe", text: "Vor der Nutzung: Lage außerhalb des Gefahrenbereichs, Heizung, Sanitär, Schlüsselgewalt klären.", zeilen: hallen.map(r => zeile(r, `${r.unterkategorie}${r.personenkapazitaet ? ", " + r.personenkapazitaet + " Plätze" : ""}`)) });
    }
    if (["raeumung", "sperrung", "warnung", "kontrolle"].includes(v.id) || a.schutzziel <= 2) {
      const schutz = nahe(ort, 1, ["KRH", "PFL", "KIT", "SCH", "EGH"], r => !/Ambulant|Pflegedienst|Pflegestützpunkt/i.test(r.unterkategorie || ""), 8);
      if (schutz.length) out.push({ titel: "Schutzbedürftige Einrichtungen im Umkreis von 1 km", text: "Hilflose zuerst: diese Einrichtungen früh unterrichten und Bedarf abfragen.", zeilen: schutz.map(r => zeile(r, `${KATEGORIEN[r._kat]?.label}${r.plaetze ? ", " + r.plaetze + " Plätze" : ""}${r.schuelerzahl ? ", " + r.schuelerzahl + " Schüler" : ""}`)) });
    }
    if (["sperrung", "kontrolle", "raeumen", "transport", "geraet"].includes(v.id) && DB.bruecken) {
      const br = DB.bruecken.filter(b => (b.gewicht || b.hoehe) && distKm(ort.lat, ort.lon, b.lat, b.lon) <= 2).slice(0, 5);
      if (br.length) out.push({ titel: "Brücken mit Gewichts- oder Höhengrenze im Umkreis von 2 km", text: br.map(b => `${[b.traegt?.bez, b.traegt?.nam].filter(Boolean).join(" ") || "Straße"}${b.quert?.length ? " über " + b.quert[0] : ""}: ${[b.gewicht, b.hoehe && "Höhe " + b.hoehe].filter(Boolean).join(", ")}`).join("; ") + ". Angaben aus OpenStreetMap, ungeprüft; bei schweren Fahrzeugen den Baulastträger fragen." });
    }
    const anl = nahe(ort, 8, ["ANL"], () => true, 2);
    if (["warnung", "raeumung", "unterkunft"].includes(v.id) && anl.length) out.push({ titel: "Anlaufstellen für die Bevölkerung", zeilen: anl.map(r => zeile(r)) });
    if (g) out.push({ titel: "Gemeinde", text: `${g.name} (Verbandsgemeinde ${g.verbandsgemeinde}), ${Number(g.einwohner || 0).toLocaleString("de-DE")} Einwohner. Der Assistent nennt auf Nachfrage Ortsbürgermeister, Feuerwehr und Versorger.` });
  }
  if (v.id === "einrichtung") {
    const treffer = suche(a.mengen?.partner || a.titel, { kats: ["KRH", "PFL", "KIT", "SCH", "EGH", "VER", "UNT", "BEH", "HIO"], limit: 4 });
    if (treffer.length) out.push({ titel: "Passende Einträge der Datenbasis", text: "Bitte den richtigen Eintrag wählen; Telefonnummern vor dem Anruf mit dem Prüfstatus abgleichen.", zeilen: treffer.map(r => zeile(r, `${KATEGORIEN[r._kat]?.label}${r.plaetze ? ", " + r.plaetze + " Plätze" : ""}`)) });
  }
  if (v.id === "warnung") out.push({ titel: "Arbeitsweg", text: "Text im Menü Stab › Kommunikation entwerfen (Vorlagen für Presse, soziale Medien, Durchsage). Nur bestätigte Tatsachen; Freigabe durch Leitung und Pressestelle vor der Veröffentlichung. Das Lagewissen zeigt, was bestätigt ist." }, { titel: "Medien", zeilen: (DB.kat.MED || []).slice(0, 6).map(r => zeile(r)) });
  if (v.id === "entscheidung") out.push({ titel: "Entscheidungsvorlage", text: "Kurz und entscheidungsreif: Lage in einem Satz, zwei bis drei Möglichkeiten mit Folgen und Kosten, eigener Vorschlag, bis wann entschieden sein muss. Der Lagebericht (Menü Lage) liefert Abschnitt 9 „Entscheidungsbedarf“." });
  if ((a.kosten?.netto || 0) >= 5000) out.push({ titel: "Kosten", text: `Geschätzte Kosten ${Math.round(a.kosten.netto).toLocaleString("de-DE")} € netto. Bei diesem Umfang Angebote und die Begründung der Dringlichkeit festhalten (Menü Stab › Anforderungen und Kosten).` });
  if (v.merke) { const m = v.merke(a.mengen || {}); if (m) out.push({ titel: "Mengen", text: m }); }
  for (const e of out) if (e.zeilen && !e.zeilen.length) { e.luecke = true; e.text = (e.text ? e.text + " " : "") + "Dazu ist in der Datenbasis im Umkreis nichts verzeichnet. Lücke: bei Verbandsgemeinde oder Wirtschaftsförderung erfragen."; }
  return out;
}

export function empfehlungText(a) {
  return empfehlungen(a).map(e => `${e.titel}: ${e.text || ""}${e.zeilen?.length ? "\n" + e.zeilen.map(z => `  - ${z.name}${z.ort ? ", " + z.ort : ""}${z.dist != null ? " (" + z.dist.toFixed(1).replace(".", ",") + " km)" : ""}${z.telefon ? ", Tel. " + z.telefon : ""}${z.email ? ", E-Mail " + z.email : ""}${z.zusatz ? " · " + z.zusatz : ""}`).join("\n") : ""}`).join("\n");
}
