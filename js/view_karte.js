// Interaktive Lagekarte (Rolle Abschnitt 11): Ebenen in aufklappbaren Gruppen, Straßennetz (ATKIS),
// Einrichtungen als Karteikarten, amtliche Kartendienste, Zeichenwerkzeuge (Kommentar, Punkt, Strecke,
// Fläche, Kasten, Kreis, Ellipse) mit Zeitstempel und Verfasser. Mit Stabsserver sehen alle Plätze dieselbe Karte.
import { anhaengen, lsGet, lsSet, eingabe, rueckfrage, kontaktEl, eintragLink } from "./util.js";
import { h, esc, datumZeit, toast, distKm, toCSV, download, zeit } from "./util.js";
import { alle, speichern, loeschen, einstellung, server } from "./store.js";
import { DB, KATEGORIEN, suche, imUmkreis, gemeindeVonPunkt, behinderungEinrichtungen, eintragVon } from "./datenbasis.js";
import { WMS, wassertiefen, tiefeText } from "./live.js";
import { aktiveLageId, log } from "./lagebuch.js";
import { karteikarte } from "./karteikarte.js";
import { breitenGriff } from "./ziehen.js";
import { LAGE_TYPEN, FORMEN, formVon, ellipsePunkte, auswerten, auswertungText, notizDialog, AUFHEBBAR, eintragAufheben, eintragWiederGueltig } from "./lagekarte.js";
import { einheitVon } from "./analyse.js";
import * as A from "./aufgabe.js";
import * as aw from "./auswirkungen.js";
import { aufgabeOeffnen, neueAufgabeDialog, anfrageDialog } from "./aufgabe_fenster.js";

let map, ebenen = {}, wmsEbenen = {}, lageEbene, umkreisKreis, auswahlTabelle, stempel, panel, panelInnen, strassenDaten = null, strassenEbene = null, eintragListe;
const aktiveKats = new Set(JSON.parse(lsGet("karte.kats") || '["KRH","PFL","ANL"]'));
const aktiveWms = new Set(JSON.parse(lsGet("karte.wms") || "[]"));
const aktiveStr = new Set(JSON.parse(lsGet("karte.str") || '["A","B","L","K"]'));
let modus = null, zeichnung = [], vorschau = null, markierung = null, brueckenDaten = null, brueckenEbene = null;
let zeigeBruecken = lsGet("karte.br") !== "0";
let aufgabenEbene = null, aufgMarker = new Map(), eintragLayer = new Map(), awAbo = false;
let aufgSicht = lsGet("karte.aufg") || "alle";   // "aus" | "meine" | "alle"
const uebung = () => einstellung("betriebsart") === "Übung";

const STR_STIL = {
  A: { label: "Autobahn", color: "#1565c0", weight: 5 }, B: { label: "Bundesstraßen", color: "#d84315", weight: 4.5 },
  L: { label: "Landesstraßen", color: "#f9a825", weight: 3.5 }, K: { label: "Kreisstraßen", color: "#c0ca33", weight: 3 },
  G: { label: "Gemeindestraßen (nicht klassifiziert)", color: "#607d8b", weight: 1.6 }, S: { label: "sonstige Straßen und Wege", color: "#90a4ae", weight: 1.2, dashArray: "3 3" },
};

const gruppe = (titel, offen, ...kinder) => h("details", { class: "kgruppe", open: offen || null }, h("summary", {}, titel), h("div", {}, ...kinder));

