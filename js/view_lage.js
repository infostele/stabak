// Lage: Lagebild, Meldungen erfassen, Auswertung, Aufgaben übernehmen, Texte
import { h, esc, datumZeit, isoLokal, toast, md, zeit, sprachKnopf, klapp, eintragLink, blattLink } from "./util.js";
import { alle, speichern, einstellung } from "./store.js";
import { DB, KATEGORIEN, eintragText } from "./datenbasis.js";
import { auswerten, SCHUTZZIELE, PRIO } from "./analyse.js";
import { aktiveLage, neueLage, log, aktiveLageId } from "./lagebuch.js";
import { kiVerfuegbar, fragen } from "./ki.js";
import { kaskadenBlock, erreichbarkeitBlock } from "./view_teile.js";
import { berechnen as stufeBerechnen, skalaElement, pegelWert, STUFEN } from "./lagestufe.js";
import { prognose, prognoseText } from "./prognose.js";
import { einheitVon } from "./analyse.js";
import { anhaengen, kontaktEl } from "./util.js";
import * as A from "./aufgabe.js";

let box, letzteAuswertung = null, kiLaeuft = false, renderNr = 0;

export async function render(container, opts = {}) {
  box = container;
  const nr = ++renderNr;
  const lage = await aktiveLage();
  if (!lage) return renderNeu();
  if (opts.auswertungId) { const a = (await alle("auswertung", lage.id)).find(x => x.id === opts.auswertungId); if (a) letzteAuswertung = a; }

  const meldungen = (await alle("meldung", lage.id)).sort((a, b) => b.zeit.localeCompare(a.zeit));
  const aufg = await alle("aufgabe", lage.id);
  const offen = aufg.filter(a => !["Abgeschlossen", "Verworfen"].includes(a.status));
  const ueber = offen.filter(a => a.frist && new Date(a.frist) < new Date());

  if (!letzteAuswertung || letzteAuswertung.lageId !== lage.id) letzteAuswertung = (await alle("auswertung", lage.id)).sort((a, b) => b.zeit.localeCompare(a.zeit))[0] || null;

  if (nr !== renderNr) return;
  box.innerHTML = "";
  box.append(...[
    !DB.geladen ? h("div", { class: "alarm" }, "Die interne Datenbasis ist an diesem Arbeitsplatz nicht geladen. Auswertungen finden dann keine Einrichtungen. ", h("button", { class: "klein", onclick: () => window.stabsportal.zeige("daten") }, "Datenbasis laden")) : null,
    h("div", { class: "raster r21" },
      h("div", {},
        meldungKarte(lage),
        h("div", { id: "auswertung" }),
        lagebildKarte(lage),
        klapp("Prognose: Wie entwickelt sich die Lage?", false, prognoseKarte(lage)),
      ),
      h("div", {},
        barometerKarte(lage),
        h("div", { class: "karte" },
          h("h3", { style: "margin-top:0" }, "Überblick"),
          h("div", { class: "kacheln" },
            kachel(offen.length, "offene Aufgaben", offen.length ? "gelb" : ""),
            kachel(ueber.length, "überfällig", ueber.length ? "rot" : ""),
            kachel(offen.filter(a => a.prio === "sofort").length, "offen, Priorität sofort", ""),
            kachel(meldungen.length, "Meldungen", "")),
          h("div", { class: "zeile", style: "margin-top:10px" },
            h("button", { onclick: () => window.stabsportal.zeige("aufgaben") }, "Zur Aufgabenliste"),
            h("button", { onclick: () => window.print() }, "Lagebild drucken"))),
        klapp(`Meldungen und Auswertungen (${meldungen.length})`, true,
          meldungen.length ? h("div", {}, ...meldungen.map(m => meldungZeile(m))) : h("div", { class: "muted" }, "Noch keine Meldung erfasst.")),
        h("div", { class: "alarm" }, h("b", {}, "Akute Gefahr für Menschen: Notruf 112 (Feuerwehr, Rettungsdienst) oder 110 (Polizei).")),
        klapp("Notrufe und wichtige Nummern", false, notrufKarte())),
    )].filter(Boolean));
  if (letzteAuswertung) zeigeAuswertung(letzteAuswertung);
}

export function aktualisieren(typ) {
  if (["lage", "meldung", "aufgabe", "*"].includes(typ) && box && !kiLaeuft && !box.querySelector("textarea:focus, input:focus")) { box.innerHTML = ""; render(box); }
}

function kachel(wert, name, cls) { return h("div", { class: "kachel " + cls }, h("div", { class: "wert" }, wert), h("div", { class: "name" }, name)); }

function renderNeu() {
  const t = h("input", { placeholder: "z. B. Hangrutsch B 62 zwischen Betzdorf und Kirchen" });
  const b = h("textarea", { placeholder: "Erste Beschreibung der Lage (optional)" });
  box.append(h("div", { class: "karte", style: "max-width:720px" },
    h("h2", {}, "Neue Lage anlegen"),
    h("p", { class: "muted" }, "Eine Lage bündelt Meldungen, Auswertungen, Aufgaben, Logbuch und Lagedaten. Für Übungen oben die Betriebsart „Übung“ wählen."),
    h("label", {}, "Titel"), t, h("label", {}, "Beschreibung"), b,
    h("div", { class: "zeile", style: "margin-top:12px" }, h("button", { class: "primaer gross", onclick: async () => {
      if (!t.value.trim()) return toast("Bitte einen Titel eingeben", "warn");
      await neueLage(t.value.trim(), b.value.trim());
      if (b.value.trim()) await speichern({ typ: "meldung", lageId: aktiveLageId(), zeit: new Date().toISOString(), quelle: "Ersteintrag", verlaesslichkeit: "unbestätigt", inhalt: b.value.trim() });
      box.innerHTML = ""; render(box);
    } }, "Lage anlegen"))));
}

