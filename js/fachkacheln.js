// Fachkacheln für den Arbeitsplatz: Jede Einheit sieht zuerst die Grundinformationen, die sie für ihre Aufgabe braucht.
// Die Leitung erhält den Gesamtüberblick, die Lage den Meldungseingang, die Presse die Veröffentlichungen usw.
// Jede Fachkachel lässt sich über „Ansicht anpassen“ auch an jedem anderen Platz einblenden.
import { h, datumZeit, zeit as uhr, dauerText, kontaktEl, anhaengen, eintragLink, blattLink } from "./util.js";
import { alle } from "./store.js";
import { DB, KATEGORIEN, inGemeinden, gemeindeVonPunkt, orteErkennen, gemeinde } from "./datenbasis.js";
import { EINHEITEN, einheitVon } from "./analyse.js";
import * as A from "./aufgabe.js";
import { aufgabeOeffnen, einheitBadge } from "./aufgabe_fenster.js";
import { aktuell } from "./auswirkungen.js";
import { eur } from "./vorlagen.js";

const leer = t => h("div", { class: "muted kachel-leer" }, t);
const zeige = (seite, opts) => window.stabsportal.zeige(seite, opts);
const knopf = (t, fn, cls = "klein") => h("button", { class: cls, onclick: fn }, t);
const tabelle = (kopf, zeilen) => h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ...kopf.map(x => h("th", {}, x)))), h("tbody", {}, ...zeilen)));
const kennzahlen = liste => h("div", { class: "kennzahlen" }, ...liste.filter(Boolean).map(([w, n, cls]) => h("div", { class: "kennzahl " + (cls || "") }, h("div", { class: "kw" }, w), h("div", { class: "kn" }, n))));
const poi = r => eintragLink(r);

// Zusätzliche Daten der Lage für die Fachkacheln
export async function fachDaten(lageId) {
  const typen = ["meldung", "karteneintrag", "kommunikation", "anforderung", "kapazitaet", "besetzung", "schicht", "bericht", "brueckenstatus", "lagedaten"];
  const [meld, karte, komm, anf, kap, bes, schichten, ber, brst, ld] = await Promise.all(typen.map(t => alle(t, lageId)));
  const mitglieder = await alle("mitglied"), lage = (await alle("lage")).find(l => l.id === lageId) || null;
  return { meld, karte: karte.filter(e => !e.aufgehoben), komm, anf, kap, bes, schichten, ber, brst, ld, mitglieder, lage };
}

// Betroffenes Gebiet einer Lage: Gemeinden aus Meldungen, Orten der Aufgaben, Lagekarte, Titel und Beschreibung
export function lageGebiet(d, f) {
  const ags = new Map(), dazu = (a, woher) => { if (a && DB.geladen && gemeinde(a)) { if (!ags.has(a)) ags.set(a, new Set()); ags.get(a).add(woher); } };
  if (!DB.geladen) return [];
  for (const m of f.meld) { const liste = [].concat(m.ags || []);   // ältere Übungsmeldungen tragen die Gemeinde als einzelnen Schlüssel
    liste.forEach(a => dazu(a, "Meldung")); if (!liste.length) orteErkennen(m.inhalt || "").forEach(o => dazu(o.ags, "Meldung")); }
  for (const a of d.aufg) { if (a.ort?.ags) dazu(a.ort.ags, "Aufgabe"); else if (a.ort?.lat != null) dazu(gemeindeVonPunkt(+a.ort.lat, +a.ort.lon)?.ags, "Aufgabe"); }
  for (const e of f.karte) if (e.punkte?.[0]) dazu(gemeindeVonPunkt(e.punkte[0][0], e.punkte[0][1])?.ags, "Lagekarte");
  if (f.lage) orteErkennen(`${f.lage.titel} ${f.lage.beschreibung || ""}`).forEach(o => dazu(o.ags, "Lage"));
  return [...ags.entries()].map(([a, woher]) => ({ ags: a, name: gemeinde(a).name, woher: [...woher] })).sort((x, y) => x.name.localeCompare(y.name, "de"));
}
const ohneGebiet = k => k.append(leer(DB.geladen ? "Noch kein Ort erkannt. Das Gebiet ergibt sich aus Meldungen, Orten der Aufgaben und Einträgen der Lagekarte." : "Datenbasis nicht geladen (Menü Vorbereitung › Datenbasis)."));

