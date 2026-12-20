// Was-wäre-wenn (Planspiel) und Resilienz-Kennzahlen je Gemeinde
import { h, toast, datumZeit, toCSV, download, anhaengen, eintragLink, blattLink } from "./util.js";
import { alle, speichern } from "./store.js";
import { DB, KATEGORIEN, kurzprofil, orteErkennen, strassenErkennen, strassenAbschnitt } from "./datenbasis.js";
import { auswerten, SCHUTZZIELE, PRIO } from "./analyse.js";
import { kaskaden, hqEinrichtungen } from "./kaskaden.js";
import { netzVerfuegbar, sperrKanten, erreichbarkeit, kantenGeometrie, grundErreichbarkeit, HQ_NAME } from "./netz.js";
import { kaskadenBlock, erreichbarkeitBlock, kachel } from "./view_teile.js";
import { aktiveLageId, log } from "./lagebuch.js";
import { tiefeText } from "./live.js";

function tiefenListe() { return DB.auswertungen?.Wassertiefen_Einrichtungen || []; }
function tiefenIndex() { return Object.fromEntries(tiefenListe().map(r => [r.kennung, r])); }
// Amtliche Hausumringe (LVermGeo) in den Hochwassergefahrenflächen, je Gemeinde (werkzeuge/gebaeude_hochwasser.py)
function gg0() { return gebaeudeJeGem(); }
function gebaeudeJeGem() { return Object.fromEntries((DB.auswertungen?.Gebaeude_Hochwasser_je_Gemeinde || []).map(r => [r.ags, r])); }
function gebaeudePunkte(stufe, agsSet) {
  const rang = { hq10: 1, hq100: 2, hqextrem: 3 };
  return (DB.auswertungen?.Gebaeude_in_Hochwassergefahrenflaechen || []).filter(r => rang[r.hq_stufe] <= rang[stufe] && (!agsSet.size || agsSet.has(r.ags)));
}

const ARTEN = {
  hq10: { label: "Hochwasser HQ10 (häufig)", text: "Hochwasser", hq: "hq10" },
  hq100: { label: "Hochwasser HQ100 (Jahrhunderthochwasser)", text: "Hochwasser", hq: "hq100" },
  hqextrem: { label: "Hochwasser HQextrem (selten, extrem)", text: "Hochwasser", hq: "hqextrem" },
  starkregen: { label: "Starkregen / Sturzflut", text: "Starkregen Sturzflut" },
  sperrung: { label: "Straßensperrung (Straße und Orte oder Sperrungen der Lagekarte)", text: "Straße gesperrt" },
  strom: { label: "Stromausfall", text: "Stromausfall" },
  tk: { label: "Ausfall Mobilfunk und Festnetz", text: "Mobilfunk und Festnetz Ausfall, Notruf nicht erreichbar" },
  wasser: { label: "Ausfall Trinkwasserversorgung", text: "Trinkwasserversorgung ausgefallen" },
  hitze: { label: "Hitzewelle", text: "Hitzewelle" },
};

const WMS_ZU = { hq10: ["hwgk_hq10"], hq100: ["hwgk_hq100"], hqextrem: ["hwgk_hqext"], starkregen: ["sfgk_10_1h"] };
let box, teil = "szenario", letztes = null;