function lagebildKarte(lage) {
  const f = (k, ph) => h("textarea", { "data-k": k, placeholder: ph, style: "min-height:60px" }, lage[k] || "");
  const felder = h("div", { class: "raster r2" },
    h("div", {}, h("label", {}, "Schadengebiet nach Ortsgemeinden"), f("schadengebiet", "z. B. Betzdorf, Kirchen (Sieg): B 62 km …")),
    h("div", {}, h("label", {}, "Betroffene Menschen und Einrichtungen"), f("betroffene", "Zahlen nur bestätigt, sonst kennzeichnen")),
    h("div", {}, h("label", {}, "Eingesetzte und verfügbare Kräfte und Mittel"), f("kraefte", "laut Einsatzleitung")),
    h("div", {}, h("label", {}, "Laufende Maßnahmen mit Frist"), f("massnahmen", "")));
  const beschr = h("textarea", { "data-k": "beschreibung", placeholder: "Lagebeschreibung: was, wo, seit wann, wer meldet" }, lage.beschreibung || "");
  return h("div", { class: "karte" },
    h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, lage.titel),
      h("span", { class: "muted" }, `Beginn ${datumZeit(lage.beginn)} · zuletzt geändert ${datumZeit(lage.geaendert)}${lage.geaendertVon ? " von " + lage.geaendertVon : ""}`)),
    h("label", {}, "Lagebeschreibung (Lage in wenigen Sätzen, getrennt nach bestätigt, unbestätigt, angenommen)"), beschr,
    h("details", { open: !!(lage.schadengebiet || lage.betroffene) }, h("summary", { style: "margin-top:10px" }, "Lagedarstellung in vier Teilen (Rolle Abschnitt 14)"), felder),
    h("div", { class: "zeile", style: "margin-top:10px" },
      h("button", { class: "primaer", onclick: async e => {
        const karte = e.target.closest(".karte");
        const neu = { ...lage }; karte.querySelectorAll("[data-k]").forEach(x => neu[x.dataset.k] = x.value.trim());
        const geaendert = ["beschreibung", "schadengebiet", "betroffene", "kraefte", "massnahmen"].filter(k => (neu[k] || "") !== (lage[k] || ""));
        if (!geaendert.length) return toast("Keine Änderung");
        await speichern(neu);
        await log(`Lagebild aktualisiert (${geaendert.join(", ")}): ${geaendert.map(k => neu[k]).join(" | ").slice(0, 600)}`, { art: "Lagebild" });
        toast("Lagebild gespeichert", "ok");
      } }, "Lagebild speichern"),
      h("button", { onclick: async () => { const neu = { ...lage, status: lage.status === "beendet" ? "laufend" : "beendet", ende: lage.status === "beendet" ? null : new Date().toISOString() }; await speichern(neu); await log(neu.status === "beendet" ? "Lage beendet" : "Lage wieder geöffnet", { art: "Lage" }); } }, lage.status === "beendet" ? "Lage wieder öffnen" : "Lage beenden"),
      h("button", { class: "lage-loeschen", title: "Übungen und Testlagen löschen (Einstellungen › Lagen verwalten)", onclick: () => window.stabsportal.zeige("einstellungen") }, "Lage löschen …")));
}

