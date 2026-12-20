// Externe Lage: amtliche Daten auf Knopfdruck, Speicherung mit Zeitstempel, Hochwasserszenarien
import { anhaengen, eintragLink } from "./util.js";
import { h, datumZeit, alterText, alterMin, toast, isoLokal } from "./util.js";
import { alle, speichern, einstellung } from "./store.js";
import * as live from "./live.js";
import { DB, KATEGORIEN } from "./datenbasis.js";
import { aktiveLageId, log } from "./lagebuch.js";
import { skalaElement } from "./lagestufe.js";

let box, anzeige = null;

export async function render(container) {
  box = container;
  const lageId = aktiveLageId();
  const verlauf = lageId ? (await alle("lagedaten", lageId)).sort((a, b) => b.zeit.localeCompare(a.zeit)) : [];
  const uebung = einstellung("betriebsart") === "Übung";
  if (anzeige && (anzeige.lageId !== (lageId || "ohne-lage") || !!anzeige.fiktiv !== uebung)) anzeige = null;
  if (!anzeige) anzeige = verlauf.find(v => v.art === "Externe Lage" && !!v.fiktiv === uebung) || null;
  const status = h("span", { class: "muted" });
  const knopf = h("button", { class: "primaer gross", onclick: async () => {
    knopf.disabled = true; status.textContent = "Rufe ab …";
    try {
      const res = await live.abrufen(null, t => status.textContent = "erhalten: " + t);
      const ok = Object.values(res.quellen).filter(q => q.ok).length, n = Object.keys(res.quellen).length;
      const rec = res.fiktiv ? { typ: "lagedaten", lageId: lageId || "ohne-lage", zeit: res.zeit, art: "Externe Lage", fiktiv: true, uebung: true, titel: "ÜBUNG: fiktive Mess- und Warnwerte", daten: res }
        : { typ: "lagedaten", lageId: lageId || "ohne-lage", zeit: res.zeit, art: "Externe Lage", titel: `Abruf amtlicher Daten (${ok} von ${n} Quellen)`, daten: res };
      if (lageId) { await speichern(rec, { still: true }); await log(`${res.fiktiv ? "ÜBUNG, fiktive Werte übernommen" : "Externe Lage abgerufen und gespeichert"}: ${ok} von ${n} Quellen. ${res.bewertung.filter(b => b.ernst >= 2).map(b => b.text).join(" ") || "Keine Auffälligkeit nach Schwellen."}`, { art: "Lagedaten", quelle: "Amtliche Dienste", bezug: rec.id }); }
      anzeige = rec; toast(res.fiktiv ? "ÜBUNG: fiktive Werte übernommen. Es wurde nichts live abgerufen." : "Daten abgerufen und mit Zeitstempel gespeichert", "ok");
    } catch (e) { toast("Abruf fehlgeschlagen: " + e.message, "fehler"); }
    knopf.disabled = false; neu();
  } }, uebung ? "Fiktive Werte der Übung jetzt übernehmen" : "Aktuelle Daten jetzt abrufen");

  anhaengen(box, 
    uebung ? h("div", { class: "uebung", style: "position:static;margin-bottom:8px" }, "ÜBUNG · alle Werte auf dieser Seite sind fiktiv") : null,
    uebung ? h("div", { class: "alarm" }, h("b", {}, "Übung: keine Livedaten. "), "Pegel, Warnungen, Regen, Wind, Strahlung und Erdbeben auf dieser Seite stammen von der Übung und sind erfunden. Echte Werte ruft das Programm nur außerhalb der Betriebsart Übung ab.") : null,
    h("div", { class: "karte" },
      h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, uebung ? "Fiktive Lage von außen (Übung)" : "Externe Lage"), knopf, status),
      h("p", { class: "muted" }, uebung ? "Die Übung liefert Pegel, Warnungen, Regen, Wind, Strahlung und Erdbeben als erfundene Werte, die sich mit der Übungszeit entwickeln. Sie werden automatisch alle paar Minuten fortgeschrieben und mit Zeitstempel in der Übungslage gespeichert. Es wird kein amtlicher Dienst abgefragt." : "Abgerufen werden Pegel (RLP, NRW), Warnungen (DWD, BBK), die Regen- und Windvorhersage für sechs Orte im Kreis, die Strahlung (Ortsdosisleistung des Bundesamts für Strahlenschutz) und Erdbeben im Umkreis. Jeder Abruf wird mit Zeitstempel in der Lage gespeichert. Maßgeblich bleiben die amtlichen Meldewege über Leitstelle und Katastrophenschutzbehörde."),
      !live.proxyVerfuegbar() && !uebung ? h("div", { class: "hinweis" }, "Pegel NRW, die Pegel-Vorhersage RLP und die BBK-Warnungen lassen die Abfrage direkt aus dem Browser nicht zu. In der öffentlichen Fassung fehlen sie deshalb; vollständig live gibt es sie nur über den Stabsserver. Stattdessen die verlinkten Portale öffnen.") : null,
      !lageId ? h("div", { class: "warnung" }, "Keine Lage aktiv: Abrufe werden angezeigt, aber nicht gespeichert.") : null),
    anzeige ? darstellung(anzeige) : h("div", { class: "leer karte" }, "Noch kein Abruf. Bitte „Aktuelle Daten jetzt abrufen“ drücken."),
    szenarioKarte(anzeige),
    beobachtungKarte(lageId),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Gespeicherte Lagedaten dieser Lage"),
      verlauf.length ? h("table", { class: "tbl" }, h("tr", {}, h("th", {}, "Zeitpunkt"), h("th", {}, "Art"), h("th", {}, "Inhalt"), h("th", {}, "")),
        ...verlauf.slice(0, 100).map(v => h("tr", {}, h("td", { style: "white-space:nowrap" }, datumZeit(v.zeit)), h("td", {}, v.art), h("td", {}, v.titel + (v.text ? ": " + v.text : "")),
          h("td", {}, v.daten ? h("button", { class: "klein", onclick: () => { anzeige = v; neu(); window.scrollTo(0, 0); } }, "Anzeigen") : null)))) : h("div", { class: "muted" }, "Noch nichts gespeichert.")),
    linkKarte());
}

