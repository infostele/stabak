// Regelbasierte Antworten für das Chatfenster (ohne KI, ohne Internet).
// Erkennt: Branche oder Einrichtungsart, Ort und Umkreis ("10 km"), Fragen nach einer Eigenschaft einer
// bestimmten Einrichtung (Plätze, Belegung, Schüler, Betten, Telefon, Leitung, Bürgermeister).
// Fehlt eine Angabe in der Datenbasis, sagt die Antwort das und nennt den Beschaffungsweg. Nichts wird geschätzt.
import { DB, orteErkennen, gemeinde, KATEGORIEN, behinderungEinrichtungen } from "./datenbasis.js";
import { norm, distKm } from "./util.js";

const has = (r, re) => re.test(`${r.ressourcenart || ""} ${r.branche || ""} ${r.unterkategorie || ""} ${r.name || ""}`);
const btr = re => Object.assign(() => (DB.kat.BTR || []).filter(r => r.pruefstatus !== "aufgehoben" && has(r, re)), { betriebe: true });
const kat = (...ks) => () => ks.flatMap(k => DB.kat[k] || []);
// Brennstoffhändler: Die Gruppe „Energie, Brennstoffe“ der Betriebsdatenbank enthält auch Energieversorger. Gibt es Händler, zählen nur sie.
function brennstoffhandel() {
  const l = btr(/^Energie, Brennstoffe/i)(), h = l.filter(r => /brennstoff|mineral|heiz|kraftstoff|öl|oel|pellet|gas|kohle/i.test(`${r.name} ${r.branche || ""}`));
  return h.length ? h : l;
}

