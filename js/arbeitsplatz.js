// Mein Arbeitsplatz: die Startseite jeder Einheit. Im Mittelpunkt stehen die eigenen Aufgaben:
// Was muss ich tun – Was habe ich getan – Was kommt auf mich zu – Wie ist der Stand.
// Die Kacheln lassen sich frei anordnen, in Breite und Höhe ändern, zuklappen, ausblenden oder als Fenster lösen.
import { h, anhaengen, toast, datumZeit, zeit as uhr, dauerText, lsGet, lsSet, eingabe } from "./util.js";
import { alle, einstellung } from "./store.js";
import { aktiveLageId, aktiveLage, neueLage } from "./lagebuch.js";
import { EINHEITEN, einheitVon } from "./analyse.js";
import * as A from "./aufgabe.js";
import { aufgabeOeffnen, neueAufgabeDialog, anfrageDialog, hinweisElement, einheitBadge, statusBadge, fristBadge, schrittLeiste, abschliessenMitRueckfrage } from "./aufgabe_fenster.js";
import { fuerEinheit, vorschauFuer, beiAenderung, istGelesen, alsGelesen, aktuell, fuerAufgabe } from "./auswirkungen.js";
import { kacheln } from "./fenster.js";
import { sammeln } from "./lagewissen.js";
import { vorlageErkennen, eur } from "./vorlagen.js";
import { berechnen as stufeBerechnen, skalaElement } from "./lagestufe.js";
import { FACH, GRUNDANSICHT, fachDaten } from "./fachkacheln.js";

let box, raster = null, abo = null, daten = null, fach = null;

async function laden() {
  const lageId = aktiveLageId(), meine = A.meineEinheit();
  const [aufg, anfragen, logb] = await Promise.all([A.aufgabenDerLage(lageId), alle("anfrage", lageId), alle("logbuch", lageId)]);
  daten = { lageId, meine, aufg, anfragen, logb, meineA: aufg.filter(a => A.einheitDer(a) === meine) };
  fach = await fachDaten(lageId);
  return daten;
}

