// Logbuch (Stabstagebuch): jede Arbeit des Stabs mit laufender Nummer und Zeitstempel. Einträge werden nicht gelöscht.
import { anhaengen } from "./util.js";
import { h, datumZeit, isoLokal, toast, toCSV, download, zeit } from "./util.js";
import { alle, exportAlles, einstellung } from "./store.js";
import { FUNKTIONEN, PRIO } from "./analyse.js";
import { aktiveLageId, aktiveLage, log } from "./lagebuch.js";

let box, filter = { art: "", text: "" };

export async function render(container) {
  box = container;
  const lageId = aktiveLageId();
  if (!lageId) { box.append(h("div", { class: "leer" }, "Bitte zuerst eine Lage anlegen.")); return; }
  const eintraege = (await alle("logbuch", lageId)).sort((a, b) => (b.nr || 0) - (a.nr || 0));
  const arten = [...new Set(eintraege.map(e => e.art))].sort();
  const sicht = eintraege.filter(e => (!filter.art || e.art === filter.art) && (!filter.text || JSON.stringify(e).toLowerCase().includes(filter.text.toLowerCase())));
  const texte = (await alle("text", lageId)).sort((a, b) => b.zeit.localeCompare(a.zeit));

  const f = {
    zeit: h("input", { type: "datetime-local", value: isoLokal() }),
    quelle: h("input", { placeholder: "Quelle / Absender" }),
    art: h("select", {}, ...["Vermerk", "Meldung eingang", "Meldung ausgang", "Entscheidung", "Auftrag", "Telefonat", "Lagebesprechung", "Zusage an Dritte", "Kosten"].map(x => h("option", {}, x))),
    inhalt: h("textarea", { placeholder: "Inhalt", style: "min-height:70px" }),
    entscheidung: h("input", { placeholder: "Entscheidung (falls getroffen)" }),
    auftragAn: h("select", {}, h("option", { value: "" }, "– Auftrag an Funktion –"), ...FUNKTIONEN.map(x => h("option", {}, x))),
    frist: h("input", { type: "datetime-local" }),
  };

  anhaengen(box, 
    h("div", { class: "karte nicht-drucken" },
      h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Logbuch (Stabstagebuch)"),
        h("button", { onclick: () => exportCSV(eintraege) }, "Als Tabelle (CSV)"),
        h("button", { onclick: lagestandExport }, "Lagestand sichern (Datei)"),
        h("button", { onclick: uebergabe }, "Übergabeprotokoll Schichtwechsel"),
        h("button", { onclick: () => window.print() }, "Drucken")),
      h("p", { class: "muted" }, "Automatisch erfasst werden Meldungen, Auswertungen, Aufgaben, Statuswechsel, Sachstände, Lagedaten-Abrufe, Texte und Änderungen der Betriebsart. Einträge lassen sich nicht löschen oder ändern; Berichtigungen als neuer Eintrag."),
      h("h3", {}, "Neuer Eintrag"),
      h("div", { class: "raster r3" }, h("div", {}, h("label", {}, "Uhrzeit"), f.zeit), h("div", {}, h("label", {}, "Art"), f.art), h("div", {}, h("label", {}, "Quelle"), f.quelle)),
      h("label", {}, "Inhalt"), f.inhalt,
      h("div", { class: "raster r3" }, h("div", {}, h("label", {}, "Entscheidung"), f.entscheidung), h("div", {}, h("label", {}, "Auftrag an"), f.auftragAn), h("div", {}, h("label", {}, "Frist"), f.frist)),
      h("div", { class: "zeile", style: "margin-top:8px" }, h("button", { class: "primaer", onclick: async () => {
        if (!f.inhalt.value.trim()) return toast("Inhalt fehlt", "warn");
        await log(f.inhalt.value.trim(), { art: f.art.value, quelle: f.quelle.value.trim(), entscheidung: f.entscheidung.value.trim(), auftragAn: f.auftragAn.value, frist: f.frist.value ? new Date(f.frist.value).toISOString() : "", zeit: new Date(f.zeit.value).toISOString() });
        toast("Eintrag gespeichert", "ok");
      } }, "Eintrag speichern"))),
    h("div", { class: "karte" },
      h("div", { class: "zeile nicht-drucken" },
        h("select", { style: "width:auto", onchange: e => { filter.art = e.target.value; neu(); } }, h("option", { value: "" }, "Alle Arten"), ...arten.map(a => h("option", { selected: a === filter.art }, a))),
        h("input", { class: "wachsen", placeholder: "Suchen …", value: filter.text, oninput: e => { filter.text = e.target.value; clearTimeout(window._lbT); window._lbT = setTimeout(neu, 300); } }),
        h("span", { class: "muted" }, `${sicht.length} von ${eintraege.length} Einträgen`)),
      h("div", { class: "tabellenbox", style: "max-height:none" }, h("table", { class: "tbl" },
        h("tr", {}, ...["Nr", "Zeit", "Verfasser", "Art", "Quelle", "Inhalt", "Entscheidung", "Auftrag an", "Frist"].map(x => h("th", {}, x))),
        ...sicht.map(e => h("tr", {}, h("td", {}, e.nr), h("td", { style: "white-space:nowrap" }, datumZeit(e.zeit)), h("td", {}, e.verfasser || ""), h("td", {}, e.art), h("td", {}, e.quelle || ""), h("td", { style: "white-space:pre-wrap" }, e.inhalt), h("td", {}, e.entscheidung || ""), h("td", {}, e.auftragAn || ""), h("td", { style: "white-space:nowrap" }, e.frist ? datumZeit(e.frist) : "")))))),
    texte.length ? h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, `Gespeicherte Textentwürfe (${texte.length})`),
      ...texte.map(t => h("details", {}, h("summary", {}, `${datumZeit(t.zeit)} · ${t.art} · ${t.status}${t.geaendertVon ? " · " + t.geaendertVon : ""}`), h("pre", { class: "text" }, t.text)))) : null);
}