// Ambulante Dienste und Beratungsstellen der Kategorie Pflege (nach Unterkategorie oder Name). Alles andere gilt als Heim oder stationäre Betreuung.
const AMBULANT = /pflegedienst|ambulant|sozialstation|tagespflege|pflegestützpunkt|pflegeberatung|mobile|beratung|daheim|zuhause|häuslich|hauskranken/i;
// Reihenfolge zählt: spezifische Begriffe zuerst
export const ARTEN = [
  { re: /garten- und landschaftsbau|landschaftsbau|galabau|haecksler|kleinbagger/, name: "Garten- und Landschaftsbau (Kleinbagger, Häcksler)", rows: btr(/^Garten- und Landschaftsbau/i) },
  { re: /erdbau|tiefbau|abbruch|bagger|radlader/, name: "Erdbau, Tiefbau, Abbruch", rows: btr(/Erdbau|Tiefbau|Abbruch|Landschaftsbau|Kleinbagger/i) },
  { re: /\bkran\b|\bkraene\b|autokran|mobilkran|hebetechnik|stapler/, name: "Kran, Hebetechnik, Stapler", rows: btr(/^Kran, Hebetechnik/i) },
  { re: /abschlepp|bergungsdienst|fahrzeugbergung/, name: "Abschleppdienst, Bergung", rows: btr(/^Abschleppdienst/i) },
  { re: /veranstaltungstechnik|lichtmast|flutlicht|beleuchtung|buehne|beschallung|lautsprecher/, name: "Veranstaltungstechnik (Licht, Ton, Bühne, Aggregate)", rows: btr(/^Veranstaltungstechnik/i) },
  { re: /sicherheitsdienst|wachdienst|bewachung|objektschutz|brandschutz/, name: "Sicherheitsdienst, Brandschutz, Arbeitsschutz", rows: btr(/^Sicherheitsdienst/i) },
  { re: /kraftstoff\w*|treibstoff\w*|\bdiesel\w*|\bbenzin\b|\btanken\b/, name: "Kraftstoff (Tankstellen und Mineralölhandel)", rows: () => [...(DB.kat.TNK || []), ...brennstoffhandel()] },
  { re: /heizoel|brennstoff|fluessiggas|\bpellets?\b/, name: "Brennstoffe (Heizöl, Gas, Pellets)", rows: Object.assign(() => brennstoffhandel(), { betriebe: true }) },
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
  { re: /forst|harvester|holz ?(fae|ruecke)|motorsaeg|kettensaeg|baumfaell|\bbaeume\b|\bbaum\b|sturmholz|windwurf|windbruch/, name: "Forstunternehmen", rows: btr(/Forst|forestry/i) },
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
  { re: /pflegeheim\w*|altenheim\w*|altenpflegeheim\w*|altenzentr\w*|seniorenheim\w*|seniorenzentr\w*|seniorenresidenz\w*|seniorenwohn\w*|\bheime?\b|hospiz\w*/, name: "Pflegeheime und stationäre Betreuung", rows: () => (DB.kat.PFL || []).filter(r => !AMBULANT.test(`${r.unterkategorie || ""} ${r.name || ""}`)) },
  { re: /pflegedienst\w*|sozialstation\w*|tagespflege\w*|ambulante\w* pflege\w*|pflegestuetzpunkt\w*/, name: "Ambulante Pflegedienste, Tagespflege, Beratung", rows: () => (DB.kat.PFL || []).filter(r => AMBULANT.test(`${r.unterkategorie || ""} ${r.name || ""}`)) },
  { re: /senior\w*|pflege/, name: "Pflege und Betreuung", rows: kat("PFL") },
  { re: /\bkitas?\b|\bkita|kinderg(a|ae)rt\w*|kindertages\w*/, name: "Kitas", rows: kat("KIT") },
  { re: /schule|gymnas|realschul|grundschul/, name: "Schulen", rows: kat("SCH") },
  { re: /krankenh(a|ae)us\w*|klinik\w*|notaufnahme/, name: "Krankenhäuser", rows: kat("KRH") },
  { re: /apothek/, name: "Apotheken", rows: () => (DB.kat.GES || []).filter(r => /apothek/i.test(r.name + r.unterkategorie)) },
  { re: /dialyse/, name: "Dialyse", rows: () => (DB.kat.GES || []).filter(r => /dialyse/i.test(`${r.name} ${r.unterkategorie} ${r.fachrichtung || ""}`)) },
  { re: /arzt|aerzt|praxis|praxen/, name: "Ärzte und Praxen", rows: () => (DB.kat.GES || []).filter(r => !/apothek/i.test(r.name + r.unterkategorie)) },
  { re: /feuerwehr|geraetehaus/, name: "Feuerwehr", rows: kat("FW") },
  { re: /\bthw|hilfsorganisation|drk|malteser|johanniter/, name: "Hilfsorganisationen und THW", rows: kat("HIO") },
  { re: /polizei/, name: "Polizei", rows: kat("POL") },
  { re: /tankstell\w*/, name: "Tankstellen", rows: kat("TNK") },
  { re: /ladesaeul|ladestation|e-auto/, name: "Ladestationen", rows: kat("LAD") },
  { re: /\bhallen?\b|mehrzweckhalle|turnhalle|sporthalle|buergerhaus|buergerhaeuser|dorfgemeinschaftshaus|stadthalle/, name: "Hallen und Bürgerhäuser", rows: () => (DB.kat.UNT || []).filter(r => /Halle|Bürgerhaus/i.test(r.unterkategorie || "")) },
  { re: /hotels?\b|pension|herberge|gaestehaus|gaestehaeuser/, name: "Hotels, Pensionen, Herbergen", rows: () => (DB.kat.UNT || []).filter(r => /Hotel|Pension|Gästehaus|Herberge/i.test(r.unterkategorie || "")) },
  { re: /notunterkunft|notunterkuenfte|unterkunft|unterkuenft|uebernacht|unterbring|unterkommen|schlafpl(a|ae)tz/, name: "Unterkünfte", rows: kat("UNT") },
  { re: /catering|caterer|grosskueche|kantine|(liefert|liefern|bringt|kocht) (das |uns |mir )?essen|essen (liefer|bestell|koch)|essenslieferung|mahlzeiten (liefer|bestell)|verpflegung (liefer|bestell)/, name: "Catering und Großküchen", rows: () => (DB.kat.VPF || []).filter(r => /Catering|Großküche/i.test(r.unterkategorie || "")) },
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
  { id: "telefon", re: /telefon|nummer|erreichbar|anrufen|email|e-mail|mail/, felder: ["telefon", "telefon_24h", "stoerungsnummer_24h", "nummer", "funktions_email"], name: "Erreichbarkeit" },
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
  notstrom: "Einrichtung oder Träger direkt fragen (Aggregat vorhanden, Leistung, Kraftstoffvorrat, Einspeisepunkt für ein mobiles Aggregat). Im Ereignis durch die zuständige Stabseinheit abfragen lassen und das Ergebnis in die Datenbasis übernehmen.",
};

