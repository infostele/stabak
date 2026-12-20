// Karteikarte für einen Eintrag der Datenbasis (POI): Reiter Stammdaten, Kapazität und Betrieb,
// Lage und Gefährdung, Quelle. Wird auf der Karte in einer Seitenleiste gezeigt, damit bei 100 % Zoom
// immer alles sichtbar bleibt (scrollt innerhalb der Leiste).
import { h, datumZeit, distKm, blattRef, blattLink, eintragLink } from "./util.js";
import { DB, KATEGORIEN, imUmkreis, hqLage } from "./datenbasis.js";
import { alle } from "./store.js";
import { aktiveLageId } from "./lagebuch.js";
import { TIEFEN_EBENEN, tiefeText } from "./live.js";
import { einheitVon } from "./analyse.js";

const STAMM = new Set(["kennung", "kategorie", "unterkategorie", "name", "traeger_betreiber", "strasse", "plz", "ort", "ortsteil", "ags", "ortsgemeinde", "verbandsgemeinde", "lat", "lon", "telefon", "telefon_24h", "funktions_email", "internet", "zustaendige_stabsfunktion", "leitung", "name_amtstraeger", "funktion", "art", "traeger"]);
const QUELLE = new Set(["koord_quelle", "koord_genauigkeit", "quelle_stelle", "quelle_url", "quelle_stand", "abrufdatum", "pruefstatus", "sicherheitsgrad", "zweitquelle_url", "luecken", "bemerkung", "_datei", "betten_quelle", "kapazitaet_rechenweg"]);
const LABEL = {
  plaetze: "Plätze", plaetze_stand: "Plätze Stand", nicht_gehfaehige: "nicht gehfähige Personen", beatmungsplaetze: "Beatmungsplätze", notstrom: "Notstrom", evakuierungsplan: "Evakuierungsplan",
  schuelerzahl: "Schülerzahl", schuelerzahl_stand: "Schülerzahl Stand", klassen: "Klassen", schulart: "Schulart", gruppen: "Gruppen", betreuung_unter3: "Betreuung unter 3 Jahren", kueche: "Küche",
  betten: "Betten", fachabteilungen: "Fachabteilungen", notaufnahme: "Notaufnahme", notfallstufe: "Notfallstufe", intensivplaetze: "Intensivplätze", personenkapazitaet: "Personen (Kapazität)",
  grundflaeche_m2: "Grundfläche (m²)", nutzflaeche_m2: "Nutzfläche (m²)", sanitaer: "Sanitär", duschen: "Duschen", heizung: "Heizung", barrierefrei: "barrierefrei", notstrom_einspeisepunkt: "Notstrom-Einspeisepunkt",
  schluesselgewalt_funktion: "Schlüsselgewalt", gebaeudeart: "Gebäudeart", fahrzeuge: "Fahrzeuge", sondergeraet: "Sondergerät", sirene: "Sirene", geraet_fahrzeuge: "Gerät und Fahrzeuge", ressourcenart: "Ressourcen",
  kauf_miete_leihe: "Kauf / Miete / Leihe", branche: "Branche", lagerflaeche_m2: "Lagerfläche (m²)", kraftstoffe: "Kraftstoffe", notstromfaehig: "notstromfähig", geoeffnet_24h: "24 h geöffnet", marke: "Marke",
  portionen_je_stunde: "Portionen je Stunde", sitzplaetze: "Sitzplätze", unternehmen: "Unternehmen", sparte: "Sparte", anlagenart: "Anlagenart", stoerungsnummer_24h: "Störungsnummer 24 h",
  dialyseplaetze: "Dialyseplätze", fachrichtung: "Fachrichtung", oeffnungszeiten: "Öffnungszeiten", notdienst: "Notdienst", besetzung: "Besetzung", leistungen: "Leistungen", gewaesser: "Gewässer", meldehoehe_cm: "Meldehöhe (cm)",
  einheit: "Einheit", wehrleitung_funktion: "Wehrleitung", faehigkeiten: "Fähigkeiten", organisation: "Organisation", dienststellenart: "Dienststellenart", besetzt_24h: "24 h besetzt", zustaendigkeitsbereich: "Zuständigkeitsbereich",
};
const lbl = k => LABEL[k] || k.replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());
const leer = v => v == null || String(v).trim() === "";