function meldungKarte(lage) {
  const txt = h("textarea", { style: "min-height:110px", placeholder: "Neue Meldung oder Lagebeschreibung, z. B.: Aufgrund von Starkregen ist ein Hang abgerutscht. Die B 62 zwischen Betzdorf und Kirchen ist versperrt." });
  const quelle = h("input", { placeholder: "z. B. Leitstelle, TEL, Polizei, Bürger" });
  const verl = h("select", {}, ...["unbestätigt", "bestätigt", "Annahme"].map(v => h("option", {}, v)));
  const zt = h("input", { type: "datetime-local", value: isoLokal() });
  const gem = h("select", { multiple: true, size: 4, title: "Optional: betroffene Gemeinden zusätzlich zum Text" }, ...DB.gemeinden.slice().sort((a, b) => a.name.localeCompare(b.name)).map(g => h("option", { value: g.ags }, `${g.name} (${g.verbandsgemeinde})`)));
  const rad = h("input", { type: "number", value: 2, min: 0.2, step: 0.5, style: "width:90px" });
  const neuMeldung = async () => {
    if (!txt.value.trim()) { toast("Bitte die Meldung eingeben", "warn"); return null; }
    const m = await speichern({ typ: "meldung", lageId: lage.id, zeit: new Date(zt.value).toISOString(), quelle: quelle.value.trim(), verlaesslichkeit: verl.value, inhalt: txt.value.trim(), ags: [...gem.selectedOptions].map(o => o.value) }, { still: true });
    await log(`Meldung (${verl.value}${quelle.value ? ", Quelle " + quelle.value : ""}): ${txt.value.trim()}`, { art: "Meldung eingang", quelle: quelle.value.trim(), zeit: m.zeit });
    return m;
  };
  const kiBtn = h("button", { class: "gross", disabled: !kiVerfuegbar(), title: kiVerfuegbar() ? "" : "KI in den Einstellungen einrichten" }, "Vertieft auswerten mit KI");
  kiBtn.onclick = async () => { const m = await neuMeldung(); if (m) kiAuswertung(m, lage); };
  return h("div", { class: "karte" },
    h("h3", { style: "margin-top:0" }, "Neue Meldung erfassen und auswerten"),
    h("div", { class: "muted", style: "margin-bottom:6px" }, "Meldung eintippen oder einsprechen und „Auswerten“ wählen. Das Programm erkennt Orte und Straßen, nennt betroffene Einrichtungen und schlägt Aufgaben je Einheit vor."),
    txt, sprachKnopf(txt),
    h("div", { class: "raster r3" },
      h("div", {}, h("label", {}, "Quelle"), quelle),
      h("div", {}, h("label", {}, "Verlässlichkeit"), verl),
      h("div", {}, h("label", {}, "Zeitpunkt der Meldung"), zt)),
    h("details", {}, h("summary", { style: "margin-top:8px" }, "Weitere Angaben: Gemeinden, Umkreis"),
      h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "Gemeinden (Mehrfachauswahl mit Strg)"), gem), h("div", {}, h("label", {}, "Umkreis um Kartenpunkt in km"), rad, h("p", { class: "muted" }, "Orte und Straßen (z. B. B 62) werden aus dem Text erkannt.")))),
    h("div", { class: "zeile", style: "margin-top:12px" },
      h("button", { class: "primaer gross", onclick: async () => {
        const m = await neuMeldung(); if (!m) return;
        const r = auswerten({ text: m.inhalt, agsManuell: m.ags, radiusKm: +rad.value || 2, zeitpunkt: m.zeit, betriebsart: einstellung("betriebsart") });
        const a = await speichern({ typ: "auswertung", lageId: lage.id, meldungId: m.id, zeit: new Date().toISOString(), art: "Regelwerk", ergebnis: r });
        await log(`Auswertung nach Regelwerk erstellt: ${r.lagesatz} ${r.aufgaben.length} Aufgabenvorschläge.`, { art: "Auswertung", bezug: a.id });
        letzteAuswertung = a; txt.value = "";
        box.innerHTML = ""; await render(box);
        document.getElementById("auswertung")?.scrollIntoView({ behavior: "smooth" });
      } }, "Auswerten"), kiBtn,
      h("button", { onclick: async () => { const m = await neuMeldung(); if (m) { txt.value = ""; toast("Meldung gespeichert", "ok"); box.innerHTML = ""; render(box); } } }, "Nur speichern")));
}

function meldungZeile(m) {
  return h("div", { style: "border-top:1px solid var(--line);padding:6px 0;font-size:17px" },
    h("div", { class: "muted" }, `${datumZeit(m.zeit)} · ${m.verlaesslichkeit}${m.quelle ? " · " + m.quelle : ""}`),
    h("div", {}, m.inhalt.slice(0, 220) + (m.inhalt.length > 220 ? " …" : "")),
    h("button", { class: "klein", onclick: async () => {
      const as = (await alle("auswertung", m.lageId)).filter(a => a.meldungId === m.id).sort((a, b) => b.zeit.localeCompare(a.zeit));
      if (as.length) { letzteAuswertung = as[0]; zeigeAuswertung(as[0]); document.getElementById("auswertung").scrollIntoView({ behavior: "smooth" }); }
      else { const r = auswerten({ text: m.inhalt, agsManuell: m.ags, zeitpunkt: m.zeit }); const a = await speichern({ typ: "auswertung", lageId: m.lageId, meldungId: m.id, zeit: new Date().toISOString(), art: "Regelwerk", ergebnis: r }, { still: true }); letzteAuswertung = a; zeigeAuswertung(a); }
    } }, "Auswertung anzeigen"));
}

function notrufKarte() {
  const n = (DB.kat.NOT || []).filter(r => r.nummer || r.telefon).slice(0, 12);
  return h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Notrufe"),
    h("div", { class: "alarm", style: "margin:0 0 8px" }, "Bei akuter Gefahr für Menschen: Notruf 112 (Feuerwehr, Rettungsdienst) oder 110 (Polizei)."),
    n.length ? h("table", { class: "tbl" }, ...n.map(r => h("tr", {}, h("td", {}, eintragLink(r)), h("td", { style: "white-space:nowrap;font-weight:600" }, r.nummer || r.telefon)))) : h("div", { class: "muted" }, "Notrufdatei der Datenbasis nicht geladen."));
}