export async function render(container, opts = {}) {
  box = container;
  if (!DB.geladen) { anhaengen(box, h("div", { class: "alarm" }, "Die Datenbasis ist nicht geladen. ", h("button", { class: "klein", onclick: () => window.stabsportal.zeige("daten") }, "Datenbasis laden"))); return; }
  const umschalter = h("div", { class: "zeile" },
    h("button", { class: teil === "szenario" ? "primaer" : "", onclick: () => { teil = "szenario"; neu(); } }, "Was-wäre-wenn"),
    h("button", { class: teil === "resilienz" ? "primaer" : "", onclick: () => { teil = "resilienz"; neu(); } }, "Resilienz-Kennzahlen je Gemeinde"));
  anhaengen(box, h("div", { class: "karte" }, h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Vorsorge und Szenarien"), umschalter),
    h("p", { class: "muted" }, "Planspiel ohne Lagemeldung: Was passiert, wenn …? Ergebnisse sind Planungsnäherungen aus der Datenbasis (Hochwassergefahrenkarten RLP, ATKIS-Straßennetz, Wohnplatzverzeichnis) und dienen Vorbereitung, Alarm- und Einsatzplanung.")));
  if (!netzVerfuegbar()) anhaengen(box, h("div", { class: "warnung" }, "Die Vorberechnung für Straßennetz und Hochwasserflächen fehlt (07_Auswertungen/Szenario_Grundlagen.json). Sie wird mit werkzeuge/szenarien_vorberechnen.py erzeugt. Ohne sie fehlen Erreichbarkeit und Einwohnerschätzung."));
  if (teil === "resilienz") return resilienz();
  szenarioFormular();
  if (letztes) zeigeErgebnis(letztes);
}

function neu() { box.innerHTML = ""; render(box); }
export function aktualisieren() {}

function szenarioFormular() {
  const art = h("select", {}, ...Object.entries(ARTEN).map(([k, v]) => h("option", { value: k }, v.label)));
  const vgs = [...new Set(DB.gemeinden.map(g => g.verbandsgemeinde))].sort();
  const gebiet = h("select", {}, h("option", { value: "" }, "ganzer Kreis"), ...vgs.map(v => h("option", { value: "vg:" + v }, "VG " + v)));
  const gem = h("select", { multiple: true, size: 5 }, ...DB.gemeinden.slice().sort((a, b) => a.name.localeCompare(b.name)).map(g => h("option", { value: g.ags }, `${g.name} (${g.verbandsgemeinde})`)));
  const strasse = h("input", { placeholder: "z. B. B 62 zwischen Betzdorf und Kirchen" });
  const lagekarte = h("input", { type: "checkbox", style: "width:auto" });
  const sperrFeld = h("div", { style: "display:none" }, h("label", {}, "Straße und Abschnitt"), strasse,
    h("label", { style: "display:flex;gap:6px;align-items:center;margin-top:6px" }, lagekarte, "zusätzlich die in der Lagekarte eingezeichneten Sperrungen der aktiven Lage verwenden"));
  art.onchange = () => { sperrFeld.style.display = art.value === "sperrung" ? "" : "none"; };
  const los = h("button", { class: "primaer gross" }, "Berechnen");
  los.onclick = async () => {
    los.disabled = true; los.textContent = "Rechnet …";
    await new Promise(r => setTimeout(r, 30));
    try { letztes = await berechnen({ art: art.value, gebiet: gebiet.value, ags: [...gem.selectedOptions].map(o => o.value), strasse: strasse.value, lagekarte: lagekarte.checked }); zeigeErgebnis(letztes); }
    catch (e) { console.error(e); toast("Fehler: " + e.message, "warn"); }
    los.disabled = false; los.textContent = "Berechnen";
  };
  anhaengen(box, h("div", { class: "karte" },
    h("h3", { style: "margin-top:0" }, "Was-wäre-wenn-Szenario"),
    h("div", { class: "raster r2" },
      h("div", {}, h("label", {}, "Ereignis"), art, sperrFeld),
      h("div", {}, h("label", {}, "Gebiet"), gebiet, h("label", { style: "margin-top:6px" }, "oder einzelne Gemeinden (Strg für mehrere)"), gem)),
    h("div", { class: "zeile", style: "margin-top:10px" }, los)),
    h("div", { id: "szenario-ergebnis" }));
}

function gebietAgs(gebiet, ags) {
  if (ags.length) return ags;
  if (gebiet.startsWith("vg:")) return DB.gemeinden.filter(g => g.verbandsgemeinde === gebiet.slice(3)).map(g => g.ags);
  return [];
}

