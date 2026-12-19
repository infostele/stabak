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
  { re: /garten- und landschaftsbau|landschaftsbau|galabau|haecksler|kleinbagger/, name: "Garten- und Landschaftsbau (Kleinbagger, Häcksler)", rows: btr(/^Garten- und Landschaftsbau/i) },
  { re: /erdbau|tiefbau|abbruch|bagger|radlader/, name: "Erdbau, Tiefbau, Abbruch", rows: btr(/Erdbau|Tiefbau|Abbruch|Landschaftsbau|Kleinbagger/i) },
  { re: /\bkran\b|autokran|mobilkran|hebetechnik|stapler/, name: "Kran, Hebetechnik, Stapler", rows: btr(/^Kran, Hebetechnik/i) },
  { re: /abschlepp|bergungsdienst|fahrzeugbergung/, name: "Abschleppdienst, Bergung", rows: btr(/^Abschleppdienst/i) },
  { re: /veranstaltungstechnik|lichtmast|beleuchtung|buehne|beschallung|lautsprecher/, name: "Veranstaltungstechnik (Licht, Ton, Bühne, Aggregate)", rows: btr(/^Veranstaltungstechnik/i) },
  { re: /sicherheitsdienst|wachdienst|bewachung|objektschutz|brandschutz/, name: "Sicherheitsdienst, Brandschutz, Arbeitsschutz", rows: btr(/^Sicherheitsdienst/i) },
  { re: /heizoel|brennstoff|kraftstoff|treibstoff|fluessiggas|diesel/, name: "Energie, Brennstoffe", rows: btr(/^Energie, Brennstoffe/i) },
  { re: /telekommunikation|netzwerktechnik|funktechnik/, name: "Telekommunikation", rows: btr(/^Telekommunikation/i) },
  { re: /lagerhalle|lagerflaeche|lagerraum/, name: "Lagerhallen, Lagerflächen", rows: btr(/^Lagerhalle/i) },
  { re: /reinigung|schaedlingsbekaempf|desinfektion/, name: "Reinigung, Schädlingsbekämpfung", rows: btr(/^Reinigung/i) },
  { re: /landmaschinen|nutzfahrzeug/, name: "Lkw- und Landmaschinen-Werkstatt, Nutzfahrzeughandel", rows: btr(/^Lkw- und Landmaschinen/i) },
  { re: /industriebetrieb|industrie|fabrik/, name: "Industriebetriebe", rows: btr(/^Industriebetrieb/i) },
  { re: /bau ?(unternehm|firm|betrieb|gesch)|bauunternehm|baufirm|contractor/, name: "Bauunternehmen", rows: btr(/Bauunternehmen|Erdbau|contractor|building_or_construction_service/i) },
  { re: /dachdeck|zimmer(ei|er)|notsicherung/, name: "Dachdecker und Zimmereien", rows: btr(/Dachdecker|Zimmerei|roofing|carpenter/i) },
  { re: /elektr|notstrom|aggregat|stromerzeuger/, name: "Elektro und Notstrom", rows: btr(/Elektro|Notstrom|electrician|Aggregate/i) },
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
  { re: /baustoff|baumarkt|sands(a|ae)ck|holzhandel|folie/, name: "Baustoffe und Baumärkte", rows: btr(/Baustoffe|Baumarkt|building_supply|hardware/i) },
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
  { re: /\bhallen?\b|mehrzweckhalle|turnhalle|sporthalle|buergerhaus|buergerhaeuser|dorfgemeinschaftshaus|stadthalle/, name: "Hallen und Bürgerhäuser", rows: () => (DB.kat.UNT || []).filter(r => /Halle|Bürgerhaus/i.test(r.unterkategorie || "")) },
  { re: /hotels?\b|pension|herberge|gaestehaus|gaestehaeuser/, name: "Hotels, Pensionen, Herbergen", rows: () => (DB.kat.UNT || []).filter(r => /Hotel|Pension|Gästehaus|Herberge/i.test(r.unterkategorie || "")) },
  { re: /notunterkunft|notunterkuenfte|unterkunft|unterkuenft|uebernacht/, name: "Unterkünfte", rows: kat("UNT") },
  { re: /catering|grosskueche|kantine/, name: "Catering und Großküchen", rows: () => (DB.kat.VPF || []).filter(r => /Catering|Großküche/i.test(r.unterkategorie || "")) },
  { re: /baecker/, name: "Bäckereien", rows: () => (DB.kat.VPF || []).filter(r => /Bäckerei/i.test(r.unterkategorie || "")) },
  { re: /metzger|fleischer/, name: "Metzgereien", rows: () => (DB.kat.VPF || []).filter(r => /Metzgerei/i.test(r.unterkategorie || "")) },
  { re: /verpflegung|gaststaett|restaurant|kueche/, name: "Verpflegung", rows: kat("VPF") },
  { re: /lebensmittelmarkt|supermarkt|supermaerkte|getraenkemarkt|drogerie|geldautomat|sparkasse|\bbank(en)?\b|\bpost\b/, name: "Alltagsversorgung", rows: kat("ALL") },
  { re: /freiflaeche|bereitstellungsraum|sportplatz|sportplaetze|parkplatz|parkplaetze|festplatz|landeplatz/, name: "Freiflächen", rows: kat("FRE") },
  { re: /behoerde|rathaus|rathaeuser|strassenmeisterei|gesundheitsamt|jugendamt/, name: "Behörden", rows: kat("BEH") },
  { re: /campingplatz|campingplaetze|tierheim|pferde|schwimmbad|schwimmbaeder|gefahrstoff|besondere risiken|risikobetrieb/, name: "Besondere Risiken", rows: kat("RIS") },
  { re: /medien|rundfunk|radio|zeitung|redaktion/, name: "Medien", rows: kat("MED") },
  { re: /bahnhof|bahnhoefe|bahnhalt|bahnstrecke|tunnel/, name: "Verkehr", rows: kat("VRK") },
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
export const stichworte = kurz;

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

