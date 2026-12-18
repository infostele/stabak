// Regelbasierte Antworten für das Chatfenster (ohne KI, ohne Internet).
// Erkennt: Branche oder Einrichtungsart, Ort und Umkreis ("10 km"), Fragen nach einer Eigenschaft einer
// bestimmten Einrichtung (Plätze, Belegung, Schüler, Betten, Telefon, Leitung, Bürgermeister).
// Fehlt eine Angabe in der Datenbasis, sagt die Antwort das und nennt den Beschaffungsweg. Nichts wird geschätzt.
import { DB, orteErkennen, gemeinde, KATEGORIEN, behinderungEinrichtungen } from "./datenbasis.js";
import { norm, distKm } from "./util.js";

const has = (r, re) => re.test(`${r.ressourcenart || ""} ${r.branche || ""} ${r.unterkategorie || ""} ${r.name || ""}`);
const btr = re => () => (DB.kat.BTR || []).filter(r => r.pruefstatus !== "aufgehoben" && has(r, re));
const kat = (...ks) => () => ks.flatMap(k => DB.kat[k] || []);

// Reihenfolge zählt: spezifische Begriffe zuerst
export const ARTEN = [
  { re: /erdbau|tiefbau|abbruch|bagger|radlader/, name: "Erdbau, Tiefbau, Abbruch", rows: btr(/Erdbau|Tiefbau|Abbruch|Landschaftsbau|Kleinbagger/i) },
  { re: /bau ?(unternehm|firm|betrieb|gesch)|bauunternehm|baufirm|contractor/, name: "Bauunternehmen", rows: btr(/Bauunternehmen|Erdbau|contractor|building_or_construction_service/i) },
  { re: /dachdeck|zimmer(ei|er)|notsicherung/, name: "Dachdecker und Zimmereien", rows: btr(/Dachdecker|Zimmerei|roofing|carpenter/i) },
  { re: /elektr|notstrom|aggregat/, name: "Elektro und Notstrom", rows: btr(/Elektro|Notstrom|electrician|Aggregate/i) },
  { re: /sanitaer|heizung|pumpe|brunnen/, name: "Sanitär, Heizung, Pumpen", rows: btr(/Sanitär|Pumpen|plumbing|hvac/i) },
  { re: /spedition|transport|lkw|kipper/, name: "Transport und Spedition", rows: btr(/Transport|Spedition|freight/i) },
  { re: /forst|harvester|holz ?(fae|ruecke)|motorsaeg/, name: "Forstunternehmen", rows: btr(/Forst|forestry/i) },
  { re: /landwirt|bauernhof|traktor|agrar|hoefe|tierhalt|milchvieh/, name: "Landwirtschaft", rows: () => [...(DB.kat.LWB || []), ...btr(/Landwirtschaft|farm/i)()] },
  { re: /\bbus|taxi|personenbefoerd/, name: "Personenbeförderung", rows: btr(/Personenbeförderung|taxi|bus/i) },
  { re: /verleih|zelt|mietgeraet/, name: "Maschinen- und Geräteverleih", rows: btr(/Verleih|Zelte|rental/i) },
  { re: /entsorg|container|recycl/, name: "Entsorgung", rows: btr(/Entsorgung|Container|garbage|recycl/i) },
  { re: /lebensmittel|getraenk|grosshandel/, name: "Großhandel Lebensmittel und Getränke", rows: btr(/Großhandel Lebensmittel|wholesaler|Getränke/i) },
  { re: /bestatt/, name: "Bestatter", rows: btr(/Bestatter|funeral/i) },
  { re: /kfz|werkstatt|reifen/, name: "Kfz-Werkstätten", rows: btr(/Kfz|automotive|tire|Werkstatt/i) },
  { re: /baustoff|baumarkt|sandsack|holzhandel/, name: "Baustoffe und Baumärkte", rows: btr(/Baustoffe|Baumarkt|building_supply|hardware/i) },
  { re: /ingenieur|statik|vermess/, name: "Ingenieurbüros, Statik", rows: btr(/Ingenieur|Statik|civil_engineer/i) },
  { re: /metallbau|schweiss/, name: "Metallbau", rows: btr(/Metallbau|metal|welder/i) },
  { re: /behinder|eingliederung|werkstaett|lebenshilfe|foerderschul/, name: "Einrichtungen für Menschen mit Behinderungen", rows: () => behinderungEinrichtungen() },
  { re: /senior|altenheim|altenzentrum|pflegeheim|pflege|seniorenheim/, name: "Pflege und Betreuung", rows: kat("PFL") },
  { re: /\bkita|kindergart|kindertages/, name: "Kitas", rows: kat("KIT") },
  { re: /schule|gymnas|realschul|grundschul/, name: "Schulen", rows: kat("SCH") },
  { re: /krankenhaus|klinik|notaufnahme/, name: "Krankenhäuser", rows: kat("KRH") },
  { re: /apothek/, name: "Apotheken", rows: () => (DB.kat.GES || []).filter(r => /apothek/i.test(r.name + r.unterkategorie)) },
  { re: /dialyse/, name: "Dialyse", rows: () => (DB.kat.GES || []).filter(r => /dialyse/i.test(`${r.name} ${r.unterkategorie} ${r.fachrichtung || ""}`)) },
  { re: /arzt|aerzt|praxis/, name: "Ärzte und Praxen", rows: () => (DB.kat.GES || []).filter(r => !/apothek/i.test(r.name + r.unterkategorie)) },
  { re: /feuerwehr|geraetehaus/, name: "Feuerwehr", rows: kat("FW") },
  { re: /\bthw|hilfsorganisation|drk|malteser|johanniter/, name: "Hilfsorganisationen und THW", rows: kat("HIO") },
  { re: /polizei/, name: "Polizei", rows: kat("POL") },
  { re: /tankstell/, name: "Tankstellen", rows: kat("TNK") },
  { re: /ladesaeul|ladestation|e-auto/, name: "Ladestationen", rows: kat("LAD") },
  { re: /notunterkunft|unterkunft|unterkuenft|halle|hotel|herberge|uebernacht/, name: "Unterkünfte", rows: kat("UNT") },
  { re: /verpflegung|gaststaett|restaurant|kueche/, name: "Verpflegung", rows: kat("VPF") },
  { re: /anlaufstelle|leuchtturm|infostelle/, name: "Anlaufstellen", rows: kat("ANL") },
  { re: /versorger|stadtwerk|wasserwerk|klaeranlage|umspann/, name: "Versorger und Anlagen", rows: kat("VER") },
  { re: /rettungspunkt/, name: "Rettungspunkte Forst", rows: kat("FOR") },
];