export async function render(container) {
  box = container; abo?.(); abo = null; raster = null;
  const meine = A.meineEinheit(), lage = await aktiveLage(), e = einheitVon(meine);
  if (!meine) {
    box.append(h("div", { class: "karte start" }, h("h2", {}, "Willkommen im Stabsportal"), h("p", {}, "Bitte legen Sie zuerst fest, wer an diesem Platz arbeitet und zu welcher Stabseinheit der Platz gehört. Danach zeigt der Arbeitsplatz genau das, was Ihre Einheit zu tun hat."),
      h("button", { class: "primaer gross", onclick: () => window.stabsportal.profil() }, "Name und Einheit festlegen")));
    return;
  }
  if (!lage) {
    box.append(h("div", { class: "karte start" }, h("h2", {}, "Keine Lage aktiv"), h("p", {}, "Wählen Sie oben in der Kopfzeile eine Lage oder beginnen Sie hier."),
      h("div", { class: "zeile" },
        h("button", { class: "primaer gross", onclick: async () => { const t = await eingabe("Titel der neuen Lage, zum Beispiel „Hochwasser Sieg, Betzdorf und Kirchen“", "", { ok: "Lage anlegen" }); if (t?.trim()) { await neueLage(t.trim()); window.stabsportal.zeige("lage"); } } }, "Neue Lage anlegen"),
        h("button", { class: "gross", onclick: () => window.stabsportal.zeige("uebung") }, "Übung starten"),
        h("button", { class: "gross", onclick: () => window.stabsportal.zeige("hilfe") }, "So funktioniert das Programm"))));
    return;
  }
  await laden();
  const schnell = h("input", { class: "schnellfeld", placeholder: `Neue Aufgabe für ${e.name}: einfach eintippen und Enter drücken`, "aria-label": "Neue Aufgabe" });
  const erkannt = h("span", { class: "muted erkannt" });
  schnell.addEventListener("input", () => { const v = vorlageErkennen(schnell.value); erkannt.textContent = schnell.value.trim().length > 3 ? `Ablauf: ${v.symbol} ${v.name}` : ""; });
  const anlegen = async () => {
    if (!schnell.value.trim()) return neueAufgabeDialog();
    try { const a = await A.anlegen({ titel: schnell.value }); schnell.value = ""; erkannt.textContent = ""; toast(`Aufgabe #${a.nr} angelegt`, "ok"); aufgabeOeffnen(a.id); } catch (err) { toast(err.message, "warn", 6000); }
  };
  schnell.addEventListener("keydown", ev => { if (ev.key === "Enter") anlegen(); });

  // Jede Einheit hat ihre eigene Grundansicht und ihre eigene gespeicherte Anordnung.
  const allgemein = [
    { id: "tun", titel: "Was muss ich tun", breite: 6, render: tun, zahl: () => daten.meineA.filter(A.offen).length, zahlKlasse: () => daten.meineA.some(A.ueberfaellig) ? "rot" : "" },
    { id: "hinweise", titel: "Hinweise und Auswirkungen", breite: 6, render: hinweise, zahl: () => fuerEinheit(daten.meine, { nurNeu: true }).length, zahlKlasse: () => fuerEinheit(daten.meine, { nurNeu: true }).some(x => x.stufe >= 3) ? "rot" : "gelb" },
    { id: "vorschau", titel: "Was kommt auf mich zu", breite: 4, render: vorschau, zahl: () => vorschauFuer(daten.meine).length },
    { id: "anfragen", titel: "Anfragen", breite: 4, render: anfragen, zahl: () => daten.anfragen.filter(q => q.an === daten.meine && q.status === "offen").length, zahlKlasse: () => "gelb" },
    { id: "getan", titel: "Was habe ich getan", breite: 4, render: getan },
    { id: "status", titel: "Stand meiner Einheit", breite: 6, render: status },
    { id: "lage", titel: "Lage aktuell", breite: 6, render: lageKachel },
    { id: "andere", titel: "Andere Einheiten", breite: 12, render: andere },
    ...Object.entries(FACH).map(([id, f]) => ({ id, titel: f.titel, breite: f.breite, fach: true, render: k => f.render(k, daten, fach) })),
  ];
  const grund = GRUNDANSICHT[meine] || GRUNDANSICHT.ORDNUNG;
  const panels = [...grund.map(id => allgemein.find(p => p.id === id)).filter(Boolean), ...allgemein.filter(p => !grund.includes(p.id)).map(p => ({ ...p, aus: true }))];
  raster = kacheln("arbeitsplatz." + meine, panels);
  anhaengen(box,
    h("div", { class: "werkzeugzeile ap-kopf" },
      einheitBadge(meine), h("span", { class: "muted ap-zweck", title: e.zweck }, e.zweck),
      h("div", { class: "schnell-box" }, schnell, erkannt),
      h("button", { class: "primaer", onclick: anlegen }, "+ Aufgabe"),
      h("button", { onclick: () => anfrageDialog() }, "Anfrage an andere Einheit"),
      h("button", { onclick: () => window.stabsportal.zeige("lage") }, "Meldung erfassen"),
      raster.anpassen),
    raster.el);
  await raster.neu();
  abo = beiAenderung(() => aktualisieren("*"));
}

let warte = null;
export function aktualisieren(typ) {
  if (!raster || !box?.isConnected) return;
  if (!["aufgabe", "anfrage", "karteneintrag", "meldung", "lagedaten", "logbuch", "brueckenstatus", "kommunikation", "anforderung", "kapazitaet", "besetzung", "schicht", "mitglied", "bericht", "lage", "*"].includes(typ)) return;
  clearTimeout(warte); warte = setTimeout(async () => { if (!raster || !box?.isConnected) return; await laden(); raster.neu(); }, 250);
}

const leer = t => h("div", { class: "muted kachel-leer" }, t);
const schritt = async (a, id) => { try { await A.schrittSetzen(a, id, true); } catch (e) { toast(e.message, "warn", 6000); } };