export async function berechnen({ art, gebiet, ags, strasse, lagekarte }) {
  const A = ARTEN[art], agsListe = gebietAgs(gebiet, ags);
  const gebietName = ags.length ? ags.map(a => DB.gemeinden.find(g => g.ags === a)?.name).join(", ") : gebiet ? "VG " + gebiet.slice(3) : "Landkreis Altenkirchen";
  const annahmen = [];
  let erreich = null, geometrie = [];
  const netz = netzVerfuegbar();
  // Sperrungen
  if (netz && (A.hq || art === "sperrung")) {
    let opt = {};
    if (A.hq) { opt.hq = A.hq; annahmen.push(`Straßen, deren Achse auf mindestens 25 m in der ${HQ_NAME[A.hq]}-Überflutungsfläche liegt, gelten als nicht befahrbar; ein Wohnplatz gilt als abgeschnitten, wenn im Umkreis von 400 m kein Straßenknoten mehr von außerhalb erreichbar ist (kreisweit, unabhängig vom gewählten Gebiet, weil Umwege das Gebiet verlassen).`); }
    if (art === "sperrung") {
      const orte = orteErkennen(strasse), str = strassenErkennen(strasse);
      opt.abschnitte = str.map(b => strassenAbschnitt(b, orte)).filter(Boolean);
      if (opt.abschnitte.length) annahmen.push(`Gesperrt: ${opt.abschnitte.map(a => a.bez).join(", ")} im Abschnitt ${orte.map(o => o.name).join(" – ") || "(ganzer Verlauf im Kreis)"}.`);
      if (lagekarte && aktiveLageId()) {
        const ke = (await alle("karteneintrag", aktiveLageId())).filter(e => e.art === "sperrung" && !e.aufgehoben);
        opt.linien = ke.filter(e => e.punkte?.length > 1).map(e => e.punkte); opt.punkte = ke.filter(e => e.punkte?.length === 1).map(e => e.punkte[0]);
        annahmen.push(`${ke.length} Sperrung(en) aus der Lagekarte übernommen.`);
      }
      if (!opt.abschnitte.length && !opt.linien?.length && !opt.punkte?.length) throw new Error("Keine Straße erkannt. Beispiel: B 62 zwischen Betzdorf und Kirchen");
      if (!agsListe.length) agsListe.push(...new Set(orte.map(o => o.ags)));
    }
    const gesperrt = sperrKanten(opt);
    erreich = erreichbarkeit(gesperrt);
    geometrie = kantenGeometrie(gesperrt);
  }
  // Exposition (Hochwasser)
  let expo = null;
  if (A.hq) {
    const s = new Set(agsListe);
    const jeGem = Object.entries(DB.szenario?.gemeinden || {}).filter(([a]) => !s.size || s.has(a)).map(([a, z]) => ({ ags: a, name: DB.gemeinden.find(g => g.ags === a)?.name || a, anteil: z[A.hq + "_anteil"], ew: z[A.hq + "_ew_schaetzung"] })).filter(x => x.ew > 0).sort((a, b) => b.ew - a.ew);
    const ti = tiefenIndex();
    const einr = hqEinrichtungen(A.hq, agsListe).map(r => ({ ...r, tiefe: ti[r.kennung]?.[A.hq + "_cm"] === "" || ti[r.kennung]?.[A.hq + "_cm"] == null ? null : +ti[r.kennung][A.hq + "_cm"] }));
    const jeKat = {}; for (const r of einr) (jeKat[r.kategorie] ||= []).push(r);
    const gg = gebaeudeJeGem(), mitGeb = Object.keys(gg).length > 0;
    for (const x of jeGem) { const r = gg[x.ags]; if (r) { x.geb = +r[A.hq + "_gebaeude"] || 0; x.wohn = +r[A.hq + "_wohngebaeude"] || 0; } }
    const gebSum = k => Object.values(gg).filter(r => !s.size || s.has(r.ags)).reduce((t, r) => t + (+r[A.hq + "_" + k] || 0), 0);
    const heime = mitGeb ? gebaeudePunkte(A.hq, s).filter(r => ["1020", "1021", "1022", "1023", "1024"].includes(r.funktion_schluessel)) : [];
    expo = { ewSumme: jeGem.reduce((t, x) => t + x.ew, 0), jeGem, einr, jeKat, tief50: einr.filter(r => r.tiefe >= 50).length, mitTiefe: tiefenListe().length > 0,
      mitGeb, geb: mitGeb ? gebSum("gebaeude") : null, wohn: mitGeb ? gebSum("wohngebaeude") : null, heime };
    if (mitGeb) annahmen.push("Gebäude: amtliche Hausumringe (LVermGeo RLP, Gebäudefunktion aus ALKIS). Ein Gebäude zählt, wenn sein Umriss die Überflutungsfläche berührt (Obergrenze, Randlage kann trocken bleiben).");
    annahmen.push("Einwohner in der Gefahrenfläche: Einwohner der Gemeinde × Anteil der Ortslagenfläche (ATKIS) in der Überflutungsfläche. Schätzung, keine Zählung.");
  }
  // Starkregen: amtliche Wassertiefen an Einrichtungen (Sturzflutgefahrenkarten)
  let sri = null;
  if (art === "starkregen" && tiefenListe().length) {
    const s2 = new Set(agsListe);
    sri = tiefenListe().filter(r => (!s2.size || s2.has((r.kennung || "").split("-")[1])) && (+r.sri10_1h_cm || 0) >= 10)
      .map(r => ({ ...r, sri7: r.sri7_1h_cm === "" ? null : +r.sri7_1h_cm, sri10: +r.sri10_1h_cm, sri10_4: r.sri10_4h_cm === "" ? null : +r.sri10_4h_cm }))
      .sort((a, b) => (KATEGORIEN[a.kategorie]?.schutz || 9) - (KATEGORIEN[b.kategorie]?.schutz || 9) || b.sri10 - a.sri10);
    annahmen.push("Wassertiefen an Einrichtungen: Höchstwert im Umkreis von 12 m laut Sturzflutgefahrenkarten RLP (SRI 7 = außergewöhnlich, SRI 10 = extrem). Gezeigt ab 10 cm bei SRI 10, 1 h.");
  }
  const kask = kaskaden({ szIds: A.hq ? ["hochwasser"] : [art === "sperrung" ? "sperrung" : art], ags: agsListe, hqStufe: A.hq });
  // Aufgaben und Texte über das Regelwerk, mit gedachter Meldung
  const meldung = `PLANSPIEL: ${A.text}${A.hq ? " " + A.hq.toUpperCase() : ""} ${art === "sperrung" ? strasse : "in " + gebietName}`;
  const r = auswerten({ text: meldung, agsManuell: agsListe.slice(0, 40), zeitpunkt: new Date().toISOString(), betriebsart: "Übung" });
  return { sri, zeit: new Date().toISOString(), art, label: A.label, gebietName, agsListe, annahmen, erreich, geometrie, expo, kask, auswertung: r, meldung };
}

