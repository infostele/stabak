// Wissen des Assistenten über Aufgaben, Lagewissen und die einfache Suche in der Datenbasis hinaus:
// Einsatzpläne (Musterszenarien), Versorgungsbedarf, Stabspersonal und Schichtplan, Hochwassergefahr je Ort und Einrichtung,
// Zuständigkeit der Stabseinheiten. Dazu: mehrteilige Fragen zerlegen, Bezug auf die vorige Antwort, Ergänzungsfragen.
// Jede Antwort kommt als Blöcke wie im PDF ({ h }, { p }, { kv }, { tabelle }, { liste }, { hinweis }), damit Anzeige und PDF gleich aussehen.
// Nichts wird erfunden: Fehlt eine Angabe, steht sie als Lücke da. Planungswerte sind als Annahme gekennzeichnet.
import { DB, orteErkennen, gemeinde, KATEGORIEN, hqLage } from "./datenbasis.js";
import { norm, mz, datumZeit, zeit as uhr, kontaktText, kontaktWert, eintragWert, aufgabeWert, einheitWert, gemeindeWert, telWert, mailWert } from "./util.js";
import { EINHEITEN } from "./analyse.js";
import { einstellung } from "./store.js";
import { artenIn, gebietErkennen, stichworte, einrichtungFinden, ARTEN } from "./antworten.js";
import * as PW from "./planungswerte.js";
import * as P from "./personal.js";
import { aktiveLageId } from "./lagebuch.js";

const n0 = v => Math.round(+v || 0).toLocaleString("de-DE");
const dez = v => String(v).replace(".", ",");
const auf = v => Math.ceil(v - 1e-9);
const einheitName = id => EINHEITEN.find(e => e.id === id)?.name || id || "";

// ---------------------------------------------------------------- Mehrteilige Fragen und Bezug auf die vorige Antwort
// "Welche Pflegeheime gibt es in Wissen? Und wer hat dort Bagger; wie viel Trinkwasser brauchen 300 Personen?" -> drei Teile
export function teilen(text) {
  const out = [];
  for (const s of String(text).split(/\?+|;|\n+/).map(x => x.trim()).filter(x => x.length > 2))
    out.push(...s.split(/\s+(?:und|sowie|außerdem|ausserdem|zudem|zusätzlich)\s+(?=(?:wer|wie|was|wo|welche[rsmn]?|wann|wieviel|gibt es|zeig|nenn|liste)\b)/i));
  return out.map(x => x.trim()).filter(x => x.length > 2).slice(0, 5);
}
// Fehlt in einer Folgefrage die Art oder der Ort, wird beides aus der vorigen Antwort übernommen. Die Antwort nennt den Bezug.
// Übernommen wird nur bei erkennbaren Anschlussfragen ("und Kitas?", "und in Wissen?", "im Umkreis von 10 km", "welche davon", "dort").
const FRAGEWORT = /^(wer|wo|was|wie|wann|welche[rsmn]?|gibt|hat|haben|kann|koennen|wieviel|zeig\w*|nenn\w*)\b/;
export function ergaenzen(teil, ctx, { gleicheNachricht = false } = {}) {
  if (!DB.geladen || ctx.zuletzt === "plan" && !artenIn(teil).length) return { text: teil, bezug: "" };
  const t = norm(teil).trim(), orte = orteErkennen(teil), hatArt = artenIn(teil).length > 0, hatOrt = orte.length > 0 || !!gebietErkennen(teil);
  const umkreis = /umkreis|\bkm\b|kilometer|umgebung/.test(t), anschluss = /^(und|auch|sowie|oder)\b/.test(t), davon = /\b(davon|dieselben)\b/.test(t), dort = /\bdort\b/.test(t);
  const ortsWorte = new Set(orte.flatMap(o => stichworte(o.name)));
  const rest = stichworte(teil).filter(w => !ortsWorte.has(w) && !/^\d+$/.test(w) && !/^(umkreis|umgebung|naehe|verbandsgemeinde|landkreis|kreis|noch|auch|dort)$/.test(w));
  let text = teil; const bez = [];
  const ortText = ctx.vg ? `in der Verbandsgemeinde ${ctx.vg}` : ctx.ort ? `in ${ctx.ort.name}` : "";
  if (!hatArt && ctx.artWort && ["datenbasis", "gefahr"].includes(ctx.zuletzt) && (davon || (rest.length === 0 && (umkreis || /^(und|auch|sowie|oder|in|im|fuer|bei)\b/.test(t))) || (anschluss && rest.length <= 1 && (hatOrt || umkreis))))
    { text = `${ctx.artWort} ${text}`; bez.push(ctx.artName || ctx.artWort); }
  if (!hatOrt && ortText && (dort || davon || umkreis || ((hatArt || bez.length) && (anschluss || gleicheNachricht || (stichworte(teil).length <= 2 && !FRAGEWORT.test(t))))))
    { text = `${text} ${ortText}`; bez.push(ctx.vg ? "Verbandsgemeinde " + ctx.vg : ctx.ort.name); }
  return { text, bezug: bez.length ? "Bezogen auf die vorige Frage: " + bez.join(", ") + "." : "" };
}