export async function render(box, opts = {}) {
  if (opts.wms) opts.wms.forEach(w => aktiveWms.add(w));
  const suchfeld = h("input", { placeholder: "Name, Ort, Art …" });
  const trefferBox = h("div", { class: "treffer" });
  suchfeld.addEventListener("input", () => {
    trefferBox.innerHTML = "";
    if (suchfeld.value.length < 2) return;
    for (const r of suche(suchfeld.value, { limit: 25 })) trefferBox.append(h("div", { class: "treffer-z", onclick: () => zeigePunkt(r) }, h("b", {}, r.name), ` · ${r.ortsgemeinde || r.verbandsgemeinde || ""}`, h("span", { class: "muted" }, ` ${KATEGORIEN[r._kat]?.label || "Gemeinde"}${r._lat == null && r._kat !== "GEM" ? " (ohne Position)" : ""}`)));
  });
  const gemSel = h("select", { onchange: e => { const g = DB.gemeinden.find(x => x.ags === e.target.value); if (!g) return; if (g._polygon) map.fitBounds(L.geoJSON(g._polygon).getBounds()); else map.setView([g.lat, g.lon], 14); auswahlAnzeigen(g); } },
    h("option", { value: "" }, "Ortsgemeinde wählen …"), ...DB.gemeinden.slice().sort((a, b) => a.name.localeCompare(b.name)).map(g => h("option", { value: g.ags }, g.name)));
  const radius = h("input", { type: "number", value: 2, min: 0.1, step: 0.5, style: "width:80px" });

  const anzahl = k => k === "EGH" ? behinderungEinrichtungen().filter(r => r._lat != null).length : DB.kat[k].filter(r => r._lat != null).length;
  const katGruppen = [
    ["Menschen schützen", ["KRH", "PFL", "EGH", "KIT", "SCH", "GES", "ANL"]],
    ["Hilfe und Behörden", ["FW", "HIO", "POL", "BEH"]],
    ["Versorgung", ["VER", "TNK", "LAD", "UNT", "VPF", "ALL", "LWB", "BTR"]],
    ["Gefahren und Gelände", ["RIS", "GEW", "VRK", "FOR", "FRE", "MED", "NAB"]],
  ];
  const katCheckbox = k => h("label", {}, h("input", { type: "checkbox", "data-k": k, checked: aktiveKats.has(k), onchange: e => { e.target.checked ? aktiveKats.add(k) : aktiveKats.delete(k); lsSet("karte.kats", JSON.stringify([...aktiveKats])); katEbene(k); } }),
    h("span", { class: "punkt-farbe", style: `background:${KATEGORIEN[k].farbe}` }), `${KATEGORIEN[k].label} (${anzahl(k)})`);
  const katListe = h("div", {}, ...katGruppen.map(([t, ks]) => { const da = ks.filter(k => k === "EGH" || DB.kat[k]?.length); return da.length ? h("div", {}, h("h4", {}, t), ...da.map(katCheckbox)) : null; }).filter(Boolean));
  const strListe = h("div", {},
    h("div", { class: "muted" }, "ATKIS Basis-DLM, © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0). Gemeindestraßen erscheinen ab Zoomstufe 13."),
    ...Object.entries(STR_STIL).map(([k, s]) => h("label", {}, h("input", { type: "checkbox", checked: aktiveStr.has(k), onchange: e => { e.target.checked ? aktiveStr.add(k) : aktiveStr.delete(k); lsSet("karte.str", JSON.stringify([...aktiveStr])); strassenZeichnen(); } }),
      h("span", { class: "linie-farbe", style: `background:${s.color};height:${Math.max(3, s.weight)}px` }), s.label)));
  const wmsGruppen = [...new Set(WMS.map(w => w.gruppe))];
  const wmsListe = h("div", {}, uebung() ? h("div", { class: "hinweis" }, "Übung: Livedienste (Wetterradar, Warnungen, aktuelle Pegel) sind gesperrt. Gefahrenkarten bleiben nutzbar, sie sind keine Livedaten.") : null,
    ...wmsGruppen.flatMap(g => [h("h4", {}, g), ...WMS.filter(w => w.gruppe === g).map(w => { const zu = uebung() && w.live; return h("label", { class: zu ? "muted" : "", title: zu ? "Livedienst, in der Übung gesperrt" : "" },
    h("input", { type: "checkbox", disabled: zu || null, checked: aktiveWms.has(w.id) && !zu, onchange: e => { e.target.checked ? aktiveWms.add(w.id) : aktiveWms.delete(w.id); lsSet("karte.wms", JSON.stringify([...aktiveWms])); wmsEbene(w); } }), w.titel, zu ? " (in der Übung gesperrt)" : ""); })]));
  eintragListe = h("div", { class: "eintraege" });

  auswahlTabelle = h("div");
  panelInnen = h("div", { class: "kartei-innen" });
  panel = h("div", { class: "kartei-panel", hidden: true }, panelInnen);
  breitenGriff(panel, { schl: "karte.karteibreite", min: 320, max: 1200, seite: "links", setze: b => { panel.style.width = `min(${b}px, calc(100% - 20px))`; }, zurueck: () => { panel.style.width = ""; } });
  const VOR = { "Schutzbedürftige": ["KRH", "PFL", "EGH", "KIT", "SCH", "ANL"], "Hilfe und Behörden": ["FW", "HIO", "POL", "BEH", "ANL"], "Infrastruktur und Versorgung": ["VER", "TNK", "UNT", "VPF", "KRH"], "Nichts": [] };
  const vorwahl = name => { for (const k of [...aktiveKats]) { aktiveKats.delete(k); katEbene(k); } for (const k of VOR[name]) { aktiveKats.add(k); katEbene(k); } lsSet("karte.kats", JSON.stringify([...aktiveKats])); katListe.querySelectorAll("input[data-k]").forEach(i => { i.checked = aktiveKats.has(i.dataset.k); }); };
  const seite = h("div", { class: "karte ebenen" },
      gruppe("1 · Suchen", true, suchfeld, trefferBox, h("label", {}, "Ortsgemeinde anzeigen"), gemSel,
        h("details", {}, h("summary", {}, "Umkreis und Wassertiefe"),
          h("label", {}, "Umkreis in km, dann in die Karte klicken"), h("div", { class: "zeile" }, radius, h("button", { class: "klein", onclick: () => { modusSetzen({ art: "umkreis", radius: () => +radius.value }); toast("In die Karte klicken: Mittelpunkt der Umkreissuche"); } }, "Umkreis wählen")),
          h("button", { class: "klein", style: "margin-top:6px;width:100%", onclick: () => { modusSetzen({ art: "tiefe" }); toast("In die Karte klicken: amtliche Wassertiefen an dieser Stelle"); } }, "Wassertiefe an einer Stelle abfragen"))),
      gruppe("2 · Was soll die Karte zeigen?", true,
        h("label", {}, "Aufgaben auf der Karte"),
        h("div", { class: "umschalter", id: "aufgSicht" }, ...[["aus", "aus"], ["meine", "meine Einheit"], ["alle", "alle Einheiten"]].map(([k, t]) => h("button", { type: "button", "data-k": k, class: k === aufgSicht ? "an" : "", onclick: e => { aufgSicht = k; lsSet("karte.aufg", k); e.target.parentElement.querySelectorAll("button").forEach(b => b.classList.toggle("an", b.dataset.k === k)); aufgabenZeichnen(); } }, t))),
        h("div", { class: "muted", style: "margin:2px 0 8px" }, "Nummer = Aufgabe, Randfarbe = Einheit, rot = überfällig oder roter Hinweis. Gepunktete Linie = Lieferweg (grün frei, orange Umweg, rot versperrt)."),
        h("label", {}, "Einrichtungen"),
        h("div", { class: "vorwahl" }, ...Object.keys(VOR).map(n => h("button", { class: "klein", onclick: () => vorwahl(n) }, n))),
        h("label", { class: "ebene-br" }, h("input", { type: "checkbox", checked: zeigeBruecken, onchange: e => { zeigeBruecken = e.target.checked; lsSet("karte.br", zeigeBruecken ? "1" : "0"); brueckenZeichnen(); } }), h("span", { class: "punkt-farbe", style: "background:#455a64;border-radius:2px" }), "Brücken mit Befahrbarkeit"),
        h("div", { class: "legende" }, ...[["#455a64", "ohne Einschränkung bekannt"], ["#ef6c00", "Gewichts- oder Höhengrenze"], ["#1565c0", "im Hochwasserbereich HQ10"], ["#d50000", "gesperrt / im Gefahrenbereich"], ["#2e7d32", "vom Stab als befahrbar bestätigt"], ["", "Übersicht: nur Bundes-, Landes-, Kreisstraßen; alle ab Zoomstufe 13"]].map(([f, t]) => h("span", {}, h("i", { style: `background:${f}` }), t))),
        h("details", {}, h("summary", {}, "Einzelne Einrichtungsarten"), katListe)),
      gruppe("3 · Lagekarte (Einträge)", true, h("div", { class: "muted" }, `Zeichnen: Knopf „✏ Zeichnen“ oben links in der Karte.${server.aktiv ? " Alle Plätze sehen die Einträge sofort (Stabsserver)." : " Gemeinsames Zeichnen mehrerer Plätze: Stabsserver nutzen."}`), eintragListe),
      gruppe("Straßen, Grenzen, amtliche Karten", false,
        h("h4", {}, "Straßen"), strListe,
        h("h4", {}, "Grenzen"), ...["kreis", "vg", "gemeinden"].map(k => h("label", {}, h("input", { type: "checkbox", checked: k !== "gemeinden" || lsGet("karte.gem") === "1", onchange: e => { if (k === "gemeinden") lsSet("karte.gem", e.target.checked ? "1" : "0"); grenzen(k, e.target.checked); } }), { kreis: "Kreisgrenze", vg: "Verbandsgemeinden", gemeinden: "Ortsgemeinden" }[k])),
        h("h4", {}, "Amtliche Kartendienste"), wmsListe));
  const spalte = h("div", { class: "kartenspalte" });
  const layout = h("div", { class: "kartenlayout" + (lsGet("karte.seite") === "zu" ? " ohne-seite" : "") }, seite, spalte);
  // Die Seitenleiste lässt sich am Rand zur Karte breiter oder schmaler ziehen
  breitenGriff(seite, { schl: "karte.seitenbreite", min: 240, max: 900, klasse: "bg-vor", wo: spalte, setze: b => layout.style.setProperty("--kb", b + "px"), zurueck: () => layout.style.removeProperty("--kb"), nachher: () => map?.invalidateSize() });
  spalte.append(h("div", { class: "kartenrahmen" }, h("div", { id: "karte" }), panel,
      h("button", { class: "seite-knopf", title: "Seitenleiste ein- oder ausblenden", onclick: () => { layout.classList.toggle("ohne-seite"); lsSet("karte.seite", layout.classList.contains("ohne-seite") ? "zu" : "auf"); setTimeout(() => map.invalidateSize(), 50); } }, "☰ Ebenen")), auswahlTabelle);
  anhaengen(box, layout);

  if (map) { map.remove(); map = null; ebenen = {}; wmsEbenen = {}; strassenEbene = null; }
  map = L.map("karte", { preferCanvas: true, zoomControl: true }).setView([50.74, 7.78], 11);
  const basemap = L.tileLayer("https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png", { maxZoom: 19, attribution: "© basemap.de / BKG" });
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap-Mitwirkende" });
  const grau = L.tileLayer("https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_grau/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png", { maxZoom: 19, attribution: "© basemap.de / BKG" });
  (lsGet("karte.grund") === "grau" ? grau : lsGet("karte.grund") === "osm" ? osm : basemap).addTo(map);
  let fehlerZaehler = 0;
  basemap.on("tileerror", () => { if (++fehlerZaehler === 8) toast("Hintergrundkarte nicht erreichbar. Grenzen und Straßen aus der Datenbasis werden weiter angezeigt.", "warn", 8000); });
  L.control.layers({ "basemap.de (amtlich)": basemap, "basemap.de grau (für Lagekarte)": grau, "OpenStreetMap": osm }, {}, { position: "topright" }).addTo(map);
  map.on("baselayerchange", e => lsSet("karte.grund", e.layer === grau ? "grau" : e.layer === osm ? "osm" : "farbe"));
  L.control.scale({ imperial: false }).addTo(map);
  if (window.ResizeObserver) { const k = document.getElementById("karte"), ro = new ResizeObserver(() => { if (!k.isConnected) { ro.disconnect(); return; } map?.invalidateSize(); }); ro.observe(k); }
  stempel = L.control({ position: "bottomleft" });
  stempel.onAdd = () => { const d = h("div", { class: "kartenstempel" + (einstellung("betriebsart") === "Übung" ? " uebung" : "") }); d.textContent = `${einstellung("betriebsart") === "Übung" ? "ÜBUNG · " : ""}Stand ${datumZeit(new Date())} · Betriebsart ${einstellung("betriebsart", "–")}`; return d; };
  stempel.addTo(map);
  werkzeugleiste();

  grenzen("kreis", true); grenzen("vg", true); if (lsGet("karte.gem") === "1") grenzen("gemeinden", true);
  map.createPane("strassen"); map.getPane("strassen").style.zIndex = 390;
  strassenZeichnen();
  map.on("moveend", () => { if (aktiveStr.has("G") || aktiveStr.has("S")) strassenZeichnen(); });
  for (const k of aktiveKats) katEbene(k);
  for (const w of WMS) if (aktiveWms.has(w.id)) wmsEbene(w);
  lageEbene = L.layerGroup().addTo(map);
  await lageZeichnen();
  await aufgabenZeichnen();
  if (!awAbo) { awAbo = true; aw.beiAenderung(() => { if (map && document.getElementById("karte")) aufgabenZeichnen(); }); }
  pegelZeigen();
  brueckenZeichnen();
  let brZoom = map.getZoom();
  map.on("zoomend", () => { const z = map.getZoom(); if ((z < 13) !== (brZoom < 13)) brueckenZeichnen(); brZoom = z; });
  map.on("click", klick);
  map.on("dblclick", e => { if (modus?.art === "zeichnen" && ["strecke", "flaeche"].includes(modus.form)) { L.DomEvent.stop(e); fertig(); } });
  map.on("mousemove", bewegung);
  if (opts.auswertung) auswertungZeigen(opts.auswertung);
  if (opts.szenario) szenarioZeigen(opts.szenario);
  if (opts.kennung) { const r = eintragVon(opts.kennung); if (r) zeigePunkt(r); }
  // Gemeinde zeigen (aus Ortsblatt oder Fachkasten): Ausschnitt auf die Gemeinde, darunter die Liste ihrer Einrichtungen
  if (opts.ags || opts.gemeinde) { const g = DB.gemeinden.find(x => x.ags === (opts.ags || opts.gemeinde)); if (g) { if (g._polygon) map.fitBounds(L.geoJSON(g._polygon).getBounds()); else if (g.lat != null) map.setView([g.lat, g.lon], 14); auswahlAnzeigen(g); } }
  if (opts.eintrag) eintragZeigen(opts.eintrag, !!opts.beschreiben);
  if (opts.aufgabe) aufgabeZeigen(opts.aufgabe);
  if (!DB.geladen) box.prepend(h("div", { class: "warnung" }, "Datenbasis nicht geladen: Es werden nur Hintergrund und amtliche Kartendienste angezeigt."));
}