function zeigeErgebnis(s) {
  const ziel = document.getElementById("szenario-ergebnis"); if (!ziel) return;
  ziel.innerHTML = "";
  const r = s.auswertung;
  const k = h("div", { class: "karte" },
    h("div", { class: "uebung", style: "margin:-4px 0 10px" }, "PLANSPIEL – keine Lagemeldung"),
    h("h3", { style: "margin-top:0" }, `${s.label} · ${s.gebietName}`),
    h("div", { class: "muted" }, `Berechnet ${datumZeit(s.zeit)}`),
    h("ul", {}, ...s.annahmen.map(a => h("li", { class: "muted" }, a))),
    s.expo ? h("div", {},
      h("div", { class: "kacheln" },
        kachel(s.expo.ewSumme.toLocaleString("de-DE"), "Einwohner in Gefahrenfläche (Schätzung)", s.expo.ewSumme ? "rot" : ""),
        s.expo.mitGeb ? kachel(s.expo.wohn.toLocaleString("de-DE"), `Wohngebäude in Gefahrenfläche (von ${s.expo.geb.toLocaleString("de-DE")} Gebäuden, amtliche Umrisse)`, s.expo.wohn ? "rot" : "") : null,
        s.expo.mitGeb && s.expo.heime.length ? kachel(s.expo.heime.length, "Wohnheime, Kinder- und Seniorenheime laut Kataster", "rot") : null,
        kachel((s.expo.jeKat.PFL || []).length + (s.expo.jeKat.KRH || []).length, "Pflege und Kliniken in Gefahrenfläche", (s.expo.jeKat.PFL || []).length ? "rot" : ""),
        kachel((s.expo.jeKat.VER || []).length, "Versorgungsanlagen in Gefahrenfläche", (s.expo.jeKat.VER || []).length ? "gelb" : ""),
        kachel(s.expo.einr.length, "Einrichtungen insgesamt in Gefahrenfläche", ""),
        s.expo.mitTiefe ? kachel(s.expo.tief50, "davon mit mehr als 50 cm Wasser am Gebäude (amtliche Tiefen)", s.expo.tief50 ? "rot" : "") : null),
      h("details", {}, h("summary", {}, "Gemeinden nach geschätzten Einwohnern in der Gefahrenfläche"),
        h("table", { class: "tbl" }, h("tr", {}, ...["Gemeinde", "Anteil Ortslage", "Einwohner (Schätzung)", ...(s.expo.mitGeb ? ["Gebäude", "Wohngebäude"] : [])].map(x => h("th", {}, x))),
          ...s.expo.jeGem.slice(0, 60).map(g => h("tr", {}, h("td", {}, blattLink("g/" + g.ags, g.name, "Ortsblatt öffnen (DIN A4, auch als PDF)")), h("td", {}, (g.anteil * 100).toFixed(1) + " %"), h("td", {}, g.ew), ...(s.expo.mitGeb ? [h("td", {}, g.geb ?? "–"), h("td", {}, g.wohn ?? "–")] : []))))),
      s.expo.heime?.length ? h("details", {}, h("summary", {}, `Heime laut Liegenschaftskataster in der Gefahrenfläche (${s.expo.heime.length})`),
        h("p", { class: "muted" }, "Gebäudefunktion aus ALKIS, ohne Namen. Abgleich mit der Kategorie Pflege nötig."),
        h("ul", { style: "font-size:16px" }, ...s.expo.heime.map(r => h("li", {}, `${r.funktion} · ${r.ortsgemeinde} · ${r.grundflaeche_m2} m² Grundfläche · ab ${r.hq_stufe.toUpperCase()} · ${(+r.lat).toFixed(5)}, ${(+r.lon).toFixed(5)}`)))) : null,
      h("details", {}, h("summary", {}, "Einrichtungen in der Gefahrenfläche nach Kategorie"),
        ...Object.entries(s.expo.jeKat).sort((a, b) => (KATEGORIEN[a[0]]?.schutz || 9) - (KATEGORIEN[b[0]]?.schutz || 9)).map(([kat, rows]) => h("details", {}, h("summary", {}, `${KATEGORIEN[kat]?.label || kat} (${rows.length})`),
          h("ul", { style: "font-size:16px" }, ...rows.slice().sort((a, b) => (b.tiefe ?? -1) - (a.tiefe ?? -1)).slice(0, 80).map(x => h("li", {}, x.tiefe != null ? h("b", {}, `Wassertiefe ${tiefeText(x.tiefe)} · `) : null, eintragLink(x), ` · ${x.unterkategorie} · ${x.strasse}, ${x.ortsgemeinde} · ${x.betroffen_ab} · ${x.pruefstatus}`))))))) : null,
    s.sri ? h("div", {}, h("h3", {}, `Einrichtungen mit Wasser bei Starkregen (${s.sri.length})`),
      h("table", { class: "tbl" }, h("tr", {}, ...["Einrichtung", "Kategorie", "Gemeinde", "SRI 7, 1 h", "SRI 10, 1 h", "SRI 10, 4 h"].map(x => h("th", {}, x))),
        ...s.sri.slice(0, 150).map(r => h("tr", {}, h("td", {}, eintragLink(r)), h("td", {}, KATEGORIEN[r.kategorie]?.label || r.kategorie), h("td", {}, r.ortsgemeinde), h("td", {}, tiefeText(r.sri7)), h("td", {}, h("b", {}, tiefeText(r.sri10))), h("td", {}, tiefeText(r.sri10_4)))))) : (s.art === "starkregen" ? h("div", { class: "warnung" }, "Wassertiefen an Einrichtungen fehlen (07_Auswertungen/Wassertiefen_Einrichtungen.csv, erzeugt mit werkzeuge/wassertiefen_abfragen.py). Einzelne Stellen lassen sich in der Karte abfragen.") : null),
    erreichbarkeitBlock(s.erreich),
    kaskadenBlock(s.kask),
    h("h3", {}, "Vorbereitende Aufgaben (aus dem Regelwerk)"),
    h("table", { class: "tbl" }, h("tr", {}, ...["SZ", "Zeitfenster", "Aufgabe", "Funktion"].map(x => h("th", {}, x))),
      ...r.aufgaben.map(a => h("tr", {}, h("td", {}, h("span", { class: "badge b-sz" + a.schutzziel, title: SCHUTZZIELE[a.schutzziel] }, a.schutzziel)), h("td", {}, PRIO[a.prio].label), h("td", {}, h("b", {}, a.titel), a.beschreibung ? h("div", { class: "muted" }, a.beschreibung) : null), h("td", {}, a.funktion)))),
    h("div", { class: "zeile", style: "margin-top:12px" },
      s.geometrie.length || s.erreich?.abgeschnitten.length || WMS_ZU[s.art] ? h("button", { onclick: () => window.stabsportal.zeige("karte", { szenario: s, wms: WMS_ZU[s.art] || [] }) }, "Auf der Karte zeigen") : null,
      h("button", { onclick: () => window.print() }, "Als Planungsentwurf drucken"),
      h("button", { onclick: async () => { await speichern({ typ: "szenario", lageId: aktiveLageId() || "planung", zeit: s.zeit, titel: `${s.label} · ${s.gebietName}`, ergebnis: { ...s, geometrie: undefined } }); if (aktiveLageId()) await log(`Was-wäre-wenn gerechnet und gespeichert: ${s.label}, ${s.gebietName}`, { art: "Planung" }); toast("Szenario gespeichert", "ok"); } }, "Speichern"),
      h("button", { onclick: () => window.stabsportal.zeige("fragen", { frage: kiFrage(s) }) }, "Mit KI bewerten lassen"),
      h("button", { onclick: () => csvExport(s) }, "Tabellen als CSV")));
  ziel.append(k);
}