const STOPP = new Set("nenne mir die der das den dem des von vom zur zum im in an am auf aus und oder mit fuer ist sind wie viel viele welche welcher welches gibt es bitte zeige liste alle einem einer eines umkreis km kilometer um herum nahe bei ortsgemeinde gemeinde stadt verbandsgemeinde vg anzahl zahl hat haben was wer wo bist bin ich kann kannst koennen mir mich wir uns man mal denn doch noch auch sie hier dort her hin zu nach ueber weisst gibts eine einen ein kein keine dieser diese dieses naechste naechsten naechster naechstes naehe umgebung brauche brauchen braucht suche suchen finde finden bekomme bekommen habe hast gerade jetzt heute sich wird werden soll sollen muss muessen".split(" "));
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

// Beste Einrichtung zu einem Namen finden. Verglichen werden ganze Wörter und Wortanfänge, nicht beliebige Buchstabenfolgen
// („bist“ findet nicht mehr „Bistro“). Längere Suchwörter dürfen auch mitten in einem zusammengesetzten Wort stehen („zentrum“ in „Altenzentrum“).
const TOK = new WeakMap();
const woerter = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
function tokVon(r) { let x = TOK.get(r); if (!x) { x = { name: woerter(r.name || ""), ort: woerter(`${r.ort || ""} ${r.ortsgemeinde || ""}`) }; TOK.set(r, x); } return x; }
// 3 = ganzes Wort, 2,5 = Wortanfang oder gebeugte Form, 2 = Teil eines zusammengesetzten Wortes, 0 = passt nicht
const wortPasst = (tok, w) => tok.reduce((b, k) => Math.max(b, k === w ? 3 : k.startsWith(w) || (k.length >= 5 && w.startsWith(k) && w.length - k.length <= 2) ? 2.5 : w.length >= 6 && k.includes(w) ? 2 : 0), 0);
export function einrichtungFinden(text, ausschliessen, kats, { nurBeste = false, alleWorte = false } = {}) {
  const worte = kurz(text).filter(w => !ausschliessen.some(re => re.test(w)));
  if (!worte.length) return [];
  const pool = kats ? kats.flatMap(k => DB.kat[k] || []) : Object.values(DB.kat).flat().filter(r => !["AMT", "NOT", "FOR"].includes(r._kat));
  const out = [], noetig = alleWorte ? worte.length : Math.ceil(worte.length * 0.6);
  for (const r of pool) {
    const tk = tokVon(r);
    let s = 0, m = 0, imNamen = 0;
    for (const w of worte) { const pn = wortPasst(tk.name, w), po = pn ? 0 : wortPasst(tk.ort, w); if (pn) { m++; s += pn; imNamen++; } else if (po) { m++; s += po / 2; } }
    if (imNamen && s >= 2 && m >= noetig) out.push({ s, r });
  }
  out.sort((a, b) => b.s - a.s);
  return (nurBeste && out.length ? out.filter(x => x.s === out[0].s) : out).map(x => x.r);   // nurBeste: nur die Treffer mit der höchsten Übereinstimmung
}

function amtstraegerFuer(ags) {
  const a = (DB.kat.AMT || []).filter(r => r.ags === ags);
  const ob = a.find(r => /orts|stadtbürger/i.test(r.funktion || "") && !/beigeordn/i.test(r.funktion || "")) || a.find(r => /bürgermeister/i.test(r.funktion || "") && !/beigeordn/i.test(r.funktion || ""));
  return ob;
}

const n0 = v => Math.round(+v || 0).toLocaleString("de-DE");
// Notstrom einer Einrichtung ist eine Eigenschaft („Notstrom Pflegeheim Daaden“). Gesucht werden dann nicht Elektrobetriebe.
const NOTSTROM = { id: "notstrom", re: /notstrom\w*|aggregat\w*|stromerzeuger\w*|netzersatz\w*/, felder: ["notstrom", "notstromversorgung", "netzersatzanlage"], name: "Notstrom" };