// ---------------------------------------------------------------- Was muss ich tun
function tun(k) {
  const offen = A.ordnen(daten.meineA.filter(A.offen));
  if (!offen.length) { k.append(leer("Keine offenen Aufgaben für Ihre Einheit. Neue Aufgabe oben eintippen oder im Lagebild eine Meldung auswerten.")); return; }
  const gruppen = [["Überfällig", A.ueberfaellig, "rot"], ["Sofort", a => a.prio === "sofort", "rot"], ["Binnen 2 Stunden", a => a.prio === "2h", "gelb"], ["Binnen 24 Stunden", () => true, ""]];
  const vergeben = new Set();
  for (const [name, f, cls] of gruppen) {
    const r = offen.filter(a => !vergeben.has(a.id) && f(a)); r.forEach(a => vergeben.add(a.id));
    if (!r.length) continue;
    k.append(h("div", { class: "gruppe-titel " + cls }, `${name} (${r.length})`));
    for (const a of r) {
      const next = A.naechsterSchritt(a), hin = fuerAufgabe(a.id), rot = hin.find(x => x.stufe >= 3), gelb = hin.find(x => x.stufe === 2);
      k.append(h("div", { class: `tu-zeile sz${a.schutzziel}${rot ? " rot" : ""}`, onclick: ev => { if (!ev.target.closest("button")) aufgabeOeffnen(a.id); } },
        h("div", { class: "tu-haupt" },
          h("div", { class: "tu-titel" }, h("b", {}, `#${a.nr} `), a.titel),
          h("div", { class: "tu-unter" }, schrittLeiste(a), fristBadge(a.frist), h("span", { class: "muted", "data-seit": A.beginn(a), "data-vor": "seit " }, "seit " + dauerText(A.beginn(a))), a.ort?.name ? h("span", { class: "muted" }, "📍 " + a.ort.name.slice(0, 30)) : null),
          rot || gelb ? h("div", { class: "tu-hinweis " + (rot ? "rot" : "gelb") }, (rot ? "⚠ " : "! ") + (rot || gelb).titel) : null),
        h("div", { class: "tu-aktion" }, next
          ? h("button", { class: "erledigt-knopf", title: `Schritt „${next.titel}“ als erledigt vermerken`, onclick: () => schritt(a, next.id) }, h("small", {}, "nächster Schritt"), "✓ " + (next.kurz || next.titel))
          : h("button", { class: "primaer", onclick: () => abschliessenMitRueckfrage(a) }, "✓ Abschließen …"))));
    }
  }
}

// ---------------------------------------------------------------- Hinweise und Auswirkungen
function hinweise(k) {
  const hw = fuerEinheit(daten.meine);
  if (!hw.length) { k.append(leer("Keine Hinweise. Das Programm prüft laufend Orte, Lieferwege, Sperrungen, Abhängigkeiten und Fristen Ihrer Aufgaben.")); return; }
  const neu = hw.filter(x => !istGelesen(x)), alt = hw.filter(istGelesen);
  if (neu.length > 1) k.append(h("div", { class: "zeile", style: "justify-content:flex-end" }, h("button", { class: "klein", onclick: () => alsGelesen(neu.map(x => x.id)) }, "alle als gelesen vermerken")));
  for (const x of neu) k.append(hinweisElement(x));
  if (alt.length) k.append(h("details", { class: "mini" }, h("summary", {}, `Gelesen, Grund besteht weiter (${alt.length})`), ...alt.map(x => hinweisElement(x))));
}

// ---------------------------------------------------------------- Was kommt auf mich zu
function vorschau(k) {
  const v = vorschauFuer(daten.meine);
  if (!v.length) { k.append(leer("Derzeit nichts absehbar. Die Vorschau füllt sich aus Fristen, laufenden Aufgaben und der Prognose der Lage.")); return; }
  for (const x of v.slice(0, 14)) k.append(h("div", { class: "vs-zeile" + (x.prognose ? " prognose" : "") },
    h("span", { class: "vs-wann" }, x.wann), h("div", { class: "vs-text" }, h("b", {}, x.titel), h("div", { class: "muted" }, x.text),
      h("div", { class: "zeile" }, x.aufgabeId ? h("button", { class: "klein", onclick: () => aufgabeOeffnen(x.aufgabeId) }, "Aufgabe öffnen") : null,
        x.aktion?.typ === "aufgabe" ? h("button", { class: "klein primaer", onclick: () => neueAufgabeDialog({ ...x.aktion, quelle: "Vorschau" }) }, "Als Aufgabe übernehmen") : null))));
  k.append(h("div", { class: "muted", style: "margin-top:6px" }, "Annahmen aus Fristen, Abläufen und Prognose. Keine Vorhersage."));
}