// ---------------------------------------------------------------- Leitung
function gesamt(k, d, f) {
  const alleA = d.aufg, off = alleA.filter(A.offen), hin = aktuell().hinweise || [];
  k.append(kennzahlen([[off.length, "offene Aufgaben aller Einheiten"], [off.filter(a => a.prio === "sofort").length, "davon sofort", off.some(a => a.prio === "sofort") ? "rot" : ""], [off.filter(A.ueberfaellig).length, "überfällig", off.some(A.ueberfaellig) ? "rot" : ""],
    [hin.filter(x => x.stufe >= 3).length, "rote Hinweise", hin.some(x => x.stufe >= 3) ? "rot" : ""], [d.anfragen.filter(q => q.status === "offen").length, "offene Anfragen zwischen Einheiten"], [eur(alleA.filter(a => a.status !== "Verworfen").reduce((s, a) => s + (a.istKosten ?? a.kosten?.netto ?? 0), 0)), "Kosten netto bisher"]]));
  const jetzt = Date.now();
  k.append(tabelle(["Einheit", "besetzt mit", "offen", "überfällig", "erledigt", "rote Hinweise", "Kosten netto", "dringendste offene Aufgabe", ""], EINHEITEN.map(e => {
    const a = alleA.filter(x => A.einheitDer(x) === e.id), o = A.ordnen(a.filter(A.offen)), erste = o[0];
    const da = [...f.schichten.filter(s => s.einheit === e.id && new Date(s.von) <= jetzt && new Date(s.bis) > jetzt).map(s => f.mitglieder.find(m => m.id === s.mitgliedId)?.name), ...f.bes.filter(b => !b.ende && einheitVon(b.funktion)?.id === e.id).map(b => b.name)].filter(Boolean);
    return h("tr", { style: "cursor:pointer", onclick: () => zeige("aufgaben", { umfang: "alle" }) }, h("td", {}, einheitBadge(e.id)), h("td", { class: da.length ? "pers" : "luecke", style: "min-width:7.5em" }, da.length ? [...new Set(da)].flatMap((n, i) => [i ? h("br") : null, n]).filter(Boolean) : h("span", { style: "white-space:nowrap" }, "nicht besetzt")),
      h("td", { class: "re" }, o.length), h("td", { class: "re " + (o.some(A.ueberfaellig) ? "ueberfaellig" : "") }, o.filter(A.ueberfaellig).length), h("td", { class: "re" }, a.length - o.length), h("td", { class: "re" }, hin.filter(x => x.einheiten?.includes(e.id) && x.stufe >= 3).length || ""),
      h("td", { class: "re", style: "white-space:nowrap" }, eur(a.reduce((s, x) => s + (x.istKosten ?? x.kosten?.netto ?? 0), 0))),
      h("td", { style: "min-width:260px" }, erste ? h("a", { href: "#", onclick: ev => { ev.preventDefault(); ev.stopPropagation(); aufgabeOeffnen(erste.id); } }, `#${erste.nr} ${erste.titel.slice(0, 70)}`, h("span", { class: "muted" }, ` · ${A.standKurz(erste)}`)) : h("span", { class: "muted" }, "keine offene Aufgabe")),
      h("td", {}, knopf("PDF", async ev => { ev.stopPropagation(); const [D, P] = await Promise.all([import("./dokumente.js"), import("./pdf.js")]); P.pdfErstellen(await D.einheitDok(e.id)); })));
  })));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Aufgabentafel aller Einheiten", () => zeige("aufgaben", { umfang: "alle" })), knopf("Lagebericht", () => zeige("lagebericht")), knopf("Einsatzplanung", () => zeige("personal", { teil: "plan" }))));
}

function entscheid(k, d, f) {
  const ent = A.ordnen(d.aufg.filter(a => A.offen(a) && a.vorlage === "entscheidung")), entw = f.komm.filter(x => x.status === "Entwurf"), abgel = d.anfragen.filter(q => ["abgelehnt", "Rückfrage"].includes(q.status)).slice(-6).reverse();
  const sofortUeber = d.aufg.filter(a => A.ueberfaellig(a) && a.prio === "sofort");
  if (!ent.length && !entw.length && !abgel.length && !sofortUeber.length) { k.append(leer("Derzeit liegt nichts zur Entscheidung oder Freigabe vor.")); return; }
  const block = (titel, zeilen) => { if (zeilen.length) { k.append(h("div", { class: "gruppe-titel" }, `${titel} (${zeilen.length})`)); zeilen.forEach(z => k.append(z)); } };
  block("Entscheidungen, die herbeizuführen sind", ent.map(a => h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => aufgabeOeffnen(a.id) }, einheitBadge(A.einheitDer(a), true), h("span", {}, h("b", {}, `#${a.nr} `), a.titel, h("span", { class: "muted" }, ` · ${A.standKurz(a)}${a.frist ? " · Frist " + datumZeit(a.frist) : ""}`)))));
  block("Texte, die auf Freigabe warten", entw.map(x => h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => zeige("kommunikation") }, h("span", { class: "badge lw-art" }, x.art?.label || x.art || "Text"), h("span", {}, x.titel || String(x.text || "").slice(0, 80), h("span", { class: "muted" }, ` · Entwurf ${x.zeit ? uhr(x.zeit) : ""}${x.von ? " von " + x.von : ""}`)))));
  block("Überfällige Sofort-Aufgaben", sofortUeber.map(a => h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => aufgabeOeffnen(a.id) }, einheitBadge(A.einheitDer(a), true), h("span", {}, h("b", {}, `#${a.nr} `), a.titel, h("span", { class: "ueberfaellig" }, ` · überfällig seit ${dauerText(a.frist)}`)))));
  block("Abgelehnte Anfragen und Rückfragen zwischen Einheiten", abgel.map(q => h("div", { class: "lw-zeile" }, h("span", { class: "badge b-sofort" }, q.status), h("span", {}, `${A.einheitName(q.von)} an ${A.einheitName(q.an)}: ${q.titel}`, q.grund ? h("span", { class: "muted" }, ` · ${q.grund}`) : null))));
}