export function aktualisieren(typ) {
  if (!map || !document.getElementById("karte")) return;
  if (["karteneintrag", "*"].includes(typ)) lageZeichnen();
  if (["brueckenstatus", "karteneintrag", "*"].includes(typ)) brueckenZeichnen();
  if (["aufgabe", "einstellungen", "*"].includes(typ)) aufgabenZeichnen();
}

// ---------------------------------------------------------------- Aufgaben auf der Karte (alle Einheiten oder nur die eigene)
async function aufgabenZeichnen() {
  if (!map) return;
  if (aufgabenEbene) { map.removeLayer(aufgabenEbene); aufgabenEbene = null; }
  aufgMarker = new Map();
  const lageId = aktiveLageId(); if (!lageId || aufgSicht === "aus") return;
  const meine = A.meineEinheit();
  const aufg = (await A.aufgabenDerLage(lageId)).filter(a => a.status !== "Verworfen" && a.ort?.lat != null && (aufgSicht === "alle" || A.einheitDer(a) === meine));
  if (!map) return;
  aufgabenEbene = L.layerGroup().addTo(map);
  const wege = aw.aktuell().wege || new Map(), belegt = new Map();
  for (const a of A.ordnen(aufg)) {
    const e = einheitVon(A.einheitDer(a)), fertig = !A.offen(a), rot = !fertig && (A.ueberfaellig(a) || aw.fuerAufgabe(a.id).some(x => x.stufe >= 3));
    const key = `${(+a.ort.lat).toFixed(4)},${(+a.ort.lon).toFixed(4)}`, n = belegt.get(key) || 0; belegt.set(key, n + 1);
    const m = L.marker([+a.ort.lat, +a.ort.lon], { zIndexOffset: fertig ? 0 : rot ? 900 : 500, icon: L.divIcon({ className: "", html: `<div class="aufg-marke${rot ? " rot" : ""}${fertig ? " fertig" : ""}" style="--ef:${e?.farbe || "#43607d"}"><span>${a.nr}</span></div>`, iconSize: [30, 30], iconAnchor: [15 - n * 26, 36] }) });
    m.bindTooltip(`#${a.nr} ${a.titel} · ${e?.kurz || "ohne Einheit"} · ${A.standKurz(a)}`);
    m.bindPopup(() => aufgabePopup(a), { maxWidth: 380 });
    m.addTo(aufgabenEbene); aufgMarker.set(a.id, m);
    if (!fertig && a.vonOrt?.lat != null) {
      const w = wege.get(a.id);
      if (w?.weg?.length) L.polyline(w.weg, { color: w.art === "frei" ? "#2e7d32" : "#ef6c00", weight: 5, opacity: .85, dashArray: "1 9", lineCap: "round" }).bindTooltip(`Lieferweg #${a.nr} von ${a.vonOrt.name}: ${w.art === "frei" ? "frei" : "Umweg"}, rund ${w.nachherMin} Minuten`, { sticky: true }).addTo(aufgabenEbene);
      else if (w?.art === "versperrt" && w.frei?.weg?.length) L.polyline(w.frei.weg, { color: "#d50000", weight: 5, opacity: .9, dashArray: "1 9", lineCap: "round" }).bindTooltip(`Lieferweg #${a.nr} von ${a.vonOrt.name}: versperrt`, { sticky: true }).addTo(aufgabenEbene);
      L.circleMarker([+a.vonOrt.lat, +a.vonOrt.lon], { radius: 7, color: e?.farbe || "#43607d", weight: 3, fillColor: "#fff", fillOpacity: 1 }).bindTooltip(`Lieferung für #${a.nr} kommt von ${a.vonOrt.name}`).addTo(aufgabenEbene);
    }
  }
}
function aufgabePopup(a) {
  const e = einheitVon(A.einheitDer(a)), hw = A.offen(a) ? aw.fuerAufgabe(a.id)[0] : null;
  return h("div", { class: "eintrag-popup" }, h("b", {}, `#${a.nr} ${a.titel}`),
    h("div", { style: "margin:4px 0" }, h("span", { class: "badge einheit-badge", style: `background:${e?.farbe || "#737373"};color:#fff` }, e?.name || "ohne Einheit"), ` ${a.status}`),
    h("div", { class: "muted" }, `Stand: ${A.standKurz(a)} · Ort: ${a.ort.name || "–"}${a.vonOrt?.name ? " · Lieferung von " + a.vonOrt.name : ""}`),
    hw ? h("div", { class: hw.stufe >= 3 ? "alarm" : "warnung", style: "margin-top:4px" }, hw.titel) : null,
    h("div", { class: "zeile", style: "margin-top:6px" }, h("button", { class: "klein primaer", onclick: () => { map.closePopup(); aufgabeOeffnen(a.id); } }, A.darfBearbeiten(a) ? "Aufgabe öffnen und bearbeiten" : "Aufgabe ansehen")));
}
async function aufgabeZeigen(id) {
  if (!aufgMarker.has(id) && aufgSicht !== "alle") { aufgSicht = "alle"; document.querySelectorAll("#aufgSicht button").forEach(b => b.classList.toggle("an", b.dataset.k === "alle")); await aufgabenZeichnen(); }
  const m = aufgMarker.get(id); if (!m) return toast("Diese Aufgabe hat keinen Ort auf der Karte.", "info");
  map.setView(m.getLatLng(), Math.max(map.getZoom(), 14)); m.openPopup();
}
function eintragZeigen(id, beschreiben = false) {
  const x = eintragLayer.get(id); if (!x) return toast("Der Karteneintrag ist nicht mehr vorhanden.", "info");
  if (x.l.getBounds) map.fitBounds(x.l.getBounds().pad(0.5), { maxZoom: 16 }); else map.setView(x.l.getLatLng(), 15);
  if (beschreiben) x.notizBtn.click(); else x.l.openPopup();
}