export function aktualisieren(typ) { if (["lagedaten", "*"].includes(typ) && box && !box.querySelector("input:focus, textarea:focus")) neu(); }
function neu() { box.innerHTML = ""; render(box); }

function alterBadge(iso, grenze = 30) {
  const m = alterMin(iso);
  if (grenze === null) return h("span", { class: "muted" }, ` (${alterText(iso)})`);
  if (m <= grenze) return h("span", { class: "muted" }, ` (${alterText(iso)})`);
  return h("span", { class: m > 30 ? "alt" : "muted" }, ` (${alterText(iso)}${m > 30 ? ", VERALTET" : ""})`);
}

function darstellung(rec) {
  const res = rec.daten, q = res.quellen;
  const teile = [];
  teile.push(h("div", { class: "zeile" }, h("h3", { class: "wachsen", style: "margin:0" }, res.fiktiv ? `ÜBUNG: fiktive Werte, Stand ${datumZeit(res.zeit)}` : `Abruf vom ${datumZeit(res.zeit)}`), alterBadge(res.zeit)));
  const bew = res.bewertung || [];
  teile.push(h("h4", {}, "Folgerung nach Schwellen der Rollenbeschreibung"), bew.length ? h("div", {}, ...bew.map(b => h("div", { class: b.ernst >= 3 ? "alarm" : b.ernst >= 2 ? "warnung" : "hinweis" }, b.text))) : h("div", { class: "ok" }, "Keine Schwelle erreicht."));

  // Warnungen
  const dwd = q.dwd;
  teile.push(quelleKopf("Warnungen des Deutschen Wetterdienstes", dwd));
  if (dwd?.ok) teile.push(dwd.werte.length ? h("table", { class: "tbl" }, h("tr", {}, ...["Gebiet", "Art", "Ereignis", "Stufe", "gültig von", "bis"].map(x => h("th", {}, x))),
    ...dwd.werte.map(w => h("tr", {}, h("td", {}, w.gebiet), h("td", {}, w.typ), h("td", { title: w.text }, w.ereignis), h("td", {}, w.stufe), h("td", {}, datumZeit(w.beginn)), h("td", {}, w.ende ? datumZeit(w.ende) : "–")))) : h("div", { class: "ok" }, "Keine Warnung für den Kreis und die Nachbarkreise."));
  const bbk = q.bbk?.ok ? q.bbk : (zwBbk(q) || q.bbk);
  teile.push(quelleKopf("Warnungen BBK (MoWaS, Hochwasser, Polizei)", bbk));
  if (bbk?.ok) teile.push(bbk.werte.length ? h("ul", {}, ...bbk.werte.map(w => h("li", {}, `${w.gebiet}: ${w.titel} (${w.schwere}, ${w.quelle})`))) : h("div", { class: "ok" }, "Keine aktive Warnung."));

  // Pegel
  teile.push(quelleKopf("Pegel Rheinland-Pfalz (aktuell)", q.pegel_rlp));
  if (q.pegel_rlp?.ok) teile.push(h("table", { class: "tbl" }, h("tr", {}, ...["Pegel", "Wasserstand", "Abfluss", "Messzeit", "Meldehöhe"].map(x => h("th", {}, x))),
    ...q.pegel_rlp.werte.map(w => h("tr", {}, h("td", {}, w.name), h("td", { style: "font-weight:700" }, w.w_cm + " cm"), h("td", {}, w.q_m3s ? w.q_m3s.toFixed(1) + " m³/s" : "–"), h("td", {}, datumZeit(w.zeit)), h("td", {}, /betzdorf/i.test(w.name) ? "200 cm" : "keine")))));
  const zw = q.zwischenspeicher?.ok ? q.zwischenspeicher : null;
  const ausZw = (feld, stelle) => zw && Array.isArray(zw.werte[feld]) && zw.werte[feld].length ? { ok: true, stelle: stelle + " (aus automatischem Abruf)", art: "zwischengespeichert", werte: zw.werte[feld], abruf: zw.ausgabe, ausgabe: zw.ausgabe } : null;
  const vorh = q.pegel_rlp_vorhersage?.ok ? q.pegel_rlp_vorhersage : ausZw("pegel_rlp", "LfU RLP, Hochwasservorhersagedienst") || q.pegel_rlp_vorhersage;
  teile.push(quelleKopf("Pegel RLP mit Tendenz und Vorhersage", vorh));
  if (vorh?.ok) teile.push(h("table", { class: "tbl" }, h("tr", {}, ...["Pegel", "W", "Tendenz 1 h", "Verlauf", "Vorhersage"].map(x => h("th", {}, x))),
    ...vorh.werte.map(w => h("tr", {}, h("td", {}, w.name), h("td", {}, w.fehler ? "Fehler" : w.w_cm + " cm"), h("td", {}, w.tendenz_1h_cm != null ? (w.tendenz_1h_cm > 0 ? "+" : "") + w.tendenz_1h_cm + " cm" : "–"), h("td", {}, spark(w.reihe?.map(x => x.y))), h("td", {}, w.vorhersage ? "liegt vor (hochwasser.rlp.de)" : "keine")))));
  const nrw = q.pegel_nrw?.ok ? q.pegel_nrw : ausZw("pegel_nrw", "LANUK NRW, Hochwasserportal") || q.pegel_nrw;
  teile.push(quelleKopf("Pegel NRW an der Sieg", nrw));
  if (nrw?.ok) teile.push(h("table", { class: "tbl" }, h("tr", {}, ...["Pegel", "W", "Tendenz 1 h", "Informationswerte", "Messzeit", "Verlauf"].map(x => h("th", {}, x))),
    ...nrw.werte.map(w => h("tr", {}, h("td", {}, w.name), h("td", { style: "font-weight:700" }, w.w_cm != null ? w.w_cm + " cm" : w.fehler || "–"), h("td", {}, w.tendenz_1h_cm != null ? w.tendenz_1h_cm.toFixed?.(1) + " cm" : "–"), h("td", {}, (w.informationswerte || [w.iw1_cm, w.iw2_cm, w.iw3_cm].filter(Boolean)).join(" / ") || "–"), h("td", {}, w.zeit ? datumZeit(w.zeit) : w.w_zeit ? datumZeit(w.w_zeit) : ""), h("td", {}, spark((w.reihe || w.reihe_w || []).map(x => x.y)))))));

  // Vorhersage
  const vh = q.vorhersage;
  teile.push(quelleKopf("Vorhersage Regen und Wind (DWD MOSMIX, Punktvorhersage)", vh));
  if (vh?.ok) teile.push(h("div", { class: "muted" }, "Vorhersage, keine Warnung. Schwellen DWD: Starkregen Stufe 2 ab 15 l/m² in 1 h oder 20 l/m² in 6 h, Stufe 3 ab 25 l/m² in 1 h oder 35 l/m² in 6 h. Sturmböen ab 65 km/h, orkanartige Böen ab 105 km/h."),
    h("table", { class: "tbl" }, h("tr", {}, ...["Ort", "Regen 6 h", "Regen 24 h", "Regen 72 h", "max. 1 h (24 h)", "Böen max 24 h", "Böen max 72 h", "Regen je Stunde (72 h)", "Station"].map(x => h("th", {}, x))),
      ...vh.werte.map(w => w.fehler ? h("tr", {}, h("td", {}, w.ort), h("td", { colspan: 8 }, "Fehler: " + w.fehler)) : h("tr", {},
        h("td", {}, w.ort), zelle(w.regen_6h, "l/m²", 20, 35), zelle(w.regen_24h, "l/m²", 30, 50), zelle(w.regen_72h, "l/m²", 50, 80), zelle(w.regen_max_1h_24h, "l/m²", 15, 25), zelle(w.boe_max_24h, "km/h", 65, 105), zelle(w.boe_max_72h, "km/h", 65, 105),
        h("td", {}, spark(w.stunden?.map(s => s.rr || 0), true)), h("td", { class: "muted" }, w.station)))));
  // Strahlung und Erdbeben
  teile.push(quelleKopf("Strahlung: Ortsdosisleistung (BfS-Messnetz, Umkreis rund 50 km)", q.strahlung));
  if (q.strahlung?.ok) teile.push(h("div", { class: "muted" }, "Einordnung: " + live.ODL_HINTERGRUND + ". Keine Alarmschwelle, sondern Orientierung."),
    skalaElement(Math.min(100, (q.strahlung.werte[0]?.wert || 0) / 0.5 * 100), { titel: `Höchster Wert ${String(q.strahlung.werte[0]?.wert ?? "–").replace(".", ",")} µSv/h (${q.strahlung.werte[0]?.name || ""})`, klein: true, marken: ["0", "0,1", "0,2", "0,3", "0,4", "≥ 0,5 µSv/h"] }),
    h("table", { class: "tbl" }, h("tr", {}, ...["Messstelle", "µSv/h", "Messende", "Status"].map(x => h("th", {}, x))),
      ...q.strahlung.werte.slice(0, 12).map(w => h("tr", {}, h("td", {}, w.name), h("td", { style: "font-weight:700" }, String(w.wert).replace(".", ",")), h("td", {}, datumZeit(w.zeit)), h("td", { class: "muted" }, `${w.status || ""}${w.geprueft ? "" : ", ungeprüfter Rohwert"}`)))));
  teile.push(quelleKopf("Erdbeben (EMSC, Umkreis 150 km, 30 Tage)", q.erdbeben));
  if (q.erdbeben?.ok) teile.push(q.erdbeben.werte.length ? h("table", { class: "tbl" }, h("tr", {}, ...["Zeit", "Magnitude", "Region", "Entfernung", "Tiefe", "Meldestelle"].map(x => h("th", {}, x))),
    ...q.erdbeben.werte.slice(0, 15).map(w => h("tr", {}, h("td", {}, datumZeit(w.zeit)), h("td", { style: `font-weight:700;${w.mag >= 3 ? "color:var(--rot)" : ""}` }, `${String(w.mag).replace(".", ",")} ${w.magtyp || ""}`), h("td", {}, w.region), h("td", {}, w.entfernung_km + " km"), h("td", {}, w.tiefe_km + " km"), h("td", { class: "muted" }, w.quelle)))) : h("div", { class: "ok" }, "Keine Ereignisse gemeldet."));
  teile.push(quelleKopf("Letzter automatischer Abruf (Zwischenspeicher)", q.zwischenspeicher));
  return h("div", { class: "karte" }, ...teile);
}