// ---------------------------------------------------------------- Anfragen
function anfragen(k) {
  const an = daten.anfragen.filter(q => q.an === daten.meine).sort((a, b) => b.zeit.localeCompare(a.zeit)), von = daten.anfragen.filter(q => q.von === daten.meine).sort((a, b) => b.zeit.localeCompare(a.zeit));
  const offen = an.filter(q => q.status === "offen");
  const zeile = (q, eigen) => { const el = h("div", { class: "anf-zeile " + (q.status === "offen" ? "offen" : "") },
    h("div", {}, h("b", {}, `F${q.nr} `), h("span", { class: "badge " + (q.art === "Anweisung" ? "b-sofort" : "b-24h") }, A.ANFRAGE_ART[q.art] || q.art), " ", q.titel),
    h("div", { class: "muted" }, eigen ? `an ${A.einheitName(q.an)}` : `von ${q.von ? A.einheitName(q.von) : q.quelle || "–"}${q.vonName ? " (" + q.vonName + ")" : ""}`, ` · ${uhr(q.zeit)} · `, h("span", { class: q.status === "abgelehnt" ? "ueberfaellig" : "" }, q.status), q.aufgabeNr ? ` → Aufgabe #${q.aufgabeNr}` : "", q.antwort ? ` · ${q.antwort}` : ""),
    q.text ? h("div", { class: "anf-text" }, q.text) : null);
    const kn = h("div", { class: "zeile" });
    if (!eigen && q.status === "offen") {
      if (q.art === "Hinweis") kn.append(h("button", { class: "klein primaer", onclick: () => A.anfrageAbschliessen(q, "zur Kenntnis genommen").catch(e => toast(e.message, "warn")) }, "Zur Kenntnis genommen"));
      else kn.append(h("button", { class: "klein primaer", onclick: async () => { try { const a = await A.anfrageAnnehmen(q); toast(`Angenommen: Aufgabe #${a.nr}`, "ok"); aufgabeOeffnen(a.id); } catch (e) { toast(e.message, "warn"); } } }, q.art === "Anweisung" ? "Übernehmen" : "Annehmen"),
        h("button", { class: "klein", onclick: async () => { const g = await eingabe(q.art === "Anweisung" ? "Rückfrage an die Leitung" : "Ablehnen: bitte kurz begründen", ""); if (g?.trim()) A.anfrageAbschliessen(q, q.art === "Anweisung" ? "Rückfrage" : "abgelehnt", g.trim()).catch(e => toast(e.message, "warn")); } }, q.art === "Anweisung" ? "Rückfrage …" : "Ablehnen …"));
    }
    if (q.aufgabeId) kn.append(h("button", { class: "klein", onclick: () => aufgabeOeffnen(q.aufgabeId) }, "Aufgabe ansehen"));
    if (eigen && q.status === "offen") kn.append(h("button", { class: "klein", onclick: () => A.anfrageZurueckziehen(q) }, "zurückziehen"));
    if (kn.children.length) el.append(kn);
    return el; };
  if (offen.length > 1) k.append(h("div", { class: "zeile", style: "justify-content:flex-end" }, h("button", { class: "klein primaer", title: "Alle offenen Anfragen und Vorschläge als eigene Aufgaben übernehmen", onclick: async () => { let n = 0; for (const q of offen.filter(q => q.art !== "Hinweis")) { try { await A.anfrageAnnehmen(q); n++; } catch (e) { toast(e.message, "warn"); break; } } toast(`${n} übernommen`, "ok"); } }, `Alle ${offen.filter(q => q.art !== "Hinweis").length} annehmen`)));
  k.append(h("div", { class: "gruppe-titel" }, `An meine Einheit (${offen.length} offen)`));
  if (!an.length) k.append(leer("Keine Anfragen an Ihre Einheit."));
  for (const q of [...offen, ...an.filter(q => q.status !== "offen").slice(0, 6)]) k.append(zeile(q, false));
  k.append(h("div", { class: "gruppe-titel" }, `Von meiner Einheit (${von.filter(q => q.status === "offen").length} offen)`));
  if (!von.length) k.append(leer("Sie haben noch nichts angefragt."));
  for (const q of von.slice(0, 10)) k.append(zeile(q, true));
}