// Hauptfunktion: liefert { titel, text, zeilen:[{r, dist, zusatz}], hinweis, luecken:[], quelle }
// Mehrere Arten in einer Frage ("Pflegeheime, Kitas und Schulen in Betzdorf"): je Art eine eigene Antwort
// opt.lageOrt: Ort der laufenden Lage { ags, name }. Fehlt in der Frage ein Ort, wird nach der Entfernung von dort geordnet.
export function antwortenAlle(frage, opt = {}) {
  if (!DB.geladen) return [antworten(frage)];
  const t = norm(frage); let arten = artenIn(frage);
  const strom = arten.find(f => f.a.name === "Elektro und Notstrom" && NOTSTROM.re.test(f.wort));
  if (strom && arten.some(f => f !== strom && !f.a.rows.betriebe)) return [antworten(frage, arten.find(f => f !== strom && !f.a.rows.betriebe).a, { ...opt, eigFest: NOTSTROM })];
  if (arten.length <= 1 || EIGENSCHAFTEN.some(e => e.re.test(t)) || /notruf|buergermeister/.test(t)) return [antworten(frage, arten[0]?.a || null, opt)];
  return arten.slice(0, 4).map(f => antworten(frage, f.a, opt));
}

export function antworten(frage, artFest = null, opt = {}) {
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
      return { titel: `Bürgermeister: ${orte.map(o => o.name).join(", ")}`, bezug: { art: null, ort: { ags: orte[0].ags, name: orte[0].name } }, zeilen: [...zeilen, ...vg.map(r => ({ r, zusatz: `${r.funktion} der VG: ${r.name_amtstraeger || r.name}` }))], luecken: zeilen.length ? [] : [`Ortsbürgermeister für ${orte.map(o => o.name).join(", ")} nicht in der Datenbasis. Beschaffung: Verbandsgemeindeverwaltung.`] };
    }
  }

  const art = artFest || artenIn(frage)[0]?.a || null;
  const eig = opt.eigFest || EIGENSCHAFTEN.find(e => e.re.test(t));
  const gebiet = gebietErkennen(frage);
  let { ort, mitte, radius } = ortUndUmkreis(frage);
  if (gebiet) { ort = null; mitte = null; radius = null; }
  const lo = !gebiet && opt.lageOrt && gemeinde(opt.lageOrt.ags) ? opt.lageOrt : null;   // Ort der laufenden Lage
  const zentrum = o => { const g = gemeinde(o.ags); return o.lat ? [o.lat, o.lon] : g && !isNaN(g.lat) ? [g.lat, g.lon] : null; };
  const bezug = { art: art?.name || null, ort: ort ? { ags: ort.ags, name: ort.name } : null, vg: gebiet?.vg || null, kreis: !!gebiet?.kreis, radius: radius || null };

  // Frage nach einer Eigenschaft einer bestimmten Einrichtung ("Belegzahlen von Seniorenheim xyz")
  if (eig && !(art && radius) && !(art && /\bnaechst|am naechsten/.test(t))) {
    const ausschl = [eig.re, /^(anzahl|belegzahl|belegung)/];
    const kats = art ? [...new Set(art.rows().map(r => r._kat))] : null;
    // Kein Name genannt, nur Art und Ort ("Notstrom Pflegeheim Daaden", "Daaden Pflege Telefon"): alle Einrichtungen der Art im Ort
    const ortsWorte = new Set(orteErkennen(frage).flatMap(o => kurz(o.name))), namensWorte = kurz(frage).filter(w => !eig.re.test(w) && !ortsWorte.has(w) && !(art && art.re.test(w)) && !/^(telefonnummer|rufnummer)$/.test(w));
    let kand = [], imGebiet = false;
    if (art && (ort || gebiet?.vg) && !namensWorte.length) {
      kand = art.rows().filter(r => ort ? r.ags === ort.ags : gebiet.ags.has(r.ags)); imGebiet = kand.length > 0;
      const artWorte = kurz(frage).filter(w => art.re.test(w)), genau = kand.filter(r => artWorte.some(w => tokVon(r).name.some(k => k.startsWith(w) || (k.length >= 6 && w.startsWith(k)))));
      if (genau.length && genau.length < kand.length) { kand = genau; imGebiet = false; }   // „Plätze Altenzentrum Hamm“: Das Wort steht im Namen, gemeint ist diese Einrichtung
    }
    if (!kand.length) kand = einrichtungFinden(frage, ausschl, kats);
    if (ort && kand.length > 1 && !imGebiet) { const imOrt = kand.filter(r => r.ags === ort.ags); if (imOrt.length) kand = imOrt; }
    if (!kand.length && art && (ort || gebiet?.vg)) { kand = art.rows().filter(r => ort ? r.ags === ort.ags : gebiet.ags.has(r.ags)); imGebiet = kand.length > 0; }
    if (kand.length) {
      const zeilen = [], luecken = [], ohne = [];
      for (const r of kand.slice(0, imGebiet ? 15 : 5)) {
        const w = wert(r, eig.felder);
        if (w) zeilen.push({ r, zusatz: `${eig.name}: ${w.v}${w.f === "personenkapazitaet" && r.kapazitaet_rechenweg ? " (rechnerisch: " + r.kapazitaet_rechenweg + ")" : ""}${r[w.f + "_stand"] ? " (Stand " + r[w.f + "_stand"] + ")" : ""}` });
        else {
          const weg = eig.id === "plaetze" ? (BESCHAFFUNG.plaetze[r._kat] || BESCHAFFUNG.plaetze["*"]) : BESCHAFFUNG[eig.id] || BESCHAFFUNG.plaetze["*"];
          zeilen.push({ r, zusatz: `${eig.name}: nicht erfasst (Lücke)` });
          ohne.push(r.name);
          luecken.push(imGebiet || eig.id === "notstrom" ? weg : `${r.name}: ${eig.name} nicht in der Datenbasis. Beschaffung: ${weg}`);
        }
      }
      const lu = [...new Set(luecken)];
      if ((imGebiet || eig.id === "notstrom") && ohne.length) lu[0] = `${eig.name} ist für ${ohne.length === 1 ? ohne[0] : ohne.length + " der genannten Einrichtungen"} nicht in der Datenbasis erfasst. Beschaffung: ${lu[0]}`;
      const wo = ort ? ` in ${ort.name}` : gebiet?.vg ? ` in der Verbandsgemeinde ${gebiet.vg}` : "";
      return { bezug, einrichtung: imGebiet ? null : kand[0], titel: imGebiet ? `${eig.name}: ${art.name}${wo} (${kand.length})` : `${eig.name}: ${kand[0].name}${kand.length > 1 ? " und ähnliche" : ""}`, zeilen, luecken: lu, hinweis: eig.id === "plaetze" ? "Tagesaktuelle Belegungen stehen nur im Bereich Stab › Unterkünfte, wenn sie in dieser Lage erfasst wurden." : null };
    }
  }

  // Liste nach Art, Ort, Umkreis ("Bauunternehmen aus Daaden und 10 km Umkreis")
  if (art) {
    const alle = art.rows(), kmGenannt = /\d\s*(km|kilometer)/.test(t), naechst = /\bnaechst|am naechsten/.test(t) && !kmGenannt;
    const mitDist = (l, m) => l.filter(r => r._lat != null).map(r => ({ r, dist: distKm(m[0], m[1], r._lat, r._lon) })).sort((a, b) => a.dist - b.dist);
    const kap = x => +x.r.personenkapazitaet || +x.r.plaetze || +x.r.betten || 0;
    const hinweise = [], luecken = [];
    let rows, titel = art.name, nachEntfernung = false, ersatz = false;
    const von = ort || ((radius || naechst) ? lo : null), vonMitte = von ? (ort ? mitte : null) || zentrum(von) : null, vonLage = von && !ort ? " (Ort der laufenden Lage)" : "";
    if (naechst) {
      if (!vonMitte) return { bezug, titel: `${art.name}: Von welchem Ort aus?`, text: "Bitte den Ort nennen, von dem aus gesucht werden soll, zum Beispiel „Wo ist die nächste Feuerwehr zu Daaden?“. Ist eine Lage mit Ort aktiv, nehme ich deren Ort.", zeilen: [] };
      rows = mitDist(alle, vonMitte).slice(0, 8); nachEntfernung = true;
      titel += `: die nächsten ab ${von.name}${vonLage}`;
      hinweise.push("Entfernung Luftlinie vom Ortsmittelpunkt, nicht Fahrstrecke.");
      if (!ort) bezug.lageOrt = true;
    } else if (vonMitte && radius) {
      rows = mitDist(alle, vonMitte).filter(x => x.dist <= radius || x.r.ags === von.ags).sort((a, b) => (a.r.ags === von.ags ? 0 : 1) - (b.r.ags === von.ags ? 0 : 1) || a.dist - b.dist);
      rows = [...rows, ...alle.filter(r => r._lat == null && r.ags === von.ags).map(r => ({ r, dist: null }))];
      const inOrt = rows.filter(x => x.r.ags === von.ags).length; nachEntfernung = true;
      titel += ` in ${von.name}${vonLage} (${inOrt}) und im Umkreis von ${radius} km (${rows.length - inOrt})`;
      hinweise.push("Entfernung Luftlinie vom Ortsmittelpunkt.");
      if (!rows.length) { rows = mitDist(alle, vonMitte).slice(0, 5); ersatz = rows.length > 0; if (ersatz) titel = `${art.name}: keine in ${von.name} und ${radius} km Umkreis erfasst. Die nächsten ${rows.length}`; }
      if (!ort) { bezug.lageOrt = true; bezug.radius = radius; }
    } else if (gebiet?.vg) {
      rows = alle.filter(r => gebiet.ags.has(r.ags)).map(r => ({ r, dist: null }));
      titel += ` in der Verbandsgemeinde ${gebiet.vg}`;
    } else if (ort) {
      rows = alle.filter(r => r.ags === ort.ags).map(r => ({ r, dist: null }));
      titel += ` in ${ort.name}`;
      if (!rows.length) {   // im Ort nichts erfasst: das sagen und die nächsten nennen
        const m = zentrum(ort); rows = m ? mitDist(alle, m).slice(0, 5) : []; ersatz = rows.length > 0; nachEntfernung = ersatz;
        if (ersatz) { titel = `${art.name}: in ${ort.name} keine erfasst. Die nächsten ${rows.length}`; hinweise.push("Entfernung Luftlinie vom Ortsmittelpunkt."); }
      }
    } else if (lo && zentrum(lo) && !gebiet?.kreis) {   // kein Ort genannt: ganzer Kreis, geordnet nach Entfernung vom Ort der Lage
      const m = zentrum(lo); rows = [...mitDist(alle, m), ...alle.filter(r => r._lat == null).map(r => ({ r, dist: null }))]; nachEntfernung = true;
      titel += " im Landkreis"; hinweise.push(`Geordnet nach der Entfernung von ${lo.name} (Ort der laufenden Lage), Luftlinie.`); bezug.lageOrt = true;
    } else { rows = alle.map(r => ({ r, dist: null })); titel += " im Landkreis"; }
    // Ohne Entfernung: größte Kapazität zuerst, sonst nach Ort und Name
    if (!nachEntfernung) rows.sort((a, b) => kap(b) - kap(a) || String(a.r.ortsgemeinde || a.r.ort || "").localeCompare(String(b.r.ortsgemeinde || b.r.ort || ""), "de") || String(a.r.name).localeCompare(String(b.r.name), "de"));
    bezug.betriebe = rows.some(x => x.r._kat === "BTR");
    // Dubletten (gleicher Name) zusammenfassen
    const seen = new Set(); rows = rows.filter(x => { const k = norm(x.r.name) + (x.r.ags || ""); if (seen.has(k)) return false; seen.add(k); return true; });
    // Genannte Personenzahl ("Wo kann ich 50 Leute unterbringen?"): nur Einträge mit ausreichender erfasster Kapazität
    const pz = /(\d[\d.]*)\s*(personen|menschen|leute|betroffene\w*|evakuierte\w*|bewohner\w*|einwohner\w*|kinder|patienten)/.exec(t), personen = pz ? +pz[1].replace(/\./g, "") : 0;
    if (personen && rows.some(x => kap(x)) && !ersatz) {
      const genug = rows.filter(x => kap(x) >= personen), ohneKap = rows.filter(x => !kap(x)).length;
      if (genug.length) { rows = genug; titel += `, erfasste Kapazität ab ${n0(personen)} Personen`; }
      else { rows = rows.filter(x => kap(x)).sort((a, b) => kap(b) - kap(a)).slice(0, 8); titel += `: keine mit erfasster Kapazität ab ${n0(personen)} Personen. Die größten`; }
      if (ohneKap) luecken.push(`Für ${n0(ohneKap)} weitere Einträge dieser Art ist keine Kapazität erfasst. Sie fehlen deshalb in dieser Liste. Kapazitäten sind rechnerische Werte und vor Belegung mit dem Betreiber zu klären.`);
    }
    if (eig?.id === "notstrom" && rows.length && !rows.some(x => wert(x.r, eig.felder))) luecken.push(`Notstrom ist für keine dieser Einrichtungen in der Datenbasis erfasst. Beschaffung: ${BESCHAFFUNG.notstrom}`);
    if (art.name.startsWith("Pflegeheime")) hinweise.push("Ambulante Pflegedienste, Tagespflege und Beratungsstellen sind hier nicht mitgezählt (dazu „Pflegedienste in …“ fragen).");
    if (art.name === "Apotheken" && /notdienst|nachtdienst|bereitschaft/.test(t)) luecken.push("Welche Apotheke gerade Notdienst hat, steht nicht in der Datenbasis. Auskunft gibt der Notdienstplan der Landesapothekerkammer.");
    const zeilen = rows.map(x => ({ r: x.r, dist: x.dist, zusatz: [x.r.ressourcenart || x.r.unterkategorie, x.r.personenkapazitaet && `${x.r.personenkapazitaet} Pers.`, x.r.plaetze && `${x.r.plaetze} Plätze`, x.r.betten && !x.r.personenkapazitaet && `${x.r.betten} Betten`, x.r.schuelerzahl && `${x.r.schuelerzahl} Schüler`].filter(Boolean).join(" · ") }));
    const ungeprueft = rows.filter(x => /ungeprüft|unsicher/i.test(x.r.pruefstatus || "")).length;
    if (rows.some(x => x.r._kat === "BTR")) hinweise.unshift("Betriebsdatenbank: Gerätebestand und Verfügbarkeit sind meist nicht erfasst und müssen telefonisch erfragt werden. Es bestehen keine hinterlegten Verträge.");
    if (ungeprueft) hinweise.push(`${ungeprueft} Einträge mit Prüfstatus ungeprüft oder unsicher.`);
    if (!rows.length) return { bezug, titel: `${titel}: keine erfasst`, text: "In der Datenbasis steht dazu kein Eintrag. Das heißt nicht, dass es vor Ort nichts gibt.", zeilen: [], luecken };
    return { bezug, ersatz, titel: ersatz || /: die nächsten|Die größten$/.test(titel) ? titel : `${titel}: ${rows.length} Treffer`, zeilen, luecken, hinweis: hinweise.join(" ") };
  }

  // Verbandsgemeinde oder ganzer Kreis ohne Art ("Wie viele Einwohner hat die Verbandsgemeinde Kirchen?")
  if (gebiet && kurz(frage).filter(w => !/^(einwohner\w*|bevoelkerung|gemeinden|orte|ortsgemeinden|landkreis|kreis|altenkirchen|kreisweit|gesamten|ganzen)$/.test(w) && !(gebiet.vg && kurz(gebiet.vg).includes(w))).length === 0) {
    const gl = (gebiet.vg ? DB.gemeinden.filter(g => gebiet.ags.has(g.ags)) : DB.gemeinden).slice().sort((a, b) => b.einw - a.einw), sum = gl.reduce((s, g) => s + (g.einw || 0), 0), stand = gl.find(g => g.einwohner_stand)?.einwohner_stand;
    const bm = gebiet.vg ? (DB.kat.AMT || []).filter(r => /^bürgermeister/i.test(r.funktion || "") && r.verbandsgemeinde === gebiet.vg && !r.ags) : (DB.kat.AMT || []).filter(r => /^landrat/i.test(r.funktion || ""));
    const vgs = gebiet.vg ? "" : ` in ${(DB.vgs || []).length} Verbandsgemeinden`;
    return { bezug, vgprofil: true, titel: `${gebiet.vg ? "Verbandsgemeinde " + gebiet.vg : "Landkreis Altenkirchen"}: ${n0(sum)} Einwohner in ${gl.length} Gemeinden${vgs}${stand ? " (Stand " + stand + ")" : ""}`,
      text: gebiet.vg ? "Summe der Einwohnerzahlen der Gemeinden. Ein Klick auf eine Gemeinde öffnet ihr Ortsblatt." : "Summe der Einwohnerzahlen aller Gemeinden. Die größten zuerst; ein Klick öffnet das Ortsblatt.",
      gemeinden: gl.slice(0, gebiet.vg ? 40 : 15).map(g => ({ ags: g.ags, name: g.name, einw: g.einw })), mehrGemeinden: Math.max(0, gl.length - (gebiet.vg ? 40 : 15)), zeilen: bm.map(r => ({ r, zusatz: `${r.funktion}: ${r.name_amtstraeger || r.name}` })) };
  }

  // Ortsprofil ("Was gibt es in Kirchen?", "Wie viele Einwohner hat Weitefeld?")
  if (ort && kurz(frage).length <= 3) {
    const g = gemeinde(ort.ags);
    // Steht neben dem Ort noch ein Suchwort ("Kirche in Daaden"), zuerst im Ort danach suchen
    const ortsWorte = new Set(orteErkennen(frage).flatMap(o => kurz(o.name))), such = kurz(frage).filter(w => !ortsWorte.has(w) && !/^(einwohner\w*|bevoelkerung|ort|infos?|informationen|daten|alles|ueberblick|profil|ortsprofil|steckbrief)$/.test(w));
    let vorab = "";
    if (such.length) {
      const imOrt = Object.values(DB.kat).flat().filter(r => r.ags === ort.ags && !["AMT", "NOT", "FOR"].includes(r._kat) && such.every(w => wortPasst(tokVon(r).name, w) || norm(`${r.unterkategorie || ""} ${r.ressourcenart || ""}`).includes(w)));
      if (imOrt.length) return { bezug, titel: `„${such.join(" ")}“ in ${g.name}: ${imOrt.length} Treffer`, zeilen: imOrt.slice(0, 60).map(r => ({ r, zusatz: r.unterkategorie || r.ressourcenart || KATEGORIEN[r._kat]?.label })) };
      vorab = `Zu „${such.join(" ")}“ ist in ${g.name} nichts erfasst. `;
    }
    const ob = amtstraegerFuer(ort.ags);
    const zahl = k => (DB.kat[k] || []).filter(r => r.ags === ort.ags).length;
    const ew = g.einw ? `${n0(g.einw)}${g.einwohner_stand ? " (Stand " + g.einwohner_stand + ")" : ""}` : "nicht erfasst (Lücke)";
    return { bezug, ortsprofil: true, titel: /einwohner|bevoelkerung/.test(t) ? `${g.name} hat ${g.einw ? n0(g.einw) + " Einwohner" : "keine erfasste Einwohnerzahl"}${g.einw && g.einwohner_stand ? " (Stand " + g.einwohner_stand + ")" : ""}` : `${g.name} (Verbandsgemeinde ${g.verbandsgemeinde})`,
      text: `${vorab}Verbandsgemeinde ${g.verbandsgemeinde}. Einwohner: ${ew}. ${ob ? `${ob.funktion}: ${ob.name_amtstraeger}.` : "Ortsbürgermeister: Lücke."} Erfasst sind: Pflege ${zahl("PFL")}, Kitas ${zahl("KIT")}, Schulen ${zahl("SCH")}, Feuerwehr ${zahl("FW")}, Unterkünfte ${zahl("UNT")}, Betriebe ${zahl("BTR")}. Alles auf einem Blatt: Ortsblatt (DIN A4).`,
      zeilen: Object.keys(KATEGORIEN).filter(k => !["AMT", "NOT", "FOR", "BTR"].includes(k)).flatMap(k => (DB.kat[k] || []).filter(r => r.ags === ort.ags)).slice(0, 60).map(r => ({ r, zusatz: KATEGORIEN[r._kat]?.label })) };
  }

  // Freitextsuche nach dem Namen: bei kurzen Fragen müssen alle Wörter passen
  const worte = kurz(frage);
  const kand = einrichtungFinden(frage, [], null, { alleWorte: worte.length <= 3 }).slice(0, 25);
  if (kand.length) return { bezug, frei: true, einrichtung: kand.length === 1 || norm(kand[0].name).split(" ").filter(w => w.length > 3).every(w => t.includes(w)) ? kand[0] : null, titel: `Treffer in der Datenbasis (${kand.length})`, zeilen: kand.map(r => ({ r, zusatz: KATEGORIEN[r._kat]?.label })) };
  return { titel: "Keine Antwort aus der Datenbasis", text: "Dazu habe ich in der Datenbasis nichts gefunden. Formulieren Sie die Frage mit Einrichtungsart und Ort (z. B. „Kitas in Wissen“, „Bauunternehmen in Daaden und 10 km Umkreis“, „Plätze Altenzentrum Hamm“) oder nutzen Sie die KI, wenn eingerichtet.", zeilen: [] };
}