function zeile(name, wert) { return leer(wert) ? null : h("tr", {}, h("th", {}, name), h("td", {}, wert)); }
function tabelle(...z) { const r = z.flat().filter(Boolean); return r.length ? h("table", { class: "kk-tab" }, ...r) : h("div", { class: "muted" }, "Keine Angaben erfasst."); }

// Amtsträger der Gemeinde und der Verbandsgemeinde
function amtstraeger(r) {
  const amt = DB.kat.AMT || [];
  const ob = amt.find(a => a.ags === r.ags && /ortsbürgermeister|stadtbürgermeister/i.test(a.funktion || a.unterkategorie || "") && !/beigeordnet|erste|stellv/i.test(a.funktion || ""));
  const vg = amt.find(a => (a.gebietskoerperschaft || "").includes(r.verbandsgemeinde || "§") && /bürgermeister/i.test(a.funktion || "") && /verbandsgemeinde/i.test(`${a.funktion} ${a.gebietskoerperschaft} ${a.unterkategorie}`) && !/beigeordnet|orts/i.test(a.funktion || ""));
  return { ob, vg };
}

export function karteikarte(r, { onSchliessen = null, aktionen = [] } = {}) {
  const k = KATEGORIEN[r._kat] || { label: r._kat, farbe: "#555" };
  const reiter = ["Stammdaten", "Kapazität und Betrieb", "Lage und Gefährdung", "Quelle"];
  const inhalt = h("div", { class: "kk-inhalt" });
  const knoepfe = reiter.map((t, i) => h("button", { class: i === 0 ? "an" : "", onclick: () => { knoepfe.forEach(b => b.classList.remove("an")); knoepfe[i].classList.add("an"); zeige(i); } }, t));
  const anschrift = [r.strasse, [r.plz, r.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const { ob, vg } = amtstraeger(r);
  const einheit = einheitVon(r.zustaendige_stabsfunktion) || einheitVon((r.zustaendige_stabsfunktion || "").replace(/^.*\((.*)\)$/, "$1"));

  const teile = [
    () => tabelle(
      zeile("Art", r.unterkategorie || r.art || r.schulart),
      zeile("Anschrift", anschrift || h("span", { class: "luecke" }, "Lücke: Anschrift nicht erfasst")),
      zeile("Ortsteil", r.ortsteil),
      zeile("Gemeinde", r.ortsgemeinde || r.verbandsgemeinde ? h("span", {}, r.ags && r.ortsgemeinde ? blattLink("g/" + r.ags, r.ortsgemeinde, "Ortsblatt öffnen (DIN A4, auch als PDF)") : r.ortsgemeinde || "", r.verbandsgemeinde ? " (VG " + r.verbandsgemeinde + ")" : "") : null),
      zeile("Telefon", r.telefon ? h("a", { href: "tel:" + r.telefon.replace(/[^\d+]/g, "") }, r.telefon) : h("span", { class: "luecke" }, "nicht erfasst")),
      zeile("24 h erreichbar", r.telefon_24h || r.stoerungsnummer_24h),
      zeile("E-Mail", r.funktions_email ? h("a", { href: "mailto:" + r.funktions_email }, r.funktions_email) : null),
      zeile("Internet", r.internet ? h("a", { href: r.internet, target: "_blank", rel: "noopener" }, r.internet.replace(/^https?:\/\//, "").slice(0, 45)) : null),
      zeile("Träger / Betreiber", r.traeger_betreiber || r.traeger || r.unternehmen),
      zeile("Verantwortlich", r.leitung || r.name_amtstraeger ? `${r.name_amtstraeger || r.leitung}${r.funktion ? " (" + r.funktion + ")" : ""}` : h("span", { class: "luecke" }, `nicht erfasst (Leitung beim ${/KIT|SCH/.test(r._kat) ? "Träger bzw. Schulamt" : "Betreiber"} erfragen)`)),
      zeile("Ortsbürgermeister/in", ob ? h("span", {}, eintragLink(ob, ob.name_amtstraeger || ob.name), ob.telefon ? ", " + ob.telefon : "") : null),
      zeile("Bürgermeister/in VG", vg ? h("span", {}, eintragLink(vg, vg.name_amtstraeger || vg.name), vg.telefon ? ", " + vg.telefon : "") : null),
      zeile("Zuständig im Stab", einheit ? `${einheit.name}${r.zustaendige_stabsfunktion ? " (" + r.zustaendige_stabsfunktion + ")" : ""}` : r.zustaendige_stabsfunktion)),
    () => {
      const felder = Object.keys(r).filter(f => !f.startsWith("_") && !STAMM.has(f) && !QUELLE.has(f) && !leer(r[f]));
      const box = h("div", {}, tabelle(...felder.map(f => zeile(lbl(f), r[f] + (f === "personenkapazitaet" && r.kapazitaet_rechenweg ? ` (${r.kapazitaet_rechenweg})` : "") + (f === "betten" && r.betten_quelle ? ` (${r.betten_quelle})` : "")))));
      if (r.luecken) box.append(h("div", { class: "luecke", style: "margin-top:8px" }, "Noch offen (Lücken): " + String(r.luecken).split(/\s*[;,]\s*/).filter(Boolean).map(f => /^[a-z0-9_]+$/.test(f) ? lbl(f) : f).join(", ")));
      // Belegung in der aktiven Lage
      const lageId = aktiveLageId();
      if (lageId) alle("kapazitaet", lageId).then(ks => { const kp = ks.find(x => x.kennung === r.kennung || x.name === r.name); if (kp) box.prepend(h("div", { class: kp.status === "voll" ? "warnung" : "ok" }, `In dieser Lage: ${kp.status}, belegt ${kp.belegt || 0} von ${kp.plaetze || "?"} Plätzen${kp.leitung ? ", Leitung " + kp.leitung : ""}`)); });
      return box;
    },
    () => {
      const box = h("div", {});
      const wt = (DB.auswertungen?.Wassertiefen_Einrichtungen || []).find(x => x.kennung === r.kennung);
      const hq = (DB.auswertungen?.Einrichtungen_in_Hochwassergefahrenflaechen || []).find(x => x.kennung === r.kennung);
      box.append(h("h4", {}, "Hochwasser und Starkregen"),
        tabelle(zeile("In Hochwassergefahrenfläche", hqLage(hq).text),
          ...(wt ? TIEFEN_EBENEN.filter(e => !leer(wt[e.k])).map(e => zeile("Wassertiefe " + e.n, tiefeText(+wt[e.k]))) : [zeile("Wassertiefen", "nicht vorberechnet (Abfrage über Knopf)")])));
      if (r._lat != null) {
        const nah = (kat, n) => imUmkreis(r._lat, r._lon, 25, [kat]).filter(x => x.kennung !== r.kennung).slice(0, n);
        box.append(h("h4", {}, "Nächste Hilfe (Luftlinie)"), tabelle(
          ...nah("FW", 2).map(x => zeile("Feuerwehr", `${x.name} · ${x._dist.toFixed(1)} km`)),
          ...nah("KRH", 2).map(x => zeile("Krankenhaus", `${x.name} · ${x._dist.toFixed(1)} km`)),
          ...nah("ANL", 1).map(x => zeile("Anlaufstelle", `${x.name} · ${x._dist.toFixed(1)} km`))));
        const lageId = aktiveLageId();
        if (lageId) alle("karteneintrag", lageId).then(es => {
          const treffer = es.filter(e => !e.aufgehoben && imEintrag(e, r._lat, r._lon));
          box.prepend(h("div", { class: treffer.length ? "alarm" : "ok" }, treffer.length ? "Liegt in Lagekarten-Einträgen: " + treffer.map(e => `${e.name} (${datumZeit(e.zeit || e.erstellt)})`).join("; ") : "Liegt in keinem eingezeichneten Gebiet der Lagekarte."));
        });
      }
      return box;
    },
    () => tabelle(zeile("Kennung", r.kennung), zeile("Prüfstatus", r.pruefstatus), zeile("Sicherheitsgrad", r.sicherheitsgrad), zeile("Quelle", r.quelle_stelle),
      zeile("Quelle (Link)", r.quelle_url ? h("a", { href: r.quelle_url, target: "_blank", rel: "noopener" }, "öffnen") : null), zeile("Stand", r.quelle_stand || r.abrufdatum),
      zeile("Koordinate", [r.koord_quelle, r.koord_genauigkeit].filter(Boolean).join(", ")), zeile("Zweitquelle", r.zweitquelle_url), zeile("Bemerkung", r.bemerkung)),
  ];
  function zeige(i) { inhalt.innerHTML = ""; inhalt.append(teile[i]()); }
  zeige(0);
  return h("div", { class: "kk" },
    h("div", { class: "kk-kopf", style: `border-left:8px solid ${k.farbe}` },
      h("div", { class: "kk-kat" }, k.label, r.pruefstatus ? h("span", { class: "badge " + (/bestätigt/i.test(r.pruefstatus) ? "st-Abgeschlossen" : "st-InKlaerung"), style: "margin-left:8px" }, r.pruefstatus) : null),
      h("div", { class: "kk-name" }, r.name),
      onSchliessen ? h("button", { class: "kk-zu", title: "Schließen", onclick: onSchliessen }, "×") : null),
    h("div", { class: "kk-reiter" }, ...knoepfe),
    inhalt,
    h("div", { class: "kk-aktionen" }, ...aktionen, blattRef(r) ? h("a", { class: "blattlink knopf klein primaer-rand", href: "#blatt/" + blattRef(r), "data-blatt": blattRef(r), title: "Alle Angaben auf einem Blatt DIN A4 mit Kreiswappen, auch als HTML-Datei und PDF" }, "Datenblatt") : null, h("button", { class: "klein kk-pdf", title: "Alle Angaben zu dieser Einrichtung als PDF mit Wappen und Datum", onclick: async () => { const [{ poiDok }, P] = await Promise.all([import("./dokumente.js"), import("./pdf.js")]); P.pdfErstellen(await poiDok(r)); } }, "PDF")));
}

// Liegt ein Punkt in einem Lagekarten-Eintrag (Fläche, Kasten, Kreis, Ellipse; Linien: 150 m Puffer)?
export function imEintrag(e, lat, lon) {
  const p = e.punkte || [];
  if (e.form === "kreis" && e.radius_m) return distKm(lat, lon, p[0][0], p[0][1]) * 1000 <= e.radius_m;
  if (e.form === "ellipse" && e.rx_m) { const dy = (lat - p[0][0]) * 111320, dx = (lon - p[0][1]) * 111320 * Math.cos(p[0][0] * Math.PI / 180); return (dx / e.rx_m) ** 2 + (dy / e.ry_m) ** 2 <= 1; }
  if (e.form === "kasten" && p.length >= 2) return lat >= Math.min(p[0][0], p[1][0]) && lat <= Math.max(p[0][0], p[1][0]) && lon >= Math.min(p[0][1], p[1][1]) && lon <= Math.max(p[0][1], p[1][1]);
  if (e.geo === "flaeche" || e.form === "flaeche" || ["schaden", "gefahr", "ausfall"].includes(e.art) && !e.form) {
    let inn = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [yi, xi] = p[i], [yj, xj] = p[j]; if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inn = !inn; }
    return inn;
  }
  if (p.length >= 2 && (e.form === "strecke" || ["sperrung", "umleitung"].includes(e.art))) {
    for (let i = 1; i < p.length; i++) { const d = abstandStrecke(lat, lon, p[i - 1], p[i]); if (d <= 0.15) return true; }
  }
  return false;
}
function abstandStrecke(lat, lon, a, b) {
  const k = Math.cos(lat * Math.PI / 180), ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = lon * k, py = lat;
  const l2 = (bx - ax) ** 2 + (by - ay) ** 2; let t = l2 ? ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * (bx - ax)), py - (ay + t * (by - ay))) * 111.32;
}

// Karteikarte als frei verschiebbares Fenster (aus Assistent, Aufgabe, Tabellen), ohne die Seite zu wechseln
export async function karteikarteFenster(r) {
  const { fenster } = await import("./fenster.js");
  const aktionen = r._lat != null ? [h("button", { class: "klein", onclick: () => window.stabsportal?.zeige("karte", { kennung: r.kennung }) }, "In der Karte zeigen")] : [];
  return fenster({ id: "kk-" + (r.kennung || r.name), titel: r.name || "Karteikarte", breite: 560, inhalt: karteikarte(r, { aktionen }), pdf: async () => (await import("./dokumente.js")).poiDok(r) });
}

// Für Dokumente und PDF (dokumente.js)
export { lbl as feldName, STAMM as STAMMFELDER, QUELLE as QUELLFELDER, amtstraeger };