// ---------- Anzeige der Auswertung ----------
async function zeigeAuswertung(a) {
  const ziel = document.getElementById("auswertung"); if (!ziel) return;
  ziel.innerHTML = "";
  if (a.art === "KI") {
    ziel.append(h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, `KI-Auswertung vom ${datumZeit(a.zeit)}`), h("div", { class: "msg antwort", html: md(a.text || "") }), vorschlagListe(a.vorschlaege || [], a)));
    return;
  }
  const r = a.ergebnis;
  const uebung = einstellung("betriebsart") === "Übung";
  const vorhandene = new Set((await alle("aufgabe", aktiveLageId())).map(x => x.titel));
  const checks = r.aufgaben.map(x => h("input", { type: "checkbox", checked: !vorhandene.has(x.titel), style: "width:auto" }));

  const texteBox = h("pre", { class: "text" });
  const textNamen = { presse: "Pressemitteilung", social: "Soziale Medien", cb: "Cell Broadcast", durchsage: "Lautsprecherdurchsage", buergertelefon: "Bürgertelefon", unternehmen: "Anfrage Unternehmen (Gerät)", versorger: "Anfrage Netzbetreiber", lfbk: "Sofortmeldung LfBK" };
  let aktText = "presse";
  const textKnoepfe = h("div", { class: "zeile textwahl" }, ...Object.entries(textNamen).map(([k, n]) => h("button", { class: "klein" + (k === aktText ? " aktiv" : ""), onclick: e => { aktText = k; texteBox.textContent = (uebung ? "ÜBUNG\n" : "") + r.texte[k]; textKnoepfe.querySelectorAll("button").forEach(b => b.classList.remove("aktiv")); e.target.classList.add("aktiv"); } }, n)));
  texteBox.textContent = (uebung ? "ÜBUNG\n" : "") + r.texte.presse;
  texteBox.contentEditable = "true";

  const einr = r.betroffen.einrichtungen || [];
  const gruppiert = {};
  for (const e of einr) (gruppiert[e._kat] ||= []).push(e);
  const reihenfolge = ["KRH", "PFL", "KIT", "SCH", "GES", "ANL", "UNT", "RIS", "VER", "FW", "TNK"];

  ziel.append(h("div", { class: "karte" },
    uebung ? h("div", { class: "uebung" }, "ÜBUNG") : null,
    h("div", { class: "zeile" }, h("h2", { class: "wachsen", style: "margin:0" }, "Auswertung"), h("span", { class: "muted" }, `${datumZeit(a.zeit)} · ${a.art}`)),
    h("p", { class: "muted" }, r.hinweis),
    h("h3", {}, "Erstbewertung"),
    h("div", { class: "erst" }, r.erstbewertung.join("\n")),
    h("div", { class: "zeile muted", style: "margin-top:6px" }, `Erkannt: ${r.erkannt.szenarien.join(", ") || "kein Szenario"} · Orte: ${r.erkannt.orte.map(o => o.name).join(", ") || "keine"} · Straßen: ${r.erkannt.strassen.join(", ") || "keine"}${r.erkannt.abschnitte.length ? " (Abschnitt in Kartendaten gefunden)" : r.erkannt.strassen.length ? " (Abschnitt nicht gefunden)" : ""}`),
    r.erkannt.abschnitte.length || r.erkannt.orte.length ? h("button", { class: "klein", style: "margin-top:6px", onclick: () => window.stabsportal.zeige("karte", { auswertung: r }) }, "Auf der Karte zeigen") : null,
    r.umstaende.length ? h("div", { class: "warnung" }, h("b", {}, "Zeitpunkt und Umstände: "), r.umstaende.join(" ")) : null,

    klapp("Auswirkungen und örtliche Gegebenheiten", true,
    h("dl", { class: "folgen" }, ...r.folgen.flatMap(f => [h("dt", {}, f.bereich), h("dd", {}, f.text)])),
    erreichbarkeitBlock(r.erreichbarkeit),
    kaskadenBlock(r.kaskaden)),

    r.betroffen.gemeinden.length ? klapp(`Betroffene Gemeinden (${r.betroffen.gemeinden.length})`, false,
      h("table", { class: "tbl" }, h("tr", {}, ...["Gemeinde", "VG", "Einwohner", "über 80 (geschätzt)", "Ortsbürgermeister", "Strom-Netzbetreiber (MaStR-Ableitung)"].map(x => h("th", {}, x))),
        ...r.betroffen.gemeinden.map(g => h("tr", {}, h("td", {}, g.ags ? blattLink("g/" + g.ags, g.name, "Ortsblatt öffnen (DIN A4, auch als PDF)") : g.name), h("td", {}, g.vg), h("td", {}, g.einwohner?.toLocaleString("de-DE")), h("td", {}, g.ue80 || "–"), h("td", {}, g.ob || "Lücke"), h("td", {}, (g.netz || "Lücke").replace(/ \(SNB\d+\)/, "")))))) : h("div", { class: "warnung" }, "Kein Ort erkannt. Gemeinden unter „Weitere Angaben“ wählen oder im Text nennen."),

    klapp(`Aufgabenvorschläge (${r.aufgaben.length}) nach Schutzziel und Zeitfenster`, true,
    h("div", { class: "hinweis" }, A.meineEinheit() ? `Vorschläge für Ihre Einheit (${A.einheitName(A.meineEinheit())}) werden Ihre Aufgaben. Vorschläge für andere Einheiten gehen als Anfrage an diese Einheit; sie nimmt an oder lehnt ab. So legt niemand Aufgaben für andere an.` : "Bitte zuerst oben rechts Name und Einheit festlegen. Dann werden Vorschläge für Ihre Einheit zu Aufgaben, die übrigen gehen als Anfrage an die zuständige Einheit."),
    h("table", { class: "tbl" }, h("tr", {}, h("th", {}, ""), h("th", {}, "Schutzziel"), h("th", {}, "Priorität"), h("th", {}, "Aufgabe"), h("th", {}, "Stabseinheit")),
      ...r.aufgaben.map((x, i) => h("tr", {}, h("td", {}, checks[i]), h("td", {}, h("span", { class: "badge b-sz" + x.schutzziel, title: SCHUTZZIELE[x.schutzziel] }, x.schutzziel)), h("td", {}, h("span", { class: "badge b-" + x.prio }, PRIO[x.prio].label)),
        h("td", {}, h("b", {}, x.titel), x.beschreibung || x.rechtsgrundlage ? h("details", { class: "mini" }, h("summary", {}, "Begründung und Einzelheiten"), x.beschreibung ? h("div", { class: "muted" }, x.beschreibung) : null, x.rechtsgrundlage ? h("div", { class: "muted" }, "Recht: " + x.rechtsgrundlage) : null) : null), h("td", {}, h("span", { class: "badge", style: `background:${einheitVon(x.einheit || x.funktion)?.farbe || "#737373"};color:#fff` }, einheitVon(x.einheit || x.funktion)?.name || "offen"), h("div", { class: "muted" }, x.funktion))))),
    h("div", { class: "zeile", style: "margin-top:8px" },
      h("button", { class: "primaer", onclick: async () => {
        const sel = r.aufgaben.filter((x, i) => checks[i].checked);
        if (!sel.length) return toast("Keine Aufgabe ausgewählt", "warn");
        try { const erg = await A.vorschlaegeUebernehmen(sel, { quelle: "Lageauswertung (Regelwerk)", ort: ortDerAuswertung(r) }); toast(A.uebernahmeText(erg) + ".", "ok", 7000); checks.forEach(c => { if (c.checked) c.checked = false; }); }
        catch (e) { toast(e.message, "warn"); if (!A.meineEinheit()) window.stabsportal?.profil(); }
      } }, "Ausgewählte übernehmen"),
      h("button", { title: "Nur die Vorschläge für die eigene Einheit ankreuzen", onclick: () => checks.forEach((c, i) => c.checked = einheitVon(r.aufgaben[i].einheit || r.aufgaben[i].funktion)?.id === A.meineEinheit()) }, "Nur meine Einheit"),
      h("button", { onclick: () => checks.forEach(c => c.checked = true) }, "Alle wählen"),
      h("button", { onclick: () => checks.forEach(c => c.checked = false) }, "Keine"))),

    klapp("Texte für Presse, Warnung, Bürgertelefon (Entwürfe)", false,
    textKnoepfe, texteBox,
    h("div", { class: "zeile", style: "margin-top:6px" },
      h("button", { onclick: () => { navigator.clipboard.writeText(texteBox.innerText); toast("In die Zwischenablage kopiert", "ok"); } }, "Kopieren"),
      h("button", { onclick: async () => { await speichern({ typ: "text", lageId: aktiveLageId(), art: textNamen[aktText], zeit: new Date().toISOString(), text: texteBox.innerText, status: "Entwurf" }); await log(`Textentwurf gespeichert: ${textNamen[aktText]}`, { art: "Text" }); toast("Entwurf gespeichert (Logbuch)", "ok"); } }, "Als Entwurf ins Logbuch"))),

    klapp(`Betroffene Einrichtungen aus der Datenbasis (${einr.length})`, false,
    h("div", { class: "muted" }, `In den erkannten Gemeinden, am Straßenabschnitt (bis 600 m) oder im Umkreis. ${einr.length} Einträge.`),
    ...reihenfolge.filter(k => gruppiert[k]).map(k => h("details", { open: ["KRH", "PFL", "KIT", "SCH"].includes(k) && gruppiert[k].length < 15 },
      h("summary", {}, `${KATEGORIEN[k].label} (${gruppiert[k].length})`),
      h("ul", { style: "font-size:16px" }, ...gruppiert[k].map(e => h("li", {}, eintragText(e) + (e._dist != null ? ` · ${e._dist.toFixed(2)} km` : ""))))))),

    klapp("Ressourcen aus der Betriebsdatenbank (nach Entfernung, ungeprüft)", false,
    ressourcenTabelle(r.ressourcen)),

    klapp("Anlaufstellen, Schwellen, Selbstprüfung", false, h("div", { class: "raster r2" },
      h("div", {}, h("h3", {}, "Anlaufstellen"), r.anlaufstellen.length ? h("ul", {}, ...r.anlaufstellen.map(x => h("li", {}, eintragLink(x), `, ${x.strasse || ""} ${x.ort || ""}${x.besetzung ? " (" + x.besetzung + ")" : ""}`))) : h("div", { class: "muted" }, "Keine erfasst (Lücke).")),
      h("div", {}, h("h3", {}, "Zu beobachtende Schwellen"), h("ul", {}, ...r.schwellen.map(s => h("li", {}, s))))),
    h("h3", {}, "Selbstprüfung"), h("ul", {}, ...r.selbstpruefung.map(s => h("li", {}, s)))),
    kiVerfuegbar() ? h("button", { class: "primaer", onclick: async () => { const m = (await alle("meldung", aktiveLageId())).find(x => x.id === a.meldungId); if (m) kiAuswertung(m, await aktiveLage()); } }, "Mit KI vertiefen") : h("div", { class: "hinweis" }, "Für eine vertiefte, frei formulierte Analyse die KI in den Einstellungen einrichten."),
  ));
}