function besetzung(k, d, f) {
  const jetzt = Date.now(), in4h = jetzt + 4 * 3600e3;
  const zeilen = EINHEITEN.map(e => {
    const lauf = f.schichten.filter(s => s.einheit === e.id && new Date(s.von) <= jetzt && new Date(s.bis) > jetzt), folgt = f.schichten.filter(s => s.einheit === e.id && new Date(s.von) > jetzt).sort((a, b) => a.von.localeCompare(b.von));
    const gemeldet = f.bes.filter(b => !b.ende && einheitVon(b.funktion)?.id === e.id);
    const name = s => f.mitglieder.find(m => m.id === s.mitgliedId)?.name || "?";
    const endet = lauf.map(s => new Date(s.bis).getTime()).sort()[0];
    return h("tr", {}, h("td", {}, einheitBadge(e.id, true)),
      h("td", { class: lauf.length || gemeldet.length ? "" : "luecke" }, [...new Set([...lauf.map(name), ...gemeldet.map(b => b.name)])].join(", ") || "nicht besetzt"),
      h("td", { class: endet && endet < in4h && !folgt.some(s => new Date(s.von) <= endet) ? "ueberfaellig" : "" }, endet ? `bis ${uhr(new Date(endet).toISOString())}` : "–"),
      h("td", {}, folgt[0] ? `${name(folgt[0])} ab ${datumZeit(folgt[0].von)}` : h("span", { class: "muted" }, "keine Ablösung geplant")));
  });
  k.append(tabelle(["Einheit", "jetzt im Dienst", "Schicht endet", "Ablösung"], zeilen),
    h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Einsatzplanung öffnen", () => zeige("personal", { teil: "plan" })), knopf("Stabspersonal", () => zeige("personal")), knopf("An- und Abmeldung", () => zeige("stabsbetrieb"))),
    h("div", { class: "muted" }, "Quelle: Einsatzplan (Menü Stab › Stabspersonal) und Anmeldungen im Stabsbetrieb."));
}

// ---------------------------------------------------------------- Lage und Dokumentation
function meldungen(k, d, f) {
  const m = f.meld.slice().sort((a, b) => (b.zeit || "").localeCompare(a.zeit || "")), unb = m.filter(x => x.verlaesslichkeit !== "bestätigt");
  k.append(kennzahlen([[m.length, "Meldungen"], [unb.length, "nicht bestätigt", unb.length ? "gelb" : ""], [m[0] ? dauerText(m[0].zeit) : "–", "seit der letzten Meldung"]]));
  if (!m.length) k.append(leer("Noch keine Meldung erfasst."));
  for (const x of m.slice(0, 8)) k.append(h("div", { class: "lw-zeile" }, h("span", { class: "g-zeit" }, uhr(x.zeit)), h("span", { class: "badge " + (x.verlaesslichkeit === "bestätigt" ? "st-Abgeschlossen" : "st-InKlaerung") }, x.verlaesslichkeit || "unbestätigt"), h("span", {}, String(x.inhalt || "").slice(0, 160), x.quelle ? h("span", { class: "muted" }, ` (${x.quelle})`) : null)));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Meldung erfassen und auswerten", () => zeige("lage"), "klein primaer"), knopf("Lagewissen", () => zeige("lagewissen"))));
}

function lagekarteKachel(k, d, f) {
  const e = f.karte.slice().sort((a, b) => (b.zeit || b.erstellt || "").localeCompare(a.zeit || a.erstellt || "")), ohne = e.filter(x => !x.notiz);
  if (!e.length) { k.append(leer("Auf der Lagekarte ist nichts eingetragen.")); k.append(knopf("Karte öffnen", () => zeige("karte"))); return; }
  k.append(kennzahlen([[e.length, "geltende Einträge"], [e.filter(x => x.art === "sperrung").length, "Sperrungen"], [ohne.length, "ohne Beschreibung", ohne.length ? "gelb" : ""]]));
  k.append(tabelle(["Zeit", "Eintrag", "Beschreibung", "von"], e.slice(0, 12).map(x => h("tr", { style: "cursor:pointer", onclick: () => zeige("karte", { eintrag: x.id }) }, h("td", { style: "white-space:nowrap" }, uhr(x.zeit || x.erstellt)), h("td", {}, h("b", {}, x.name || x.art)), h("td", { class: x.notiz ? "" : "luecke" }, x.notiz || "Beschreibung fehlt"), h("td", {}, x.von || "")))));
}