function kiFrage(s) {
  const e = s.erreich;
  return `Bewerte dieses Was-wäre-wenn-Szenario für den Verwaltungsstab (Planspiel, keine Lage): ${s.label}, Gebiet ${s.gebietName}.
Annahmen: ${s.annahmen.join(" ")}
${s.expo ? `Geschätzte Einwohner in Gefahrenfläche: ${s.expo.ewSumme}. Einrichtungen in Gefahrenfläche: ${Object.entries(s.expo.jeKat).map(([k, r]) => k + " " + r.length).join(", ")}.` : ""}
${e ? `Abgeschnittene Wohnplätze: ${e.abgeschnitten.map(w => `${w.name} (${w.ew} EW)`).join(", ") || "keine"}. Längere Feuerwehr-Anfahrt: ${e.fwLaenger.length} Wohnplätze, längerer Klinikweg: ${e.khLaenger.length}.` : ""}
Nenne Schwachstellen, Handlungsoptionen mit Vor- und Nachteilen, was in Alarm- und Einsatzpläne gehört und welche Daten fehlen. Nutze die Datenbasis-Werkzeuge.`;
}

function csvExport(s) {
  const rows = [];
  for (const w of s.erreich?.abgeschnitten || []) rows.push({ art: "abgeschnitten", name: w.name, vg: w.vg, einwohner: w.ew, vorher_min: "", nachher_min: "" });
  for (const w of s.erreich?.fwLaenger || []) rows.push({ art: "Feuerwehr-Anfahrt", name: w.name, vg: w.vg, einwohner: w.ew, vorher_min: w.vorher, nachher_min: w.nachher ?? "nicht erreichbar" });
  for (const w of s.erreich?.khLaenger || []) rows.push({ art: "Weg Akutklinik", name: w.name, vg: w.vg, einwohner: w.ew, vorher_min: w.vorher, nachher_min: w.nachher ?? "nicht erreichbar" });
  for (const r of s.expo?.einr || []) rows.push({ art: "in Gefahrenfläche", name: r.name, vg: r.verbandsgemeinde, einwohner: "", vorher_min: r.kategorie, nachher_min: r.betroffen_ab });
  download(`Szenario_${s.art}_${s.zeit.slice(0, 16).replace(/[:T]/g, "-")}.csv`, toCSV(rows), "text/csv");
}