// Ort einer Auswertung für die daraus übernommenen Aufgaben: Mitte des erkannten Straßenabschnitts, sonst Ortsmitte
// der ersten erkannten Gemeinde. Ungefähre Lage, im Aufgabenfenster als „aus dem Text erkannt“ gekennzeichnet.
function ortDerAuswertung(r) {
  const gem = (r?.betroffen?.gemeinden || []).map(g => DB.gemeinden.find(x => x.ags === g.ags)).filter(g => g && !isNaN(g.lat));
  const ab = r?.erkannt?.abschnitte?.[0], pts = (ab?.segmente || []).flat().filter(p => Array.isArray(p) && p.length >= 2);
  if (pts.length) {
    const m = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
    let best = pts[0], d = Infinity; for (const p of pts) { const x = (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2; if (x < d) { d = x; best = p; } }
    return { name: `${ab.bez}${gem.length ? " bei " + gem.slice(0, 2).map(g => g.name).join(" und ") : ""} (Abschnitt aus der Meldung)`, lat: best[0], lon: best[1], ags: gem[0]?.ags, ausText: true };
  }
  const g = gem[0];
  return g ? { name: `${g.name}, Ortsmitte`, lat: g.lat, lon: g.lon, ags: g.ags, ausText: true } : null;
}

function ressourcenTabelle(res) {
  const namen = { bagger: "Bagger, Radlader, Erdbau", busse: "Busse, Personenbeförderung", transport: "Transport, Lkw", pumpen: "Pumpen, Sanitär", notstrom: "Elektro, Notstrom", forst: "Forst", landwirtschaft: "Landwirtschaft" };
  return h("div", {}, ...Object.entries(namen).filter(([k]) => res[k]?.length).map(([k, n]) => h("details", { open: k === "bagger" },
    h("summary", {}, `${n} (${res[k].length})`),
    h("table", { class: "tbl" }, h("tr", {}, ...["Unternehmen", "Ort", "Telefon, E-Mail", "Art", "km"].map(x => h("th", {}, x))),
      ...res[k].map(r => h("tr", {}, h("td", {}, eintragLink(r)), h("td", {}, r.ortsgemeinde || r.ort), h("td", {}, kontaktEl(r, { leer: "–" })), h("td", {}, r.ressourcenart || r.branche), h("td", {}, r._dist < 90 ? r._dist.toFixed(1) : "–")))))));
}

function vorschlagListe(vs, a) {
  if (!vs.length) return h("div");
  return h("div", {}, h("h3", {}, "Aufgabenvorschläge der KI"), ...vs.map(v => {
    const b = h("button", { class: "klein primaer", onclick: async () => {
      try { const erg = await A.vorschlaegeUebernehmen([v], { quelle: "KI-Vorschlag", ort: a?.ergebnis ? ortDerAuswertung(a.ergebnis) : null }); b.disabled = true; b.textContent = erg.aufgaben.length ? `Aufgabe #${erg.aufgaben[0].nr}` : `Anfrage an ${einheitVon(erg.anfragen[0].an)?.kurz || erg.anfragen[0].an}`; }
      catch (e) { toast(e.message, "warn"); }
    } }, einheitVon(v.einheit || v.funktion)?.id === A.meineEinheit() ? "Als Aufgabe übernehmen" : "Als Anfrage senden");
    return h("div", { class: "vorschlag" }, h("span", { class: "badge b-sz" + v.schutzziel }, v.schutzziel), h("span", { class: "badge b-" + v.prio }, PRIO[v.prio]?.label || v.prio), h("span", { class: "wachsen", style: "flex:1" }, h("b", {}, v.titel), " · ", v.funktion, v.beschreibung ? h("div", { class: "muted" }, v.beschreibung) : null), b);
  }));
}

async function kiAuswertung(m, lage) {
  const ziel = document.getElementById("auswertung");
  ziel.innerHTML = "";
  const ausgabe = h("div", { class: "msg antwort" }, "Die KI wertet aus … (das kann 1 bis 3 Minuten dauern)");
  const werkz = h("div", { class: "werkzeug muted" });
  ziel.append(h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "KI-Auswertung"), werkz, ausgabe));
  ziel.scrollIntoView({ behavior: "smooth" });
  const verlauf = [];
  const frage = `Neue Meldung (${m.verlaesslichkeit}${m.quelle ? ", Quelle: " + m.quelle : ""}, Zeitpunkt ${datumZeit(m.zeit)}):
"${m.inhalt}"

Aktuelle Lage "${lage.titel}": ${lage.beschreibung || "(keine weitere Beschreibung)"}

Bitte:
1. Zuerst die Erstbewertung (höchstens 15 Zeilen).
2. Dann die vollständige Auswertung: Lesen des Lagestands, regelbasierte Auswertung und gezielte Abfragen der Datenbasis nutzen (Ortsprofile, Straßenabschnitt, Einrichtungen, Unternehmen mit Gerät). Bei Wetter-, Wasser- oder Gefahrenbezug die externe Lage abrufen.
3. Auswirkungen auf Menschen, Infrastruktur, medizinische Versorgung, Lebensmittelversorgung, Schüler, ältere und vulnerable Menschen, Energie, Kommunikation.
4. Priorisierte Aufgaben (Menschenleben zuerst) und lege sie mit aufgaben_vorschlagen an.
5. Wie die Aufgaben erledigt werden können (konkrete Stellen, Unternehmen mit Gerät, Anschreiben).
6. Entwürfe: Pressemitteilung, Beitrag für soziale Medien, Anlaufstellen und Notrufnummern.
7. Entwicklung 6/24/72 Stunden, zu beobachtende Schwellen, Selbstprüfung.`;
  kiLaeuft = true;
  try {
    const r = await fragen(verlauf, frage, { onText: t => { ausgabe.innerHTML = md(t); }, onWerkzeug: (n) => { werkz.textContent = `Arbeitet: ${n} … (${zeit()})`; } });
    werkz.textContent = "";
    const a = await speichern({ typ: "auswertung", lageId: lage.id, meldungId: m.id, zeit: new Date().toISOString(), art: "KI", text: r.text, vorschlaege: r.vorschlaege, modell: einstellung("modell", "claude-fable-5-2") }, { still: true });
    await log(`KI-Auswertung erstellt (${r.vorschlaege.length} Aufgabenvorschläge).`, { art: "Auswertung", bezug: a.id });
    letzteAuswertung = a;
    ausgabe.after(vorschlagListe(r.vorschlaege, a));
  } catch (e) {
    ausgabe.innerHTML = ""; ausgabe.append(h("div", { class: "alarm" }, "KI nicht erreichbar: " + (e.message || e) + ". Die regelbasierte Auswertung funktioniert weiterhin."));
  } finally { kiLaeuft = false; }
}