function bericht(k, d, f) {
  const b = f.ber.filter(x => x.art === "Lagebericht").sort((a, c) => (c.zeit || "").localeCompare(a.zeit || ""))[0];
  const seit = b ? f.meld.filter(m => m.zeit > b.zeit).length + d.aufg.filter(a => (a.erledigt || "") > b.zeit).length : null;
  k.append(kennzahlen([[b ? "Nr. " + b.nr : "–", "letzter Lagebericht"], [b ? dauerText(b.zeit) : "–", "seit dem letzten Bericht"], [seit ?? "–", "neue Meldungen und Abschlüsse seitdem", seit > 5 ? "gelb" : ""],
    [f.lage?.naechsteBesprechung ? datumZeit(f.lage.naechsteBesprechung) : "–", "nächste Lagebesprechung"]]));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf(b ? "Lagebericht fortschreiben" : "Ersten Lagebericht erstellen", () => zeige("lagebericht"), "klein primaer"), knopf("Stabstagebuch", () => zeige("logbuch"))));
}

// ---------------------------------------------------------------- Presse
function texte(k, d, f) {
  const t = f.komm.slice().sort((a, b) => (b.zeit || "").localeCompare(a.zeit || "")), entw = t.filter(x => x.status === "Entwurf"), frei = t.filter(x => x.status === "Freigegeben");
  k.append(kennzahlen([[entw.length, "Entwürfe", entw.length ? "gelb" : ""], [frei.length, "freigegeben"], [frei[0] ? dauerText(frei[0].freigabe?.zeit || frei[0].zeit) : "–", "seit der letzten Veröffentlichung"]]));
  if (!t.length) k.append(leer("Noch kein Text angelegt."));
  for (const x of t.slice(0, 8)) k.append(h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => zeige("kommunikation") }, h("span", { class: "g-zeit" }, uhr(x.freigabe?.zeit || x.zeit)), h("span", { class: "badge " + (x.status === "Freigegeben" ? "st-Abgeschlossen" : "st-InKlaerung") }, x.status), h("span", {}, `${x.art?.label || x.art || "Text"}: ${x.titel || String(x.text || "").slice(0, 70)}`)));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Warnung oder Pressetext erstellen", () => zeige("kommunikation"), "klein primaer")));
}

function fakten(k, d, f) {
  const best = f.meld.filter(m => m.verlaesslichkeit === "bestätigt").sort((a, b) => (b.zeit || "").localeCompare(a.zeit || "")), unb = f.meld.filter(m => m.verlaesslichkeit !== "bestätigt");
  const fertig = d.aufg.filter(a => a.status === "Abgeschlossen" && a.ergebnis).sort((a, b) => (b.erledigt || "").localeCompare(a.erledigt || ""));
  k.append(h("div", { class: "hinweis" }, "Für Veröffentlichungen nur bestätigte Tatsachen verwenden. Unbestätigte Meldungen: ", h("b", {}, String(unb.length)), "."));
  if (!best.length && !fertig.length) k.append(leer("Noch keine bestätigte Meldung und kein Ergebnis."));
  for (const x of best.slice(0, 6)) k.append(h("div", { class: "lw-zeile" }, h("span", { class: "g-zeit" }, uhr(x.zeit)), h("span", { class: "badge st-Abgeschlossen" }, "bestätigt"), h("span", {}, String(x.inhalt || "").slice(0, 170))));
  for (const a of fertig.slice(0, 5)) k.append(h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => aufgabeOeffnen(a.id) }, h("span", { class: "g-zeit" }, uhr(a.erledigt)), h("span", { class: "badge lw-art" }, "erledigt"), h("span", {}, `#${a.nr} ${a.titel}: ${a.ergebnis.slice(0, 120)}`)));
}

