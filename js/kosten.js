// Kosten: Verpflegungsrechner, Rechner für Fremdleistungen (Maschinen und Personal mit Zuschlägen),
// Angebote einholen und dokumentieren, Beauftragung mit Auftragswert.
// Alle Sätze sind Planungsannahmen mit Quelle; sie lassen sich hier ändern (gespeichert je Arbeitsplatz).
import { h, anhaengen, datumZeit, toast, download, toCSV } from "./util.js";
import { alle, speichern, einstellung, setzeEinstellung } from "./store.js";
import { log } from "./lagebuch.js";

const eur = n => (Math.round(n * 100) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";

export const QUELLEN = {
  lohn: "Tarifstundenlöhne Bauhauptgewerbe West ab 01.04.2025 (EG 1 15,27 € bis EG 6 28,27 €), Faktor rund 2,3 für Lohnnebenkosten und Gemeinkosten (Annahme)",
  geraet: "Tagesmietpreise Baumaschinen 2025/26 ohne Bediener (Marktübersicht Vermieter, z. B. Minibagger 120–150 €, Midibagger 240–300 €, Radlader 170–260 € je Tag netto) zuzüglich Bediener und Diesel (Annahme)",
  thw: "Zum Vergleich: THW-Abrechnungsverordnung (BGBl. I 2021, S. 4669), Anlage: Sätze je Einsatzstunde für Helfer und Fahrzeuge",
  verpflegung: "Planungssätze je Person und Tag (Annahme, Großküche/Caterer): Frühstück 6 €, Mittag 12 €, Abend 9 €, Getränke 4 €, Zwischenmahlzeit 3 € netto; Trinkwasser 2,5–3 l je Person und Tag (Sphere-Handbuch)",
};

export const STANDARD = {
  maschinen: [
    { id: "minibagger", name: "Minibagger bis 2 t mit Fahrer", satz: 74 },
    { id: "kompaktbagger", name: "Kompaktbagger 3–6 t mit Fahrer", satz: 82 },
    { id: "midibagger", name: "Midibagger 7–10 t mit Fahrer", satz: 98 },
    { id: "grossbagger", name: "Mobil-/Kettenbagger 14–30 t mit Fahrer, inkl. Diesel", satz: 127 },
    { id: "radlader", name: "Radlader mittel mit Fahrer", satz: 93 },
    { id: "kipper", name: "3-Achs-Kipper mit Fahrer", satz: 88 },
    { id: "transporter", name: "Transporter 3,5 t mit Fahrer", satz: 60 },
    { id: "traktor", name: "Traktor mit Anhänger oder Wasserfass, mit Fahrer", satz: 75 },
    { id: "schneepflug", name: "Unimog/Lkw mit Schneepflug und Streuer, mit Fahrer", satz: 120 },
    { id: "notstrom", name: "Notstromaggregat 100 kVA (je Stunde, ohne Diesel)", satz: 12.5 },
  ],
  personal: [
    { id: "helfer", name: "Helfer / Bauwerker (EG 1–2)", satz: 35 },
    { id: "facharbeiter", name: "Facharbeiter (EG 3)", satz: 53 },
    { id: "geraetefuehrer", name: "Geräteführer (EG 4)", satz: 57 },
    { id: "vorarbeiter", name: "Vorarbeiter / Polier (EG 5–6)", satz: 65 },
  ],
  wg: 8, nacht: 25, sonntag: 50, feiertag: 100, ust: 19, diesel: 1.60,
  mahlzeiten: [{ id: "fruehstueck", name: "Frühstück", satz: 6 }, { id: "mittag", name: "Mittagessen", satz: 12 }, { id: "abend", name: "Abendessen", satz: 9 }, { id: "getraenke", name: "Getränke", satz: 4 }, { id: "zwischen", name: "Zwischenmahlzeit", satz: 3 }],
};
export function saetze() { const s = einstellung("kostensaetze", null); return s ? { ...STANDARD, ...s } : structuredClone(STANDARD); }

const zahl = (v, d = 0) => { const n = parseFloat(String(v).replace(",", ".")); return isNaN(n) ? d : n; };
const inp = (val, w = 100, attrs = {}) => h("input", { type: "number", step: "any", value: val, style: `width:${w}px`, ...attrs });

// ------------------------------------------------------------ Teil "Kosten" im Bereich Stab
export async function teil(box, lage) {
  const S = saetze();
  anhaengen(box, h("div", { class: "raster r2" }, verpflegung(S, lage), fremdleistung(S, lage)), satzKarte(S));
  const anf = (await alle("anforderung", lage.id)).filter(a => a.angebote?.length || a.auftrag);
  const summe = anf.filter(a => a.auftrag).reduce((s, a) => s + zahl(a.auftrag.wert_brutto), 0);
  anhaengen(box, h("div", { class: "karte" }, h("div", { class: "zeile" }, h("h3", { class: "wachsen", style: "margin:0" }, `Angebote und Aufträge dieser Lage (Auftragswert gesamt ${eur(summe)} brutto)`),
      h("button", { class: "klein", onclick: () => download("Auftraege.csv", toCSV(anf.flatMap(a => [...(a.angebote || []).map(o => ({ Anforderung: "A" + a.nr, Was: a.was, Art: "Angebot", Anbieter: o.anbieter, Datum: o.datum, Netto: o.netto, Brutto: o.brutto, Bemerkung: o.bemerkung })), ...(a.auftrag ? [{ Anforderung: "A" + a.nr, Was: a.was, Art: "Auftrag", Anbieter: a.auftrag.anbieter, Datum: a.auftrag.datum, Netto: a.auftrag.wert_netto, Brutto: a.auftrag.wert_brutto, Bemerkung: `${a.auftrag.grundlage}; beauftragt von ${a.auftrag.von}` }] : [])])), "text/csv") }, "CSV")),
    anf.length ? h("table", { class: "tbl" }, h("tr", {}, ...["Anforderung", "Angebote", "Auftrag an", "Auftragswert brutto", "Grundlage", "beauftragt"].map(x => h("th", {}, x))),
      ...anf.map(a => h("tr", {}, h("td", {}, `A${a.nr} ${a.was}`), h("td", {}, (a.angebote || []).map(o => `${o.anbieter}: ${o.brutto ? eur(zahl(o.brutto)) : "–"}`).join("; ") || "–"),
        h("td", {}, a.auftrag?.anbieter || "–"), h("td", {}, a.auftrag ? eur(zahl(a.auftrag.wert_brutto)) : "–"), h("td", {}, a.auftrag?.grundlage || ""), h("td", {}, a.auftrag ? `${datumZeit(a.auftrag.zeit)} ${a.auftrag.von}` : "")))) :
      h("div", { class: "muted" }, "Angebote und Aufträge werden an der jeweiligen Anforderung erfasst (Bereich Stab › Anforderungen › „Angebote und Auftrag“).")));
}

function verpflegung(S, lage) {
  const personen = inp(100), tage = inp(3), vorrat = inp(0, 120), zuschlag = inp(10, 70);
  const haken = S.mahlzeiten.map(m => ({ m, cb: h("input", { type: "checkbox", checked: m.id !== "zwischen", style: "width:auto" }), satz: inp(m.satz, 80) }));
  const out = h("div");
  const rechne = () => {
    const p = zahl(personen.value), t = zahl(tage.value), z = 1 + zahl(zuschlag.value) / 100;
    const jeTag = haken.filter(x => x.cb.checked).reduce((s, x) => s + zahl(x.satz.value), 0);
    const mahl = haken.filter(x => x.cb.checked && x.m.id !== "getraenke").length;
    const netto = p * t * jeTag * z, brutto = netto * (1 + S.ust / 100);
    const portionen = p * mahl, vorr = zahl(vorrat.value);
    const tageGesichert = portionen ? vorr / portionen : 0;
    const bis = new Date(Date.now() + tageGesichert * 86400e3);
    out.innerHTML = "";
    out.append(h("table", { class: "tbl rechner" },
      h("tr", {}, h("td", {}, "Kosten je Person und Tag"), h("td", {}, eur(jeTag * z) + " netto")),
      h("tr", {}, h("td", {}, `Portionen je Tag (${mahl} Mahlzeiten)`), h("td", {}, portionen.toLocaleString("de-DE"))),
      h("tr", {}, h("td", {}, "Portionen gesamt"), h("td", {}, (portionen * t).toLocaleString("de-DE"))),
      h("tr", {}, h("td", {}, "Trinkwasser je Tag (2,5–3 l je Person)"), h("td", {}, `${(p * 2.5).toLocaleString("de-DE")}–${(p * 3).toLocaleString("de-DE")} l`)),
      h("tr", { class: "summe" }, h("td", {}, `Kosten ${t} Tage`), h("td", {}, `${eur(netto)} netto · ${eur(brutto)} brutto`)),
      h("tr", {}, h("td", {}, "Versorgung gesichert mit vorhandenem Vorrat"), h("td", {}, vorr ? `${tageGesichert.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Tage, also bis etwa ${datumZeit(bis)}` : "kein Vorrat eingetragen"))));
    out.dataset.text = `Verpflegung: ${p} Personen, ${t} Tage, ${mahl} Mahlzeiten je Tag. Kosten ${eur(netto)} netto, ${eur(brutto)} brutto (Planungssätze, Zuschlag ${zuschlag.value} % für Ausgabe und Logistik). Trinkwasser ${p * 2.5}–${p * 3} l je Tag.${vorr ? ` Vorrat ${vorr} Portionen reicht bis etwa ${datumZeit(bis)}.` : ""}`;
  };
  [personen, tage, vorrat, zuschlag, ...haken.flatMap(x => [x.cb, x.satz])].forEach(e => e.addEventListener("input", rechne));
  const k = h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Verpflegungsrechner"),
    h("div", { class: "zeile" }, h("label", {}, "Personen"), personen, h("label", {}, "Tage"), tage, h("label", {}, "Zuschlag Logistik %"), zuschlag),
    h("div", { class: "zeile" }, h("label", {}, "Vorrat (Portionen)"), vorrat),
    h("table", { class: "tbl rechner", style: "margin:8px 0" }, ...haken.map(x => h("tr", {}, h("td", {}, h("label", { style: "display:flex;gap:6px;align-items:center;margin:0;color:inherit" }, x.cb, x.m.name)), h("td", {}, x.satz, " € netto")))),
    out, h("div", { class: "zeile" }, h("button", { class: "klein", onclick: async () => { await log(out.dataset.text, { art: "Kosten" }); toast("Ins Logbuch übernommen", "ok"); } }, "Ins Logbuch")),
    h("div", { class: "muted", style: "margin-top:6px" }, "Quelle der Sätze: " + QUELLEN.verpflegung));
  rechne();
  return k;
}