// Eigenschaften, nach denen gefragt werden kann
const EIGENSCHAFTEN = [
  { id: "plaetze", re: /beleg|plaetze|platzzahl|kapazit|wie viele (bewohner|kinder|personen)|bewohner/, felder: ["plaetze", "personenkapazitaet", "betten"], name: "Plätze / Belegung" },
  { id: "schueler", re: /schueler/, felder: ["schuelerzahl"], name: "Schülerzahl" },
  { id: "betten", re: /betten|intensiv/, felder: ["betten", "intensivplaetze", "personenkapazitaet"], name: "Betten" },
  { id: "telefon", re: /telefon|nummer|erreichbar|anrufen|email|e-mail|mail/, felder: ["telefon", "telefon_24h", "funktions_email"], name: "Erreichbarkeit" },
  { id: "leitung", re: /leiter|leitung|ansprechpart|verantwortlich|chef|direktor/, felder: ["leitung", "ansprechpartner", "einrichtungsleitung", "schulleitung"], name: "Leitung" },
  { id: "anschrift", re: /anschrift|adresse|wo (ist|liegt|befindet)/, felder: ["strasse"], name: "Anschrift" },
];

const BESCHAFFUNG = {
  plaetze: {
    PFL: "Einrichtung direkt anrufen; Heimaufsicht (Beratungs- und Prüfbehörde nach dem Landesgesetz über Wohnformen und Teilhabe, Landesamt für Soziales, Jugend und Versorgung); im Ereignis tagesaktuelle Belegung durch Einheit Gesundheit, Soziales, Betreuung abfragen lassen.",
    KIT: "Kita oder Träger direkt; Jugendamt der Kreisverwaltung (Kita-Bedarfsplanung).",
    UNT: "Betreiber direkt; für Hallen Schulträger oder Gemeinde; Belegung im Ereignis im Bereich Stab › Unterkünfte führen.",
    EGH: "Einrichtung oder Träger direkt; Sozialamt der Kreisverwaltung (Eingliederungshilfe).",
    "*": "Einrichtung direkt anrufen und das Ergebnis in die Datenbasis übernehmen.",
  },
  schueler: "Schulleitung direkt; Schulträger (Kreis oder Verbandsgemeinde); Schulaufsicht der ADD; Schulstatistik des Statistischen Landesamts.",
  leitung: "Namen von Leitungen werden in der Datenbasis bewusst nicht gepflegt (personenbezogen, wechseln häufig). Einrichtung oder Träger direkt fragen.",
  telefon: "Internetseite der Einrichtung oder des Trägers; Verbandsgemeindeverwaltung.",
};