// ---------------------------------------------------------------- Werkzeugleiste zum Zeichnen
let leiste, bedeutungSel, hilfeEl;
function werkzeugleiste() {
  const c = L.control({ position: "topleft" });
  c.onAdd = () => {
    bedeutungSel = h("select", { title: "Bedeutung des Eintrags" }, ...Object.entries(LAGE_TYPEN).map(([k, v]) => h("option", { value: k }, v.label)));
    hilfeEl = h("div", { class: "wz-hilfe", hidden: true });
    const offen = lsGet("karte.wz") === "auf";
    const knopf = h("button", { class: "wz-oeffnen", hidden: offen || null, onclick: ev => { L.DomEvent.stop(ev); knopf.hidden = true; inhalt.hidden = false; lsSet("karte.wz", "auf"); } }, "✏ Zeichnen");
    const inhalt = h("div", { hidden: !offen || null });
    leiste = h("div", { class: "werkzeuge leaflet-bar" }, knopf, inhalt);
    inhalt.append(
      h("div", { class: "wz-titel" }, h("span", {}, "Zeichnen"), h("button", { class: "wz-zu", title: "Werkzeugleiste schließen", onclick: ev => { L.DomEvent.stop(ev); abbrechen(); inhalt.hidden = true; knopf.hidden = false; lsSet("karte.wz", "zu"); } }, "✕")),
      h("div", { class: "wz-knoepfe" }, ...Object.entries(FORMEN).map(([k, f]) => h("button", { title: f.label + ": " + f.hilfe, "data-form": k, onclick: ev => { L.DomEvent.stop(ev); starten(k); } }, h("span", { class: "wz-sym" }, f.symbol), h("span", {}, f.label)))),
      h("label", {}, "Bedeutung"), bedeutungSel,
      h("div", { class: "muted", style: "margin:4px 0" }, A.meineEinheit() ? `Eingetragen für ${A.einheitName(A.meineEinheit())}. Nach dem Zeichnen öffnet sich das Feld für die Beschreibung.` : "Bitte zuerst oben rechts Name und Einheit festlegen."),
      hilfeEl,
      h("div", { class: "wz-knoepfe" },
        h("button", { onclick: ev => { L.DomEvent.stop(ev); fertig(); } }, "Fertig"),
        h("button", { onclick: ev => { L.DomEvent.stop(ev); abbrechen(); } }, "Abbrechen")));
    L.DomEvent.disableClickPropagation(leiste); L.DomEvent.disableScrollPropagation(leiste);
    return leiste;
  };
  c.addTo(map);
}

function modusSetzen(m) {
  modus = m;
  leiste?.querySelectorAll("[data-form]").forEach(b => b.classList.toggle("an", m?.art === "zeichnen" && b.dataset.form === m.form));
  if (hilfeEl) { hilfeEl.hidden = !(m?.art === "zeichnen"); hilfeEl.textContent = m?.art === "zeichnen" ? FORMEN[m.form].hilfe : ""; }
  if (m?.art === "zeichnen") map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
  map.getContainer().style.cursor = m ? "crosshair" : "";
}
function starten(form) {
  if (!aktiveLageId()) return toast("Bitte zuerst oben eine Lage anlegen oder wählen.", "warn");
  if (!A.meineEinheit()) { toast("Bitte zuerst oben rechts Name und Einheit festlegen.", "warn"); window.stabsportal?.profil(); return; }
  zeichnung = []; vorschauWeg();
  // Passende Bedeutung vorschlagen
  const t = LAGE_TYPEN[bedeutungSel.value];
  if (form === "strecke" && t.geo !== "linie") bedeutungSel.value = "sperrung";
  if (["flaeche", "kasten", "kreis", "ellipse"].includes(form) && t.geo !== "flaeche") bedeutungSel.value = "gefahr";
  if (form === "punkt" && t.geo !== "punkt") bedeutungSel.value = "ereignis";
  if (form === "kommentar") bedeutungSel.value = "hinweis";
  modusSetzen({ art: "zeichnen", form });
}
function abbrechen() { zeichnung = []; vorschauWeg(); modusSetzen(null); }
function vorschauWeg() { if (vorschau) { map.removeLayer(vorschau); vorschau = null; } }

function geometrie(form, pts, maus = null) {
  const p = maus ? [...pts, maus] : pts, farbe = LAGE_TYPEN[bedeutungSel?.value]?.farbe || "#d50000";
  const st = { color: farbe, weight: 3, dashArray: "6 4", fillOpacity: .12 };
  if (form === "strecke" && p.length >= 1) return L.polyline(p, st);
  if (form === "flaeche" && p.length >= 1) return p.length >= 3 ? L.polygon(p, st) : L.polyline(p, st);
  if (form === "kasten" && p.length === 2) return L.rectangle(p, st);
  if (form === "kreis" && p.length === 2) return L.circle(p[0], { ...st, radius: distKm(p[0][0], p[0][1], p[1][0], p[1][1]) * 1000 });
  if (form === "ellipse" && p.length >= 2) { const rx = Math.abs(p[1][1] - p[0][1]) * 111320 * Math.cos(p[0][0] * Math.PI / 180); const ry = p.length >= 3 ? Math.abs(p[2][0] - p[0][0]) * 111320 : rx / 2; return L.polygon(ellipsePunkte(p[0], rx, ry), st); }
  return p.length ? L.circleMarker(p[0], { radius: 6, color: farbe }) : null;
}
function bewegung(e) {
  if (modus?.art !== "zeichnen" || !zeichnung.length) return;
  vorschauWeg();
  const m = [e.latlng.lat, e.latlng.lng];
  vorschau = geometrie(modus.form, zeichnung, m)?.addTo(map) || null;
}

async function klick(e) {
  if (!modus) return;
  const { lat, lng } = e.latlng;
  if (modus.art === "tiefe") { modusSetzen(null); tiefePopup(lat, lng); return; }
  if (modus.art === "umkreis") {
    const km = modus.radius(); modusSetzen(null);
    if (umkreisKreis) map.removeLayer(umkreisKreis);
    umkreisKreis = L.circle([lat, lng], { radius: km * 1000, color: "#001b28", weight: 2, fillOpacity: .05 }).addTo(map);
    const g = gemeindeVonPunkt(lat, lng);
    auswahlListe(`Umkreis ${km} km um ${lat.toFixed(5)}, ${lng.toFixed(5)}${g ? " (Gemeinde " + g.name + ")" : ""}`, imUmkreis(lat, lng, km));
    return;
  }
  if (modus.art !== "zeichnen") return;
  zeichnung.push([lat, lng]);
  const f = modus.form, n = zeichnung.length;
  vorschauWeg(); vorschau = geometrie(f, zeichnung)?.addTo(map) || null;
  if (["punkt", "kommentar"].includes(f) || (["kasten", "kreis"].includes(f) && n === 2) || (f === "ellipse" && n === 3)) await fertig();
}

async function fertig() {
  if (modus?.art !== "zeichnen" || !zeichnung.length) return;
  const form = modus.form, p = zeichnung, art = bedeutungSel.value, t = LAGE_TYPEN[art];
  if (form === "strecke" && p.length < 2) return toast("Mindestens zwei Punkte setzen", "warn");
  if (form === "flaeche" && p.length < 3) return toast("Mindestens drei Punkte setzen", "warn");
  const lageId = aktiveLageId();
  const rec = { typ: "karteneintrag", lageId, art, form, punkte: p, zeit: new Date().toISOString(), von: einstellung("nutzer", ""), einheit: einheitVon(A.meineEinheit())?.name || "" };
  if (form === "kreis") rec.radius_m = Math.round(distKm(p[0][0], p[0][1], p[1][0], p[1][1]) * 1000), rec.punkte = [p[0]];
  if (form === "ellipse") { rec.rx_m = Math.round(Math.abs(p[1][1] - p[0][1]) * 111320 * Math.cos(p[0][0] * Math.PI / 180)); rec.ry_m = Math.round(Math.abs(p[2][0] - p[0][0]) * 111320); rec.punkte = [p[0]]; }
  modusSetzen(null); vorschauWeg(); zeichnung = [];
  const n = await notizDialog({ titel: form === "kommentar" ? "Kommentar zur Lagekarte" : `${t.label} (${FORMEN[form]?.label || form}) eintragen`, hilfe: "Die Zeichnung ist gesetzt. Bitte beschreiben, was hier los ist: Das hilft dem Stab bei Entscheidungen und steht im Lagebericht." });
  if (n === null) return;
  rec.text = n.name; rec.name = n.name || (form === "kommentar" ? n.notiz.slice(0, 60) : t.label);
  Object.assign(rec, { notiz: n.notiz, verlaesslichkeit: n.verlaesslichkeit, fuerBericht: n.fuerBericht, entscheidung: n.entscheidung });
  if (form === "kommentar" && !rec.text) rec.text = n.notiz;
  const s = await speichern(rec);
  const a = auswerten([s])[0];
  await log(`Lagekarte: ${auswertungText(a)}`, { art: "Lagekarte", bezug: s.id });
  toast("Eintrag gespeichert", "ok");
}