// ---------------------------------------------------------------- Was habe ich getan
function getan(k) {
  const modus = lsGet("ap.getan") || "ich", ich = A.ich();
  k.append(h("div", { class: "umschalter klein" }, ...[["ich", "nur ich"], ["einheit", "ganze Einheit"]].map(([v, t]) => h("button", { class: modus === v ? "an" : "", onclick: () => { lsSet("ap.getan", v); raster.neu("getan"); } }, t))));
  let ev = [];
  if (modus === "ich") ev = daten.logb.filter(l => ich && l.verfasser === ich).map(l => ({ zeit: l.zeit, text: l.inhalt, art: l.art, bezug: l.bezug }));
  else for (const a of daten.meineA) for (const e of A.chronik(a)) ev.push({ zeit: e.zeit, text: `#${a.nr} ${e.text}`, art: e.art, bezug: a.id, von: e.von });
  ev.sort((a, b) => (b.zeit || "").localeCompare(a.zeit || ""));
  if (!ev.length) { k.append(leer(modus === "ich" && !ich ? "Bitte oben rechts Ihren Namen eintragen." : "Noch nichts vermerkt. Jeder erledigte Schritt erscheint hier mit Uhrzeit.")); return; }
  const aufgabenIds = new Set(daten.aufg.map(a => a.id));
  let tag = "";
  const liste = h("ol", { class: "getan-liste" });
  for (const e of ev.slice(0, 60)) {
    const d = datumZeit(e.zeit).slice(0, 10);
    if (d !== tag) { tag = d; liste.append(h("li", { class: "getan-tag" }, d)); }
    liste.append(h("li", { class: /abschluss|abgeschlossen/i.test(e.art) ? "fertig" : "", onclick: aufgabenIds.has(e.bezug) ? () => aufgabeOeffnen(e.bezug) : null, style: aufgabenIds.has(e.bezug) ? "cursor:pointer" : "" }, h("span", { class: "g-zeit" }, uhr(e.zeit)), h("span", {}, e.text, e.von && modus === "einheit" ? h("span", { class: "muted" }, ` (${e.von})`) : null)));
  }
  k.append(liste);
}

// ---------------------------------------------------------------- Stand meiner Einheit
function status(k) {
  const m = daten.meineA, off = m.filter(A.offen), fertig = m.filter(a => a.status === "Abgeschlossen");
  const kost = m.filter(a => a.status !== "Verworfen").reduce((s, a) => s + (a.kosten?.netto || 0), 0), ist = m.reduce((s, a) => s + (+a.istKosten || 0), 0);
  const kachel = (w, n, cls = "") => h("div", { class: "kennzahl " + cls }, h("div", { class: "kw" }, w), h("div", { class: "kn" }, n));
  k.append(h("div", { class: "kennzahlen" }, kachel(off.length, "offen"), kachel(off.filter(A.ueberfaellig).length, "überfällig", off.some(A.ueberfaellig) ? "rot" : ""), kachel(off.filter(a => a.schritte.some(s => s.erledigt)).length, "in Arbeit"), kachel(off.filter(a => ["Wartet auf Rückmeldung", "In Klärung"].includes(a.status)).length, "warten / in Klärung"), kachel(fertig.length, "abgeschlossen", "gruen"), kachel(eur(kost), "Kosten netto geschätzt"), ist ? kachel(eur(ist), "laut Rechnungen") : null));
  if (!m.length) { k.append(leer("Noch keine Aufgaben Ihrer Einheit in dieser Lage.")); return; }
  k.append(h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ...["Nr.", "Aufgabe", "Status", "Stand im Ablauf", "Frist", "Kosten netto"].map(x => h("th", {}, x)))),
    h("tbody", {}, ...A.ordnen(m).map(a => h("tr", { style: "cursor:pointer", onclick: () => aufgabeOeffnen(a.id) }, h("td", {}, "#" + a.nr), h("td", { style: "min-width:220px" }, a.titel), h("td", {}, statusBadge(a)), h("td", { style: "min-width:210px" }, schrittLeiste(a)), h("td", { style: "white-space:nowrap" }, A.offen(a) ? fristBadge(a.frist) : uhr(a.erledigt)), h("td", { class: "re" }, eur(a.istKosten ?? a.kosten?.netto))))))));
}