// ---------- Resilienz-Kennzahlen ----------
const SPALTEN = [
  { k: "name", t: "Gemeinde", phase: "" },
  { k: "vg", t: "VG", phase: "" },
  { k: "ew", t: "Einwohner", phase: "Verwundbarkeit" },
  { k: "ue80", t: "über 80 (geschätzt)", phase: "Verwundbarkeit" },
  { k: "pfl", t: "stationäre Pflege", phase: "Verwundbarkeit" },
  { k: "hq100", t: "Ortslage in HQ100 %", phase: "Prävention (Gefährdung)" },
  { k: "hq100ew", t: "Einwohner in HQ100 (Schätzung)", phase: "Prävention (Gefährdung)" },
  { k: "hq100wohn", t: "Wohngebäude in HQ100 (Kataster)", phase: "Prävention (Gefährdung)" },
  { k: "hqEinr", t: "Einrichtungen in HQ100", phase: "Prävention (Gefährdung)" },
  { k: "ris", t: "besondere Risiken", phase: "Prävention (Gefährdung)" },
  { k: "fw", t: "Feuerwehrstandorte", phase: "Schutz und Reaktion" },
  { k: "fwMax", t: "max. Feuerwehr-Anfahrt min", phase: "Schutz und Reaktion" },
  { k: "khMax", t: "max. Weg Akutklinik min", phase: "Schutz und Reaktion" },
  { k: "abg", t: "bei HQ100 abgeschnittene Wohnplätze", phase: "Schutz und Reaktion" },
  { k: "hyd", t: "Hydranten (OSM)", phase: "Schutz und Reaktion" },
  { k: "anl", t: "Anlaufstellen", phase: "Vorbereitung" },
  { k: "unt", t: "Unterkünfte", phase: "Vorbereitung" },
  { k: "btr", t: "Betriebe mit Gerät", phase: "Wiederherstellung" },
];
let sortK = "hq100ew", sortAuf = false;

