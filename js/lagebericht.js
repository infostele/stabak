// Lagebericht nach der üblichen Gliederung im Katastrophenschutz (Lage: allgemeine Lage, Schadenslage,
// Gefahrenlage, eigene Lage; getroffene Maßnahmen; Aufträge je Stabseinheit; Bevölkerungsinformation;
// offene Fragen; Entscheidungsbedarf; nächste Termine). Jeder Bericht wird mit Nummer, Zeit und
// "vorgetragen von" gespeichert; die Fortschreibung markiert alles, was seit dem Vorbericht neu ist.
import { h, anhaengen, datumZeit, zeit, toast, download, esc, dauerText } from "./util.js";
import { alle, speichern, einstellung } from "./store.js";
import { log } from "./lagebuch.js";
import { PRIO, EINHEITEN, einheitVon } from "./analyse.js";
import { auswerten as lkAuswerten, auswertungText } from "./lagekarte.js";
import { berechnen as stufeBerechnen } from "./lagestufe.js";
import { prognose } from "./prognose.js";
import { fuerBericht } from "./lagewissen.js";
import { vorbereiten, standKurz, fortschritt } from "./aufgabe.js";
import * as auswirkungen from "./auswirkungen.js";
import { eur, vorlage } from "./vorlagen.js";

const offenA = a => !["Abgeschlossen", "Verworfen"].includes(a.status);
const istBericht = b => b.art === "Lagebericht" || (!b.art && b.nr);

export async function berichte(lageId) { return (await alle("bericht", lageId)).filter(istBericht).sort((a, b) => a.nr - b.nr); }