const STOPP = new Set("nenne mir die der das den dem des von vom zur zum im in an am auf aus und oder mit fuer ist sind wie viel viele welche welcher welches gibt es bitte zeige liste alle einem einer eines umkreis km kilometer um herum nahe bei ortsgemeinde gemeinde stadt verbandsgemeinde vg anzahl zahl hat haben was wer wo".split(" "));
const kurz = s => norm(s).replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(w => w.length > 2 && !STOPP.has(w));

function ortUndUmkreis(text) {
  const t = norm(text);
  const km = t.match(/(\d+(?:[.,]\d+)?)\s*(km|kilometer)/);
  const orte = orteErkennen(text);
  let mitte = null, ort = null;
  if (orte.length) { ort = orte[0]; const g = gemeinde(ort.ags); mitte = ort.lat ? [ort.lat, ort.lon] : g ? [g.lat, g.lon] : null; }
  let radius = km ? parseFloat(km[1].replace(",", ".")) : (/umkreis|umgebung|naehe|herum/.test(t) ? 10 : null);
  if (radius) radius = Math.min(radius, 60);
  return { ort, orte, mitte, radius };
}

function wert(r, felder) { for (const f of felder) if (r[f] != null && String(r[f]).trim() !== "") return { f, v: String(r[f]).trim() }; return null; }

// Beste Einrichtung zu einem Namen finden
function einrichtungFinden(text, ausschliessen, kats) {
  const worte = kurz(text).filter(w => !ausschliessen.some(re => re.test(w)));
  if (!worte.length) return [];
  const pool = kats ? kats.flatMap(k => DB.kat[k] || []) : Object.values(DB.kat).flat().filter(r => !["AMT", "NOT", "FOR"].includes(r._kat));
  const out = [];
  for (const r of pool) {
    const n = norm(`${r.name} ${r.ort || ""} ${r.ortsgemeinde || ""}`);
    let s = 0, m = 0; for (const w of worte) if (n.includes(w)) { m++; s += norm(r.name).includes(w) ? 2 : 1; }
    if (s >= 2 && m >= Math.ceil(worte.length * 0.6)) out.push({ s, r });
  }
  return out.sort((a, b) => b.s - a.s).map(x => x.r);
}

function amtstraegerFuer(ags) {
  const a = (DB.kat.AMT || []).filter(r => r.ags === ags);
  const ob = a.find(r => /orts|stadtbürger/i.test(r.funktion || "") && !/beigeordn/i.test(r.funktion || "")) || a.find(r => /bürgermeister/i.test(r.funktion || "") && !/beigeordn/i.test(r.funktion || ""));
  return ob;
}