function zwBbk(q) {
  const zw = q.zwischenspeicher; if (!zw?.ok || !Array.isArray(zw.werte.bbk)) return null;
  return { ok: true, stelle: "BBK Warn-API (aus automatischem Abruf)", art: "zwischengespeichert", werte: zw.werte.bbk.filter(w => !w.fehler), abruf: zw.ausgabe, ausgabe: zw.ausgabe };
}

function zelle(v, einheit, gelb, rot) { return h("td", { style: `font-weight:600;${v >= rot ? "color:var(--rot)" : v >= gelb ? "color:var(--gelb)" : ""}` }, v != null ? `${v} ${einheit}` : "–"); }

function quelleKopf(titel, q) {
  if (!q) return h("h4", {}, titel, h("span", { class: "muted" }, " – nicht abgerufen"));
  return h("div", {}, h("h4", { style: "margin-bottom:2px" }, titel),
    h("div", { class: "muted" }, q.ok ? `Stelle: ${q.stelle}. Art: ${q.art}. ${q.ausgabe ? "Ausgabe laut Quelle: " + datumZeit(q.ausgabe) + ". " : ""}Abruf: ${datumZeit(q.abruf)}` : "", q.ok ? (/Erdbeben/.test(titel) ? alterBadge(q.abruf) : alterBadge(q.ausgabe || q.abruf, /Strahlung/.test(titel) ? 180 : 30)) : null),
    !q.ok ? h("div", { class: q.uebersprungen ? "hinweis" : "warnung" }, (q.uebersprungen ? "" : "Abruf gescheitert: ") + q.fehler + (q.uebersprungen ? "" : ". Ersatzweg: Abfrage über die Leitstelle, telefonische Auskunft Hochwasservorhersagezentrale oder Wetterberatung, Pegelablesung vor Ort durch Feuerwehr oder Bauhof, Rundfunk. Keine Schätzung als Ersatz.")) : null);
}