// ---------------------------------------------------------------- Innerer Dienst
function kostenKachel(k, d) {
  const z = EINHEITEN.map(e => { const a = d.aufg.filter(x => A.einheitDer(x) === e.id && x.status !== "Verworfen"); return { e, plan: a.reduce((s, x) => s + (x.kosten?.netto || 0), 0), ist: a.reduce((s, x) => s + (+x.istKosten || 0), 0), n: a.length }; }).filter(x => x.n);
  if (!z.length) { k.append(leer("Noch keine Aufgaben mit Kosten.")); return; }
  const sp = z.reduce((s, x) => s + x.plan, 0), si = z.reduce((s, x) => s + x.ist, 0);
  k.append(tabelle(["Einheit", "Aufgaben", "geschätzt netto", "laut Rechnung netto"], [...z.map(x => h("tr", {}, h("td", {}, einheitBadge(x.e.id, true)), h("td", { class: "re" }, x.n), h("td", { class: "re" }, eur(x.plan)), h("td", { class: "re" }, x.ist ? eur(x.ist) : "–"))),
    h("tr", { class: "summe" }, h("td", {}, "Summe"), h("td", {}), h("td", { class: "re" }, eur(sp)), h("td", { class: "re" }, si ? eur(si) : "–"))]),
    h("div", { class: "muted" }, "Schätzwerte aus Mengen und Planungssätzen, kein Angebot."), h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Anforderungen und Kosten", () => zeige("anforderungen"))));
}

function anforderungen(k, d, f) {
  const offen = f.anf.filter(a => !["Zurückgegeben", "Abgelehnt", "Geliefert", "Erledigt"].includes(a.status)).sort((a, b) => (b.erstellt || "").localeCompare(a.erstellt || ""));
  if (!f.anf.length) { k.append(leer("Keine Anforderungen in dieser Lage.")); k.append(knopf("Anforderung anlegen", () => zeige("anforderungen"))); return; }
  k.append(kennzahlen([[offen.length, "laufende Anforderungen"], [f.anf.filter(a => a.auftrag).length, "beauftragt"], [eur(f.anf.reduce((s, a) => s + (+a.auftrag?.wert_netto || 0), 0)), "Auftragswert netto"]]));
  k.append(tabelle(["Nr.", "Was", "Wo", "Status", "Anbieter"], offen.slice(0, 10).map(a => h("tr", { style: "cursor:pointer", onclick: () => zeige("anforderungen") }, h("td", {}, "A" + a.nr), h("td", {}, `${a.menge || ""} ${a.was || ""}`), h("td", {}, a.einsatzort || ""), h("td", {}, a.status), h("td", {}, a.auftrag?.anbieter || a.anbieter || h("span", { class: "luecke" }, "offen"))))));
}

// ---------------------------------------------------------------- Gebiet (alle), Ordnung
function gebiet(k, d, f) {
  const g = lageGebiet(d, f); if (!g.length) return ohneGebiet(k);
  const bev = a => DB.bev?.find(b => b.ags === a) || {}, schutz = a => inGemeinden([a], ["PFL", "KRH", "EGH", "KIT", "SCH"]).length;
  const ew = a => +(bev(a).einwohner || gemeinde(a)?.einwohner || 0);
  k.append(kennzahlen([[g.length, g.length === 1 ? "Gemeinde betroffen" : "Gemeinden betroffen"], [g.reduce((s, x) => s + ew(x.ags), 0).toLocaleString("de-DE"), "Einwohner in diesen Gemeinden"], [g.reduce((s, x) => s + schutz(x.ags), 0), "Heime, Kliniken, Kitas, Schulen"]]));
  k.append(tabelle(["Gemeinde", "Verbandsgemeinde", "Einwohner", "80 Jahre und älter", "schutzbedürftige Einrichtungen", "erkannt aus"], g.map(x => { const b = bev(x.ags), gm = gemeinde(x.ags);
    return h("tr", { style: "cursor:pointer", onclick: () => zeige("karte", { ags: x.ags }) }, h("td", {}, h("b", {}, blattLink("g/" + x.ags, x.name, "Ortsblatt öffnen (DIN A4, auch als PDF)"))), h("td", {}, gm?.vg_name || gm?.verbandsgemeinde || ""), h("td", { class: "re" }, ew(x.ags) ? ew(x.ags).toLocaleString("de-DE") : "–"), h("td", { class: "re" }, b.anteil_80plus ? String(b.anteil_80plus).replace(".", ",") + " %" : "–"), h("td", { class: "re" }, schutz(x.ags)), h("td", { class: "muted" }, x.woher.join(", "))); })));
  k.append(h("div", { class: "muted" }, "Das Gebiet ergibt sich aus Meldungen, Orten der Aufgaben, der Lagekarte und dem Titel der Lage. Ganze Gemeinden, nicht die tatsächlich betroffene Fläche."));
}

function sperrungen(k, d, f) {
  const sp = f.karte.filter(e => ["sperrung", "umleitung"].includes(e.art)), br = new Map(); for (const b of f.brst.slice().sort((a, c) => (a.zeit || "").localeCompare(c.zeit || ""))) br.set(b.brueckeId, b);
  const brZu = [...br.values()].filter(b => !/^frei|befahrbar$/i.test(b.status || "")), wege = aktuell().wege, versperrt = d.aufg.filter(a => A.offen(a) && ["versperrt", "abgeschnitten"].includes(wege?.get(a.id)?.art));
  k.append(kennzahlen([[sp.filter(e => e.art === "sperrung").length, "Sperrungen", sp.length ? "gelb" : ""], [brZu.length, "Brücken mit Einschränkung", brZu.length ? "gelb" : ""], [versperrt.length, "Aufgaben mit versperrter Zufahrt", versperrt.length ? "rot" : ""]]));
  if (!sp.length && !brZu.length && !versperrt.length) k.append(leer("Keine Sperrung und keine eingeschränkte Brücke eingetragen."));
  for (const e of sp) k.append(h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => zeige("karte", { eintrag: e.id }) }, h("span", { class: "g-zeit" }, uhr(e.zeit || e.erstellt)), h("span", { class: "badge b-sofort" }, e.art === "sperrung" ? "Sperrung" : "Umleitung"), h("span", {}, h("b", {}, e.name || ""), e.notiz ? ` · ${e.notiz}` : "")));
  for (const b of brZu) k.append(h("div", { class: "lw-zeile" }, h("span", { class: "g-zeit" }, uhr(b.zeit)), h("span", { class: "badge st-InKlaerung" }, "Brücke"), h("span", {}, h("b", {}, b.name || ""), ` · ${b.status}${b.grund ? " · " + b.grund : ""}`)));
  for (const a of versperrt) k.append(h("div", { class: "lw-zeile", style: "cursor:pointer", onclick: () => aufgabeOeffnen(a.id) }, einheitBadge(A.einheitDer(a), true), h("span", {}, h("b", {}, `#${a.nr} `), a.titel, h("span", { class: "ueberfaellig" }, " · Zufahrt versperrt"))));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Karte", () => zeige("karte"))));
}