// ---- Lagebarometer: Gesamtstufe mit Gründen, Festsetzung durch die Leitung, Einzelskalen aus amtlichen Daten
function barometerKarte(lage) {
  const k = h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Lagebarometer"), h("div", { class: "muted" }, "wird berechnet …"));
  (async () => {
    const s = await stufeBerechnen(lage);
    const daten = (await alle("lagedaten", lage.id)).filter(d => d.art === "Externe Lage").sort((a, b) => b.zeit.localeCompare(a.zeit))[0];
    const q = daten?.daten?.quellen || {};
    const einzel = [];
    const betz = q.pegel_rlp?.werte?.find(w => /betzdorf/i.test(w.name));
    if (betz?.w_cm != null) einzel.push(skalaElement(pegelWert(betz.w_cm), { titel: `Pegel Betzdorf ${betz.w_cm} cm (Meldehöhe 200 cm)`, marken: ["50", "200", "270", "HQ10", "HQ50"], text: `${betz.w_cm} cm` }));
    const dwd = (q.dwd?.werte || []).filter(w => w.typ === "Warnung" && /altenkirchen/i.test(w.gebiet || "")).reduce((m, w) => Math.max(m, w.stufe || 0), 0);
    if (q.dwd) einzel.push(skalaElement([5, 35, 60, 82, 98][dwd] ?? 5, { titel: "DWD-Warnung Kreis Altenkirchen", marken: ["keine", "1", "2", "3", "4"], text: dwd ? `Stufe ${dwd}` : "keine" }));
    const odl = q.strahlung?.werte?.[0];
    if (odl) einzel.push(skalaElement(Math.min(100, odl.wert <= .2 ? odl.wert / .2 * 20 : odl.wert <= .3 ? 20 + (odl.wert - .2) * 300 : odl.wert <= 1 ? 50 + (odl.wert - .3) / .7 * 30 : 80 + Math.min(20, odl.wert)), { titel: `Strahlung (höchster Wert, ${odl.name})`, marken: ["0", "0,2", "0,3", "1", "µSv/h"], text: `${String(odl.wert).replace(".", ",")} µSv/h` }));
    const eq = (q.erdbeben?.werte || []).filter(e => e.entfernung_km <= 150);
    if (q.erdbeben) { const m = eq.reduce((a, b) => Math.max(a, b.mag || 0), 0); einzel.push(skalaElement(Math.min(100, m * 18), { titel: "Erdbeben 30 Tage, 150 km (stärkstes)", marken: ["0", "1", "2", "3", "4", "5"], text: m ? `M ${String(m).replace(".", ",")}` : "keines" })); }
    k.innerHTML = "";
    if (einstellung("betriebsart") === "Übung") k.append(h("div", { class: "uebung", style: "position:static;margin-bottom:6px" }, "ÜBUNG"));
    k.append(h("h3", { style: "margin-top:0" }, "Lagebarometer"),
      skalaElement(s.wert, { titel: `Lagestufe: ${s.stufe.name}${s.manuell ? " (festgesetzt durch die Leitung)" : " (berechnet)"}` }),
      h("details", { style: "margin-top:8px" }, h("summary", {}, "Wie kommt die Stufe zustande?"),
        h("ul", { class: "gruende" }, ...s.gruende.map(g => h("li", {}, g.punkte != null ? `+${g.punkte}: ` : "", g.text))),
        h("div", { class: "muted" }, "Die Stufe ist eine Orientierung für den Stab, keine amtliche Warnstufe.")),
      h("div", { class: "zeile", style: "margin-top:8px" },
        h("button", { class: "klein", onclick: () => festsetzen(lage, s) }, "Stufe festsetzen (Leitung)"),
        s.manuell ? h("button", { class: "klein", onclick: async () => { delete lage.lagestufeManuell; await speichern(lage); await log("Festsetzung der Lagestufe aufgehoben, Stufe wieder berechnet", { art: "Entscheidung" }); } }, "Festsetzung aufheben") : null),
      einzel.length ? h("div", {}, h("h4", {}, `Amtliche Messwerte (${datumZeit(daten.zeit)})`), h("div", { class: "skalen" }, ...einzel)) : h("div", { class: "muted", style: "margin-top:8px" }, "Einzelskalen erscheinen nach einem Abruf im Bereich Externe Lage."));
  })().catch(e => { k.append(h("div", { class: "alarm" }, "Lagebarometer: " + e.message)); });
  return k;
}