export function kennzahlen() {
  const netz = netzVerfuegbar(), grund = netz ? grundErreichbarkeit().jeGem : {};
  const hyd = Object.fromEntries((DB.extra?.FW_hydranten_je_gemeinde || []).map(r => [r.ags, +r.hydranten_in_osm || 0]));
  const hqE = {}; for (const r of hqEinrichtungen("hq100")) { const a = (r.kennung || "").split("-")[1]; hqE[a] = (hqE[a] || 0) + 1; }
  const gg = gebaeudeJeGem();
  const btr = {}; for (const r of DB.kat.BTR || []) if ((r.ressourcenart || "").trim()) btr[r.ags] = (btr[r.ags] || 0) + 1;
  return DB.gemeinden.map(g => {
    const p = kurzprofil(g.ags), z = DB.szenario?.gemeinden?.[g.ags], e = grund[g.ags];
    return { ags: g.ags, name: g.name, vg: g.verbandsgemeinde, ew: p.einwohner || 0, ue80: parseInt(p.ue80) || null,
      pfl: p.pflege.length, hq100: z ? +(z.hq100_anteil * 100).toFixed(1) : null, hq100ew: z ? z.hq100_ew_schaetzung : null, hq100wohn: gg[g.ags] ? +gg[g.ags].hq100_wohngebaeude : null, hqEinr: hqE[g.ags] || 0, ris: p.ris.length,
      fw: p.fw.length, fwMax: e ? e.fwMax : null, khMax: e ? e.khMax : null, abg: e ? e.abgeschnittenHq100 : null, hyd: hyd[g.ags] ?? null,
      anl: p.anl.length, unt: p.unterkuenfte.length, btr: btr[g.ags] || 0 };
  });
}