// ---------------------------------------------------------------- Gesundheit, Soziales
function schutz(k, d, f) {
  const g = lageGebiet(d, f); if (!g.length) return ohneGebiet(k);
  const rows = inGemeinden(g.map(x => x.ags), ["PFL", "KRH", "EGH", "KIT", "SCH"]).sort((a, b) => ["KRH", "PFL", "EGH", "KIT", "SCH"].indexOf(a._kat) - ["KRH", "PFL", "EGH", "KIT", "SCH"].indexOf(b._kat) || (a.ortsgemeinde || "").localeCompare(b.ortsgemeinde || ""));
  const hq = new Set((DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || []).map(x => x.kennung));
  const zahl = r => r.plaetze || r.betten || r.schuelerzahl || "";
  k.append(kennzahlen([[rows.filter(r => r._kat === "PFL").length, "Pflege"], [rows.filter(r => r._kat === "KRH").length, "Kliniken"], [rows.filter(r => r._kat === "KIT").length, "Kitas"], [rows.filter(r => r._kat === "SCH").length, "Schulen"], [rows.filter(r => hq.has(r.kennung)).length, "in Hochwassergefahrenfläche", rows.some(r => hq.has(r.kennung)) ? "rot" : ""]]));
  k.append(tabelle(["Einrichtung", "Art", "Gemeinde", "Plätze", "Hochwasser", "Telefon, E-Mail"], rows.slice(0, 60).map(r => h("tr", {}, h("td", {}, poi(r)), h("td", {}, r.unterkategorie || KATEGORIEN[r._kat]?.label || ""), h("td", {}, r.ortsgemeinde || r.ort || ""), h("td", { class: "re" }, zahl(r) || h("span", { class: "luecke" }, "Lücke")), h("td", { class: hq.has(r.kennung) ? "ueberfaellig" : "muted" }, hq.has(r.kennung) ? "in Gefahrenfläche" : "–"), h("td", {}, kontaktEl(r))))));
  if (rows.length > 60) k.append(h("div", { class: "muted" }, `${rows.length - 60} weitere über die Karte oder den Assistenten.`));
}

function unterkunft(k, d, f) {
  const g = lageGebiet(d, f), offen = f.kap.filter(x => x.status !== "geschlossen");
  k.append(kennzahlen([[offen.length, "geöffnete oder vorbereitete Unterkünfte"], [offen.reduce((s, x) => s + (+x.plaetze || 0), 0), "Plätze"], [f.kap.reduce((s, x) => s + (+x.belegt || 0), 0), "belegt"]]));
  if (offen.length) k.append(tabelle(["Unterkunft", "Status", "belegt / Plätze", "Leitung vor Ort"], offen.map(x => h("tr", { style: "cursor:pointer", onclick: () => zeige("stabsbetrieb", { teil: "unterkuenfte" }) }, h("td", {}, h("b", {}, x.kennung ? blattLink("e/" + encodeURIComponent(x.kennung), x.name) : x.name), h("div", { class: "muted" }, x.ort || "")), h("td", {}, x.status), h("td", { class: "re" }, `${x.belegt || 0} / ${x.plaetze || "?"}`), h("td", {}, [x.leitung, x.telefon].filter(Boolean).join(", ") || h("span", { class: "luecke" }, "offen"))))));
  if (g.length && DB.geladen) {
    const hq = new Set((DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || []).map(x => x.kennung));
    const moegl = inGemeinden(g.map(x => x.ags), ["UNT"]).filter(r => parseInt(r.personenkapazitaet) > 0 && !hq.has(r.kennung) && !f.kap.some(x => x.kennung === r.kennung || x.name === r.name)).sort((a, b) => parseInt(b.personenkapazitaet) - parseInt(a.personenkapazitaet)).slice(0, 8);
    if (moegl.length) k.append(h("div", { class: "gruppe-titel" }, "Mögliche Unterkünfte im Gebiet (außerhalb der Hochwassergefahrenflächen)"), tabelle(["Objekt", "Gemeinde", "Personen", "Küche", "Telefon, E-Mail"], moegl.map(r => h("tr", {}, h("td", {}, poi(r)), h("td", {}, r.ortsgemeinde || ""), h("td", { class: "re" }, r.personenkapazitaet), h("td", {}, r.kueche || "–"), h("td", {}, kontaktEl(r))))));
  }
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Unterkünfte verwalten", () => zeige("stabsbetrieb", { teil: "unterkuenfte" }))));
}