function spark(werte, balken = false) {
  if (!werte?.length) return "–";
  const w = 140, hh = 28, max = Math.max(...werte, balken ? 1 : -Infinity), min = balken ? 0 : Math.min(...werte);
  const sx = i => i / Math.max(1, werte.length - 1) * w, sy = v => hh - 2 - ((v - min) / Math.max(1e-9, max - min)) * (hh - 4);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${hh}`); svg.setAttribute("class", "sparkline"); svg.setAttribute("width", w); svg.setAttribute("height", hh);
  if (balken) svg.innerHTML = werte.map((v, i) => `<rect x="${sx(i)}" y="${sy(v)}" width="${Math.max(1, w / werte.length - .5)}" height="${hh - 2 - sy(v)}" fill="${v >= 15 ? "#b3261e" : v >= 5 ? "#e0a000" : "#0b4f8a"}"/>`).join("");
  else svg.innerHTML = `<polyline fill="none" stroke="#0b4f8a" stroke-width="1.5" points="${werte.map((v, i) => sx(i) + "," + sy(v)).join(" ")}"/>`;
  const t = document.createElement("span"); t.title = `min ${Math.min(...werte)} · max ${Math.max(...werte)}`; t.append(svg); return t;
}

function szenarioKarte(rec) {
  const betz = rec?.daten?.quellen?.pegel_rlp?.werte?.find(w => /betzdorf/i.test(w.name));
  const s = live.SIEG_BETZDORF;
  const stufen = [["Meldehöhe 1", s.mh1], ["Meldehöhe 2", s.mh2], ["HQ2", s.hq2], ["HQ10", s.hq10], ["HQ20", s.hq20], ["HQ50", s.hq50]];
  const hw = DB.auswertungen.Einrichtungen_in_Hochwassergefahrenflaechen || [];
  const liste = h("div");
  const zeige = sz => {
    liste.innerHTML = "";
    // Einrichtungen, die nur neben der Fläche liegen, zählen nicht als „in der Gefahrenfläche“
    const rows = hw.filter(r => sz === "HQ10" ? /^HQ10\b/.test(r.betroffen_ab) : sz === "HQ100" ? /^HQ10\b|^HQ100/.test(r.betroffen_ab) : /^HQ/.test(r.betroffen_ab));
    const nah = sz === "HQ10" || sz === "HQ100" ? 0 : hw.filter(r => /neben/.test(r.betroffen_ab)).length;
    const gr = {}; rows.forEach(r => (gr[r.kategorie] ||= []).push(r));
    liste.append(h("div", { class: "muted" }, `${rows.length} Einrichtungen der Datenbasis liegen bei ${sz} in der Gefahrenfläche (Auswertung 07_Auswertungen, Hochwassergefahrenkarten RLP 2025).${nah ? ` Weitere ${nah} liegen bis etwa 50 m neben der Fläche des extremen Hochwassers und sind hier nicht aufgeführt.` : ""}`),
      ...Object.entries(gr).sort((a, b) => (KATEGORIEN[a[0]]?.schutz || 9) - (KATEGORIEN[b[0]]?.schutz || 9)).map(([k, rs]) => h("details", { open: ["PFL", "KRH", "KIT", "SCH"].includes(k) },
        h("summary", {}, `${KATEGORIEN[k]?.label || k}: ${rs.length}`), h("ul", { style: "font-size:16px" }, ...rs.map(r => h("li", {}, eintragLink(r), `, ${r.strasse || ""}, ${r.ortsgemeinde} – ab ${r.betroffen_ab}${r.im_gesetzlichen_uesg === "ja" ? ", im gesetzlichen Überschwemmungsgebiet" : ""}`))))));
  };
  return h("div", { class: "karte" },
    h("h3", { style: "margin-top:0" }, "Hochwasserszenarien Sieg und Gefahrenkarten"),
    h("div", { class: "muted" }, s.quelle),
    h("div", { class: "zeile", style: "margin:10px 0" }, ...stufen.map(([n, v]) => h("div", { class: "kachel " + (betz && betz.w_cm >= v ? "rot" : ""), style: "min-width:110px" }, h("div", { class: "wert" }, v + " cm"), h("div", { class: "name" }, n))),
      h("div", { class: "kachel", style: "min-width:150px" }, h("div", { class: "wert" }, betz ? betz.w_cm + " cm" : "–"), h("div", { class: "name" }, betz ? `Betzdorf aktuell, ${datumZeit(betz.zeit)}` : "Betzdorf: noch nicht abgerufen"))),
    hw.length ? h("div", {}, h("div", { class: "zeile" }, h("span", {}, "Betroffene Einrichtungen bei:"), ...["HQ10", "HQ100", "HQextrem"].map(sz => h("button", { onclick: () => zeige(sz) }, sz)),
      h("button", { onclick: () => window.stabsportal.zeige("karte", { wms: ["hwgk_hq100"] }) }, "Gefahrenkarte HQ100 auf der Karte"),
      h("button", { onclick: () => window.stabsportal.zeige("karte", { wms: ["sfgk_10_1h_x"] }) }, "Sturzflutkarte auf der Karte")), liste)
      : h("div", { class: "warnung" }, "Auswertung der Einrichtungen in Hochwassergefahrenflächen nicht geladen (Datenbasis 07_Auswertungen)."));
}