function resilienz() {
  const ziel = h("div", { class: "karte" }, h("div", {}, "Berechne Kennzahlen …"));
  anhaengen(box, ziel);
  setTimeout(() => {
    const rows = kennzahlen();
    const zeichnen = () => {
      const sorted = rows.slice().sort((a, b) => { const x = a[sortK], y = b[sortK]; if (x == null) return 1; if (y == null) return -1; return (typeof x === "string" ? x.localeCompare(y) : x - y) * (sortAuf ? 1 : -1); });
      const phasen = []; for (const s of SPALTEN) { const l = phasen[phasen.length - 1]; if (l && l.p === s.phase) l.n++; else phasen.push({ p: s.phase, n: 1 }); }
      const summe = k => rows.reduce((t, r) => t + (r[k] || 0), 0);
      ziel.innerHTML = "";
      ziel.append(
        h("h3", { style: "margin-top:0" }, "Resilienz-Kennzahlen je Gemeinde"),
        h("p", { class: "muted" }, "Messbare Grundlage für Vorbereitung, Prävention, Schutz, Reaktion und Wiederherstellung. Kennzahlen, keine Bewertung. Leere Felder sind Datenlücken. Fahrzeiten: ATKIS-Straßennetz mit Regelgeschwindigkeiten, nur Feuerwehrstandorte mit Koordinaten. Spaltenkopf anklicken zum Sortieren."),
        h("div", { class: "kacheln" },
          kachel(summe("hq100ew").toLocaleString("de-DE"), "Einwohner in HQ100-Flächen (Schätzung, Kreis)", "gelb"),
          Object.keys(gg0()).length ? kachel(summe("hq100wohn").toLocaleString("de-DE"), "Wohngebäude in HQ100-Flächen (Liegenschaftskataster, Kreis)", "gelb") : null,
          kachel(summe("abg"), "Wohnplätze bei HQ100 abgeschnitten", summe("abg") ? "rot" : ""),
          kachel(rows.filter(r => r.fwMax != null && r.fwMax > 15).length, "Gemeinden mit Wohnplatz > 15 min Feuerwehr-Anfahrt", ""),
          kachel(rows.filter(r => !r.anl).length, "Gemeinden ohne Anlaufstelle in der Datenbasis", "")),
        h("div", { style: "overflow:auto" }, h("table", { class: "tbl" },
          h("tr", {}, ...phasen.map(p => h("th", { colspan: p.n, style: "background:#eef2f7" }, p.p))),
          h("tr", {}, ...SPALTEN.map(s => h("th", { style: "cursor:pointer", onclick: () => { if (sortK === s.k) sortAuf = !sortAuf; else { sortK = s.k; sortAuf = s.k === "name" || s.k === "vg"; } zeichnen(); } }, s.t + (sortK === s.k ? (sortAuf ? " ▲" : " ▼") : "")))),
          ...sorted.map(r => h("tr", {}, ...SPALTEN.map(s => h("td", {}, r[s.k] == null ? "–" : typeof r[s.k] === "number" ? r[s.k].toLocaleString("de-DE") : r[s.k])))))),
        h("div", { class: "zeile", style: "margin-top:8px" }, h("button", { onclick: () => download("Resilienz_Kennzahlen.csv", toCSV(rows), "text/csv") }, "Als Tabelle (CSV)"), h("button", { onclick: () => window.print() }, "Drucken")));
    };
    zeichnen();
  }, 20);
}