// Alle Arten, die in einer Frage vorkommen. Überlappen sich zwei Fundstellen, zählt die längere ("Kleinbagger" vor "Bagger").
export function artenIn(text) {
  const t = norm(text), fund = [];
  for (const a of ARTEN) { const m = a.re.exec(t); if (m) fund.push({ a, von: m.index, bis: m.index + m[0].length, wort: m[0] }); }
  const behalten = [];
  for (const f of [...fund].sort((x, y) => (y.bis - y.von) - (x.bis - x.von))) if (!behalten.some(b => f.von < b.bis && b.von < f.bis)) behalten.push(f);
  behalten.sort((x, y) => x.von - y.von || ARTEN.indexOf(x.a) - ARTEN.indexOf(y.a));
  // Ist eine genannte Art ganz in einer anderen genannten enthalten ("Hallen" in "Unterkünfte"), bleibt nur die genauere
  if (behalten.length > 1 && DB.geladen) {
    const mengen = behalten.map(f => new Set(f.a.rows().map(r => r.kennung || r.name)));
    return behalten.filter((f, i) => !behalten.some((g, j) => j !== i && mengen[j].size && mengen[j].size < mengen[i].size && [...mengen[j]].every(k => mengen[i].has(k))));
  }
  return behalten;
}
// Verbandsgemeinde oder ganzer Kreis als Bezug: "in der VG Wissen", "Verbandsgemeinde Hamm", "im Kreis", "kreisweit"
export function gebietErkennen(text) {
  const t = " " + norm(text).replace(/[^a-z0-9]+/g, " ") + " ";
  for (const v of DB.vgs || []) {
    const k = norm(v.name).replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    if (new RegExp(` (verbandsgemeinde|vg) ${k} `).test(t) || (k.includes(" ") && t.includes(` ${k} `))) return { vg: v.name, ags: new Set(DB.gemeinden.filter(g => g.verbandsgemeinde === v.name).map(g => g.ags)) };
  }
  if (/ (im|in dem|im gesamten|im ganzen) (land)?kreis | kreisweit | landkreis altenkirchen | im kreisgebiet /.test(t)) return { kreis: true };
  return null;
}

function wert(r, felder) { for (const f of felder) if (r[f] != null && String(r[f]).trim() !== "") return { f, v: String(r[f]).trim() }; return null; }