// Hauptfunktion: liefert { titel, text, zeilen:[{r, dist, zusatz}], hinweis, luecken:[], quelle }
export function antworten(frage) {
  if (!DB.geladen) return { titel: "Datenbasis fehlt", text: "Die interne Datenbasis ist an diesem Arbeitsplatz nicht geladen (Bereich Datenbasis).", zeilen: [] };
  const t = norm(frage);

  // Notrufnummern
  if (/notruf|notrufnummer|wichtige nummern/.test(t)) {
    return { titel: "Notrufnummern", zeilen: (DB.kat.NOT || []).map(r => ({ r, zusatz: `${r.nummer || r.telefon} · ${r.zweck || ""}` })), hinweis: "Bei akuter Gefahr: 112 (Feuerwehr, Rettungsdienst) oder 110 (Polizei)." };
  }

  // Bürgermeister einer Gemeinde
  if (/buergermeister/.test(t)) {
    const orte = orteErkennen(frage);
    if (orte.length) {
      const zeilen = orte.map(o => { const ob = amtstraegerFuer(o.ags); return ob ? { r: ob, zusatz: `${ob.funktion}: ${ob.name_amtstraeger || ob.name}${ob.telefon ? ", Tel. " + ob.telefon : ""}` } : null; }).filter(Boolean);
      const vg = orte.map(o => (DB.kat.AMT || []).find(r => /^bürgermeister/i.test(r.funktion || "") && r.verbandsgemeinde && r.verbandsgemeinde === gemeinde(o.ags)?.verbandsgemeinde && !r.ags)).filter(Boolean);
      return { titel: `Bürgermeister: ${orte.map(o => o.name).join(", ")}`, zeilen: [...zeilen, ...vg.map(r => ({ r, zusatz: `${r.funktion} der VG: ${r.name_amtstraeger || r.name}` }))], luecken: zeilen.length ? [] : [`Ortsbürgermeister für ${orte.map(o => o.name).join(", ")} nicht in der Datenbasis. Beschaffung: Verbandsgemeindeverwaltung.`] };
    }
  }

  const art = ARTEN.find(a => a.re.test(t));
  const eig = EIGENSCHAFTEN.find(e => e.re.test(t));
  const { ort, mitte, radius } = ortUndUmkreis(frage);

  // Frage nach einer Eigenschaft einer bestimmten Einrichtung ("Belegzahlen von Seniorenheim xyz")
  if (eig && !(art && radius)) {
    const ausschl = [eig.re, /^(anzahl|belegzahl|belegung)/];
    const kats = art ? [...new Set(art.rows().map(r => r._kat))] : null;
    let kand = einrichtungFinden(frage, ausschl, kats);
    if (ort && kand.length > 1) { const imOrt = kand.filter(r => r.ags === ort.ags); if (imOrt.length) kand = imOrt; }
    if (kand.length) {
      const zeilen = [], luecken = [];
      for (const r of kand.slice(0, 5)) {
        const w = wert(r, eig.felder);
        if (w) zeilen.push({ r, zusatz: `${eig.name}: ${w.v}${w.f === "personenkapazitaet" && r.kapazitaet_rechenweg ? " (rechnerisch: " + r.kapazitaet_rechenweg + ")" : ""}${r[w.f + "_stand"] ? " (Stand " + r[w.f + "_stand"] + ")" : ""}` });
        else {
          const weg = eig.id === "plaetze" ? (BESCHAFFUNG.plaetze[r._kat] || BESCHAFFUNG.plaetze["*"]) : BESCHAFFUNG[eig.id] || BESCHAFFUNG.plaetze["*"];
          zeilen.push({ r, zusatz: `${eig.name}: Lücke${r.telefon ? " · Tel. " + r.telefon : ""}` });
          luecken.push(`${r.name}: ${eig.name} nicht in der Datenbasis. Beschaffung: ${weg}`);
        }
      }
      return { titel: `${eig.name}: ${kand[0].name}${kand.length > 1 ? " und ähnliche" : ""}`, zeilen, luecken: [...new Set(luecken)], hinweis: eig.id === "plaetze" ? "Tagesaktuelle Belegungen stehen nur im Bereich Stab › Unterkünfte, wenn sie in dieser Lage erfasst wurden." : null };
    }
  }

  // Liste nach Art, Ort, Umkreis ("Bauunternehmen aus Daaden und 10 km Umkreis")
  if (art) {
    let rows = art.rows();
    let titel = art.name;
    if (mitte && radius) {
      rows = rows.filter(r => r._lat != null).map(r => ({ r, dist: distKm(mitte[0], mitte[1], r._lat, r._lon) })).filter(x => x.dist <= radius || x.r.ags === ort.ags).sort((a, b) => (a.r.ags === ort.ags ? 0 : 1) - (b.r.ags === ort.ags ? 0 : 1) || a.dist - b.dist);
      const ohneKoord = art.rows().filter(r => r._lat == null && r.ags === ort.ags).map(r => ({ r, dist: null }));
      rows = [...rows, ...ohneKoord];
      const inOrt = rows.filter(x => x.r.ags === ort.ags).length;
      titel += ` in ${ort.name} (${inOrt}) und im Umkreis von ${radius} km (${rows.length - inOrt})`;
    } else if (ort) {
      rows = rows.filter(r => r.ags === ort.ags).map(r => ({ r, dist: null }));
      titel += ` in ${ort.name}`;
    } else rows = rows.map(r => ({ r, dist: null }));
    // Dubletten (gleicher Name) zusammenfassen
    const seen = new Set(); rows = rows.filter(x => { const k = norm(x.r.name) + (x.r.ags || ""); if (seen.has(k)) return false; seen.add(k); return true; });
    const zeilen = rows.map(x => ({ r: x.r, dist: x.dist, zusatz: [x.r.ressourcenart || x.r.unterkategorie, x.r.personenkapazitaet && `${x.r.personenkapazitaet} Pers.`, x.r.plaetze && `${x.r.plaetze} Plätze`, x.r.schuelerzahl && `${x.r.schuelerzahl} Schüler`].filter(Boolean).join(" · ") }));
    const ungeprueft = rows.filter(x => /ungeprüft|unsicher/i.test(x.r.pruefstatus || "")).length;
    return { titel: `${titel}: ${rows.length} Treffer`, zeilen, hinweis: [art.name.match(/Bau|Erd|Dach|Elektro|Sanit|Transport|Forst|Landw|Verleih|Entsorg|Kfz/) ? "Betriebsdatenbank: Gerätebestand und Verfügbarkeit sind meist nicht erfasst und müssen telefonisch erfragt werden." : null, ungeprueft ? `${ungeprueft} Einträge mit Prüfstatus ungeprüft oder unsicher.` : null, mitte && radius ? "Entfernung Luftlinie vom Ortsmittelpunkt." : null].filter(Boolean).join(" ") };
  }

  // Ortsprofil ("Was gibt es in Kirchen?")
  if (ort && kurz(frage).length <= 3) {
    const g = gemeinde(ort.ags);
    const ob = amtstraegerFuer(ort.ags);
    const zahl = k => (DB.kat[k] || []).filter(r => r.ags === ort.ags).length;
    return { titel: `${g.name} (VG ${g.verbandsgemeinde})`, text: `Einwohner: ${g.einw || "Lücke"}${g.einwohner_stand ? " (Stand " + g.einwohner_stand + ")" : ""}. ${ob ? `${ob.funktion}: ${ob.name_amtstraeger}.` : "Ortsbürgermeister: Lücke."} Pflege ${zahl("PFL")}, Kitas ${zahl("KIT")}, Schulen ${zahl("SCH")}, Feuerwehr ${zahl("FW")}, Unterkünfte ${zahl("UNT")}, Betriebe ${zahl("BTR")}. Ausführlich: Bereich Datenbasis › Ortsprofil.`, zeilen: Object.keys(KATEGORIEN).filter(k => !["AMT", "NOT", "FOR", "BTR"].includes(k)).flatMap(k => (DB.kat[k] || []).filter(r => r.ags === ort.ags)).slice(0, 60).map(r => ({ r, zusatz: KATEGORIEN[r._kat]?.label })) };
  }

  // Freitextsuche
  const kand = einrichtungFinden(frage, [], null).slice(0, 25);
  if (kand.length) return { titel: `Treffer in der Datenbasis (${kand.length})`, zeilen: kand.map(r => ({ r, zusatz: KATEGORIEN[r._kat]?.label })) };
  return { titel: "Keine Antwort aus der Datenbasis", text: "Dazu habe ich in der Datenbasis nichts gefunden. Formulieren Sie die Frage mit Einrichtungsart und Ort (z. B. „Kitas in Wissen“, „Bauunternehmen in Daaden und 10 km Umkreis“, „Plätze Altenzentrum Hamm“) oder nutzen Sie die KI, wenn eingerichtet.", zeilen: [] };
}