// ---------------------------------------------------------------- Lage aktuell
async function lageKachel(k) {
  const lage = await aktiveLage(); if (!lage) return;
  const s = await stufeBerechnen(lage), w = await sammeln(lage.id);
  anhaengen(k, skalaElement(s.wert, { klein: true, titel: `Lagestufe ${s.stufe.name}${s.manuell ? " (festgesetzt)" : ""}` }),
    h("div", { class: "lage-zeile" }, h("b", {}, lage.titel), h("span", { class: "muted" }, ` · läuft seit ${dauerText(lage.beginn)}`)),
    lage.beschreibung ? h("div", { class: "muted" }, lage.beschreibung.slice(0, 260)) : null);
  const neueste = w.eintraege.filter(e => ["Meldung", "Lagekarte", "Erledigte Aufgabe", "Entscheidung", "Brücke", "Externe Werte"].includes(e.art)).slice(0, 7);
  if (!neueste.length) k.append(leer("Noch kein Lagewissen. Meldungen erfassen (Menü Lage) oder in der Karte zeichnen."));
  for (const e of neueste) k.append(h("div", { class: "lw-zeile" }, h("span", { class: "g-zeit" }, uhr(e.zeit)), h("span", { class: "badge lw-art" }, e.art), h("span", {}, e.titel, e.verlaesslichkeit && e.verlaesslichkeit !== "bestätigt" ? h("span", { class: "muted" }, ` [${e.verlaesslichkeit}]`) : null)));
  k.append(h("div", { class: "zeile", style: "margin-top:6px" }, h("button", { class: "klein", onclick: () => window.stabsportal.zeige("lagewissen") }, "Ganzes Lagewissen"), h("button", { class: "klein", onclick: () => window.stabsportal.zeige("karte") }, "Karte"), h("button", { class: "klein", onclick: () => window.stabsportal.zeige("lagebericht") }, "Lagebericht")));
}

// ---------------------------------------------------------------- Andere Einheiten
function andere(k) {
  const zeilen = EINHEITEN.filter(e => e.id !== daten.meine).map(e => {
    const a = daten.aufg.filter(x => A.einheitDer(x) === e.id), off = A.ordnen(a.filter(A.offen)), erste = off[0];
    const hin = aktuell().hinweise.filter(x => x.einheiten.includes(e.id) && x.stufe >= 3).length;
    return h("tr", { style: "cursor:pointer", onclick: () => window.stabsportal.zeige("aufgaben", { umfang: "alle" }) },
      h("td", {}, einheitBadge(e.id)), h("td", { class: "re" }, off.length), h("td", { class: "re " + (off.some(A.ueberfaellig) ? "ueberfaellig" : "") }, off.filter(A.ueberfaellig).length), h("td", { class: "re" }, a.length - off.length),
      h("td", { class: "re" }, hin || ""), h("td", { class: "re", style: "white-space:nowrap" }, eur(a.reduce((s, x) => s + (x.istKosten ?? x.kosten?.netto ?? 0), 0))),
      h("td", { style: "min-width:320px" }, erste ? h("span", {}, h("b", {}, `#${erste.nr} `), erste.titel.slice(0, 70), h("span", { class: "muted" }, ` · ${A.standKurz(erste)}`)) : h("span", { class: "muted" }, "keine offene Aufgabe")),
      h("td", {}, h("button", { class: "klein", onclick: ev => { ev.stopPropagation(); anfrageDialog({ an: e.id }); } }, "Anfrage")));
  });
  k.append(h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("thead", {}, h("tr", {}, ...["Einheit", "offen", "überfällig", "erledigt", "rote Hinweise", "Kosten netto", "dringendste offene Aufgabe und Stand", ""].map(x => h("th", {}, x)))), h("tbody", {}, ...zeilen))),
    h("div", { class: "zeile", style: "margin-top:6px" }, h("button", { class: "klein", onclick: () => window.stabsportal.zeige("aufgaben", { umfang: "alle" }) }, "Aufgabentafel aller Einheiten öffnen")));
}