function fremdleistung(S, lage) {
  const zeilen = [];
  const tb = h("tbody");
  const out = h("div");
  const wg = inp(S.wg, 70), zus = h("select", { style: "width:auto" }, ...[["0", "werktags tagsüber"], [String(S.nacht), `Nacht (+${S.nacht} %)`], [String(S.sonntag), `Sonntag (+${S.sonntag} %)`], [String(S.feiertag), `Feiertag (+${S.feiertag} %)`]].map(([v, l]) => h("option", { value: v }, l)));
  const diesel = inp(0, 90), dieselPreis = inp(S.diesel, 80), anfahrt = inp(0, 90);
  const alleSaetze = [...S.maschinen.map(m => ({ ...m, gruppe: "Maschine" })), ...S.personal.map(m => ({ ...m, gruppe: "Personal" }))];
  const neueZeile = (id = "grossbagger", anzahl = 1, std = 8) => {
    const sel = h("select", { style: "width:auto;max-width:320px" }, ...alleSaetze.map(s => h("option", { value: s.id, selected: s.id === id }, `${s.gruppe}: ${s.name} (${eur(s.satz)}/h)`)));
    const n = inp(anzahl, 60), st = inp(std, 70), satz = inp(alleSaetze.find(s => s.id === id)?.satz || 0, 80);
    sel.onchange = () => { satz.value = alleSaetze.find(s => s.id === sel.value)?.satz || 0; rechne(); };
    const z = { sel, n, st, satz };
    const tr = h("tr", {}, h("td", {}, sel), h("td", {}, n), h("td", {}, st), h("td", {}, satz), h("td", { class: "betrag" }), h("td", {}, h("button", { class: "klein", onclick: () => { zeilen.splice(zeilen.indexOf(z), 1); tr.remove(); rechne(); } }, "×")));
    z.tr = tr; zeilen.push(z); tb.append(tr);
    [n, st, satz].forEach(e => e.addEventListener("input", rechne));
    rechne();
  };
  function rechne() {
    let basis = 0;
    for (const z of zeilen) { const b = zahl(z.n.value) * zahl(z.st.value) * zahl(z.satz.value); basis += b; z.tr.querySelector(".betrag").textContent = eur(b); }
    const zuschlag = basis * zahl(zus.value) / 100;
    const d = zahl(diesel.value) * zahl(dieselPreis.value), a = zahl(anfahrt.value);
    const zw = basis + zuschlag + d + a;
    const gewinn = zw * zahl(wg.value) / 100;
    const netto = zw + gewinn, ust = netto * S.ust / 100;
    out.innerHTML = "";
    out.append(h("table", { class: "tbl rechner" },
      h("tr", {}, h("td", {}, "Maschinen und Personal"), h("td", {}, eur(basis))),
      h("tr", {}, h("td", {}, "Zuschlag Arbeitszeit"), h("td", {}, eur(zuschlag))),
      h("tr", {}, h("td", {}, "Diesel und An-/Abfahrt"), h("td", {}, eur(d + a))),
      h("tr", {}, h("td", {}, `Wagnis und Gewinn ${wg.value} %`), h("td", {}, eur(gewinn))),
      h("tr", {}, h("td", {}, "Summe netto"), h("td", {}, eur(netto))),
      h("tr", {}, h("td", {}, `Umsatzsteuer ${S.ust} %`), h("td", {}, eur(ust))),
      h("tr", { class: "summe" }, h("td", {}, "Schätzwert brutto"), h("td", {}, eur(netto + ust)))));
    out.dataset.text = `Kostenschätzung Fremdleistung: ${zeilen.map(z => `${z.n.value} × ${alleSaetze.find(s => s.id === z.sel.value)?.name} × ${z.st.value} h à ${z.satz.value} €`).join("; ")}; Zuschlag ${zus.selectedOptions[0]?.textContent}; W+G ${wg.value} %. Netto ${eur(netto)}, brutto ${eur(netto + ust)} (Planungssätze, kein Angebot).`;
  }
  [wg, zus, diesel, dieselPreis, anfahrt].forEach(e => e.addEventListener("input", rechne));
  const k = h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Fremdleistungen schätzen (Maschinen und Personal)"),
    h("table", { class: "tbl rechner" }, h("thead", {}, h("tr", {}, ...["Leistung", "Anzahl", "Stunden", "€/h netto", "Betrag", ""].map(x => h("th", {}, x)))), tb),
    h("div", { class: "zeile", style: "margin:6px 0" }, h("button", { class: "klein", onclick: () => neueZeile("kipper", 1, 8) }, "+ Zeile"),
      h("label", {}, "Arbeitszeit"), zus, h("label", {}, "Wagnis und Gewinn %"), wg),
    h("div", { class: "zeile" }, h("label", {}, "Diesel l"), diesel, h("label", {}, "€/l netto"), dieselPreis, h("label", {}, "An-/Abfahrt € pauschal"), anfahrt),
    out, h("div", { class: "zeile" }, h("button", { class: "klein", onclick: async () => { await log(out.dataset.text, { art: "Kosten" }); toast("Ins Logbuch übernommen", "ok"); } }, "Ins Logbuch")),
    h("div", { class: "muted", style: "margin-top:6px" }, `Schätzung für Haushalt und Plausibilitätsprüfung von Angeboten, kein Ersatz für ein Angebot. Quellen: ${QUELLEN.lohn}. ${QUELLEN.geraet}. ${QUELLEN.thw}.`));
  neueZeile("grossbagger", 1, 8); neueZeile("kipper", 2, 8); neueZeile("helfer", 2, 8);
  return k;
}