// Beste Einrichtung zu einem Namen finden
export function einrichtungFinden(text, ausschliessen, kats, { nurBeste = false } = {}) {
  const worte = kurz(text).filter(w => !ausschliessen.some(re => re.test(w)));
  if (!worte.length) return [];
  const pool = kats ? kats.flatMap(k => DB.kat[k] || []) : Object.values(DB.kat).flat().filter(r => !["AMT", "NOT", "FOR"].includes(r._kat));
  const out = [];
  for (const r of pool) {
    const n = norm(`${r.name} ${r.ort || ""} ${r.ortsgemeinde || ""}`);
    let s = 0, m = 0; for (const w of worte) if (n.includes(w)) { m++; s += norm(r.name).includes(w) ? 2 : 1; }
    if (s >= 2 && m >= Math.ceil(worte.length * 0.6)) out.push({ s, r });
  }
  out.sort((a, b) => b.s - a.s);
  return (nurBeste && out.length ? out.filter(x => x.s === out[0].s) : out).map(x => x.r);   // nurBeste: nur die Treffer mit der höchsten Übereinstimmung
}

function amtstraegerFuer(ags) {
  const a = (DB.kat.AMT || []).filter(r => r.ags === ags);
  const ob = a.find(r => /orts|stadtbürger/i.test(r.funktion || "") && !/beigeordn/i.test(r.funktion || "")) || a.find(r => /bürgermeister/i.test(r.funktion || "") && !/beigeordn/i.test(r.funktion || ""));
  return ob;
}

// Hauptfunktion: liefert { titel, text, zeilen:[{r, dist, zusatz}], hinweis, luecken:[], quelle }
// Mehrere Arten in einer Frage ("Pflegeheime, Kitas und Schulen in Betzdorf"): je Art eine eigene Antwort
export function antwortenAlle(frage) {
  if (!DB.geladen) return [antworten(frage)];
  const t = norm(frage), arten = artenIn(frage);
  if (arten.length <= 1 || EIGENSCHAFTEN.some(e => e.re.test(t)) || /notruf|buergermeister/.test(t)) return [antworten(frage, arten[0]?.a || null)];
  return arten.slice(0, 4).map(f => antworten(frage, f.a));
}