export async function erzeugen(lage, { vorgetragenVon = "", entscheidungsbedarf = "", ergaenzung = "", basis = null } = {}) {
  const id = lage.id;
  const [aufg, logb, meld, anf, bes, kap, ext, eintr, komm, brst, ausw] = await Promise.all(["aufgabe", "logbuch", "meldung", "anforderung", "besetzung", "kapazitaet", "lagedaten", "karteneintrag", "kommunikation", "brueckenstatus", "auswertung"].map(t => alle(t, id)));
  const seit = basis?.zeit || "";
  const neu = z => seit && (z || "") > seit ? "NEU " : "";
  const nr = basis ? basis.nr + 1 : (await berichte(id)).length + 1;
  const jetzt = new Date();
  const ue = einstellung("betriebsart") === "Übung";
  const stufe = await stufeBerechnen(lage);
  const prog = await prognose(lage).catch(() => null);
  const lk = lkAuswerten(eintr);
  const extL = ext.filter(d => d.art === "Externe Lage").sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
  const L = [];
  const abschnitt = t => L.push("", t);
  if (ue) L.push("ÜBUNG ÜBUNG ÜBUNG", "");
  L.push(`LAGEBERICHT Nr. ${nr}`, `Verwaltungsstab Landkreis Altenkirchen`, "");
  L.push(`Lage:            ${lage.titel}`, `Stand:           ${datumZeit(jetzt)} Uhr`, `Betriebsart:     ${einstellung("betriebsart", "")}`, `Lagestufe:       ${stufe.stufe.name} (${stufe.wert} von 100${stufe.manuell ? ", festgesetzt" : ", berechnet"})`,
    `Vorgetragen von: ${vorgetragenVon || "–"}`, `Erstellt von:    ${einstellung("nutzer", "–")}`, basis ? `Fortschreibung von Lagebericht Nr. ${basis.nr} (${datumZeit(basis.zeit)}). Neue Punkte sind mit NEU markiert.` : "Erster Lagebericht dieser Lage.");

  // Aktuelle Situation vor Ort: immer zuerst, damit jeder Vortrag mit dem neuesten Stand beginnt
  abschnitt("0. AKTUELLE LAGE VOR ORT (Stand " + zeit(jetzt) + " Uhr)");
  L.push(`- Lage besteht seit ${dauerText(lage.beginn)} (Beginn ${datumZeit(lage.beginn)}). Lagestufe ${stufe.stufe.name}.`);
  const letzteA = ausw.filter(a => a.ergebnis).sort((a, b) => b.zeit.localeCompare(a.zeit))[0]?.ergebnis;
  if (letzteA) {
    L.push(`- Betroffenes Gebiet laut letzter Auswertung: ${letzteA.betroffen.gemeinden.map(g => g.name).join(", ") || "noch nicht bestimmt"}${letzteA.betroffen.einwohner ? `, rund ${letzteA.betroffen.einwohner.toLocaleString("de-DE")} Einwohner` : ""}.`);
    if (letzteA.oertlich?.text) L.push(`- Örtliche Gegebenheiten: ${letzteA.oertlich.text}`);
  }
  const neueste = meld.slice().sort((a, b) => b.zeit.localeCompare(a.zeit)).slice(0, 4);
  if (neueste.length) { L.push("- Neueste Meldungen:"); for (const m of neueste) L.push(`    ${neu(m.zeit)}${zeit(m.zeit)} [${m.verlaesslichkeit || "unbestätigt"}] ${m.inhalt.replace(/\s+/g, " ").slice(0, 300)}`); }
  const notizen = lk.filter(a => a.e.notiz && a.e.fuerBericht !== false).sort((a, b) => (b.e.geaendert || b.e.zeit || "").localeCompare(a.e.geaendert || a.e.zeit || ""));
  if (notizen.length) { L.push("- Beobachtungen und Notizen aus der Lagekarte:"); for (const a of notizen) L.push(`    ${neu(a.e.geaendert || a.e.zeit)}${zeit(a.e.geaendert || a.e.zeit || a.e.erstellt)} ${a.e.name || a.typ} (${a.typ}${a.masse ? ", " + a.masse : ""}) [${a.e.verlaesslichkeit || "unbestätigt"}]: ${a.e.notiz.replace(/\s+/g, " ")}${a.e.von ? " – " + a.e.von : ""}`); }
  const brJe = new Map(); for (const b of brst.sort((a, b) => (a.zeit || "").localeCompare(b.zeit || ""))) brJe.set(b.brueckeId, b);
  const brNicht = [...brJe.values()].filter(b => b.status !== "befahrbar");
  if (brJe.size) L.push(`- Brücken: ${brJe.size} vom Stab bewertet, davon ${brNicht.length} nicht uneingeschränkt befahrbar${brNicht.length ? ": " + brNicht.map(b => `${b.name} ${b.status}${b.grund ? " (" + b.grund + ")" : ""}`).join("; ") : ""}.`);
  const offenAll = aufg.filter(offenA), ueberAll = offenAll.filter(a => a.frist && new Date(a.frist) < jetzt);
  L.push(`- Aufgaben: ${offenAll.length} offen (${offenAll.filter(a => a.status === "In Bearbeitung").length} in Bearbeitung, ${offenAll.filter(a => a.status === "Wartet auf Rückmeldung").length} warten auf Rückmeldung, ${ueberAll.length} überfällig), ${aufg.filter(a => a.status === "Abgeschlossen").length} erledigt.`);
  if (ueberAll.length) L.push(`  Am längsten überfällig: ${ueberAll.sort((a, b) => a.frist.localeCompare(b.frist)).slice(0, 3).map(a => `#${a.nr} ${a.titel} (seit ${dauerText(a.frist)})`).join("; ")}`);

  abschnitt("1. ALLGEMEINE LAGE");
  L.push(`- Ereignis seit ${datumZeit(lage.beginn)}${lage.beschreibung ? ": " + lage.beschreibung.replace(/\s+/g, " ").slice(0, 600) : ""}`);
  if (lage.schadengebiet) L.push(`- Gebiet: ${lage.schadengebiet}`);
  if (extL) { L.push(extL.fiktiv ? `- ${neu(extL.zeit)}ÜBUNG, fiktive Mess- und Warnwerte der Übungsleitung (Stand ${datumZeit(extL.zeit)}), keine amtlichen Daten:` : `- ${neu(extL.zeit)}Amtliche Daten (Abruf ${datumZeit(extL.zeit)}${(jetzt - new Date(extL.zeit)) > 30 * 60000 ? ", älter als 30 min" : ""}):`); for (const b of (extL.daten?.bewertung || []).slice(0, 6)) L.push(`    ${b.text || b}`); }
  else L.push("- Keine amtlichen Daten in dieser Lage abgerufen.");

  abschnitt("2. SCHADENSLAGE (bestätigt)");
  const best = meld.filter(m => m.verlaesslichkeit === "bestätigt").sort((a, b) => a.zeit.localeCompare(b.zeit));
  L.push(...(best.length ? best.map(m => `- ${neu(m.zeit)}${zeit(m.zeit)} ${m.quelle ? "(" + m.quelle + ") " : ""}${m.inhalt.replace(/\s+/g, " ")}`) : ["- keine bestätigten Meldungen"]));
  const schaden = lk.filter(a => ["schaden", "ausfall", "sperrung", "umleitung", "ereignis", "evakuierung"].includes(a.e.art));
  if (schaden.length) { L.push("  Lagekarte:"); for (const a of schaden) L.push(`  - ${neu(a.e.zeit || a.e.erstellt)}${zeit(a.e.zeit || a.e.erstellt)} ${auswertungText(a)}${a.e.einheit ? " [" + (einheitVon(a.e.einheit)?.name || a.e.einheit) + "]" : ""}`); }
  const aufgehoben = eintr.filter(e => !e._geloescht && e.aufgehoben && (!seit || e.aufgehoben.zeit > seit)).sort((a, b) => a.aufgehoben.zeit.localeCompare(b.aufgehoben.zeit));
  if (aufgehoben.length) { L.push(`  Aufgehoben${seit ? " seit dem Vorbericht" : ""} (gilt nicht mehr):`); for (const e of aufgehoben) L.push(`  - ${neu(e.aufgehoben.zeit)}${zeit(e.aufgehoben.zeit)} ${e.name || "Eintrag"}${e.aufgehoben.grund ? ": " + e.aufgehoben.grund.replace(/\s+/g, " ") : ""}`); }
  if (lage.betroffene) L.push(`- Betroffene: ${lage.betroffene}`);

  abschnitt("3. GEFAHRENLAGE UND ENTWICKLUNG");
  const gef = lk.filter(a => a.e.art === "gefahr");
  for (const a of gef) L.push(`- ${neu(a.e.zeit || a.e.erstellt)}${auswertungText(a)}`);
  if (prog) {
    for (const f of prog.fakten.slice(0, 5)) L.push(`- ${f}`);
    for (const b of prog.bausteine) L.push(`- ${b.label}: wahrscheinlich ${b.wahrscheinlich} Ungünstigster Fall: ${b.unguenstig}`);
    L.push(`- Einschätzung nach Anzeichen: ${({ guenstig: "günstige Entwicklung", wahrscheinlich: "Entwicklung wie wahrscheinlich beschrieben", unguenstig: "auf ungünstige Entwicklung vorbereiten" })[prog.tendenz]} (Annahme, keine Vorhersage).`);
  }
  if (!gef.length && !prog) L.push("- keine Angaben");

  abschnitt("4. EIGENE LAGE");
  const aktiv = bes.filter(b => !b.ende);
  L.push(`- Stab: ${aktiv.length} Personen angemeldet${aktiv.length ? ": " + aktiv.map(b => `${b.funktion} ${b.name}`).join("; ") : ""}`);
  const anfO = anf.filter(a => !["Zurückgegeben", "Abgelehnt"].includes(a.status));
  L.push(`- Kräfte, Gerät, Material (${anfO.length} offen):`);
  for (const a of anfO) L.push(`    ${neu(a.verlauf?.at(-1)?.zeit)}A${a.nr} ${a.menge || ""} ${a.was} für ${a.einsatzort || "–"}: ${a.status}${a.auftrag ? `, beauftragt bei ${a.auftrag.anbieter} (${a.auftrag.wert_brutto ? a.auftrag.wert_brutto + " € brutto" : "Wert offen"})` : a.anbieter ? ", " + a.anbieter : ""}`);
  const plaetze = kap.filter(k => k.status !== "geschlossen").reduce((s, k) => s + (+k.plaetze || 0), 0), belegt = kap.reduce((s, k) => s + (+k.belegt || 0), 0);
  L.push(`- Unterkünfte und Anlaufstellen: ${kap.length ? `${belegt} von ${plaetze} Plätzen belegt` : "keine geöffnet"}`);
  for (const k of kap) L.push(`    ${k.name}: ${k.status}, ${k.belegt || 0}/${k.plaetze || "?"}`);
  if (lage.kraefte) L.push(`- Kräfte laut Einsatzleitung: ${lage.kraefte}`);

  abschnitt("5. GETROFFENE MASSNAHMEN UND ENTSCHEIDUNGEN");
  const ents = logb.filter(l => l.entscheidung || l.art === "Entscheidung").sort((a, b) => a.zeit.localeCompare(b.zeit));
  L.push(...(ents.length ? ents.slice(-20).map(l => `- ${neu(l.zeit)}${datumZeit(l.zeit)} ${l.entscheidung ? l.entscheidung + ": " : ""}${l.inhalt}`) : ["- keine als Entscheidung im Logbuch erfasst"]));
  const fb = await fuerBericht(id, seit);
  if (fb.fertig.length) {
    L.push(`- Abgeschlossene Aufgaben mit Ergebnis (${fb.fertig.length}${seit ? `, davon ${fb.fertig.filter(x => x.neu).length} seit dem Vorbericht` : ""}):`);
    for (const x of fb.fertig.slice(-60)) L.push(`    ${x.neu ? "NEU " : ""}${x.zeile}`);
  } else L.push("- Noch keine Aufgabe abgeschlossen.");
  if (lage.massnahmen) L.push(`- Laufende Maßnahmen: ${lage.massnahmen}`);

  abschnitt("6. AUFTRÄGE UND AUFGABEN JE STABSEINHEIT");
  const offen = aufg.filter(offenA);
  for (const e of [...EINHEITEN, { id: "", name: "Noch keiner Einheit zugeordnet" }]) {
    const r = offen.filter(a => (a.einheit || einheitVon(a.funktion)?.id || "") === e.id).sort((a, b) => a.schutzziel - b.schutzziel || (PRIO[a.prio]?.rang ?? 9) - (PRIO[b.prio]?.rang ?? 9));
    if (!r.length) continue;
    L.push(`${e.name}:`);
    for (const a of r.map(vorbereiten)) L.push(`  - ${neu(a.erstellt)}#${a.nr} ${a.art && a.art !== "Aufgabe" ? a.art + ": " : ""}${a.titel} · SZ ${a.schutzziel} · ${PRIO[a.prio]?.label || a.prio} · Frist ${datumZeit(a.frist)}${a.frist && new Date(a.frist) < jetzt ? " ÜBERFÄLLIG" : ""} · ${a.status} · Stand: ${standKurz(a)} (${fortschritt(a).erledigt} von ${fortschritt(a).gesamt} Schritten, Ablauf „${vorlage(a.vorlage).name}“)${a.kosten?.netto ? " · rund " + eur(a.kosten.netto) + " netto" : ""}${a.person ? " · " + a.person : ""}${a.sachstand?.length ? " · zuletzt: " + a.sachstand.at(-1).text : ""}`);
  }
  if (!offen.length) L.push("- keine offenen Aufgaben");
  if (fb.kosten.length) {
    L.push("Kosten bisher (Schätzung aus den Abläufen und Kostensätzen, netto; verbindlich sind Angebot und Rechnung):");
    for (const k of fb.kosten) L.push(`  - ${k.name}: ${eur(k.geschaetzt)}${k.ist ? ", laut Rechnung " + eur(k.ist) : ""} (${k.offen} offen, ${k.erledigt} erledigt)`);
    L.push(`  Summe: ${eur(fb.summe)} geschätzt${fb.summeIst ? ", davon laut Rechnung " + eur(fb.summeIst) : ""}`);
  }

  abschnitt("7. BEVÖLKERUNGSINFORMATION");
  const k = komm.sort((a, b) => a.zeit.localeCompare(b.zeit));
  L.push(...(k.length ? k.slice(-8).map(x => `- ${neu(x.zeit)}${datumZeit(x.zeit)} ${x.art}: ${x.status || "Entwurf"}${x.titel ? " – " + x.titel : ""}`) : ["- noch keine Veröffentlichung erfasst"]));

  abschnitt("8. UNBESTÄTIGTE MELDUNGEN UND OFFENE FRAGEN");
  const unb = meld.filter(m => m.verlaesslichkeit !== "bestätigt").sort((a, b) => a.zeit.localeCompare(b.zeit));
  L.push(...(unb.length ? unb.slice(-10).map(m => `- ${neu(m.zeit)}${zeit(m.zeit)} [${m.verlaesslichkeit}] ${m.inhalt.replace(/\s+/g, " ")}`) : ["- keine"]));

  abschnitt("9. ENTSCHEIDUNGSBEDARF DER LEITUNG");
  const bedarf = [];
  if (entscheidungsbedarf.trim()) bedarf.push(...entscheidungsbedarf.trim().split(/\n+/).map(x => "- " + x.replace(/^-\s*/, "")));
  for (const a of offen.filter(a => a.frist && new Date(a.frist) < jetzt && +a.schutzziel <= 2)) bedarf.push(`- Überfällig mit Schutzziel ${a.schutzziel}: #${a.nr} ${a.titel} (Einheit ${einheitVon(a.einheit || a.funktion)?.name || "offen"})`);
  for (const a of offen.filter(a => ["Anweisung", "Auftrag"].includes(a.art) && !a.quittiert)) bedarf.push(`- Empfang nicht bestätigt: ${a.art} #${a.nr} ${a.titel}`);
  for (const a of anf.filter(a => a.status === "Bedarf erkannt")) bedarf.push(`- Anforderung A${a.nr} noch nicht ausgelöst: ${a.was}`);
  try { for (const hw of auswirkungen.aktuell().hinweise.filter(x => x.stufe >= 3 && x.art !== "extern").slice(0, 12)) bedarf.push(`- Auswirkung zwischen Einheiten (${(hw.einheiten || []).map(e => einheitVon(e)?.kurz || e).join(", ")}): ${hw.titel}. ${String(hw.text || "").replace(/\s+/g, " ").slice(0, 260)}`); } catch (e) { console.warn("Lagebericht Hinweise", e); }
  for (const a of lk.filter(a => a.e.entscheidung)) bedarf.push(`- Aus der Lagekarte (${a.e.name || a.typ}, ${a.e.verlaesslichkeit || "unbestätigt"}): ${(a.e.notiz || a.text).replace(/\s+/g, " ")}`);
  L.push(...(bedarf.length ? bedarf : ["- keiner benannt"]));

  abschnitt("10. NÄCHSTE TERMINE");
  L.push(`- Nächste Lagebesprechung: ${lage.naechsteBesprechung ? datumZeit(lage.naechsteBesprechung) : "nicht festgelegt"}`);
  if (ergaenzung.trim()) { abschnitt("11. ERGÄNZUNGEN"); L.push(ergaenzung.trim()); }
  L.push("", "Bestätigte Tatsachen, unbestätigte Meldungen und Annahmen sind getrennt aufgeführt. Empfehlungen sind Vorschläge an den Stab. Bei akuter Gefahr: Notruf 112 / 110.");
  if (ue) L.push("", "ÜBUNG ÜBUNG ÜBUNG");
  return { nr, text: L.join("\n"), basisNr: basis?.nr || null };
}

// Teil "Lagebericht" im Bereich Stab
export async function teil(box, lage) {
  const liste = await berichte(lage.id);
  const letzter = liste.at(-1) || null;
  const vorg = h("input", { value: einstellung("nutzer", ""), placeholder: "Name und Funktion, z. B. „Müller, Leitung Lage“" });
  const bedarf = h("textarea", { placeholder: "Entscheidungsbedarf der Leitung (je Zeile ein Punkt)", style: "min-height:60px" });
  const ergaenzung = h("textarea", { placeholder: "Ergänzungen (optional)", style: "min-height:50px" });
  const ta = h("textarea", { class: "textausgabe", style: "min-height:60vh;font-family:ui-monospace,Consolas,monospace;font-size:15px" });
  let entwurf = null, gewaehlt = null;
  const titel = h("h3", { style: "margin:0" }, "Entwurf");
  const versionen = h("div", { class: "versionen" });
  const zeigeListe = () => {
    versionen.innerHTML = "";
    if (!liste.length) versionen.append(h("div", { class: "muted" }, "Noch kein Lagebericht gespeichert."));
    for (const b of liste.slice().reverse()) versionen.append(h("div", { class: "version" + (gewaehlt === b ? " an" : ""), onclick: () => { gewaehlt = b; ta.value = b.text; titel.textContent = `Lagebericht Nr. ${b.nr} (gespeichert, nur lesen)`; ta.readOnly = true; zeigeListe(); } },
      h("b", {}, `Nr. ${b.nr}`), ` · ${datumZeit(b.zeit)}`, h("div", { class: "muted" }, `vorgetragen von ${b.vorgetragenVon || "–"}${b.basisNr ? " · Fortschreibung von Nr. " + b.basisNr : ""}`)));
  };
  const erzeugenKlick = async (fort) => {
    entwurf = await erzeugen(lage, { vorgetragenVon: vorg.value.trim(), entscheidungsbedarf: bedarf.value, ergaenzung: ergaenzung.value, basis: fort ? letzter : null });
    ta.readOnly = false; gewaehlt = null; ta.value = entwurf.text; titel.textContent = `Entwurf Lagebericht Nr. ${entwurf.nr}${entwurf.basisNr ? " (Fortschreibung von Nr. " + entwurf.basisNr + ")" : ""}`; zeigeListe();
  };
  anhaengen(box, h("div", { class: "raster r12" },
    h("div", {},
      h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Neuer Lagebericht"),
        h("label", {}, "Vorgetragen von (Pflicht beim Speichern)"), vorg, h("label", {}, "Entscheidungsbedarf"), bedarf, h("label", {}, "Ergänzungen"), ergaenzung,
        h("div", { class: "zeile", style: "margin-top:10px" },
          letzter ? h("button", { class: "primaer", onclick: () => erzeugenKlick(true) }, `Fortschreiben (Nr. ${letzter.nr + 1})`) : null,
          h("button", { class: letzter ? "" : "primaer", onclick: () => erzeugenKlick(false) }, letzter ? "Neu ohne Markierung" : "Lagebericht erzeugen")),
        h("div", { class: "muted", style: "margin-top:6px" }, "Gliederung: aktuelle Lage vor Ort, allgemeine Lage, Schadenslage, Gefahrenlage, eigene Lage, Maßnahmen, Aufträge je Einheit, Bevölkerungsinformation, offene Fragen, Entscheidungsbedarf, Termine. Der Text ist vor dem Speichern bearbeitbar.")),
      h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, `Gespeicherte Berichte (${liste.length})`), versionen)),
    h("div", { class: "karte" }, h("div", { class: "zeile" }, h("div", { class: "wachsen" }, titel),
        h("button", { onclick: () => { const w = window.open("", "_blank"); w.document.write(`<title>Lagebericht</title><pre style="font:13px/1.45 Arial,sans-serif;white-space:pre-wrap">${esc(ta.value)}</pre>`); w.document.close(); w.print(); } }, "Drucken"),
        h("button", { onclick: () => download(`Lagebericht_${(gewaehlt || entwurf)?.nr || ""}_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.txt`, ta.value, "text/plain") }, "Als Datei"),
        h("button", { class: "primaer", onclick: async () => {
          if (!entwurf || gewaehlt) return toast("Zuerst einen Entwurf erzeugen", "warn");
          if (!vorg.value.trim()) return toast("Bitte angeben, wer den Bericht vorträgt", "warn");
          const rec = await speichern({ typ: "bericht", art: "Lagebericht", lageId: lage.id, nr: entwurf.nr, basisNr: entwurf.basisNr, zeit: new Date().toISOString(), vorgetragenVon: vorg.value.trim(), erstelltVon: einstellung("nutzer", ""), text: ta.value });
          await log(`Lagebericht Nr. ${rec.nr} gespeichert, vorgetragen von ${rec.vorgetragenVon}`, { art: "Lagebericht", bezug: rec.id });
          toast(`Lagebericht Nr. ${rec.nr} gespeichert`, "ok"); liste.push(rec); gewaehlt = rec; ta.readOnly = true; titel.textContent = `Lagebericht Nr. ${rec.nr} (gespeichert)`; entwurf = null; zeigeListe();
        } }, "Speichern (mit Zeit und Vortragendem)")),
      ta)));
  zeigeListe();
  if (letzter) { gewaehlt = letzter; ta.value = letzter.text; ta.readOnly = true; titel.textContent = `Lagebericht Nr. ${letzter.nr} (zuletzt gespeichert)`; zeigeListe(); }
  else ta.value = "Noch kein Bericht. Links „Lagebericht erzeugen“ wählen.";
}