function beobachtungKarte(lageId) {
  const zt = h("input", { type: "datetime-local", value: isoLokal() });
  const titel = h("input", { placeholder: "z. B. Pegelablesung Feuerwehr Wissen, Niederschlag Messung Bauhof" });
  const text = h("textarea", { placeholder: "Wert, Ort, Beobachter. Meldungen aus Ortslagen haben Vorrang vor Messwerten (Rolle 17)." });
  return h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Eigene Lagedaten mit Zeitstempel speichern"),
    h("div", { class: "raster r12" }, h("div", {}, h("label", {}, "Zeitpunkt"), zt), h("div", {}, h("label", {}, "Bezeichnung"), titel)), h("label", {}, "Inhalt"), text,
    h("button", { class: "primaer", style: "margin-top:8px", disabled: !lageId, onclick: async () => {
      if (!titel.value.trim() && !text.value.trim()) return;
      const r = await speichern({ typ: "lagedaten", lageId, zeit: new Date(zt.value).toISOString(), art: "Eigene Beobachtung", titel: titel.value.trim() || "Beobachtung", text: text.value.trim() });
      await log(`Lagedaten gespeichert: ${r.titel}: ${r.text}`, { art: "Lagedaten", zeit: r.zeit, bezug: r.id });
      toast("Gespeichert", "ok");
    } }, "Speichern"));
}

function linkKarte() {
  const L = [["Hochwasservorhersagedienst RLP", "https://www.hochwasser.rlp.de"], ["Hochwasserportal NRW", "https://hochwasserportal.nrw"], ["Länderübergreifendes Hochwasserportal", "https://www.hochwasserzentralen.de"], ["DWD Warnungen", "https://www.dwd.de/warnungen"], ["Warnungen BBK", "https://warnung.bund.de/meldungen"], ["Wasserportal RLP (Pegel, Sturzflutgefahrenkarten)", "https://wasserportal.rlp-umwelt.de"], ["Verkehrsmeldungen RLP (LBM)", "https://verkehr.rlp.de"]];
  return h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Amtliche Portale"), h("div", { class: "zeile" }, ...L.map(([n, u]) => h("a", { href: u, target: "_blank", rel: "noopener", style: "margin-right:14px" }, n))));
}
