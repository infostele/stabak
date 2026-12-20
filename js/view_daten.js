// Datenbasis: laden, Überblick, durchsuchen
import { anhaengen, rueckfrage, eintragLink } from "./util.js";
import { h, datumZeit, toast, toCSV, download, debounce } from "./util.js";
import { DB, KATEGORIEN, ausOrdnerLaden, ausPaketLaden, verwerfen, statistik, suche } from "./datenbasis.js";
import { log } from "./lagebuch.js";
import { kvSet, kvGet } from "./store.js";

let box, filter = { kat: "", ags: "", text: "" };

export async function render(container) {
  box = container;
  const ordner = h("input", { type: "file", webkitdirectory: true, multiple: true, style: "display:none" });
  const paket = h("input", { type: "file", accept: ".json", style: "display:none" });
  const rolle = h("input", { type: "file", accept: ".md,.txt", style: "display:none" });
  const status = h("div", { class: "muted" });
  ordner.onchange = async () => {
    status.textContent = "Lese Dateien …";
    try { const m = await ausOrdnerLaden(ordner.files, t => status.textContent = t); await log(`Datenbasis geladen: ${m.eintraege} Einträge aus ${m.dateien} Dateien (Ordner).`, { art: "Datenbasis" }); toast("Datenbasis geladen", "ok"); neu(); }
    catch (e) { status.textContent = ""; toast(e.message, "fehler", 8000); }
  };
  paket.onchange = async () => { try { const m = await ausPaketLaden(paket.files[0]); await log(`Datenbasis geladen aus Paketdatei ${paket.files[0].name}.`, { art: "Datenbasis" }); toast("Datenbasis geladen", "ok"); neu(); } catch (e) { toast(e.message, "fehler", 8000); } };
  rolle.onchange = async () => { const t = await rolle.files[0].text(); await kvSet("rollenbeschreibung", t); toast(`Rollenbeschreibung gespeichert (${Math.round(t.length / 1000)} kB). Die KI nutzt sie ab der nächsten Frage.`, "ok"); neu(); };
  const rolleDa = !!(await kvGet("rollenbeschreibung"));

  anhaengen(box, h("div", { class: "karte" },
    h("h2", {}, "Interne Datenbasis"),
    DB.geladen ? h("div", { class: "ok" }, `Geladen: ${Object.values(DB.kat).reduce((s, a) => s + a.length, 0)} Einträge in ${Object.keys(DB.kat).length} Kategorien, ${DB.gemeinden.length} Gemeinden, ${Object.keys(DB.profile).length} Ortsprofile, Kartenebenen: ${Object.keys(DB.geo).join(", ") || "keine"}. Quelle: ${DB.meta?.quelle || "?"}, geladen ${datumZeit(DB.meta?.geladen)}.`)
      : h("div", { class: "alarm" }, "Noch keine Datenbasis an diesem Arbeitsplatz. Bitte einmal laden. Die Daten bleiben nur in diesem Browser und werden nicht ins Internet übertragen."),
    h("p", {}, "So laden Sie die Datenbasis: Den Ordner „Datenbasis“ aus der Projektablage auf diesen Rechner kopieren (oder vom Netzlaufwerk wählen) und hier auswählen. Gelesen werden Stammdaten, alle Kategorien, Ortsprofile, Auswertungen und die wichtigsten Kartenebenen. Alternativ eine mit werkzeuge/datenbasis_packen.py erzeugte Paketdatei wählen."),
    h("div", { class: "zeile" },
      h("button", { class: "primaer gross", onclick: () => ordner.click() }, "Ordner „Datenbasis“ wählen"),
      h("button", { onclick: () => paket.click() }, "Paketdatei (.json) wählen"),
      DB.geladen ? h("button", { class: "gefahr", onclick: async () => { if (await rueckfrage("Datenbasis aus diesem Browser entfernen? Lagedaten bleiben erhalten.", { ja: "Entfernen", nein: "Abbrechen" })) { await verwerfen(); await log("Datenbasis aus dem Browser entfernt", { art: "Datenbasis" }); neu(); } } }, "Aus diesem Browser entfernen") : null,
      ordner, paket, status),
    h("div", { class: "hinweis" }, "Nach jeder Aktualisierung der Datenbasis den gedruckten Notfallordner erneuern (Rolle Abschnitt 30)."),
    h("h3", {}, "Rollenbeschreibung für die KI"),
    h("div", { class: "zeile" }, h("span", {}, rolleDa ? "Vollständige Rollenbeschreibung ist geladen." : "Die KI arbeitet mit einer Kurzfassung der Rolle. Für volle Genauigkeit die Datei Rollenbeschreibung_Leiter_Verwaltungsstab_….md laden."), h("button", { onclick: () => rolle.click() }, rolleDa ? "Neu laden" : "Rollenbeschreibung laden"), rolle)));

  if (!DB.geladen) return;

  const st = statistik().sort((a, b) => a.label.localeCompare(b.label));
  anhaengen(box, h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Überblick nach Kategorien"),
    h("table", { class: "tbl" }, h("tr", {}, ...["Kategorie", "Einträge", "mit Koordinate", "bestätigt", ""].map(x => h("th", {}, x))),
      ...st.map(s => h("tr", {}, h("td", {}, s.label), h("td", {}, s.n), h("td", {}, s.mitKoord), h("td", {}, s.geprueft), h("td", {}, h("button", { class: "klein", onclick: () => { filter.kat = s.k; neu(); } }, "Anzeigen"))))),
    h("p", { class: "muted" }, "Prüfstatus beachten: „ungeprüft“ vor Verwendung bestätigen, „öffentlich recherchiert“ mit Quelle und Abrufdatum nennen.")));

  const tabelle = h("div");
  const zeichnen = () => {
    tabelle.innerHTML = "";
    let rows = filter.text ? suche(filter.text, { kats: filter.kat ? [filter.kat] : null, ags: filter.ags ? [filter.ags] : null, limit: 500 }) : Object.values(DB.kat).flat().filter(r => (!filter.kat || r._kat === filter.kat) && (!filter.ags || r.ags === filter.ags));
    rows = rows.filter(r => r._kat !== "GEM");
    tabelle.append(h("div", { class: "zeile muted" }, `${rows.length} Einträge`, h("button", { class: "klein", onclick: () => download("Datenbasis_Auswahl.csv", toCSV(rows.map(({ _lat, _lon, _kat, _dist, ...r }) => r)), "text/csv") }, "CSV")),
      h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("tr", {}, ...["Kennung", "Name", "Art", "Anschrift", "Gemeinde", "Telefon", "E-Mail", "Prüfstatus", "Stand", "Lücken"].map(x => h("th", {}, x))),
        ...rows.slice(0, 500).map(r => h("tr", {}, h("td", { style: "white-space:nowrap" }, r.kennung), h("td", {}, eintragLink(r)), h("td", {}, r.unterkategorie || r.art || ""), h("td", {}, [r.strasse, [r.plz, r.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ")), h("td", {}, r.ortsgemeinde || ""), h("td", {}, [r.telefon, r.telefon_24h && "24h: " + r.telefon_24h, r.stoerungsnummer_24h && "Störung: " + r.stoerungsnummer_24h].filter(Boolean).join(" · ")), h("td", {}, r.funktions_email ? h("a", { href: "mailto:" + r.funktions_email }, r.funktions_email) : ""), h("td", {}, r.pruefstatus || ""), h("td", {}, r.quelle_stand || r.abrufdatum || ""), h("td", { class: "muted" }, r.luecken || ""))))));
  };
  anhaengen(box, h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Durchsuchen"),
    h("div", { class: "zeile" },
      h("select", { style: "width:auto", onchange: e => { filter.kat = e.target.value; zeichnen(); } }, h("option", { value: "" }, "Alle Kategorien"), ...Object.keys(DB.kat).map(k => h("option", { value: k, selected: k === filter.kat }, KATEGORIEN[k]?.label || k))),
      h("select", { style: "width:auto", onchange: e => { filter.ags = e.target.value; zeichnen(); } }, h("option", { value: "" }, "Alle Gemeinden"), ...DB.gemeinden.slice().sort((a, b) => a.name.localeCompare(b.name)).map(g => h("option", { value: g.ags, selected: g.ags === filter.ags }, g.name))),
      h("input", { class: "wachsen", placeholder: "Suchbegriff", value: filter.text, oninput: debounce(e => { filter.text = e.target.value; zeichnen(); }, 300) })),
    tabelle));
  zeichnen();

  if (DB.luecken?.length) box.append(h("div", { class: "karte" }, h("details", {}, h("summary", {}, `Lückenliste (${DB.luecken.length} Einträge)`),
    h("div", { class: "tabellenbox" }, h("table", { class: "tbl" }, h("tr", {}, ...Object.keys(DB.luecken[0]).slice(0, 7).map(k => h("th", {}, k))), ...DB.luecken.map(r => h("tr", {}, ...Object.values(r).slice(0, 7).map(v => h("td", {}, v)))))))));
}

function neu() { box.innerHTML = ""; render(box); }