// ---------------------------------------------------------------- Versorgung
function versorger(k, d, f) {
  const g = lageGebiet(d, f); if (!g.length) return ohneGebiet(k);
  const set = new Set(g.map(x => x.ags)), vgs = new Set(g.map(x => gemeinde(x.ags)?.vg_name || gemeinde(x.ags)?.verbandsgemeinde).filter(Boolean));
  const rows = (DB.kat.VER || []).filter(r => (r.stoerungsnummer_24h || r.telefon_24h || r.telefon) && (set.has(r.ags) || vgs.has(r.verbandsgemeinde) || !r.ags));
  const je = new Map(); for (const r of rows) { const key = `${r.sparte || ""}|${r.unternehmen || r.traeger_betreiber || r.name}`; if (!je.has(key) || (!je.get(key).stoerungsnummer_24h && r.stoerungsnummer_24h)) je.set(key, r); }
  const liste = [...je.values()].sort((a, b) => (a.sparte || "").localeCompare(b.sparte || ""));
  if (!liste.length) { k.append(leer("Für das Gebiet ist kein Versorger mit Rufnummer erfasst (Lücke).")); return; }
  k.append(tabelle(["Sparte", "Unternehmen", "Störung 24 h, Telefon, E-Mail", "Prüfstatus"], liste.slice(0, 30).map(r => h("tr", {}, h("td", {}, r.sparte || r.unterkategorie || ""), h("td", {}, poi({ ...r, name: r.unternehmen || r.traeger_betreiber || r.name })), h("td", {}, kontaktEl(r)), h("td", { class: "muted" }, r.pruefstatus || "")))));
  const tnk = inGemeinden([...set], ["TNK"]);
  if (tnk.length) k.append(h("div", { class: "muted", style: "margin-top:6px" }, "Tankstellen im Gebiet: ", ...tnk.slice(0, 8).flatMap((r, i) => [i ? "; " : "", eintragLink(r)]), tnk.length > 8 ? " …" : ""));
}

// ---------------------------------------------------------------- Umwelt
function gewaesser(k, d, f) {
  const ext = f.ld.filter(x => x.art === "Externe Lage").sort((a, b) => (b.zeit || "").localeCompare(a.zeit || ""))[0];
  if (!ext) { k.append(leer("Noch keine Mess- und Warnwerte in dieser Lage. Abruf unter Lage › Wetter und Pegel.")); k.append(knopf("Wetter und Pegel", () => zeige("extern"))); return; }
  k.append(h("div", { class: "muted" }, `${ext.fiktiv ? "ÜBUNG, fiktive Werte" : "Amtliche Werte"} · Stand ${datumZeit(ext.zeit)}`));
  const bew = ext.daten?.bewertung || [];
  if (!bew.length) k.append(leer("Keine Schwelle erreicht."));
  for (const b of bew.slice(0, 10)) k.append(h("div", { class: b.stufe >= 3 ? "alarm" : b.stufe === 2 ? "warnung" : "hinweis" }, b.text));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Wetter und Pegel", () => zeige("extern"))));
}

function risiko(k, d, f) {
  const g = lageGebiet(d, f); if (!g.length) return ohneGebiet(k);
  const ags = g.map(x => x.ags), ris = inGemeinden(ags, ["RIS"]), lwb = inGemeinden(ags, ["LWB"]), klaer = inGemeinden(ags, ["VER"]).filter(r => /klär|klaer|abwasser/i.test(`${r.anlagenart} ${r.sparte} ${r.name}`));
  k.append(kennzahlen([[ris.length, "Risikoanlagen"], [klaer.length, "Abwasseranlagen"], [lwb.length, "Landwirtschaftsbetriebe"]]));
  const rows = [...ris, ...klaer, ...lwb];
  if (!rows.length) { k.append(leer("Im Gebiet sind keine Risikoanlagen, Abwasseranlagen oder Landwirtschaftsbetriebe erfasst.")); return; }
  k.append(tabelle(["Anlage oder Betrieb", "Art", "Gemeinde", "Telefon, E-Mail"], rows.slice(0, 40).map(r => h("tr", {}, h("td", {}, poi(r)), h("td", {}, r.unterkategorie || r.anlagenart || KATEGORIEN[r._kat]?.label || ""), h("td", {}, r.ortsgemeinde || r.ort || ""), h("td", {}, kontaktEl(r))))));
}