// ---------------------------------------------------------------- Einsatzpläne (Musterszenarien)
const EREIGNIS = [
  { art: "starkregen", re: /starkregen|sturzflut/, name: "Starkregen und Sturzflut" },
  { art: "hq", re: /hochwasser|ueberschwemm|ueberflut|\bhq ?(10|100|extrem)\b/, name: "Hochwasser" },
  { art: "strom", re: /stromausfall|blackout|strom (faellt|ist weg|ist aus)|ohne strom|kein strom/, name: "Stromausfall" },
  { art: "wasser", re: /(trinkwasser|wasserversorgung)\w* (faellt|ausfall|ausgefallen|gestoert|verunreinigt)|ausfall der (trink)?wasser|wasserausfall|ohne (trink)?wasser|kein (trink)?wasser|rohrbruch|abkochgebot/, name: "Ausfall der Trinkwasserversorgung" },
  { art: "tk", re: /(telefon|mobilfunk|notruf|festnetz|telekommunikation)\w* ?(faellt|ausfall|ausgefallen|gestoert)|ausfall (von|des|der) (telefon|mobilfunk|notruf|telekommunikation|festnetz)|kein (netz|telefon|mobilfunk)/, name: "Ausfall von Telefon und Mobilfunk" },
  { art: "hitze", re: /hitzewelle|\bhitze\b/, name: "Hitzewelle" },
  { art: "sturm", re: /\bsturm\b|orkan|umgestuerzte baeume|windbruch|sturmschaeden/, name: "Sturm" },
];
const PLAN_ABSICHT = /einsatzplan|musterszenario|musterplan|szenario|planspiel|was (waere|passiert|ist zu tun|tun wir|muessen wir|muss ich|kommt auf uns)|\bbei (einem |einer )?(langen |grossen |schweren |extremen |extremem )?(hochwasser|stromausfall|blackout|starkregen|sturzflut|sturm|hitze|hitzewelle|ausfall)|vorbereit|worauf (muessen|muss)|wen (muessen|sollen) wir anfordern/;
const PLAN_BEZUG = /\b(diese[mnrs]? (muster)?plan|im (muster)?plan|laut (muster)?plan|des (muster)?plans|diese[mns]? szenario|im szenario|dieses plans)\b/;
const FOKUS = {
  aufgaben: /aufgabe|zu tun|tun wir|muss ich|muessen wir|was tun|massnahme/,
  punkte: /betreuungsstelle|versorgungspunkt|notunterk|unterkunft|unterkuenft|sammelstelle|bereitstellungsraum|anlaufstelle|wohin (mit|bringen)/,
  bedarf: /bedarf|verpflegung|mahlzeit|trinkwasser|getraenk|toilette|wie ?viel\b|rechenweg/,
  kraefte: /kraefte|einheiten werden|thw|feuerwehr|anforder|betrieb|unternehm|firm|geraet|hilfsorganisation/,
  kontakte: /kontakt|telefon|nummer|e-?mail|erreich|ansprechpartner/,
  orte: /welche orte|betroffene orte|lage in den (einzelnen )?orten|orten dieses|abgeschnitten|wie viele (einwohner|menschen|gebaeude|haeuser)|wer ist betroffen|betroffen sind/,
};
const FOKUS_FRAGE = {
  aufgaben: "Welche Aufgaben hat meine Einheit in diesem Plan?", punkte: "Wo sind die Betreuungsstellen in diesem Plan?", bedarf: "Wie hoch ist der Versorgungsbedarf in diesem Plan?",
  kraefte: "Welche Kräfte und Betriebe nennt dieser Plan?", kontakte: "Kontakte zu diesem Plan", orte: "Wie ist die Lage in den Orten dieses Plans?",
};
// Abschnitt n aus dem Plandokument (Blöcke zwischen zwei Hauptüberschriften)
function abschnitt(dok, nr) {
  const i = dok.bloecke.findIndex(b => b.h && (b.stufe || 1) === 1 && String(b.h).startsWith(nr + " "));
  if (i < 0) return [];
  const rest = dok.bloecke.slice(i + 1), j = rest.findIndex(b => b.h && (b.stufe || 1) === 1);
  return (j < 0 ? rest : rest.slice(0, j)).filter(b => !b.umbruch);
}
export async function planAntwort(frage, ctx, meine, lageOrt = null) {
  if (!DB.geladen) return null;
  const t = norm(frage), ereignis = EREIGNIS.find(e => e.re.test(t)), fokus = Object.keys(FOKUS).filter(k => FOKUS[k].test(t));
  const orte = orteErkennen(frage), gebiet = gebietErkennen(frage), bezug = PLAN_BEZUG.test(t);
  if (GEFAHR_RE.test(t) && !PLAN_ABSICHT.test(t) && !bezug) return null;   // Frage nach der Gefahrenkarte, nicht nach einem Plan
  if (TIEFE_RE.test(t) && !bezug) return null;   // Frage nach der Wassertiefe an einer Stelle: Gefahrenkarte, nicht Plan
  const anschluss = ctx.zuletzt === "plan" && /betreuungsstelle|versorgungspunkt|bereitstellungsraum|versorgungsbedarf|notunterk/.test(t) && !orte.length && !gebiet && !/\d+\s*(personen|menschen|einwohner|betroffene|kraefte|einsatzkraefte)/.test(t);
  if (!ereignis && !(ctx.planId && (bezug || anschluss))) return null;
  if (ereignis && !bezug && !(PLAN_ABSICHT.test(t) || fokus.length || stichworte(frage).length <= 6)) return null;
  if (ereignis && /\b(pegel|pegelstand|warnung|warnlage|messwert|aktuell|derzeit|gerade)\b/.test(t) && !PLAN_ABSICHT.test(t)) return null;   // Frage nach Messwerten, nicht nach einem Plan
  const E = await import("./einsatzplan.js"), kat = E.katalog();
  const klaeren = (text, fragen) => ({ name: "plan", quelle: "Einsatzpläne (Musterszenarien)", bloecke: [{ p: text }], folge: fragen, knoepfe: [{ text: "Einsatzpläne öffnen", ziel: ["einsatzplan"] }], kontext: {} });
  let e = null, zusatz = "";
  const alt = ctx.planId ? kat.find(x => x.id === ctx.planId) : null;
  if (!ereignis) e = alt;
  else if (ereignis.art === "hq") {
    const gws = [...new Set(kat.filter(x => x.art === "hq" && x.gewaesser).map(x => x.gewaesser))];
    const gw = gws.find(g => new RegExp(`\\b${norm(g).split(" ")[0]}\\b`).test(t.replace(/\((sieg|westerwald)\)/g, "")) && !orte.some(o => norm(o.name).includes(norm(g).split(" ")[0]) && !new RegExp(`(hochwasser|an|der|die) ${norm(g).split(" ")[0]}\\b`).test(t)));
    const ort = orte[0] || null;
    if (ort) {
      const k = kat.filter(x => x.art === "hq" && x.ags.length === 1 && x.ags[0] === ort.ags);
      e = (gw && k.find(x => x.gewaesser === gw)) || k[0] || null;
      if (!e) return klaeren(`Für ${ort.name} weisen die amtlichen Hochwassergefahrenkarten keine überflutete Ortslage aus. Deshalb gibt es dafür keinen Musterplan Hochwasser. Gefahr durch Starkregen ist davon unabhängig.`, [`Einsatzplan Starkregen in der Verbandsgemeinde ${gemeinde(ort.ags)?.verbandsgemeinde}`, `Welche Einrichtungen in ${ort.name} liegen im Hochwassergebiet?`]);
      if (k.length > 1) zusatz = `${ort.name} liegt an mehreren Gewässern: ${k.map(x => x.gewaesser || "weitere").join(", ")}. Gezeigt wird ${e.gewaesser}. Die Überflutungsflächen eines Ortes gelten in den Gefahrenkarten für alle Gewässer zusammen.`;
    } else if (gw) e = kat.find(x => x.art === "hq" && x.gewaesser === gw && x.ags.length > 1) || kat.find(x => x.art === "hq" && x.gewaesser === gw);
    else if (alt?.art === "hq") e = alt;
    else if (lageOrt && kat.some(x => x.art === "hq" && x.ags.length === 1 && x.ags[0] === lageOrt.ags)) { e = kat.find(x => x.art === "hq" && x.ags.length === 1 && x.ags[0] === lageOrt.ags); zusatz = `Bezogen auf den Ort der laufenden Lage: ${lageOrt.name}.`; }
    else if (ctx.ort && kat.some(x => x.art === "hq" && x.ags.length === 1 && x.ags[0] === ctx.ort.ags)) e = kat.find(x => x.art === "hq" && x.ags.length === 1 && x.ags[0] === ctx.ort.ags);
    else return klaeren("An welchem Gewässer oder in welchem Ort? Für jeden Ort mit Überflutungsfläche gibt es einen eigenen Musterplan.", gws.slice(0, 5).map(g => `Einsatzplan Hochwasser ${g}`));
  } else {
    const vg = gebiet?.vg || (orte[0] && gemeinde(orte[0].ags)?.verbandsgemeinde) || null;
    if (vg) { e = kat.find(x => x.art === ereignis.art && x.vg === vg); if (orte[0] && !gebiet) zusatz = `Der Musterplan gilt für die ganze Verbandsgemeinde ${vg}. ${orte[0].name} steht darin als eigener Ort.`; }
    else if (gebiet?.kreis) e = kat.find(x => x.art === ereignis.art && x.kreis);
    else if (alt?.art === ereignis.art) e = alt;
    else if (lageOrt && kat.some(x => x.art === ereignis.art && x.vg === gemeinde(lageOrt.ags)?.verbandsgemeinde)) { const v = gemeinde(lageOrt.ags).verbandsgemeinde; e = kat.find(x => x.art === ereignis.art && x.vg === v); zusatz = `Bezogen auf den Ort der laufenden Lage (${lageOrt.name}): Verbandsgemeinde ${v}. Den Plan gibt es für jede Verbandsgemeinde${kat.some(x => x.art === ereignis.art && x.kreis) ? " und für den ganzen Kreis" : ""}.`; }
    else if (ctx.vg || ctx.ort) { e = kat.find(x => x.art === ereignis.art && x.vg === (ctx.vg || gemeinde(ctx.ort.ags)?.verbandsgemeinde)); if (e) zusatz = `Bezogen auf die vorige Frage: Verbandsgemeinde ${e.vg}. Den Plan gibt es für jede Verbandsgemeinde${kat.some(x => x.art === ereignis.art && x.kreis) ? " und für den ganzen Kreis" : ""}.`; }
    if (!e) { const vgs = kat.filter(x => x.art === ereignis.art && x.vg).map(x => x.vg); return klaeren(`Für welche Verbandsgemeinde? Den Musterplan „${ereignis.name}“ gibt es je Verbandsgemeinde${kat.some(x => x.art === ereignis.art && x.kreis) ? " und für den ganzen Kreis" : ""}.`, [...(kat.some(x => x.art === ereignis.art && x.kreis) ? [`Einsatzplan ${ereignis.name} im gesamten Landkreis`] : []), ...vgs.slice(0, 4).map(v => `Einsatzplan ${ereignis.name} in der Verbandsgemeinde ${v}`)]); }
  }
  if (!e) return null;
  const gemerkt = einstellung("einsatzplan.opt", null) || {};
  const opt = { stufe: /extrem/.test(t) ? "hqextrem" : /\bhq ?10\b|haeufig/.test(t) ? "hq10" : /\bhq ?100\b|mittler/.test(t) ? "hq100" : (!ereignis && ctx.planStufe) || gemerkt.stufe || "hq100", tage: Math.max(1, Math.min(14, +(/(\d+)\s*tag/.exec(t)?.[1] || gemerkt.tage || 2))),
    einsatzkraefte: gemerkt.einsatzkraefte === "" || gemerkt.einsatzkraefte == null ? null : +gemerkt.einsatzkraefte, betroffene: gemerkt.betroffene === "" || gemerkt.betroffene == null ? null : +gemerkt.betroffene };
  const plan = await E.planErstellen(e, opt), dok = E.planDok(plan), z = plan.zahlen;
  const b = [{ p: plan.titel, fett: true }];
  if (zusatz) b.push({ p: zusatz, klein: true });
  b.push({ kv: [["Gebiet", plan.orte.length > 6 ? `${plan.orte.length} Orte: ${plan.orte.slice(0, 6).map(o => o.name).join(", ")} …` : plan.gebietName], ["Einwohner im Gebiet", n0(z.einwohner)],
    z.basis != null ? ["Betroffene (Rechenbasis)", `${n0(z.basis)}${e.art === "hq" ? " (Schätzung aus der Gefahrenkarte)" : ""}`] : null,
    z.gebaeude ? ["Gebäude in der Gefahrenfläche", `${n0(z.gebaeude)}, davon ${n0(z.wohngebaeude)} Wohngebäude (Obergrenze)`] : null,
    z.abgEw ? ["Einwohner in abgeschnittenen Wohnplätzen", n0(z.abgEw)] : null,
    z.unterkunft ? ["Plätze in Betreuungsstellen (Bedarf)", n0(z.unterkunft)] : null,
    ["Aufgaben im Plan", `${plan.aufgaben.length}, davon ${plan.aufgaben.filter(a => a.prio === "sofort").length} sofort`], ["Gerechnet für", `${plan.tage} ${plan.tage === 1 ? "Tag" : "Tage"}${e.art === "hq" ? ", " + E.STUFEN[plan.stufe] : ""}`]].filter(Boolean) });
  const zeigen = fokus.length ? fokus : ["kurz"];
  for (const f of zeigen) {
    if (f === "aufgaben" || f === "kurz") {
      const mein = plan.jeEinheit.find(x => x.einheit.id === meine);
      if (mein) b.push({ h: `Aufgaben für ${mein.einheit.name} (${mein.aufgaben.length})`, stufe: 2 }, f === "kurz"
        ? { liste: mein.aufgaben.slice(0, 5).map(a => `${a.prio === "sofort" ? "Sofort" : a.prio}: ${a.titel}`).concat(mein.aufgaben.length > 5 ? [`und ${mein.aufgaben.length - 5} weitere im Plan`] : []) }
        : { tabelle: { kopf: ["Zeit", "Aufgabe"], anteile: [16, 84], zeilen: mein.aufgaben.map(a => [a.prio === "sofort" ? "sofort" : a.prio, { text: a.titel + (a.beschreibung ? "\n" + a.beschreibung : "") }]) } });
      else if (meine) b.push({ p: `Für ${einheitName(meine)} sieht der Plan keine eigene Aufgabe vor.` });
      if (f === "aufgaben" || !mein) b.push({ h: "Aufgaben aller Einheiten", stufe: 2 }, { tabelle: { kopf: ["Einheit", "Aufgaben", "davon sofort"], anteile: [60, 20, 20], rechts: [1, 2], zeilen: plan.jeEinheit.map(x => [x.einheit.name, String(x.aufgaben.length), String(x.aufgaben.filter(a => a.prio === "sofort").length)]) } });
    }
    if (f === "kurz") {
      if (plan.punkte.betreuung.length) b.push({ h: "Vorschlag für Betreuungsstellen", stufe: 2 }, { liste: plan.punkte.betreuung.slice(0, 3).map(x => `${x.name}, ${x.ort}${x.plaetze ? `, rechnerisch ${n0(x.plaetze)} Plätze` : ""}${x.telefon ? ", " + x.telefon : ""}`) });
      const kurz = plan.bedarf.filter(x => !/^Betroffene/.test(x.posten)).slice(0, 4);
      if (kurz.length) b.push({ h: "Versorgungsbedarf (Auszug)", stufe: 2 }, { liste: kurz.map(x => `${x.posten}: ${x.menge}${/Annahme/.test(x.stand) ? " (Annahme)" : ""}`) });
    }
    if (f === "punkte") b.push({ h: "Versorgungspunkte (Vorschläge)", stufe: 2 }, ...abschnitt(dok, 5));
    if (f === "bedarf") b.push({ h: "Versorgungsbedarf mit Rechenweg", stufe: 2 }, ...abschnitt(dok, 7));
    if (f === "kraefte") b.push({ h: "Kräfte und Einheiten", stufe: 2 }, ...abschnitt(dok, 6));
    if (f === "kontakte") b.push({ h: "Telefonnummern und Kontaktdaten", stufe: 2 }, ...abschnitt(dok, 9));
    if (f === "orte") b.push({ h: "Lage in den einzelnen Orten", stufe: 2 }, ...abschnitt(dok, 2));
  }
  b.push({ p: "Musterplan zur Vorbereitung, kein Lagebild. Zahlen sind Schätzungen aus Gefahrenkarten, Datenbasis und Planungswerten. Orte, Kräfte und Betriebe sind Vorschläge und nicht vor Ort geprüft.", klein: true });
  const folge = Object.keys(FOKUS_FRAGE).filter(k => !fokus.includes(k)).map(k => FOKUS_FRAGE[k]).slice(0, 4);
  if (e.art === "hq" && plan.stufe !== "hqextrem") folge.push("Und bei extremem Hochwasser?");
  return { name: "plan", quelle: "Einsatzplan (Muster)", bloecke: b, folge, dok,
    knoepfe: [{ text: "Plan öffnen", ziel: ["einsatzplan", { id: e.id }] }, { text: "PDF dieses Plans", pdf: dok }],
    kontext: { planId: e.id, planStufe: plan.stufe, zuletzt: "plan", ort: e.ags.length === 1 ? { ags: e.ags[0], name: e.ort || plan.gebietName } : undefined, vg: e.vg || undefined } };
}