async function festsetzen(lage, s) {
  const dlg = h("dialog", { class: "dlg" });
  const w = h("input", { type: "range", min: 0, max: 100, value: s.wert });
  const vorschau = h("div", {}, skalaElement(s.wert, { titel: "Vorschau" }));
  w.oninput = () => { vorschau.innerHTML = ""; vorschau.append(skalaElement(+w.value, { titel: "Vorschau" })); };
  const bg = h("textarea", { placeholder: "Begründung (Pflicht), z. B. „Lagebesprechung 14:30: Leitung stuft wegen Pegelanstieg auf Ernst“" });
  dlg.append(h("h3", {}, "Lagestufe festsetzen"), h("p", { class: "muted" }, "Die Festsetzung gilt 12 Stunden und steht im Logbuch."), vorschau, w, h("label", {}, "Begründung"), bg,
    h("div", { class: "dlg-buttons" }, h("button", { onclick: () => dlg.close() }, "Abbrechen"), h("button", { class: "primaer", onclick: async () => {
      if (!bg.value.trim()) return toast("Bitte Begründung angeben", "warn");
      lage.lagestufeManuell = { wert: +w.value, von: einstellung("nutzer", "Leitung"), zeit: new Date().toISOString(), begruendung: bg.value.trim() };
      await speichern(lage); await log(`Lagestufe festgesetzt auf ${+w.value} (${STUFEN.find(x => +w.value < x.bis)?.name}): ${bg.value.trim()}`, { art: "Entscheidung", entscheidung: "Lagestufe festgesetzt" }); dlg.close();
    } }, "Festsetzen")));
  dlg.addEventListener("close", () => dlg.remove()); document.body.append(dlg); dlg.showModal();
}