async function lageZeichnen() {
  if (!lageEbene) return;
  lageEbene.clearLayers(); eintragLayer = new Map();
  const lageId = aktiveLageId(); if (!lageId) { if (eintragListe) eintragListe.innerHTML = ""; return; }
  const es = (await alle("karteneintrag", lageId)).filter(e => !e._geloescht);
  const ausw = auswerten(es, { mitAufgehobenen: true });
  for (const a of ausw) {
    const e = a.e, f = formVon(e), t = LAGE_TYPEN[e.art] || LAGE_TYPEN.hinweis;
    if (!e.punkte?.length) continue;                                                // unvollständiger Eintrag: steht nur in der Liste
    const weg = !!e.aufgehoben, farbe = weg ? "#7b8794" : a.farbe;
    if (weg && Date.now() - new Date(e.aufgehoben.zeit) > 6 * 3600e3) continue;      // länger aufgehobene nur noch in der Liste
    const stempelTxt = `${zeit(e.zeit || e.erstellt)}${e.von ? " " + e.von : ""}`;
    let l;
    if (f === "kommentar") l = L.marker(e.punkte[0], { icon: L.divIcon({ className: "", html: `<div class="kommentar-pin"><b>${esc(stempelTxt)}</b> ${esc(e.text || "")}</div>`, iconSize: null, iconAnchor: [0, 0] }) });
    else if (f === "punkt") l = L.marker(e.punkte[0], { icon: L.divIcon({ className: "", html: `<div class="kartenstempel${weg ? " aufgehoben" : ""}" style="border:2px ${weg ? "dashed" : "solid"} ${farbe};color:${farbe}">${weg ? "○" : "●"} ${esc(e.name || t.label)}${weg ? " (aufgehoben)" : ""}</div>`, iconSize: null }) });
    else if (f === "strecke") l = L.polyline(e.punkte, { color: farbe, weight: weg ? 4 : 6, opacity: weg ? .5 : .85, dashArray: weg ? "4 8" : e.art === "umleitung" ? "10 6" : null });
    else if (f === "kreis") l = L.circle(e.punkte[0], { radius: e.radius_m, color: farbe, weight: 2, fillOpacity: weg ? .04 : .15, dashArray: weg ? "4 8" : null });
    else if (f === "ellipse") l = L.polygon(ellipsePunkte(e.punkte[0], e.rx_m, e.ry_m), { color: farbe, weight: 2, fillOpacity: weg ? .04 : .15, dashArray: weg ? "4 8" : null });
    else if (f === "kasten") l = L.rectangle(e.punkte, { color: farbe, weight: 2, fillOpacity: weg ? .04 : .15, dashArray: weg ? "4 8" : null });
    else l = L.polygon(e.punkte, { color: farbe, weight: 2, fillOpacity: weg ? .04 : .15, dashArray: weg ? "4 8" : null });
    const aufhBtn = weg
      ? h("button", { class: "klein", title: "Der Eintrag gilt wieder", onclick: async () => { await eintragWiederGueltig(e); map.closePopup(); } }, "Gilt wieder")
      : AUFHEBBAR.has(e.art) ? h("button", { class: "klein", title: "Aufheben statt entfernen: Der Eintrag bleibt nachvollziehbar, zählt aber nicht mehr für Wege und Hinweise.", onclick: async () => {
          const g = await eingabe(`„${e.name || t.label}“ aufheben. Grund:`, e.art === "sperrung" ? "geräumt, wieder befahrbar" : "", { ok: "Aufheben" });
          if (g === null) return; await eintragAufheben(e, { grund: g }); map.closePopup(); toast("Aufgehoben. Wege und Hinweise werden neu berechnet.", "ok");
        } }, "Aufheben") : null;
    const btn = h("button", { class: "klein gefahr" }, "Entfernen");
    btn.onclick = async () => { if (!(await rueckfrage(`Eintrag „${e.name}“ entfernen? Er bleibt im Logbuch nachvollziehbar.`))) return; await loeschen(e); await log(`Lagekarte: Eintrag entfernt: ${t.label} „${e.name}“`, { art: "Lagekarte" }); };
    const aufgBtn = h("button", { class: "klein", title: "Aufgabe für die eigene Einheit", onclick: () => aufgabeAusEintrag(a) }, "Aufgabe für meine Einheit");
    const anfrBtn = h("button", { class: "klein", title: "Eine andere Einheit um Übernahme bitten", onclick: () => aufgabeAusEintrag(a, true) }, "Anfrage an Einheit");
    const notizBtn = h("button", { class: "klein primaer", onclick: async () => {
      const n = await notizDialog({ titel: `Notiz bearbeiten: ${e.name || t.label}`, name: e.text || e.name || "", notiz: e.notiz || "", fuerBericht: e.fuerBericht !== false, entscheidung: !!e.entscheidung, verlaesslichkeit: e.verlaesslichkeit || "unbestätigt" });
      if (!n) return;
      const alt = e.notiz || "";
      Object.assign(e, { text: n.name, name: n.name || e.name, notiz: n.notiz, verlaesslichkeit: n.verlaesslichkeit, fuerBericht: n.fuerBericht, entscheidung: n.entscheidung, notizVerlauf: [...(e.notizVerlauf || []), ...(alt && alt !== n.notiz ? [{ zeit: new Date().toISOString(), von: einstellung("nutzer", ""), notiz: alt }] : [])] });
      await speichern(e); await log(`Lagekarte: Notiz zu „${e.name}“ ${alt ? "geändert" : "ergänzt"} (${n.verlaesslichkeit}${n.entscheidung ? ", Entscheidungsgrundlage" : ""}): ${n.notiz}`, { art: "Lagekarte", bezug: e.id });
      map.closePopup();
    } }, e.notiz ? "Notiz bearbeiten" : "Notiz ergänzen");
    l.bindPopup(h("div", { class: "eintrag-popup" }, h("b", {}, e.name || t.label), h("div", {}, `${t.label} · ${a.form}${a.masse ? " · " + a.masse : ""}`), h("div", { class: "muted" }, `eingetragen ${datumZeit(e.zeit || e.erstellt)}${e.von ? " von " + e.von : ""}${e.einheit ? " (" + e.einheit + ")" : ""}`),
      a.einrichtungen.length ? h("div", {}, `Darin ${a.einrichtungen.length} Einrichtungen${a.hilflos.length ? ", davon besonders schutzbedürftig: " + a.hilflos.slice(0, 6).map(r => r.name).join(", ") : ""}`) : null,
      a.ew?.wohnplaetze ? h("div", {}, `Wohnplätze ${a.ew.wohnplaetze}, rund ${a.ew.einwohner} Einwohner`) : null,
      weg ? h("div", { class: "ok" }, `Aufgehoben ${datumZeit(e.aufgehoben.zeit)}${e.aufgehoben.von ? " durch " + e.aufgehoben.von : ""}${e.aufgehoben.grund ? ": " + e.aufgehoben.grund : ""}`) : null,
      e.notiz ? h("div", { class: "popup-notiz" + (e.entscheidung ? " entscheidung" : "") }, h("div", { class: "muted" }, `Notiz · ${e.verlaesslichkeit || "unbestätigt"}${e.entscheidung ? " · Entscheidungsgrundlage" : ""}${e.fuerBericht === false ? " · nicht im Lagebericht" : ""}`), e.notiz) : null,
      h("div", { class: "zeile", style: "margin-top:6px" }, notizBtn, weg ? null : aufgBtn, weg ? null : anfrBtn, aufhBtn, a.einrichtungen.length ? h("button", { class: "klein", onclick: () => auswahlListe(`Einrichtungen in „${e.name}“`, a.einrichtungen) }, "Liste") : null, btn)), { maxWidth: 420 }).addTo(lageEbene);
    eintragLayer.set(e.id, { l, e, notizBtn });
  }
  if (eintragListe) {
    eintragListe.innerHTML = "";
    if (!ausw.length) eintragListe.append(h("div", { class: "muted" }, "Noch keine Einträge."));
    for (const a of ausw.slice().reverse()) eintragListe.append(h("div", { class: "eintrag-z" + (a.e.aufgehoben ? " aufgehoben" : ""), style: `border-left-color:${a.e.aufgehoben ? "#7b8794" : a.farbe}`, onclick: () => { const p = a.e.punkte; map.fitBounds((formVon(a.e) === "kreis" || formVon(a.e) === "ellipse" ? L.latLng(p[0]).toBounds(2 * (a.e.radius_m || a.e.rx_m || 300)) : L.latLngBounds(p)).pad(.3)); eintragLayer.get(a.e.id)?.l.openPopup(); } },
      h("div", {}, h("b", {}, `${zeit(a.e.zeit || a.e.erstellt)} `), a.e.name || a.typ, a.e.aufgehoben ? h("span", { class: "badge", style: "margin-left:6px" }, `aufgehoben ${zeit(a.e.aufgehoben.zeit)}`) : null, a.e.entscheidung ? h("span", { class: "badge b-sofort", style: "margin-left:6px" }, "Entscheidung") : null), a.e.notiz ? h("div", { class: "eintrag-notiz" }, a.e.notiz.length > 160 ? a.e.notiz.slice(0, 160) + " …" : a.e.notiz) : null, h("div", { class: "muted" }, `${a.typ} · ${a.form}${a.masse ? " · " + a.masse : ""}${a.e.von ? " · " + a.e.von : ""}${a.einrichtungen.length ? " · " + a.einrichtungen.length + " Einrichtungen" : ""}`)));
  }
}