export function aktualisieren(typ) { if (["logbuch", "text", "*"].includes(typ) && box && !box.querySelector("input:focus, textarea:focus")) neu(); }
function neu() { box.innerHTML = ""; render(box); }

function exportCSV(rows) {
  download(`Stabstagebuch_${new Date().toISOString().slice(0, 16).replace(/:/g, "")}.csv`, toCSV(rows.slice().sort((a, b) => a.nr - b.nr).map(e => ({ Nr: e.nr, Zeit: datumZeit(e.zeit), Verfasser: e.verfasser, Art: e.art, Quelle: e.quelle, Inhalt: e.inhalt, Entscheidung: e.entscheidung, AuftragAn: e.auftragAn, Frist: e.frist ? datumZeit(e.frist) : "" }))), "text/csv");
}

export async function lagestandExport() {
  const d = await exportAlles();
  download(`Lagestand_${einstellung("betriebsart", "")}_${new Date().toISOString().slice(0, 16).replace(/:/g, "")}.json`, JSON.stringify(d, null, 1));
  await log("Lagestand als Datei gesichert", { art: "Sicherung" });
}

async function uebergabe() {
  const lageId = aktiveLageId(), lage = await aktiveLage();
  const seit = Date.now() - 8 * 3600e3;
  const a = await alle("aufgabe", lageId), l = (await alle("logbuch", lageId)).filter(e => new Date(e.zeit) > seit).sort((x, y) => x.nr - y.nr);
  const offen = a.filter(x => !["Abgeschlossen", "Verworfen"].includes(x.status)).sort((x, y) => x.schutzziel - y.schutzziel);
  const ueber = offen.filter(x => x.frist && new Date(x.frist) < new Date());
  const txt = `${einstellung("betriebsart") === "Übung" ? "ÜBUNG\n" : ""}ÜBERGABEPROTOKOLL Schichtwechsel – ${lage.titel}
Stand: ${datumZeit(new Date())} · Übergabe durch: ${einstellung("nutzer", "[Name]")} · an: [Name]

1. Lage: ${lage.beschreibung || "[Lagebeschreibung]"}
   Schadengebiet: ${lage.schadengebiet || "–"}
   Betroffene: ${lage.betroffene || "–"}
   Kräfte und Mittel: ${lage.kraefte || "–"}
   Laufende Maßnahmen: ${lage.massnahmen || "–"}

2. Überfällige Aufgaben (${ueber.length}):
${ueber.map(x => `   #${x.nr} ${x.titel} [${x.funktion}], Frist ${datumZeit(x.frist)}`).join("\n") || "   keine"}

3. Offene Aufgaben (${offen.length}):
${offen.map(x => `   #${x.nr} SZ${x.schutzziel} ${PRIO[x.prio]?.label || ""} · ${x.status} · ${x.titel} [${x.funktion}]${x.sachstand?.length ? " · letzter Sachstand: " + x.sachstand.at(-1).text : ""}`).join("\n") || "   keine"}

4. Entscheidungen der letzten 8 Stunden:
${l.filter(e => e.entscheidung || e.art === "Entscheidung").map(e => `   ${zeit(e.zeit)} ${e.entscheidung || e.inhalt}`).join("\n") || "   keine erfasst"}

5. Zusagen an Dritte:
${l.filter(e => e.art === "Zusage an Dritte").map(e => `   ${zeit(e.zeit)} ${e.inhalt}`).join("\n") || "   keine erfasst"}

6. Logbuch der letzten 8 Stunden: ${l.length} Einträge (Nr. ${l[0]?.nr || "–"} bis ${l.at(-1)?.nr || "–"})

7. Nächste Lagebesprechung: [Uhrzeit]`;
  const pre = h("pre", { class: "text", contentEditable: "true" }, txt);
  const d = h("dialog", { class: "dlg" }, h("h3", {}, "Übergabeprotokoll"), pre, h("div", { class: "dlg-buttons" },
    h("button", { onclick: () => { navigator.clipboard.writeText(pre.innerText); toast("Kopiert", "ok"); } }, "Kopieren"),
    h("button", { onclick: () => download("Uebergabeprotokoll.txt", pre.innerText, "text/plain") }, "Als Datei"),
    h("button", { class: "primaer", onclick: async () => { await log("Übergabeprotokoll erstellt:\n" + pre.innerText, { art: "Schichtwechsel" }); d.close(); } }, "Ins Logbuch und schließen")));
  d.addEventListener("close", () => d.remove()); document.body.append(d); d.showModal();
}