function satzKarte(S) {
  const felder = [...S.maschinen, ...S.personal, ...S.mahlzeiten].map(s => ({ s, i: inp(s.satz, 90) }));
  const allg = { wg: inp(S.wg, 70), nacht: inp(S.nacht, 70), sonntag: inp(S.sonntag, 70), feiertag: inp(S.feiertag, 70), ust: inp(S.ust, 70), diesel: inp(S.diesel, 70) };
  return h("details", { class: "karte" }, h("summary", {}, "Sätze anpassen (Planungsannahmen)"),
    h("div", { class: "muted" }, "Änderungen gelten an diesem Arbeitsplatz. Besser: Sätze aus Rahmenverträgen oder Vorjahresrechnungen des Kreises eintragen."),
    h("table", { class: "tbl rechner" }, ...felder.map(f => h("tr", {}, h("td", {}, f.s.name), h("td", {}, f.i, " €")))),
    h("div", { class: "zeile", style: "margin-top:8px" }, ...Object.entries({ wg: "W+G %", nacht: "Nacht %", sonntag: "Sonntag %", feiertag: "Feiertag %", ust: "USt %", diesel: "Diesel €/l" }).flatMap(([k, l]) => [h("label", {}, l), allg[k]])),
    h("div", { class: "zeile", style: "margin-top:8px" },
      h("button", { class: "primaer", onclick: () => { const n = structuredClone(S); for (const f of felder) for (const g of ["maschinen", "personal", "mahlzeiten"]) { const x = n[g].find(y => y.id === f.s.id); if (x) x.satz = zahl(f.i.value); } for (const [k, i] of Object.entries(allg)) n[k] = zahl(i.value); setzeEinstellung("kostensaetze", n); toast("Sätze gespeichert", "ok"); window.stabsportal.zeige("stab", { teil: "kosten" }); } }, "Speichern"),
      h("button", { onclick: () => { setzeEinstellung("kostensaetze", null); toast("Standardsätze wiederhergestellt", "ok"); window.stabsportal.zeige("stab", { teil: "kosten" }); } }, "Standard wiederherstellen")));
}