function aufgabeAusEintrag(a, alsAnfrage = false) {
  const p = a.e.punkte?.[0], t = LAGE_TYPEN[a.e.art]?.label || a.typ;
  const ort = p ? { name: `${a.e.name || t} (Lagekarte)`, lat: p[0], lon: p[1], eintrag: a.e.id } : null;
  const titel = `${t} „${a.e.name || t}“: ${a.hilflos.length ? "betroffene Einrichtungen unterrichten und Bedarf klären" : "Lage prüfen und Maßnahmen abstimmen"}`;
  map.closePopup();
  if (alsAnfrage) anfrageDialog({ titel, text: auswertungText(a), ort, schutzziel: a.hilflos.length ? 2 : 4 });
  else neueAufgabeDialog({ titel, beschreibung: auswertungText(a), schutzziel: a.hilflos.length ? 2 : 4, prio: "2h", ort, quelle: "Lagekarte", bezug: a.einrichtungen.map(r => r.kennung) });
}

// ---------------------------------------------------------------- Straßennetz (lädt erst bei Bedarf)
async function strassenZeichnen() {
  if (strassenEbene) { map.removeLayer(strassenEbene); strassenEbene = null; }
  if (!aktiveStr.size) return;
  if (!strassenDaten) {
    try { strassenDaten = await (await fetch("daten/strassen.json")).json(); }
    catch { strassenDaten = { s: (DB.geo.strassen?.segmente || []).map(s => [s.bez[0], s.bez, s.nam, s.c]) }; toast("Straßennetz nur mit Bundes-, Landes- und Kreisstraßen verfügbar.", "info"); }
  }
  const z = map.getZoom(), rnd = L.canvas({ padding: .3, pane: "strassen" }), bb = map.getBounds().pad(.3);
  const sichtbar = c => c.some(([y, x]) => bb.contains([y, x]));
  const g = L.layerGroup();
  for (const [k, bez, nam, c] of strassenDaten.s) {
    if (!aktiveStr.has(k) || ((k === "G" || k === "S") && (z < 13 || !sichtbar(c)))) continue;
    const st = STR_STIL[k] || STR_STIL.S;
    L.polyline(c, { renderer: rnd, color: st.color, weight: st.weight, opacity: .9, dashArray: st.dashArray, pane: "strassen" }).bindTooltip(`${bez ? bez + " " : ""}${nam || STR_STIL[k].label}`, { sticky: true }).addTo(g);
  }
  strassenEbene = g.addTo(map);
}

// ---------------------------------------------------------------- Einrichtungen und Karteikarte
function karteiZeigen(r) {
  panel.hidden = false; panelInnen.innerHTML = "";
  const aktionen = [];
  if (r._lat != null) aktionen.push(
    h("button", { class: "klein", onclick: () => tiefePopup(r._lat, r._lon, "Wassertiefen an " + r.name) }, "Wassertiefen abfragen"),
    h("button", { class: "klein", onclick: () => { if (umkreisKreis) map.removeLayer(umkreisKreis); umkreisKreis = L.circle([r._lat, r._lon], { radius: 2000, color: "#001b28", weight: 2, fillOpacity: .05 }).addTo(map); auswahlListe(`Umkreis 2 km um ${r.name}`, imUmkreis(r._lat, r._lon, 2).filter(x => x.kennung !== r.kennung)); } }, "Umkreis 2 km"),
    h("button", { class: "klein", onclick: () => neueAufgabeDialog({ titel: `${r.name}: Lage abfragen und Unterstützungsbedarf klären`, vorlageId: "einrichtung", ort: { name: `${r.name}${r.ortsgemeinde ? ", " + r.ortsgemeinde : ""}`, lat: r._lat, lon: r._lon, kennung: r.kennung, ags: r.ags }, quelle: "Karte", bezug: [r.kennung] }) }, "Aufgabe für meine Einheit"),
    h("button", { class: "klein", onclick: () => anfrageDialog({ titel: `${r.name}: Lage abfragen und Unterstützungsbedarf klären`, ort: { name: `${r.name}${r.ortsgemeinde ? ", " + r.ortsgemeinde : ""}`, lat: r._lat, lon: r._lon, kennung: r.kennung, ags: r.ags } }) }, "Anfrage an Einheit"));
  panelInnen.append(karteikarte(r, { onSchliessen: () => { panel.hidden = true; if (markierung) { map.removeLayer(markierung); markierung = null; } }, aktionen }));
}

function katEbene(k) {
  if (ebenen[k]) { map.removeLayer(ebenen[k]); delete ebenen[k]; }
  if (!aktiveKats.has(k)) return;
  const v = KATEGORIEN[k];
  const g = L.layerGroup();
  const rows = k === "EGH" ? behinderungEinrichtungen() : DB.kat[k] || [];
  for (const r of rows) {
    if (r._lat == null) continue;
    L.circleMarker([r._lat, r._lon], { radius: ["KRH", "PFL", "ANL", "GEW", "EGH"].includes(k) ? 7.5 : 5.5, color: "#fff", weight: 1.5, fillColor: v.farbe, fillOpacity: .95 })
      .on("click", () => karteiZeigen(r)).bindTooltip(`${r.name} (${v.label})`).addTo(g);
  }
  ebenen[k] = g.addTo(map);
}

function zeigePunkt(r) {
  if (r._kat === "GEM") { const g = DB.gemeinden.find(x => x.ags === r.ags); if (g?._polygon) map.fitBounds(L.geoJSON(g._polygon).getBounds()); else map.setView([g.lat, g.lon], 14); return; }
  karteiZeigen(r);
  if (r._lat == null) { toast("Eintrag ohne Kartenposition", "warn"); return; }
  map.setView([r._lat, r._lon], 16);
  if (markierung) map.removeLayer(markierung);
  // Die gewählte Einrichtung ist immer zu sehen, auch wenn ihre Art nicht eingeschaltet ist: Punkt in der Farbe der Art, roter Ring
  markierung = L.layerGroup([
    L.circleMarker([r._lat, r._lon], { radius: 7.5, color: "#fff", weight: 1.5, fillColor: KATEGORIEN[r._kat]?.farbe || "#555", fillOpacity: .95 }).on("click", () => karteiZeigen(r)).bindTooltip(`${r.name} (${KATEGORIEN[r._kat]?.label || ""})`),
    L.circleMarker([r._lat, r._lon], { radius: 15, color: "#d80019", weight: 3, fill: false, interactive: false })]).addTo(map);
}

function grenzen(k, an) {
  if (ebenen["g_" + k]) { map.removeLayer(ebenen["g_" + k]); delete ebenen["g_" + k]; }
  if (!an || !DB.geo[k]) return;
  const stil = { kreis: { color: "#001b28", weight: 3, fill: false }, vg: { color: "#001b28", weight: 2, fill: false, dashArray: "6 4" }, gemeinden: { color: "#5d6875", weight: 1, fill: false } }[k];
  ebenen["g_" + k] = L.geoJSON(DB.geo[k], { style: stil, interactive: k === "gemeinden", onEachFeature: (f, l) => k === "gemeinden" && l.bindTooltip(f.properties.gemeinde) }).addTo(map);
}