// ---------------------------------------------------------------- Verbindung
function verbindungen(k, d, f) {
  const g = lageGebiet(d, f); if (!g.length) return ohneGebiet(k);
  const ags = new Set(g.map(x => x.ags)), vgs = new Set(g.map(x => gemeinde(x.ags)?.vg_name || gemeinde(x.ags)?.verbandsgemeinde).filter(Boolean)), amt = DB.kat.AMT || [];
  const vgBm = amt.filter(a => /bürgermeister/i.test(a.funktion || "") && /verbandsgemeinde/i.test(`${a.funktion} ${a.gebietskoerperschaft} ${a.unterkategorie}`) && !/beigeordnet|orts/i.test(a.funktion || "") && [...vgs].some(v => (a.gebietskoerperschaft || "").includes(v)));
  const ob = amt.filter(a => ags.has(a.ags) && /ortsbürgermeister|stadtbürgermeister/i.test(a.funktion || a.unterkategorie || "") && !/beigeordnet|erste|stellv/i.test(a.funktion || ""));
  const fw = (DB.kat.FW || []).filter(r => ags.has(r.ags)), pol = DB.kat.POL || [], hio = DB.kat.HIO || [];
  const z = (art, r, name) => h("tr", {}, h("td", {}, art), h("td", {}, name || r.name_amtstraeger || r.name, r.funktion || r.gebietskoerperschaft ? h("div", { class: "muted" }, [r.funktion, r.gebietskoerperschaft].filter(Boolean).join(", ")) : null), h("td", {}, r.ortsgemeinde || r.ort || ""), h("td", {}, kontaktEl(r)));
  k.append(tabelle(["Stelle", "Name", "Ort", "Telefon, E-Mail"], [...vgBm.map(r => z("Verbandsgemeinde", r)), ...ob.map(r => z("Ortsgemeinde", r)), ...fw.map(r => z("Feuerwehr", r, r.name)), ...pol.map(r => z("Polizei", r, r.name)), ...hio.map(r => z("Hilfsorganisation", r, r.name))].slice(0, 50)),
    h("div", { class: "muted" }, "Namen und Nummern aus der Datenbasis mit unterschiedlichem Prüfstatus. Bei akuter Gefahr 112 oder 110."),
    h("div", { class: "zeile", style: "margin-top:6px" }, knopf("Telefonbuch", () => zeige("stabsbetrieb", { teil: "telefon" }))));
}

// ---------------------------------------------------------------- Zuordnung
export const FACH = {
  gesamt: { titel: "Gesamtüberblick aller Einheiten", breite: 12, render: gesamt },
  entscheid: { titel: "Entscheidungen und Freigaben", breite: 6, render: entscheid },
  besetzung: { titel: "Stabsbesetzung jetzt", breite: 6, render: besetzung },
  meldungen: { titel: "Meldungseingang", breite: 6, render: meldungen },
  lagekarte: { titel: "Lagekarte: geltende Einträge", breite: 6, render: lagekarteKachel },
  bericht: { titel: "Lagebericht und Besprechung", breite: 6, render: bericht },
  texte: { titel: "Warnungen und Pressetexte", breite: 6, render: texte },
  fakten: { titel: "Bestätigte Tatsachen", breite: 6, render: fakten },
  kosten: { titel: "Kosten aller Einheiten", breite: 6, render: kostenKachel },
  anforderungen: { titel: "Anforderungen und Aufträge", breite: 6, render: anforderungen },
  gebiet: { titel: "Betroffenes Gebiet", breite: 6, render: gebiet },
  sperrungen: { titel: "Sperrungen, Brücken, Wege", breite: 6, render: sperrungen },
  schutz: { titel: "Schutzbedürftige Einrichtungen im Gebiet", breite: 12, render: schutz },
  unterkunft: { titel: "Unterkünfte und Belegung", breite: 6, render: unterkunft },
  versorger: { titel: "Versorger und Störungsnummern im Gebiet", breite: 6, render: versorger },
  gewaesser: { titel: "Pegel, Warnungen, Messwerte", breite: 6, render: gewaesser },
  risiko: { titel: "Risikoanlagen und Landwirtschaft im Gebiet", breite: 6, render: risiko },
  verbindungen: { titel: "Ansprechpartner im Gebiet", breite: 12, render: verbindungen },
};
// Grundansicht je Einheit: Reihenfolge der Kacheln; alles Übrige ist ausgeblendet und über „Ansicht anpassen“ zuschaltbar
export const GRUNDANSICHT = {
  LTG: ["gesamt", "entscheid", "hinweise", "lage", "besetzung", "gebiet", "tun", "anfragen", "vorschau"],
  LAGE: ["meldungen", "lagekarte", "tun", "hinweise", "bericht", "lage", "gebiet", "anfragen", "vorschau", "getan"],
  PRESSE: ["tun", "hinweise", "texte", "fakten", "anfragen", "vorschau", "lage", "getan", "status"],
  INNEN: ["tun", "hinweise", "besetzung", "kosten", "anforderungen", "anfragen", "vorschau", "getan", "status"],
  ORDNUNG: ["tun", "hinweise", "sperrungen", "gebiet", "anfragen", "vorschau", "lage", "getan", "status", "andere"],
  GESUND: ["tun", "hinweise", "schutz", "unterkunft", "anfragen", "vorschau", "lage", "getan", "status", "andere"],
  VERSORG: ["tun", "hinweise", "versorger", "anforderungen", "anfragen", "vorschau", "lage", "getan", "status", "andere"],
  UMWELT: ["tun", "hinweise", "gewaesser", "risiko", "anfragen", "vorschau", "lage", "getan", "status", "andere"],
  VERB: ["tun", "hinweise", "verbindungen", "gebiet", "anfragen", "vorschau", "lage", "getan", "status", "andere"],
};
export { anhaengen };