// ---------------------------------------------------------------- Versorgungsbedarf für eine genannte Personenzahl
export async function bedarfAntwort(frage) {
  const t = norm(frage);
  if (PLAN_BEZUG.test(t)) return null;
  const sache = /(trinkwasser|\bwasser\b|verpflegung|\bessen\b|mahlzeit|getraenk|toilette|feldbett|versorgungsbedarf|notunterkunft|betreuungsplaetze|bedarf)/.test(t);
  const pm = /(\d[\d.]*)\s*(personen|menschen|einwohner\w*|betroffene\w*|leute|bewohner\w*|evakuierte\w*|einsatzkraefte\w*|kraefte\w*|helfer\w*)/.exec(t);
  if (!sache || !(pm || /(wie ?viel|bedarf|brauchen wir|benoetigen wir|rechne|berechne)/.test(t))) return null;
  if (!pm && (EREIGNIS.some(e => e.re.test(t)) || orteErkennen(frage).length || /aufgabe|#\d/.test(t))) return null;   // dann antwortet der Einsatzplan oder die Aufgabe
  const quelle = "Versorgungsbedarf (Planungswerte)";
  if (!pm) return { name: "bedarf", quelle, bloecke: [{ p: "Für wie viele Personen und für wie viele Tage soll ich rechnen? Bitte die Zahl nennen, zum Beispiel:" }], folge: ["Versorgungsbedarf für 50 Personen für 1 Tag", "Versorgungsbedarf für 200 Personen für 2 Tage", "Versorgungsbedarf für 500 Personen für 3 Tage"], kontext: {} };
  const personen = Math.max(1, +pm[1].replace(/\./g, "")), tage = Math.max(1, Math.min(60, +(/(\d+)\s*tag/.exec(t)?.[1] || 1)));
  const kraefte = /kraefte|helfer/.test(pm[2]);
  const z = PW.zahl, ann = id => PW.bestaetigt(id) ? "" : " (Annahme, nicht bestätigt)", st = id => PW.wert(id)?.status === "gesetzt" ? "gesetzt" : PW.bestaetigt(id) ? "bestätigt" : "Annahme", tg = `${tage} ${tage === 1 ? "Tag" : "Tage"}`;
  const { saetze } = await import("./kosten.js");
  const satz = (saetze().mahlzeiten || []).reduce((s, m) => s + (+m.satz || 0), 0);
  const zeilen = [
    ["Trinkwasser (Notversorgung)", `${n0(personen * z("trinkwasserNot") * tage)} Liter`, `${n0(personen)} Personen × ${dez(z("trinkwasserNot"))} Liter je Person und Tag${ann("trinkwasserNot")} × ${tg}`, st("trinkwasserNot")],
    ["Getränke zur Ausgabe", `${n0(personen * z("getraenk") * tage)} Liter`, `${n0(personen)} Personen × ${dez(z("getraenk"))} Liter je Person und Tag${ann("getraenk")} × ${tg}`, st("getraenk")],
    ["Mahlzeiten", `${n0(personen * z("mahlzeiten") * tage)} Mahlzeiten`, `${n0(personen)} Personen × ${dez(z("mahlzeiten"))} Mahlzeiten je Tag${ann("mahlzeiten")} × ${tg}`, st("mahlzeiten")],
    ...(kraefte ? [] : [
      ["Fläche in der Unterkunft", `${n0(personen * z("flaecheJePerson"))} m²`, `${n0(personen)} Personen × ${dez(z("flaecheJePerson"))} m² je Person${ann("flaecheJePerson")}`, st("flaecheJePerson")],
      ["Toiletten", mz(auf(personen / Math.max(1, z("personenJeToilette"))), "Toilette", "Toiletten"), `${n0(personen)} Personen ÷ ${dez(z("personenJeToilette"))} Personen je Toilette${ann("personenJeToilette")}`, st("personenJeToilette")],
      ["Busfahrten, falls alle gefahren werden", mz(auf(personen / Math.max(1, z("plaetzeJeBus"))), "Busfahrt", "Busfahrten"), `${n0(personen)} Personen ÷ ${dez(z("plaetzeJeBus"))} Plätze je Bus${ann("plaetzeJeBus")}`, st("plaetzeJeBus")]]),
    satz ? ["Kosten der Verpflegung (netto, Planungssatz)", `${n0(personen * satz * tage)} €`, `${n0(personen)} Personen × ${dez(satz)} € je Person und Tag × ${tg} (Kostensätze dieses Arbeitsplatzes)`, "Planungssatz"] : null].filter(Boolean);
  return { name: "bedarf", quelle, bloecke: [{ p: `Versorgungsbedarf für ${n0(personen)} ${kraefte ? "Einsatzkräfte" : "Personen"} für ${tg}`, fett: true },
    { tabelle: { kopf: ["Posten", "Menge", "Rechenweg", "Stand"], anteile: [24, 18, 44, 14], zeilen } },
    { p: "Gesetzt ist nur die Trinkwassernotversorgung (15 Liter je Person und Tag). Alle anderen Planungswerte sind Annahmen des Programms, bis der Katastrophenschutz des Kreises sie bestätigt (Seite „Einsatzpläne“, Kasten Planungswerte). Verpflegung für Betroffene und Einsatzkräfte bitte getrennt rechnen.", klein: true }],
    folge: [tage < 3 ? `Versorgungsbedarf für ${personen} Personen für ${tage + 1} Tage` : null, "Catering und Großküchen im Landkreis", "Welche Hallen eignen sich als Notunterkunft?", kraefte ? null : `Versorgungsbedarf für ${Math.max(10, Math.round(personen / 10))} Einsatzkräfte für ${tg}`].filter(Boolean),
    knoepfe: [{ text: "Planungswerte ansehen", ziel: ["einsatzplan"] }], kontext: {} };
}

// ---------------------------------------------------------------- Stabspersonal und Schichtplan
const PERSONAL_RE = /wer hat (\w+ ){0,3}dienst|hat (jetzt|gerade|heute|morgen|aktuell) dienst|stabspersonal|stabsmitglied|mitglieder des stabes|schichtplan|\bschicht(en)?\b|dienst hat|im dienst|eingeteilt|abloesung|abloest|besetzung|besetzt|wer ist (jetzt|heute|morgen|gerade) |verfuegbar|abwesend|stabsbesetzung|einsatzplanung/;
export async function personalAntwort(frage) {
  const t = norm(frage), mitgl = await P.mitglieder();
  const person = mitgl.find(m => { const w = norm(m.name).split(/[^a-z0-9]+/).filter(x => x.length > 2); return w.length && (t.includes(norm(m.name)) || (w.length > 1 && t.includes(w.at(-1)) && /telefon|nummer|mail|erreich|dienst|schicht|eingeteilt|wer ist|wann/.test(t))); });
  if (!person && !PERSONAL_RE.test(t)) return null;
  if (/aufgabe|#\d/.test(t) && !person) return null;
  const quelle = "Stabspersonal und Schichtplan", knoepfe = [{ text: "Stabspersonal öffnen", ziel: ["personal"] }];
  if (!mitgl.length) return { name: "personal", quelle, bloecke: [{ p: "Im Stabspersonal ist noch niemand hinterlegt. Die Mitglieder des Stabes werden im Menü Stab › Stabspersonal einzeln oder als Liste (CSV) eingetragen. Danach kann ich sagen, wer Dienst hat, wer verfügbar ist und wo der Schichtplan Lücken hat." }], folge: ["Wie lege ich Mitglieder des Stabes an?"], knoepfe, kontext: {} };
  const lageId = aktiveLageId(), liste = lageId ? await P.schichten(lageId) : [], akt = liste.filter(s => s.status !== "ausgefallen"), jetzt = new Date();
  const b = [], folge = [];
  const zeile = s => `${datumZeit(s.von)} bis ${uhr(s.bis)}, ${einheitName(s.einheit)}${s.status !== "geplant" ? " (" + s.status + ")" : ""}`;
  const einheit = EINHEITEN.find(e => new RegExp(`\\b(${norm(e.kurz || e.id)}|${norm(e.name).split(/[ ,]+/)[0]})\\b`).test(t) && e.id !== "LAGE") || (/\beinheit lage\b|lage und dokumentation/.test(t) ? EINHEITEN.find(e => e.id === "LAGE") : null);
  if (person) {
    const eigene = akt.filter(s => s.mitgliedId === person.id).sort((a, c) => a.von.localeCompare(c.von));
    b.push({ p: { text: person.name, fett: true, blatt: "m/" + person.id } }, { kv: [["Stabseinheit", einheitWert(person.einheit, einheitName(person.einheit))], ["Kann auch eingesetzt werden in", (person.weitereEinheiten || []).map(einheitName).join(", ")], ["Aufgabe im Stab", [person.rolle, person.leitung ? "kann die Einheit leiten" : ""].filter(Boolean).join(", ")],
      ["Telefon dienstlich", telWert(person.telefonDienst)], ["Mobil dienstlich", telWert(person.mobilDienst)], ["E-Mail", mailWert(person.email)], ["Qualifikationen", person.qualifikationen], ["Anfahrt zum Stabsraum", person.anfahrtMin ? person.anfahrtMin + " Minuten" : ""], ["Verfügbarkeit", P.verfuegbarText(person)]].filter(x => x[1]) });
    b.push(eigene.length ? { liste: eigene.map(zeile) } : { p: lageId ? "In dieser Lage nicht eingeteilt." : "Ohne aktive Lage gibt es keinen Schichtplan.", klein: true });
    b.push({ p: "Private Rufnummern zeige ich nicht an. Sie stehen nur in der Maske der Person.", klein: true });
    folge.push("Wer hat jetzt Dienst?", `Wer ist in der Einheit ${einheitName(person.einheit).split(/[ ,]/)[0]} verfügbar?`);
    return { name: "personal", quelle, bloecke: b, folge, knoepfe: [...knoepfe, { text: "Person öffnen", ziel: ["personal", { mitgliedId: person.id }] }], kontext: {} };
  }
  if (/verfuegbar|abwesend|wer kann|wer steht/.test(t)) {
    const l = mitgl.filter(m => !einheit || P.passt(m, einheit.id));
    b.push({ p: `Verfügbarkeit${einheit ? " in " + einheit.name : " im Stab"}: ${l.filter(m => P.verfuegbarText(m).startsWith("verfügbar")).length} von ${l.length} verfügbar`, fett: true },
      { tabelle: { kopf: ["Name", "Einheit", "Telefon dienstlich", "Anfahrt", "Verfügbarkeit"], anteile: [26, 22, 22, 10, 20], zeilen: l.sort((a, c) => (+a.anfahrtMin || 999) - (+c.anfahrtMin || 999)).map(m => [{ text: m.name, fett: true, blatt: "m/" + m.id }, einheitWert(m.einheit, einheitName(m.einheit)), telWert(m.mobilDienst || m.telefonDienst) || "fehlt", m.anfahrtMin ? m.anfahrtMin + " min" : "", P.verfuegbarText(m)]) } });
    folge.push("Wer hat jetzt Dienst?", "Wo hat der Schichtplan Lücken?");
    return { name: "personal", quelle, bloecke: b, folge, knoepfe, kontext: {} };
  }
  if (!lageId) return { name: "personal", quelle, bloecke: [{ p: `Im Stabspersonal sind ${mz(mitgl.length, "Mitglied", "Mitglieder")} hinterlegt. Einen Schichtplan gibt es erst mit einer aktiven Lage.` }], folge: ["Wer ist jetzt verfügbar?"], knoepfe, kontext: {} };
  const einst = P.planEinstellung(lageId), fenster = P.zeitfenster(einst), befunde = P.pruefen(mitgl, liste, fenster);
  if (/lueck|unbesetzt|nicht besetzt|fehlt|pruef|problem/.test(t)) {
    b.push({ p: befunde.length ? `Prüfung des Schichtplans: ${mz(befunde.length, "Befund", "Befunde")}` : "Der Schichtplan hat keine Lücken und keine Verstöße gegen die Planungswerte.", fett: true });
    if (befunde.length) b.push({ liste: befunde.slice(0, 14).map(x => x.text) });
    folge.push("Wer ist jetzt verfügbar?", "Wer hat jetzt Dienst?");
    return { name: "personal", quelle, bloecke: b, folge, knoepfe: [{ text: "Schichtplan öffnen", ziel: ["personal", { teil: "plan" }] }], kontext: {} };
  }
  // Wer hat Dienst: laufende und nächste Schicht je Einheit
  const naechste = /naechste|abloesung|abloest|morgen|danach|spaeter/.test(t);
  const lauf = fenster.find(f => new Date(f.von) <= jetzt && jetzt < new Date(f.bis)), danach = fenster.find(f => new Date(f.von) > jetzt);
  const f = naechste ? danach : (lauf || danach);
  if (!akt.length || !f) { b.push({ p: akt.length ? "Der Schichtplan dieser Lage ist abgelaufen. Bitte unter Stabspersonal neue Schichten planen." : "Für diese Lage ist noch niemand eingeteilt. Unter Stab › Stabspersonal lässt sich der Schichtplan mit einem Klick vorschlagen." }); return { name: "personal", quelle, bloecke: b, folge: ["Wer ist jetzt verfügbar?"], knoepfe: [{ text: "Schichtplan öffnen", ziel: ["personal", { teil: "plan" }] }], kontext: {} }; }
  const eh = einheit ? [einheit] : EINHEITEN;
  b.push({ p: `${f === lauf ? "Laufende Schicht" : "Nächste Schicht"} ${f.nr}: ${datumZeit(f.von)} bis ${uhr(f.bis)}`, fett: true },
    { tabelle: { kopf: ["Einheit", "Eingeteilt", "Telefon dienstlich"], anteile: [34, 36, 30], zeilen: eh.map(e => { const l = P.inFenster(akt, f, e.id); const m = l.map(s => mitgl.find(x => x.id === s.mitgliedId)); return [einheitWert(e.id, e.name), l.length ? { teile: l.flatMap((s, i) => [i ? "\n" : "", m[i] ? { text: m[i].name, blatt: "m/" + m[i].id } : (s.name || "")]) } : { text: "nicht besetzt", farbe: "#b00014" }, { teile: m.flatMap((x, i) => [i ? "\n" : "", telWert(x?.mobilDienst || x?.telefonDienst) || ""]) }]; }) } });
  const leer = eh.filter(e => !P.inFenster(akt, f, e.id).length);
  if (leer.length) b.push({ hinweis: `Nicht besetzt: ${leer.map(e => e.name).join(", ")}.`, art: "rot" });
  folge.push(f === lauf && danach ? "Wer ist für die nächste Schicht eingeteilt?" : "Wer hat jetzt Dienst?", "Wo hat der Schichtplan Lücken?", "Wer ist jetzt verfügbar?");
  return { name: "personal", quelle, bloecke: b, folge, knoepfe: [{ text: "Schichtplan öffnen", ziel: ["personal", { teil: "plan" }] }], kontext: {} };
}

// ---------------------------------------------------------------- Hochwassergefahr je Ort und Einrichtung
const GEFAHR_RE = /hochwassergebiet|ueberschwemmungsgebiet|gefahrenflaeche|gefahrenkarte|hochwassergefahr|ueberflutungsflaeche|im hochwasser|ueberflutet|ueberschwemmt|wassertiefe|wie tief|wie hoch steht|unter wasser|hochwassergefaehrdet/;
const TIEFE_RE = /wie tief|wassertiefe|wie hoch steht|wasserstand am|wasserstand an der|wasserstand bei der/;
const STUFE_NAME = { hq10: "häufiges Hochwasser (HQ10)", hq100: "mittleres Hochwasser (HQ100)", hqextrem: "extremes Hochwasser" };
const stufeText = v => { const s = norm(String(v || "")).replace(/[^a-z0-9]/g, ""); return STUFE_NAME[s] || String(v || ""); };
const cm = v => v == null || v === "" || isNaN(+v) || +v <= 0 ? "" : +v >= 100 ? dez((+v / 100).toFixed(1)) + " m" : Math.round(+v) + " cm";
export function gefahrAntwort(frage, ctx = {}) {
  const t = norm(frage);
  if (!DB.geladen || !(GEFAHR_RE.test(t) || TIEFE_RE.test(t)) || (PLAN_ABSICHT.test(t) && !TIEFE_RE.test(t))) return null;
  const hq = DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || [], wt = new Map((DB.auswertungen?.Wassertiefen_Einrichtungen || []).map(x => [x.kennung, x]));
  const jeKennung = new Map(Object.values(DB.kat).flat().filter(r => r.kennung).map(r => [r.kennung, r]));
  // Frage nach einer bestimmten Einrichtung: "Wie tief steht das Wasser am Altenzentrum ...?"
  const einzeln = TIEFE_RE.test(t) || /unter wasser/.test(t) ? einrichtungFinden(frage, [/hochwasser|wasser|tief|steht|hoch|gebiet|liegt|gefahr|ueberflut/], null, { nurBeste: true }).filter(r => r.kennung).slice(0, 3) : [];
  if (einzeln.length) {
    const b = [];
    for (const r of einzeln) {
      const x = hq.find(y => y.kennung === r.kennung), w = wt.get(r.kennung);
      b.push({ p: { teile: [eintragWert(r, { fett: true }), { text: `, ${r.ortsgemeinde || r.ort || ""}`, fett: true }] } }, { kv: [["In Hochwassergefahrenfläche", x ? hqLage(x).text + (hqLage(x).drin ? " (nach der Kartenposition der Einrichtung)" : "") : "nein (laut Gefahrenkarte an der Kartenposition)"],
        ["Wassertiefe bei häufigem Hochwasser (HQ10)", w ? cm(w.hq10_cm) || "an der Kartenposition keine" : "nicht abgefragt"], ["Wassertiefe bei mittlerem Hochwasser (HQ100)", w ? cm(w.hq100_cm) || "an der Kartenposition keine" : "nicht abgefragt"], ["Wassertiefe bei extremem Hochwasser", w ? cm(w.hqextrem_cm) || "an der Kartenposition keine" : "nicht abgefragt"],
        ["Wassertiefe bei Starkregen (außergewöhnlich, 1 Stunde)", w ? cm(w.sri7_1h_cm) || "keine" : ""], ["Wassertiefe bei Starkregen (extrem, 1 Stunde)", w ? cm(w.sri10_1h_cm) || "keine" : ""], ["Erreichbarkeit", kontaktWert(r)]].filter(z => z[1]) });
    }
    b.push({ p: "Wassertiefen an der Kartenposition der Einrichtung aus den amtlichen Gefahrenkarten des Landes (Hochwasser und Sturzflut). Am Gebäude selbst kann der Wert abweichen. Maßgeblich ist die Lage vor Ort.", klein: true });
    const r = einzeln[0];
    return { name: "gefahr", quelle: "Hochwassergefahrenkarten und Datenbasis", bloecke: b, folge: [r.ortsgemeinde ? `Welche Einrichtungen in ${r.ortsgemeinde} liegen im Hochwassergebiet?` : null, r.ortsgemeinde ? `Einsatzplan Hochwasser in ${r.ortsgemeinde}` : null].filter(Boolean), knoepfe: [{ text: "Karteikarte öffnen", karte: r }], kontext: {} };
  }
  const orte = orteErkennen(frage), gebiet = gebietErkennen(frage), arten = artenIn(frage);
  const ags = gebiet?.vg ? gebiet.ags : orte.length ? new Set(orte.map(o => o.ags)) : null;
  const gebietName = gebiet?.vg ? `in der Verbandsgemeinde ${gebiet.vg}` : orte.length ? `in ${orte.map(o => o.name).join(", ")}` : "im Landkreis";
  const kats = arten.length ? new Set(arten.flatMap(a => a.a.rows().map(r => r.kennung))) : null;
  const alleZeilen = hq.map(x => ({ x, r: jeKennung.get(x.kennung), w: wt.get(x.kennung) })).filter(z => z.r && (!ags || ags.has(z.r.ags)) && (!kats || kats.has(z.x.kennung)));
  // Nur was in der Fläche liegt, zählt. Einrichtungen bis etwa 50 m daneben werden getrennt genannt.
  let zeilen = alleZeilen.filter(z => hqLage(z.x).drin); const daneben = alleZeilen.filter(z => hqLage(z.x).nah);
  const rg = z => { const s = String(z.x.betroffen_ab || ""); return /^HQ10\b/.test(s) ? 0 : /^HQ100/.test(s) ? 1 : /^HQextrem/.test(s) ? 2 : 3; };
  zeilen.sort((a, c) => (KATEGORIEN[a.r._kat]?.schutz || 9) - (KATEGORIEN[c.r._kat]?.schutz || 9) || rg(a) - rg(c) || String(a.r.name).localeCompare(String(c.r.name), "de"));
  const b = [], geb = (DB.auswertungen?.Gebaeude_Hochwasser_je_Gemeinde || []).filter(g => !ags || ags.has(g.ags));
  const sum = f => geb.reduce((s, g) => s + (+g[f] || 0), 0);
  b.push({ p: `${arten.length ? arten.map(a => a.a.name).join(", ") : "Einrichtungen"} in Hochwassergefahrenflächen ${gebietName}: ${zeilen.length}`, fett: true });
  if (!arten.length && geb.length) b.push({ kv: [["Gebäude bei häufigem Hochwasser (HQ10)", `${n0(sum("hq10_gebaeude"))}, davon ${n0(sum("hq10_wohngebaeude"))} Wohngebäude`], ["Gebäude bei mittlerem Hochwasser (HQ100)", `${n0(sum("hq100_gebaeude"))}, davon ${n0(sum("hq100_wohngebaeude"))} Wohngebäude`], ["Gebäude bei extremem Hochwasser", `${n0(sum("hqextrem_gebaeude"))}, davon ${n0(sum("hqextrem_wohngebaeude"))} Wohngebäude`]] });
  if (zeilen.length) b.push({ tabelle: { kopf: ["Einrichtung", "Art", "Ort", "betroffen ab", "Wassertiefe HQ100", "Wassertiefe extrem", "Kontakt"], anteile: [22, 14, 12, 14, 9, 9, 20], zeilen: zeilen.slice(0, 60).map(z => [eintragWert(z.r, { fett: (KATEGORIEN[z.r._kat]?.schutz || 9) <= 2 }), KATEGORIEN[z.r._kat]?.label || z.x.kategorie, gemeindeWert(z.r.ags, z.r.ortsgemeinde) || z.r.ort || "", stufeText(z.x.betroffen_ab), cm(z.w?.hq100_cm), cm(z.w?.hqextrem_cm), kontaktWert(z.r)]) } });
  else b.push({ p: ags ? "In der Auswertung der Gefahrenkarten liegt dort keine erfasste Einrichtung dieser Art in einer Überflutungsfläche. Das gilt nur für Einrichtungen mit Kartenposition." : "Keine Treffer." });
  if (zeilen.length > 60) b.push({ p: `Gezeigt sind 60 von ${zeilen.length}. Bitte auf einen Ort oder eine Art eingrenzen.`, klein: true });
  if (daneben.length) {
    daneben.sort((a, c) => (KATEGORIEN[a.r._kat]?.schutz || 9) - (KATEGORIEN[c.r._kat]?.schutz || 9) || String(a.r.name).localeCompare(String(c.r.name), "de"));
    b.push({ h: `Nicht in der Fläche, aber bis etwa 50 m daneben: ${daneben.length}`, stufe: 2 });
    if (ags || arten.length) b.push({ tabelle: { kopf: ["Einrichtung", "Art", "Ort", "Kontakt"], anteile: [34, 20, 18, 28], zeilen: daneben.slice(0, 30).map(z => [eintragWert(z.r), KATEGORIEN[z.r._kat]?.label || z.x.kategorie, gemeindeWert(z.r.ags, z.r.ortsgemeinde) || z.r.ort || "", kontaktWert(z.r)]) } });
    b.push({ p: `Diese Einrichtungen liegen neben der Fläche des extremen Hochwassers. Sie zählen nicht als überflutet, können aber über Zufahrt, Keller oder Versorgung betroffen sein.${ags || arten.length ? (daneben.length > 30 ? ` Gezeigt sind 30 von ${daneben.length}.` : "") : " Für die Liste bitte einen Ort oder eine Art nennen."}`, klein: true });
  }
  b.push({ p: "Grundlage: amtliche Hochwassergefahrenkarten des Landes (Flächen HQ10, HQ100, HQextrem) und Wassertiefen an der Kartenposition der Einrichtung. Gebäudezahlen sind eine Obergrenze (Umriss berührt die Fläche). Maßgeblich ist die Lage vor Ort.", klein: true });
  const ort = orte[0], folge = [];
  if (ort) folge.push(`Einsatzplan Hochwasser in ${ort.name}`, `Hallen in ${ort.name} und 10 km Umkreis`);
  else folge.push("Pflegeheime im Hochwassergebiet", "Kitas und Schulen im Hochwassergebiet", "Versorger und Anlagen im Hochwassergebiet");
  if (zeilen.some(z => z.r._kat === "PFL")) folge.push("Wo sind Betreuungsstellen außerhalb der Gefahrenfläche?");
  return { name: "gefahr", quelle: "Hochwassergefahrenkarten und Datenbasis", bloecke: b, folge: folge.slice(0, 4), knoepfe: [{ text: "Karte öffnen", ziel: ["karte"] }], kontext: ort ? { ort: { ags: ort.ags, name: ort.name } } : {} };
}

// ---------------------------------------------------------------- Betriebe mit Gerät und Material rund um einen Ort
// "Welche Betriebe können in Betzdorf helfen?": Übersicht der Betriebsdatenbank nach Art des Geräts, im Ort und im Umkreis
export function betriebeAntwort(frage, ctx = {}) {
  const t = norm(frage);
  if (!DB.geladen || !/(welche|was fuer) (betriebe|firmen|unternehmen)|(betriebe|firmen|unternehmen) (koennen|in|im|rund|aus|mit geraet)|wer kann (uns |mir )?helfen|betriebsdatenbank|geraet und material/.test(t) || artenIn(frage).length) return null;
  const o = orteErkennen(frage)[0] || ctx.ort || null, g = o ? gemeinde(o.ags) : null, radius = Math.min(60, +(/(\d+)\s*km/.exec(t)?.[1] || 10));
  const btr = (DB.kat.BTR || []).filter(r => r.ressourcenart && r.pruefstatus !== "aufgehoben");
  const mitte = g ? [g.lat, g.lon] : null, km = r => r._lat == null || !mitte ? null : Math.hypot((r._lat - mitte[0]) * 111.2, (r._lon - mitte[1]) * 111.2 * Math.cos(mitte[0] * Math.PI / 180));
  const gruppen = new Map();
  for (const r of btr) { const d = km(r); if (o && r.ags !== o.ags && (d == null || d > radius)) continue; if (!gruppen.has(r.ressourcenart)) gruppen.set(r.ressourcenart, []); gruppen.get(r.ressourcenart).push({ r, d, imOrt: o ? r.ags === o.ags : false }); }
  const zeilen = [...gruppen].sort((a, b) => b[1].length - a[1].length).map(([art, l]) => { l.sort((a, b) => (b.imOrt - a.imOrt) || (a.d ?? 99) - (b.d ?? 99)); const erreichbar = l.filter(x => x.r.telefon || x.r.funktions_email || x.r.email); const naechste = (erreichbar.length ? erreichbar : l).slice(0, 2);
    return [{ text: art, fett: true }, o ? String(l.filter(x => x.imOrt).length) : "", String(l.length), naechste.map(x => `${x.r.name}${x.r.telefon ? ", " + x.r.telefon : ""}${x.d != null && !x.imOrt ? ` (${dez(x.d.toFixed(1))} km)` : ""}`).join("\n")]; });
  const frageZu = art => { const a = ARTEN.find(x => x.rows !== undefined && x.re.test(norm(art))); return a ? `${a.name.split(/[,(]/)[0].trim()}${o ? ` in ${o.name} und ${radius} km Umkreis` : " im Landkreis"}` : null; };
  return { name: "betriebe", quelle: "Betriebsdatenbank (Unternehmen mit Gerät und Material)", bloecke: [{ p: o ? `Betriebe mit Gerät und Material in ${o.name} und im Umkreis von ${radius} km: ${zeilen.reduce((s, z) => s + +z[2], 0)}` : `Betriebe mit Gerät und Material im Landkreis: ${btr.length}`, fett: true },
    { tabelle: { kopf: ["Gerät, Material, Leistung", o ? "im Ort" : "", o ? `bis ${radius} km` : "im Kreis", "Nächste mit Telefon"].filter((k, i) => o || i !== 1), anteile: o ? [34, 8, 10, 48] : [40, 12, 48], rechts: o ? [1, 2] : [1], zeilen: zeilen.map(z => o ? z : [z[0], z[2], z[3]]) } },
    { p: "Aus der Unternehmensdatenbank des Kreises. Gerätebestand, Verfügbarkeit und Erreichbarkeit außerhalb der Geschäftszeit sind nicht erfasst und telefonisch zu klären. Es bestehen keine hinterlegten Verträge. Entfernung als Luftlinie.", klein: true }],
    folge: [...gruppen.keys()].slice(0, 12).map(frageZu).filter(Boolean).slice(0, 4), knoepfe: [{ text: "Anforderungen, Kosten öffnen", ziel: ["anforderungen"] }], kontext: o ? { ort: { ags: o.ags, name: o.name } } : {} };
}

// ---------------------------------------------------------------- Welche Stabseinheit ist zuständig?
// Themen je Stabseinheit (Arbeitshilfe des Programms, abgeleitet aus den Aufgabenbeschreibungen der Einheiten)
const THEMEN = [
  { id: "VERSORG", re: /trinkwasser|wasserversorg|wasserwerk|strom|netzbetreiber|notstrom|aggregat|telekommunikation|mobilfunk|festnetz|kraftstoff|treibstoff|tankstelle|heizoel|gasversorg|geraet|bagger|radlader|unternehm|betrieb|firm|logistik|transport|sandsa|baustoff|material|forst/ },
  { id: "GESUND", re: /pflege|heim|krankenhaus|klinik|arzt|aerzt|gesundheit|betreuung|unterbring|notunterk|unterkunft|verpflegung|kita|kinder|schule|schueler|behinder|sozial|medikament|apothek|dialyse|beatm|hilfsbeduerftig|evakuierte/ },
  { id: "PRESSE", re: /presse|warnung der bevoelkerung|bevoelkerung (warnen|informier)|buergertelefon|medien|pressemitteilung|warn-?app|durchsage|oeffentlichkeit|internetseite|hotline/ },
  { id: "ORDNUNG", re: /sperrung|strasse|verkehr|umleitung|evakuierung|raeumung|ordnung|sicherheit|katastrophenschutz|feuerwehr|absperr|bruecke|pluender|betretungsverbot|allgemeinverfuegung/ },
  { id: "UMWELT", re: /gewaesser|pegel|deich|gefahrstoff|oelschaden|oelsperre|tier|vieh|landwirt|veterinaer|klaeranlage|abwasser|umwelt|seuche|kadaver|altlast|talsperre/ },
  { id: "LAGE", re: /lagebild|lagekarte|lagebericht|tagebuch|meldung|dokumentation|lagevortrag|lagebesprechung/ },
  { id: "INNEN", re: /personal|schicht|abloesung|\bit\b|rechner|beschaffung|vertrag|kosten|rechnung|finanz|stabsraum|vergabe|bestellung/ },
  { id: "VERB", re: /verbindung|einsatzleitung|verbandsgemeinde|polizei|bundeswehr|thw|nachbarkreis|hilfsorganisation/ },
  { id: "LTG", re: /entscheid|freigabe|prioritaet|katastrophenfall|feststellung|gesamtleitung/ },
];
export function zustaendigAntwort(frage) {
  const t = norm(frage);
  if (!/zustaendig|welche einheit|wer kuemmert|wer macht|wer uebernimmt|an wen (wende|gebe|richte)|wessen aufgabe/.test(t)) return null;
  const worte = stichworte(frage).filter(w => !/zustaendig|einheit|kuemmert|macht|uebernimmt|wende|aufgabe/.test(w));
  if (!worte.length) return null;
  const thema = norm(worte.join(" "));
  const punkte = EINHEITEN.map(e => { const text = norm(`${e.name} ${e.zweck} ${(e.funktionen || []).join(" ")}`), tw = text.split(/[^a-z0-9]+/).filter(x => x.length >= 5);
    const p = (THEMEN.find(x => x.id === e.id)?.re.test(thema) ? 3 : 0) + worte.reduce((s, w) => s + (text.includes(w) ? 2 : (w.length > 5 && text.includes(w.slice(0, 5))) || tw.some(x => w.includes(x)) ? 1 : 0), 0);
    return { e, p }; }).filter(x => x.p > 0).sort((a, b) => b.p - a.p).slice(0, 2);
  if (!punkte.length) return null;
  return { name: "zustaendig", quelle: "Stabseinheiten", bloecke: [{ p: `Dafür ist voraussichtlich zuständig: ${punkte[0].e.name}`, fett: true }, { kv: punkte.map(x => [x.e.name, x.e.zweck]) }, { p: { teile: ["Datenblatt der Einheit: ", ...punkte.flatMap((x, i) => [i ? ", " : "", einheitWert(x.e.id, x.e.name)])] }, klein: true }, { p: "Zuordnung nach den Aufgabenbeschreibungen der Einheiten. Im Zweifel entscheidet die Leitung.", klein: true }],
    folge: [`Was macht die Einheit ${punkte[0].e.name.split(/[ ,]/)[0]}?`, "Wer hat jetzt Dienst?"], knoepfe: [{ text: `Anfrage an ${punkte[0].e.kurz || punkte[0].e.id}`, anfrage: punkte[0].e.id }], kontext: {} };
}

// ---------------------------------------------------------------- Gefährdung eines Ortes (Ergänzung zum Ortsprofil)
export function ortGefahrBloecke(ags) {
  const g = (DB.auswertungen?.Gebaeude_Hochwasser_je_Gemeinde || []).find(x => x.ags === ags), sz = DB.szenario?.gemeinden?.[ags], bev = DB.gemeinden.find(x => x.ags === ags);
  const kv = [];
  if (g) kv.push(["Gebäude in Hochwassergefahrenflächen", +g.hqextrem_gebaeude ? `HQ10 ${n0(g.hq10_gebaeude)}, HQ100 ${n0(g.hq100_gebaeude)}, extrem ${n0(g.hqextrem_gebaeude)} (davon Wohngebäude ${n0(g.hqextrem_wohngebaeude)})` : "keine"]);
  if (sz?.hq100_ew_schaetzung) kv.push(["Einwohner in der Fläche HQ100 (Schätzung)", n0(sz.hq100_ew_schaetzung)]);
  if (+bev?._bev?.personen_80plus_geschaetzt) kv.push(["Menschen über 80 Jahre (Schätzung)", n0(bev._bev.personen_80plus_geschaetzt)]);
  return kv.length ? [{ kv }] : [];
}

// ---------------------------------------------------------------- Ergänzungsfragen nach einer Antwort
// treffer: Namen der Antwortteile; daten: was die Teile zurückgegeben haben (Datenbasis-Bezug, Aufgabe, eigene Folgefragen)
export function folgefragen({ treffer, daten = {}, d, gestellt = new Set() }) {
  const f = [];
  for (const x of daten.eigene || []) f.push(x);
  const bz = daten.bezug, a = daten.aufgabe, top = daten.topAufgabe;
  if (bz?.art) {
    const wort = daten.artWort || bz.art;
    if (bz.ort && !bz.radius) f.push(`${wort} in ${bz.ort.name} und 10 km Umkreis`);
    if ((bz.ort || bz.vg) && !bz.betriebe) f.push(`Welche davon liegen im Hochwassergebiet?`);
    if ((bz.ort || bz.vg) && bz.betriebe) f.push(`${wort} im Landkreis`, bz.ort ? `Welche Betriebe können in ${bz.ort.name} helfen?` : null);
    if (bz.ort && !bz.betriebe) f.push(`Wer ist Bürgermeister in ${bz.ort.name}?`);
    if (!bz.ort && !bz.vg && daten.anzahl > 12) for (const o of (daten.lageOrte?.length ? daten.lageOrte : ["Betzdorf", "Altenkirchen (Westerwald)", "Wissen"]).slice(0, 2)) f.push(`${wort} in ${o} und 10 km Umkreis`);
  }
  if (daten.ortsprofil && bz?.ort) f.push(`Welche Einrichtungen in ${bz.ort.name} liegen im Hochwassergebiet?`, `Pflegeheime in ${bz.ort.name}`, `Einsatzplan Stromausfall für ${bz.ort.name}`);
  if (daten.einrichtung && daten.einrichtung._lat != null && !["VER", "AMT"].includes(daten.einrichtung._kat)) f.push(`Wie tief steht das Wasser bei Hochwasser an ${daten.einrichtung.name}?`.replace(/\s+/g, " "));
  if (a) { f.push(`Was fehlt noch bei Aufgabe #${a.nr}?`, `Was kostet Aufgabe #${a.nr}?`); if (daten.aufgabeOrt) f.push(`Welche Betriebe können in ${daten.aufgabeOrt} helfen?`); }
  if (treffer.includes("tun")) { if (top) f.push(`Empfehlung zu Aufgabe #${top.nr}`, `Was fehlt noch bei Aufgabe #${top.nr}?`); f.push("Welche Hinweise gibt es für mich?", "Was kommt auf mich zu?"); }
  if (treffer.includes("getan")) f.push("Was muss ich jetzt tun?", "Was kostet die Lage bisher?");
  if (treffer.includes("vorschau")) f.push("Was muss ich jetzt tun?", "Wie ist der Stand der Lage?");
  if (treffer.includes("stand")) f.push("Welche Aufgaben sind überfällig?", "Wer hat jetzt Dienst?", "Was kostet die Lage bisher?", "Welche Sperrungen gibt es?");
  if (treffer.includes("ueberfaellig")) f.push("Wie ist der Stand der Lage?", "Was muss ich jetzt tun?");
  if (treffer.includes("kosten") && !a) f.push("Wie ist der Stand der Lage?");
  if (treffer.includes("sperrungen")) f.push("Welche Hinweise gibt es für mich?", "Welche Aufgaben sind überfällig?");
  if (treffer.includes("hinweise")) f.push("Was muss ich jetzt tun?", "Welche Sperrungen gibt es?");
  if (treffer.includes("extern")) f.push("Was kommt auf mich zu?", "Wie ist der Stand der Lage?");
  if (treffer.includes("einheit") || treffer.includes("alle")) f.push("Welche Aufgaben sind überfällig?", "Wer hat jetzt Dienst?");
  if (treffer.includes("hilfe") && d?.lageId) f.push("Was muss ich jetzt tun?");
  const aus = [], gesehen = new Set();
  for (const x of f) { const k = norm(x); if (x && !gesehen.has(k) && !gestellt.has(k)) { gesehen.add(k); aus.push(x); } }
  return aus.slice(0, 5);
}