function tiefenTabelle(werte) {
  return `<table>${werte.map(w => `<tr><td class="muted">${esc(w.n)}</td><td><b>${esc(tiefeText(w.cm))}</b></td></tr>`).join("")}</table>`;
}
async function tiefePopup(lat, lon, titel = "Amtliche Wassertiefen") {
  const p = L.popup({ maxWidth: 380 }).setLatLng([lat, lon]).setContent("Frage Wassertiefen ab …").openOn(map);
  try {
    const r = await wassertiefen(lat, lon);
    p.setContent(`<b>${esc(titel)}</b>${tiefenTabelle(r.werte)}<div class="muted" style="font-size:15px">Höchstwert im Umkreis von 12 m. Quelle: ${esc(r.stelle)}, abgefragt ${datumZeit(r.zeit)}. Gefahrenkarte, keine Vorhersage. 3D-Ansicht: <a href="https://hydrozwilling.rlp.de" target="_blank" rel="noopener">HydroZwilling RLP</a></div>`);
  } catch (e) { p.setContent("Abfrage fehlgeschlagen: " + esc(e.message)); }
}


let _ti = null;
function wmsEbene(w) {
  if (wmsEbenen[w.id]) { map.removeLayer(wmsEbenen[w.id]); delete wmsEbenen[w.id]; }
  if (!aktiveWms.has(w.id) || (uebung() && w.live)) return;
  const l = L.tileLayer.wms(w.url, { layers: w.layers, format: "image/png", transparent: true, version: "1.3.0", opacity: w.opacity ?? 0.7, attribution: w.url.includes("dwd") ? "© Deutscher Wetterdienst" : "© Wasserwirtschaftsverwaltung RLP" });
  l.on("tileerror", () => { if (!l._fehler) { l._fehler = 1; toast(`Kartendienst „${w.titel}“ antwortet nicht.`, "warn"); } });
  wmsEbenen[w.id] = l.addTo(map);
}

async function pegelZeigen() {
  const lageId = aktiveLageId(); if (!lageId) return;
  const d = (await alle("lagedaten", lageId)).filter(x => x.art === "Externe Lage").sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
  const werte = d?.daten?.quellen?.pegel_rlp?.werte || [];
  const g = L.layerGroup();
  for (const w of werte.filter(w => w.lat != null && w.lon != null)) L.marker([w.lat, w.lon], { icon: L.divIcon({ className: "", html: `<div class="kartenstempel" style="border:2px solid #0277bd">${esc(w.name)} ${w.w_cm} cm</div>`, iconSize: null }) })
    .bindPopup(`<b>Pegel ${esc(w.name)}</b><br>Wasserstand ${w.w_cm} cm<br>Messzeit ${datumZeit(w.zeit)}<br>Abruf ${datumZeit(d.zeit)}<br>Quelle: Wasserwirtschaftsverwaltung RLP`).addTo(g);
  if (werte.some(w => w.lat != null)) g.addTo(map);
}

function auswahlAnzeigen(g) {
  const rows = Object.values(DB.kat).flat().filter(r => r.ags === g.ags);
  auswahlListe(`Ortsgemeinde ${g.name} (${g.verbandsgemeinde}), ${g.einw.toLocaleString("de-DE")} Einwohner`, rows);
}

function auswahlListe(titel, rows) {
  auswahlTabelle.innerHTML = "";
  const nach = {}; rows.forEach(r => (nach[r._kat] ||= []).push(r));
  const ohne = rows.filter(r => r._lat == null);
  const sortiert = Object.entries(nach).sort((a, b) => (KATEGORIEN[a[0]]?.schutz || 9) - (KATEGORIEN[b[0]]?.schutz || 9));
  const plaetze = (k, f) => (nach[k] || []).reduce((s, r) => s + (parseInt(r[f]) || 0), 0);
  auswahlTabelle.append(h("div", { class: "karte", style: "margin-top:12px" },
    h("div", { class: "zeile" }, h("h3", { class: "wachsen", style: "margin:0" }, titel),
      h("button", { class: "klein", onclick: () => download("Kartenauswahl.csv", toCSV(rows.map(r => ({ Kategorie: KATEGORIEN[r._kat]?.label, Name: r.name, Art: r.unterkategorie, Strasse: r.strasse, Ort: r.ort, Gemeinde: r.ortsgemeinde, Telefon: r.telefon, Entfernung_km: r._dist?.toFixed(2), Pruefstatus: r.pruefstatus, Kennung: r.kennung }))), "text/csv") }, "CSV"),
      h("button", { class: "klein", onclick: () => window.print() }, "Drucken"),
      h("button", { class: "klein", title: "Schließen", onclick: () => { auswahlTabelle.innerHTML = ""; if (umkreisKreis) { map.removeLayer(umkreisKreis); umkreisKreis = null; } } }, "✕")),
    h("div", { class: "muted" }, `Auswertung in Zahlen: ${rows.length} Einträge. ${sortiert.map(([k, rs]) => `${KATEGORIEN[k]?.label || k} ${rs.length}`).join(" · ")}. Plätze Pflege ${plaetze("PFL", "plaetze") || "?"}, Kita ${plaetze("KIT", "plaetze") || "?"}, Schüler ${plaetze("SCH", "schuelerzahl") || "?"} (nur soweit erfasst).`),
    h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("tr", {}, ...["Kategorie", "Name", "Art", "Anschrift", "Telefon, E-Mail", "km", "Prüfstatus"].map(x => h("th", {}, x))),
      ...sortiert.flatMap(([k, rs]) => rs.map(r => h("tr", { style: "cursor:pointer", onclick: () => zeigePunkt(r) }, h("td", {}, KATEGORIEN[k]?.label), h("td", {}, eintragLink(r)), h("td", {}, r.unterkategorie || r.art || ""), h("td", {}, [r.strasse, r.ort].filter(Boolean).join(", ")), h("td", {}, kontaktEl(r, { leer: "" })), h("td", {}, r._dist != null ? r._dist.toFixed(2) : ""), h("td", {}, r.pruefstatus || "")))))),
    ohne.length ? h("div", { class: "muted", style: "margin-top:6px" }, "Ohne Kartenposition: ", ...ohne.flatMap((r, i) => [i ? "; " : "", eintragLink(r)])) : null));
}

function szenarioZeigen(s) {
  const g = L.layerGroup().addTo(map), b = [];
  for (const l of s.geometrie || []) { L.polyline(l, { color: "#d50000", weight: 5, opacity: .8 }).bindTooltip("im Szenario nicht befahrbar").addTo(g); }
  for (const w of s.erreich?.abgeschnitten || []) { L.circleMarker([w.lat, w.lon], { radius: 9, color: "#000", weight: 2, fillColor: "#d50000", fillOpacity: .9 }).bindPopup(`<b>${esc(w.name)}</b><br>abgeschnitten<br>${w.ew} Einwohner (Wohnplatzverzeichnis)`).addTo(g); b.push([w.lat, w.lon]); }
  for (const w of (s.erreich?.fwLaenger || []).slice(0, 80)) { L.circleMarker([w.lat, w.lon], { radius: 6, color: "#e65100", weight: 2, fillColor: "#ffb74d", fillOpacity: .9 }).bindPopup(`<b>${esc(w.name)}</b><br>Feuerwehr-Anfahrt ${w.vorher} → ${w.nachher ?? "nicht erreichbar"} min`).addTo(g); b.push([w.lat, w.lon]); }
  const stufe = { hq10: "hq10", hq100: "hq100", hqextrem: "hqextrem" }[s.art];
  if (stufe && s.expo?.mitGeb) {
    const rang = { hq10: 1, hq100: 2, hqextrem: 3 }, agsSet = new Set(s.agsListe || []);
    const rnd = L.canvas({ padding: 0.3 });
    for (const r of DB.auswertungen?.Gebaeude_in_Hochwassergefahrenflaechen || []) {
      if (rang[r.hq_stufe] > rang[stufe] || (agsSet.size && !agsSet.has(r.ags))) continue;
      const wohn = r.gruppe === "Wohnen";
      const m = L.circleMarker([+r.lat, +r.lon], { renderer: rnd, radius: wohn ? 3.5 : 2.5, color: wohn ? "#0d47a1" : "#546e7a", weight: 1, fillColor: wohn ? "#42a5f5" : "#b0bec5", fillOpacity: .9 })
        .bindPopup(`<b>${esc(r.funktion || r.gruppe)}</b><br>${esc(r.ortsgemeinde)} · ${esc(r.grundflaeche_m2)} m² Grundfläche<br>in der Überflutungsfläche ab ${esc(r.hq_stufe.toUpperCase())}<br><button class="klein" id="gt-${esc(r.oi)}">Wassertiefen hier abfragen</button><div class="muted" style="font-size:15px">Hausumringe © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0)</div>`).addTo(g);
      m.on("popupopen", () => { const btn = document.getElementById("gt-" + r.oi); if (btn) btn.onclick = () => tiefePopup(+r.lat, +r.lon, `Wassertiefen am Gebäude (${r.funktion || r.gruppe})`); });
    }
  }
  const st = L.control({ position: "topright" }); st.onAdd = () => { const d = h("div", { class: "kartenstempel", style: "color:#c62828;border:2px solid #c62828" }); d.textContent = `PLANSPIEL: ${s.label} · ${s.gebietName}`; return d; }; st.addTo(map);
  if (!b.length) for (const l of (s.geometrie || []).slice(0, 500)) b.push(...l);
  if (b.length) map.fitBounds(L.latLngBounds(b).pad(0.1));
}