// ---- Prognose: Entwicklungsmöglichkeiten und Reaktionen
function prognoseKarte(lage) {
  const k = h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Prognose: Was kann sich entwickeln, wie reagieren?"), h("div", { class: "muted" }, "wird berechnet …"));
  (async () => {
    const p = await prognose(lage);
    const ue = einstellung("betriebsart") === "Übung";
    k.innerHTML = "";
    anhaengen(k, h("div", { class: "zeile" }, h("h3", { class: "wachsen", style: "margin:0" }, "Prognose: Was kann sich entwickeln, wie reagieren?"),
      h("button", { class: "klein", onclick: () => { navigator.clipboard?.writeText(prognoseText(p)); toast("Prognose als Text kopiert", "ok"); } }, "Als Text kopieren"),
      kiVerfuegbar() ? h("button", { class: "klein", onclick: async ev => { ev.target.disabled = true; const out = h("div", { class: "hinweis", style: "white-space:pre-wrap" }, "KI arbeitet …"); k.append(out); try { const r = await fragen([], `Erstelle eine kurze Lageprognose (günstig, wahrscheinlich, ungünstig für 2 h, 6 h, 24 h) mit Anzeichen und Reaktionen je Stabseinheit. Lies zuerst den Lagestand und rufe die externe Lage ab. Regelbasierte Grundlage:\n${prognoseText(p)}`, { onText: t => { out.textContent = t; } }); out.innerHTML = md ? md(r.text) : esc(r.text); } catch (e) { out.textContent = "KI: " + e.message; } ev.target.disabled = false; } }, "Mit KI vertiefen") : null),
      ue ? h("div", { class: "uebung", style: "position:static;margin:6px 0" }, "ÜBUNG") : null,
      h("div", { class: "muted" }, "Regelbasiert aus erkannter Lageart, Lagekarte, amtlichen Messwerten und Aufgabenstand. Annahmen, keine Vorhersage."),
      p.fakten.length ? h("ul", {}, ...p.fakten.map(f => h("li", {}, f))) : null,
      ...p.warn.map(w => h("div", { class: "warnung" }, w)));
    for (const b of p.bausteine) {
      const sp = (cls, titel, text) => h("div", { class: cls + (p.tendenz === cls ? " neu-markierung" : "") }, h("b", {}, titel + (p.tendenz === cls ? " ◀ nach Anzeichen" : "")), h("div", { style: "font-size:16px;margin-top:4px" }, text));
      k.append(h("h4", {}, b.label),
        h("div", { class: "prognose-spalten" }, sp("guenstig", "Günstig", b.guenstig), sp("wahrscheinlich", "Wahrscheinlich", b.wahrscheinlich), sp("unguenstig", "Ungünstig", b.unguenstig)),
        h("div", { style: "font-size:16px;margin:8px 0" }, h("b", {}, "Zeitachse: "), `2 h: ${b.zeit["2h"]} · 6 h: ${b.zeit["6h"]} · 24 h: ${b.zeit["24h"]}`),
        h("div", { style: "font-size:16px" }, h("b", {}, "Beobachten: "), b.anzeichen.join(" · ")),
        h("table", { class: "tbl", style: "margin-top:6px" }, h("tr", {}, h("th", {}, "Reaktion"), h("th", {}, "Einheit"), h("th", {}, "Priorität"), h("th", {})),
          ...b.reaktionen.map(r => { const e = einheitVon(r.einheit); return h("tr", {}, h("td", {}, r.titel), h("td", {}, h("span", { class: "einheit-badge", style: `background:${e?.farbe}` }, e?.name || r.einheit)), h("td", {}, PRIO[r.prio]?.label || r.prio),
            h("td", {}, h("button", { class: "klein", onclick: async ev => { try { const erg = await A.vorschlaegeUebernehmen([{ titel: r.titel, beschreibung: `Aus Prognose (${b.label}), Stand ${datumZeit(p.erstellt)}`, schutzziel: r.schutzziel, prio: r.prio, einheit: e?.id || "" }], { quelle: "Prognose", lageId: lage.id }); ev.target.disabled = true; ev.target.textContent = erg.aufgaben.length ? `#${erg.aufgaben[0].nr} angelegt` : "Anfrage gesendet"; } catch (err) { toast(err.message, "warn"); } } }, e?.id === A.meineEinheit() ? "Als Aufgabe" : "Als Anfrage"))); })));
    }
  })().catch(e => k.append(h("div", { class: "alarm" }, "Prognose: " + e.message)));
  return k;
}
