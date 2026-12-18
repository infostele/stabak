// Einstellungen je Arbeitsplatz, Sicherung und Wiederherstellung
import { anhaengen } from "./util.js";
import { h, toast } from "./util.js";
import { einstellung, setzeEinstellung, importAlles, server } from "./store.js";
import { MODELLE, kiVerfuegbar } from "./ki.js";
import { FUNKTIONEN } from "./analyse.js";
import { lagestandExport } from "./view_logbuch.js";
import { log, lageLoeschen } from "./lagebuch.js";
import { alle } from "./store.js";
import { datumZeit, rueckfrage, eingabe } from "./util.js";

export function render(box) {
  const feld = (k, label, attrs = {}, hilfe = "") => {
    const i = h("input", { value: einstellung(k, ""), ...attrs, onchange: e => { setzeEinstellung(k, e.target.value.trim()); toast("Gespeichert", "ok"); } });
    return h("div", {}, h("label", {}, label), i, hilfe ? h("div", { class: "muted" }, hilfe) : null);
  };
  const imp = h("input", { type: "file", accept: ".json", style: "display:none", onchange: async e => {
    try { const n = await importAlles(JSON.parse(await e.target.files[0].text())); await log(`Lagestand aus Datei eingelesen: ${n} neue oder neuere Datensätze.`, { art: "Sicherung" }); toast(`${n} Datensätze übernommen`, "ok"); }
    catch (err) { toast(err.message, "fehler"); }
  } });

  anhaengen(box, 
    h("div", { class: "karte" }, h("h2", {}, "Einstellungen dieses Arbeitsplatzes"),
      h("div", { class: "raster r2" },
        feld("nutzer", "Name oder Kürzel (steht in jedem Logbucheintrag)"),
        h("div", {}, h("label", {}, "Stabsfunktion an diesem Platz"), h("select", { onchange: e => setzeEinstellung("funktion", e.target.value) }, h("option", { value: "" }, "–"), ...FUNKTIONEN.map(f => h("option", { selected: f === einstellung("funktion") }, f)))))),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Spracheingabe und Frühwarnung"),
      h("label", { style: "display:flex;gap:6px;align-items:center;color:var(--text)" }, h("input", { type: "checkbox", style: "width:auto", checked: einstellung("sprache", false), onchange: e => setzeEinstellung("sprache", e.target.checked) }), "Spracheingabe (Diktat) für Meldungen und Fragen erlauben"),
      h("p", { class: "muted" }, "Chrome und Edge senden das gesprochene Wort zur Erkennung an Server des Browserherstellers (Google bzw. Microsoft). Nur einschalten, wenn das für Ihre Inhalte zulässig ist. Firefox unterstützt die Funktion nicht."),
      h("label", {}, "Automatische Frühwarnprüfung in Voralarm und Einsatz (Minuten, 0 = aus)"),
      h("input", { type: "number", min: 0, max: 120, step: 5, value: einstellung("pruefTakt", 15), style: "width:100px", onchange: e => { setzeEinstellung("pruefTakt", Math.max(0, +e.target.value || 0)); window.stabsportal.fruehwarnungNeu?.(); } }),
      h("p", { class: "muted" }, "In Vorsorge und Nachsorge ruft das Portal nichts automatisch ab (Abruf nur per Knopf). In Voralarm, Einsatz und Übung prüft es im Takt Pegel und Warnungen gegen die Schwellen der Rollenbeschreibung, meldet Überschreitungen oben im Kopf und im Logbuch und speichert jeden Abruf mit Zeitstempel.")),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "KI-Assistent (Claude)"),
      kiVerfuegbar() ? h("div", { class: "ok" }, "KI ist eingerichtet" + (server.info?.ki && !einstellung("apiKey") ? " (über den Stabsserver)." : ".")) : h("div", { class: "warnung" }, "KI ist nicht eingerichtet. Ohne KI arbeiten Auswertung, Aufgaben, Logbuch, Karte und Live-Daten trotzdem vollständig (Regelwerk)."),
      h("div", { class: "raster r2" },
        feld("apiKey", "API-Schlüssel der Anthropic-API", { type: "password", autocomplete: "off", placeholder: "sk-ant-…" }, "Wird nur in diesem Browser gespeichert. Besser: Stabsserver mit Schlüssel starten, dann bleibt der Schlüssel auf dem Server. Lageinhalte gehen bei KI-Fragen an Anthropic; vorher mit Datenschutz und IT klären."),
        h("div", {}, h("label", {}, "Modell"), h("select", { onchange: e => setzeEinstellung("modell", e.target.value) }, ...MODELLE.map(m => h("option", { value: m.id, selected: m.id === einstellung("modell", "claude-fable-5-2") }, m.label))),
          h("label", {}, "Gründlichkeit"), h("select", { onchange: e => setzeEinstellung("effort", e.target.value) }, ...[["medium", "normal (schneller)"], ["high", "gründlich (empfohlen)"], ["xhigh", "sehr gründlich (langsamer)"]].map(([v, l]) => h("option", { value: v, selected: v === einstellung("effort", "high") }, l))),
          h("label", { style: "display:flex;gap:6px;align-items:center;margin-top:10px;color:var(--text)" }, h("input", { type: "checkbox", style: "width:auto", checked: einstellung("kiInternet", true), onchange: e => setzeEinstellung("kiInternet", e.target.checked) }), "KI darf zusätzlich im Internet suchen (Quellen werden als unbestätigt gekennzeichnet)")))),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Gemeinsamer Datenbestand und Abrufwege"),
      server.aktiv ? h("div", { class: "ok" }, `Verbunden mit dem Stabsserver (${server.info?.version || ""}). Alle Arbeitsplätze sehen dieselben Lagen, Aufgaben und Logbucheinträge.`)
        : h("div", { class: "hinweis" }, "Ohne Stabsserver speichert jeder Browser für sich. Für mehrere Arbeitsplätze im Stabsraum den Stabsserver (werkzeuge/stabsserver.py) auf einem Rechner im Netz starten und die Seite über ihn aufrufen, oder den Lagestand regelmäßig als Datei sichern und an anderen Plätzen einlesen."),
      h("div", { class: "raster r2" },
        feld("serverUrl", "Adresse des Stabsservers (leer = gleiche Adresse wie diese Seite)", { placeholder: "http://stabsraum-pc:8080" }, "Nach Änderung Seite neu laden."),
        feld("proxyUrl", "Abrufweg für Pegel NRW, BBK, Pegel-Vorhersage RLP", { placeholder: "leer = Stabsserver" }, "Adresse eines Stabsservers, der nur als Abrufweg dient."))),
    lagenKarte(),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Sicherung"),
      h("p", {}, "Der Lagestand (Lagen, Meldungen, Auswertungen, Aufgaben, Logbuch, Lagedaten, Texte) lässt sich als Datei sichern und an einem anderen Arbeitsplatz einlesen. Beim Einlesen gewinnt jeweils der neuere Stand eines Datensatzes; nichts wird gelöscht."),
      h("div", { class: "zeile" }, h("button", { class: "primaer", onclick: lagestandExport }, "Lagestand als Datei sichern"), h("button", { onclick: () => imp.click() }, "Lagestand-Datei einlesen"), imp)),
    h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Hinweise"),
      h("ul", {},
        h("li", {}, "Bei akuter Gefahr für Menschen: Notruf 112 oder 110. Dieses Programm ersetzt weder Leitstelle noch Alarm- und Einsatzpläne noch das Warnsystem des Bundes."),
        h("li", {}, "Empfehlungen sind Vorschläge an den Stab. Entscheidungen treffen die zuständigen Personen."),
        h("li", {}, "Fällt das Programm aus, gilt der gedruckte Notfallordner. Lagestand regelmäßig sichern und Aufgabenliste und Logbuch bei Schichtwechsel drucken."),
        h("li", {}, "Die interne Datenbasis bleibt in diesem Browser. Sie wird nicht an GitHub oder andere Dienste übertragen. Ausnahme: Bei KI-Fragen gehen die abgefragten Auszüge an Anthropic."))));
}