export function antworten(frage, artFest = null) {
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
      const zeilen = orte.map(o => { const ob = amtstraegerFuer(o.ags); return ob ? { r: ob, zusatz: `${ob.funktion}: ${ob.name_amtstraeger || ob.name}${ob.telefon ? ", Tel. " + ob.telefon : ""}${ob.funktions_email ? ", E-Mail " + ob.funktions_email : ""}` } : null; }).filter(Boolean);
      const vg = orte.map(o => (DB.kat.AMT || []).find(r => /^bürgermeister/i.test(r.funktion || "") && r.verbandsgemeinde && r.verbandsgemeinde === gemeinde(o.ags)?.verbandsgemeinde && !r.ags)).filter(Boolean);
      return { titel: `Bürgermeister: ${orte.map(o => o.name).join(", ")}`, zeilen: [...zeilen, ...vg.map(r => ({ r, zusatz: `${r.funktion} der VG: ${r.name_amtstraeger || r.name}` }))], luecken: zeilen.length ? [] : [`Ortsbürgermeister für ${orte.map(o => o.name).join(", ")} nicht in der Datenbasis. Beschaffung: Verbandsgemeindeverwaltung.`] };
    }
  }

  const art = artFest || artenIn(frage)[0]?.a || null;
  const eig = EIGENSCHAFTEN.find(e => e.re.test(t));
  const gebiet = gebietErkennen(frage);
  let { ort, mitte, radius } = ortUndUmkreis(frage);
  if (gebiet) { ort = null; mitte = null; radius = null; }
  const bezug = { art: art?.name || null, ort: ort ? { ags: ort.ags, name: ort.name } : null, vg: gebiet?.vg || null, kreis: !!gebiet?.kreis, radius: radius || null };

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
      return { bezug, einrichtung: kand[0], titel: `${eig.name}: ${kand[0].name}${kand.length > 1 ? " und ähnliche" : ""}`, zeilen, luecken: [...new Set(luecken)], hinweis: eig.id === "plaetze" ? "Tagesaktuelle Belegungen stehen nur im Bereich Stab › Unterkünfte, wenn sie in dieser Lage erfasst wurden." : null };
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
    } else if (gebiet?.vg) {
      rows = rows.filter(r => gebiet.ags.has(r.ags)).map(r => ({ r, dist: null }));
      titel += ` in der Verbandsgemeinde ${gebiet.vg}`;
    } else if (ort) {
      rows = rows.filter(r => r.ags === ort.ags).map(r => ({ r, dist: null }));
      titel += ` in ${ort.name}`;
    } else { rows = rows.map(r => ({ r, dist: null })); titel += " im Landkreis"; }
    // Ohne Entfernung: größte Kapazität zuerst, sonst nach Ort und Name
    if (!(mitte && radius)) { const kap = x => +x.r.personenkapazitaet || +x.r.plaetze || +x.r.betten || 0; rows.sort((a, b) => kap(b) - kap(a) || String(a.r.ortsgemeinde || a.r.ort || "").localeCompare(String(b.r.ortsgemeinde || b.r.ort || ""), "de") || String(a.r.name).localeCompare(String(b.r.name), "de")); }
    bezug.betriebe = rows.some(x => x.r._kat === "BTR");
    // Dubletten (gleicher Name) zusammenfassen
    const seen = new Set(); rows = rows.filter(x => { const k = norm(x.r.name) + (x.r.ags || ""); if (seen.has(k)) return false; seen.add(k); return true; });
    const zeilen = rows.map(x => ({ r: x.r, dist: x.dist, zusatz: [x.r.ressourcenart || x.r.unterkategorie, x.r.personenkapazitaet && `${x.r.personenkapazitaet} Pers.`, x.r.plaetze && `${x.r.plaetze} Plätze`, x.r.schuelerzahl && `${x.r.schuelerzahl} Schüler`].filter(Boolean).join(" · ") }));
    const ungeprueft = rows.filter(x => /ungeprüft|unsicher/i.test(x.r.pruefstatus || "")).length;
    return { bezug, titel: `${titel}: ${rows.length} Treffer`, zeilen, hinweis: [rows.some(x => x.r._kat === "BTR") ? "Betriebsdatenbank: Gerätebestand und Verfügbarkeit sind meist nicht erfasst und müssen telefonisch erfragt werden. Es bestehen keine hinterlegten Verträge." : null, ungeprueft ? `${ungeprueft} Einträge mit Prüfstatus ungeprüft oder unsicher.` : null, mitte && radius ? "Entfernung Luftlinie vom Ortsmittelpunkt." : null].filter(Boolean).join(" ") };
  }

  // Ortsprofil ("Was gibt es in Kirchen?")
  if (ort && kurz(frage).length <= 3) {
    const g = gemeinde(ort.ags);
    const ob = amtstraegerFuer(ort.ags);
    const zahl = k => (DB.kat[k] || []).filter(r => r.ags === ort.ags).length;
    return { bezug, ortsprofil: true, titel: `${g.name} (VG ${g.verbandsgemeinde})`, text: `Einwohner: ${g.einw || "Lücke"}${g.einwohner_stand ? " (Stand " + g.einwohner_stand + ")" : ""}. ${ob ? `${ob.funktion}: ${ob.name_amtstraeger}.` : "Ortsbürgermeister: Lücke."} Pflege ${zahl("PFL")}, Kitas ${zahl("KIT")}, Schulen ${zahl("SCH")}, Feuerwehr ${zahl("FW")}, Unterkünfte ${zahl("UNT")}, Betriebe ${zahl("BTR")}. Ausführlich: Bereich Datenbasis › Ortsprofil.`, zeilen: Object.keys(KATEGORIEN).filter(k => !["AMT", "NOT", "FOR", "BTR"].includes(k)).flatMap(k => (DB.kat[k] || []).filter(r => r.ags === ort.ags)).slice(0, 60).map(r => ({ r, zusatz: KATEGORIEN[r._kat]?.label })) };
  }

  // Freitextsuche
  const kand = einrichtungFinden(frage, [], null).slice(0, 25);
  if (kand.length) return { bezug, einrichtung: kand.length === 1 || norm(kand[0].name).split(" ").filter(w => w.length > 3).every(w => t.includes(w)) ? kand[0] : null, titel: `Treffer in der Datenbasis (${kand.length})`, zeilen: kand.map(r => ({ r, zusatz: KATEGORIEN[r._kat]?.label })) };
  return { titel: "Keine Antwort aus der Datenbasis", text: "Dazu habe ich in der Datenbasis nichts gefunden. Formulieren Sie die Frage mit Einrichtungsart und Ort (z. B. „Kitas in Wissen“, „Bauunternehmen in Daaden und 10 km Umkreis“, „Plätze Altenzentrum Hamm“) oder nutzen Sie die KI, wenn eingerichtet.", zeilen: [] };
}