function auswertungZeigen(r) {
  const g = L.layerGroup().addTo(map);
  const b = [];
  for (const ab of r.erkannt.abschnitte || []) for (const s of ab.segmente) { L.polyline(s, { color: "#d50000", weight: 7, opacity: .7 }).bindTooltip(ab.bez).addTo(g); b.push(...s); }
  for (const e of r.betroffen.einrichtungen || []) if (e._lat != null) { L.circleMarker([e._lat, e._lon], { radius: 6, color: "#d50000", weight: 2, fillColor: KATEGORIEN[e._kat]?.farbe, fillOpacity: 1 }).on("click", () => karteiZeigen(e)).addTo(g); b.push([e._lat, e._lon]); }
  if (b.length) map.fitBounds(L.latLngBounds(b).pad(0.1));
  auswahlListe("Betroffene Einrichtungen laut Auswertung " + datumZeit(r.zeit), r.betroffen.einrichtungen || []);
}

// ---------------------------------------------------------------- Brücken mit Befahrbarkeit
// Grundlage daten/bruecken.json (ATKIS, Hochwassergefahrenkarten, Gewicht/Höhe aus OpenStreetMap). Der Stab
// kann je Lage den Zustand festhalten (befahrbar, eingeschränkt, gesperrt); das steht im Logbuch und an allen Plätzen.
const BR_STATUS = { befahrbar: "#2e7d32", eingeschränkt: "#ef6c00", gesperrt: "#d50000" };
async function brueckenZeichnen() {
  if (brueckenEbene) { map.removeLayer(brueckenEbene); brueckenEbene = null; }
  if (!zeigeBruecken || !map) return;
  if (!brueckenDaten) { try { brueckenDaten = await fetch("daten/bruecken.json").then(r => r.ok ? r.json() : null); } catch { brueckenDaten = null; } if (!brueckenDaten) return; }
  const lageId = aktiveLageId();
  const status = new Map();
  if (lageId) for (const s of (await alle("brueckenstatus", lageId)).sort((a, b) => (a.zeit || "").localeCompare(b.zeit || ""))) status.set(s.brueckeId, s);
  const sperr = lageId ? (await alle("karteneintrag", lageId)).filter(e => !e._geloescht && !e.aufgehoben && ["sperrung", "gefahr", "schaden"].includes(e.art)) : [];
  brueckenEbene = L.layerGroup().addTo(map);
  for (const b of brueckenDaten.bruecken) {
    if (!b.im_kreis && !status.has(b.id)) continue;
    const st = status.get(b.id);
    const inLage = sperr.some(e => imEintragKarte(e, b.lat, b.lon));
    const farbe = st ? BR_STATUS[st.status] : inLage ? "#d50000" : b.gewicht || b.hoehe ? "#ef6c00" : b.hq === "hq10" ? "#1565c0" : "#455a64";
    const wichtig = b.traegt && ["A", "B", "L", "K"].includes(b.traegt.klasse);
    // Übersicht: bei kleinem Maßstab nur Brücken an Bundes-, Landes-, Kreisstraßen und solche mit Befund
    if (map.getZoom() < 13 && !wichtig && !st && !inLage && !b.gewicht && !b.hoehe) continue;
    const m = L.polyline(b.linie, { color: farbe, weight: wichtig ? 9 : 6, opacity: .85, lineCap: "butt" }).addTo(brueckenEbene);
    const sym = L.circleMarker([b.lat, b.lon], { radius: wichtig ? 6 : 4, color: "#fff", weight: 2, fillColor: farbe, fillOpacity: 1 }).addTo(brueckenEbene);
    const popup = () => brueckePopup(b, st, inLage);
    m.bindPopup(popup, { maxWidth: 380 }); sym.bindPopup(popup, { maxWidth: 380 });
  }
}
function imEintragKarte(e, lat, lon) {
  const p = e.punkte || []; if (!p.length) return false;
  const f = formVon(e);
  if (f === "kreis") return distKm(p[0][0], p[0][1], lat, lon) * 1000 <= (e.radius_m || 0);
  if (f === "strecke") { for (let i = 1; i < p.length; i++) { const t = distKm(p[i][0], p[i][1], lat, lon); if (t < 0.1) return true; } return p.some(q => distKm(q[0], q[1], lat, lon) < 0.1); }
  if (["flaeche", "kasten", "ellipse"].includes(f)) { const ring = f === "ellipse" ? ellipsePunkte(p[0], e.rx_m || 0, e.ry_m || 0) : f === "kasten" ? [p[0], [p[0][0], p[1][1]], p[1], [p[1][0], p[0][1]]] : p; let inn = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [yi, xi] = ring[i], [yj, xj] = ring[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inn = !inn; } return inn; }
  return distKm(p[0][0], p[0][1], lat, lon) < 0.1;
}
function brueckePopup(b, st, inLage) {
  const tr = b.traegt ? (b.traegt.klasse === "Bahn" ? "Bahnstrecke" : b.traegt.klasse === "W" ? `Weg${b.traegt.nam && b.traegt.nam !== "Weg" ? " " + b.traegt.nam : ""}` : [b.traegt.bez, b.traegt.nam].filter(Boolean).join(" ") || "Straße") : "unbekannt";
  const zeilen = [["Trägt", tr], ["Quert", b.quert?.join(", ") || "nicht ermittelt"], ["Art, Länge", `${b.art}, etwa ${b.l} m`],
    ["Gewichtsgrenze", b.gewicht ? `${b.gewicht} (OpenStreetMap, ungeprüft)` : "keine bekannt (Lücke: amtliche Tragfähigkeit im Brückenbuch des Baulastträgers)"],
    ["Durchfahrtshöhe", b.hoehe ? `${b.hoehe} (OpenStreetMap, ungeprüft)` : "keine bekannt"],
    ["Hochwasser", b.hq ? `liegt in der Gefahrenfläche ${b.hq.toUpperCase()}: bei Hochwasser Zufahrten, Unterspülung und Treibgut prüfen` : "nicht in einer Hochwassergefahrenfläche"]];
  const lageId = aktiveLageId();
  const box = h("div", { class: "eintrag-popup" }, h("b", {}, `${b.art}: ${tr}${b.quert?.length ? " über " + b.quert[0] : ""}`),
    h("div", { class: st ? "" : inLage ? "alarm" : "muted", style: "margin:4px 0" }, st ? `In dieser Lage: ${st.status.toUpperCase()} (${datumZeit(st.zeit)}, ${st.von || "–"})${st.grund ? ": " + st.grund : ""}` : inLage ? "Liegt in einem Sperr-, Gefahren- oder Schadensbereich der Lagekarte." : "Kein Lagestatus erfasst."),
    h("table", {}, ...zeilen.map(([a, v]) => h("tr", {}, h("td", { class: "muted" }, a), h("td", {}, v)))),
    lageId ? h("div", { class: "zeile", style: "margin-top:6px" }, h("span", {}, "Befahrbarkeit festhalten:"), ...Object.keys(BR_STATUS).map(k => h("button", { class: "klein", style: `border-color:${BR_STATUS[k]}`, onclick: async () => {
      const grund = await eingabe(`Brücke ${tr}: ${k}. Grund oder Quelle (z. B. „Meldung Straßenmeisterei 15:20, Unterspülung“)`, "");
      if (grund === null) return;
      await speichern({ typ: "brueckenstatus", lageId, brueckeId: b.id, status: k, grund, zeit: new Date().toISOString(), von: einstellung("nutzer", ""), name: tr, lat: b.lat, lon: b.lon });
      await log(`Brücke ${tr}${b.quert?.length ? " über " + b.quert[0] : ""}: ${k}${grund ? " – " + grund : ""}`, { art: "Verkehr" });
      map.closePopup(); brueckenZeichnen();
    } }, k))) : h("div", { class: "muted" }, "Für Lagestatus zuerst eine Lage wählen."));
  return box;
}