// Lagen verwalten: Übungen und andere Lagen löschen
function lagenKarte() {
  const k = h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Lagen und Übungen verwalten"));
  (async () => {
    const lagen = (await alle("lage")).sort((a, b) => (b.beginn || "").localeCompare(a.beginn || ""));
    if (!lagen.length) { k.append(h("div", { class: "muted" }, "Keine Lagen vorhanden.")); return; }
    k.append(h("div", { class: "muted" }, "Löschen entfernt die Lage mit Meldungen, Aufgaben, Logbuch, Lagekarte und Berichten an allen Plätzen. Bei echten Einsätzen vorher sichern: Logbuch und Lagebericht sind Teil der Dokumentation."),
      h("table", { class: "tbl", style: "margin-top:8px" }, h("tr", {}, ...["Lage", "Betriebsart", "Beginn", "Status", ""].map(x => h("th", {}, x))),
        ...lagen.map(l => h("tr", {}, h("td", {}, l.titel), h("td", {}, l.betriebsart || "–"), h("td", {}, datumZeit(l.beginn)), h("td", {}, l.status || ""),
          h("td", {}, h("button", { class: "klein lage-loeschen", onclick: async () => {
            const uebung = l.betriebsart === "Übung" || /übung|test/i.test(l.titel);
            if (!uebung) {
              const s = await eingabe(`„${l.titel}“ ist keine Übung. Zum Löschen bitte LÖSCHEN eintippen. Tipp: vorher Bereich Logbuch › Lagestand sichern.`, "");
              if ((s || "").trim().toUpperCase() !== "LÖSCHEN") return toast("Nicht gelöscht", "info");
            } else if (!(await rueckfrage(`Übung „${l.titel}“ mit allen Einträgen löschen?`, { ja: "Löschen", nein: "Abbrechen" }))) return;
            const n = await lageLoeschen(l);
            toast(`„${l.titel}“ gelöscht (${n} Einträge)`, "ok");
            k.replaceWith(lagenKarte());
          } }, "Löschen")))))) ;
  })();
  return k;
}