// ------------------------------------------------------------ Angebote und Beauftragung an einer Anforderung
export function angeboteDialog(a, lage) {
  const S = saetze();
  a.angebote = a.angebote || [];
  const dlg = h("dialog", { class: "dlg", style: "max-width:900px" });
  const liste = h("div");
  const zeichne = () => {
    liste.innerHTML = "";
    if (!a.angebote.length) liste.append(h("div", { class: "muted" }, "Noch kein Angebot erfasst."));
    else liste.append(h("table", { class: "tbl" }, h("tr", {}, ...["Anbieter", "Eingang", "netto", "brutto", "Bemerkung", ""].map(x => h("th", {}, x))),
      ...a.angebote.map((o, i) => h("tr", {}, h("td", {}, o.anbieter), h("td", {}, datumZeit(o.datum)), h("td", {}, o.netto ? eur(zahl(o.netto)) : "–"), h("td", {}, o.brutto ? eur(zahl(o.brutto)) : "–"), h("td", {}, o.bemerkung || ""),
        h("td", {}, h("button", { class: "klein", onclick: () => { auftragFelder.anbieter.value = o.anbieter; auftragFelder.netto.value = o.netto || ""; auftragFelder.brutto.value = o.brutto || ""; } }, "für Auftrag übernehmen"))))));
  };
  const nf = { anbieter: h("input", { value: a.anbieter || "" }), datum: h("input", { type: "datetime-local", value: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) }), netto: inp("", 120), brutto: inp("", 120), bemerkung: h("input", { placeholder: "z. B. Stundensätze, Verfügbarkeit ab, telefonisch/schriftlich" }) };
  nf.netto.oninput = () => { nf.brutto.value = (zahl(nf.netto.value) * (1 + S.ust / 100)).toFixed(2); };
  const auftragFelder = { anbieter: h("input", { value: a.auftrag?.anbieter || "" }), netto: inp(a.auftrag?.wert_netto || "", 120), brutto: inp(a.auftrag?.wert_brutto || "", 120),
    grundlage: h("select", {}, ...["Dringlichkeit (UVgO § 8 Abs. 4 Nr. 9)", "Direktauftrag bis Wertgrenze", "Verhandlungsvergabe mit Vergleichsangeboten", "Rahmenvertrag", "Heranziehung (§ 43 LBKG, Entschädigung § 46)", "Sonstige (Bemerkung)"].map(x => h("option", { selected: a.auftrag?.grundlage === x }, x))),
    bemerkung: h("input", { value: a.auftrag?.bemerkung || "" }) };
  auftragFelder.netto.oninput = () => { auftragFelder.brutto.value = (zahl(auftragFelder.netto.value) * (1 + S.ust / 100)).toFixed(2); };
  dlg.append(h("h3", {}, `Angebote und Auftrag: A${a.nr} ${a.menge || ""} ${a.was}`),
    h("h4", {}, "Eingegangene Angebote"), liste,
    h("details", { open: !a.angebote.length || null }, h("summary", {}, "+ Angebot erfassen"),
      h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "Anbieter"), nf.anbieter), h("div", {}, h("label", {}, "Eingang"), nf.datum), h("div", {}, h("label", {}, "Betrag netto €"), nf.netto), h("div", {}, h("label", {}, "Betrag brutto €"), nf.brutto)),
      h("label", {}, "Bemerkung"), nf.bemerkung,
      h("button", { style: "margin-top:6px", onclick: async () => {
        if (!nf.anbieter.value.trim()) return toast("Anbieter fehlt", "warn");
        const o = { anbieter: nf.anbieter.value.trim(), datum: new Date(nf.datum.value).toISOString(), netto: nf.netto.value, brutto: nf.brutto.value, bemerkung: nf.bemerkung.value.trim(), von: einstellung("nutzer", "") };
        a.angebote.push(o); await speichern(a); await log(`Angebot zu A${a.nr} (${a.was}) erfasst: ${o.anbieter}, ${o.brutto ? eur(zahl(o.brutto)) + " brutto" : "ohne Betrag"}`, { art: "Anforderung", bezug: a.id });
        nf.netto.value = nf.brutto.value = nf.bemerkung.value = ""; zeichne();
      } }, "Angebot speichern")),
    h("h4", {}, a.auftrag ? `Auftrag erteilt am ${datumZeit(a.auftrag.zeit)} von ${a.auftrag.von}` : "Beauftragung"),
    h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "Auftragnehmer"), auftragFelder.anbieter), h("div", {}, h("label", {}, "Vergabegrundlage"), auftragFelder.grundlage),
      h("div", {}, h("label", {}, "Auftragswert netto €"), auftragFelder.netto), h("div", {}, h("label", {}, "Auftragswert brutto €"), auftragFelder.brutto)),
    h("label", {}, "Bemerkung (z. B. Vergleichsangebote, Begründung der Auswahl)"), auftragFelder.bemerkung,
    h("div", { class: "muted", style: "margin-top:6px" }, "Wertgrenzen und Zuständigkeit für Aufträge richten sich nach der Dienstanweisung des Kreises. Die Beauftragung steht mit Zeit und Name im Logbuch."),
    h("div", { class: "dlg-buttons" }, h("button", { onclick: () => dlg.close() }, "Schließen"),
      h("button", { class: "primaer", onclick: async () => {
        if (!auftragFelder.anbieter.value.trim() || !auftragFelder.brutto.value) return toast("Auftragnehmer und Auftragswert angeben", "warn");
        a.auftrag = { anbieter: auftragFelder.anbieter.value.trim(), wert_netto: auftragFelder.netto.value, wert_brutto: auftragFelder.brutto.value, grundlage: auftragFelder.grundlage.value, bemerkung: auftragFelder.bemerkung.value.trim(), zeit: new Date().toISOString(), von: einstellung("nutzer", "") };
        a.anbieter = a.auftrag.anbieter;
        if (["Bedarf erkannt", "Angefragt"].includes(a.status)) { a.status = "Zugesagt"; a.verlauf = [...(a.verlauf || []), { zeit: a.auftrag.zeit, von: a.auftrag.von, status: "Zugesagt", text: `beauftragt, ${eur(zahl(a.auftrag.wert_brutto))} brutto` }]; }
        await speichern(a);
        await log(`Auftrag zu A${a.nr} (${a.was}) erteilt an ${a.auftrag.anbieter}, Auftragswert ${eur(zahl(a.auftrag.wert_netto))} netto / ${eur(zahl(a.auftrag.wert_brutto))} brutto, Grundlage: ${a.auftrag.grundlage}${a.auftrag.bemerkung ? " – " + a.auftrag.bemerkung : ""}`, { art: "Entscheidung", entscheidung: "Beauftragung", bezug: a.id });
        toast("Auftrag dokumentiert", "ok"); dlg.close();
      } }, a.auftrag ? "Auftrag ändern" : "Auftrag erteilen und dokumentieren")));
  zeichne();
  dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}
