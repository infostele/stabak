// Seite „Stabspersonal“: Mitgliederdatenbank des Verwaltungsstabes und Einsatzplanung (Schichtplan) der laufenden Lage.
// Die Angaben bleiben an diesem Arbeitsplatz oder auf dem Stabsserver. Im veröffentlichten Programm stehen keine Personen.
import { h, toast, anhaengen, debounce, rueckfrage, dialog, mz, norm, download, datumZeit, datum, zeit, isoLokal } from "./util.js";
import { speichernViele } from "./store.js";
import { EINHEITEN } from "./analyse.js";
import * as P from "./personal.js";
import { pdfErstellen } from "./pdf.js";
import { fenster, fensterOffen } from "./fenster.js";
import { aktiveLage } from "./lagebuch.js";
import { einheitBadge } from "./aufgabe_fenster.js";
import { kachel } from "./view_teile.js";
import { zahl as planungswert } from "./planungswerte.js";

let box = null, mitgl = [], lage = null, schichtListe = [], filter = { einheit: "", text: "", sortierung: "einheit" }, lauf = 0;
const einheitName = id => EINHEITEN.find(e => e.id === id)?.name || id || "ohne Einheit";
const kurz = id => EINHEITEN.find(e => e.id === id)?.kurz || id;
const std = n => String(Math.round(n * 10) / 10).replace(".", ",");
const tel = w => w ? h("a", { href: "tel:" + String(w).replace(/[^\d+]/g, ""), class: "kontakt" }, w) : null;
const mail = w => w ? h("a", { href: "mailto:" + w, class: "kontakt" }, w) : null;
const tag = t => new Date(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });

export async function render(container, opts = {}) {
  box = container; box.innerHTML = "";
  anhaengen(box,
    h("div", { class: "karte", id: "sp-mitglieder" }, h("h3", { style: "margin-top:0" }, "Mitglieder des Verwaltungsstabes"), h("div", { class: "sp-inhalt" })),
    h("div", { class: "karte", id: "sp-plan" }, h("h3", { style: "margin-top:0" }, "Einsatzplanung (Schichtplan)"), h("div", { class: "sp-inhalt" })),
    h("div", { class: "karte", id: "sp-personen" }, h("h3", { style: "margin-top:0" }, "Einsätze je Person"), h("div", { class: "sp-inhalt" })));
  await zeichnen();
  if (opts.teil === "plan") box.querySelector("#sp-plan")?.scrollIntoView({ block: "start" });
  if (opts.mitgliedId) { const m = mitgl.find(x => x.id === opts.mitgliedId); if (m) maske(m); }
}
const neuZeichnen = debounce(() => { if (box?.isConnected) zeichnen(); }, 200);
export function aktualisieren(typ) { if (["mitglied", "schicht", "*"].includes(typ)) neuZeichnen(); }

async function zeichnen() {
  const nr = ++lauf;
  const [m, l] = await Promise.all([P.mitglieder(), aktiveLage()]);
  const s = l ? await P.schichten(l.id) : [];
  if (nr !== lauf || !box?.isConnected) return;
  mitgl = m; lage = l; schichtListe = s;
  const setze = (id, ...kinder) => { const el = box.querySelector(`#${id} .sp-inhalt`); if (!el) return; const oben = el.querySelector(".tabellenbox, .plan-raster")?.scrollTop || 0, links = el.querySelector(".plan-raster")?.scrollLeft || 0; el.innerHTML = ""; anhaengen(el, ...kinder); const r = el.querySelector(".tabellenbox, .plan-raster"); if (r) { r.scrollTop = oben; r.scrollLeft = links; } };
  setze("sp-mitglieder", ...mitgliederTeil());
  setze("sp-plan", ...planTeil());
  setze("sp-personen", ...personenTeil());
}

// ---------------------------------------------------------------- Mitglieder
function gefiltert() {
  const f = norm(filter.text);
  const l = mitgl.filter(m => (!filter.einheit || P.passt(m, filter.einheit)) && (!f || norm([m.name, m.rolle, m.dienststelle, m.qualifikationen, m.wohnort, m.email, m.telefonDienst, m.mobilDienst, einheitName(m.einheit)].join(" ")).includes(f)));
  if (filter.sortierung === "name") l.sort((a, b) => String(a.name).localeCompare(String(b.name), "de"));
  if (filter.sortierung === "anfahrt") l.sort((a, b) => (+a.anfahrtMin || 9999) - (+b.anfahrtMin || 9999) || String(a.name).localeCompare(String(b.name), "de"));
  return l;
}
function mitgliederTeil() {
  const jetzt = new Date(), verfuegbar = mitgl.filter(m => m.aktiv !== false && !P.abwesend(m, jetzt, jetzt));
  const ohne = EINHEITEN.filter(e => !mitgl.some(m => m.aktiv !== false && P.passt(m, e.id)));
  const ohneLeitung = EINHEITEN.filter(e => mitgl.some(m => m.einheit === e.id) && !mitgl.some(m => m.aktiv !== false && m.leitung && P.passt(m, e.id)));
  const datei = h("input", { type: "file", accept: ".csv,text/csv", hidden: true, onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const erg = await P.csvImport(await f.text());
      await dialog("Liste eingelesen", h("div", {}, h("p", {}, `${mz(erg.neu, "Mitglied", "Mitglieder")} neu, ${erg.geaendert} aktualisiert.`), erg.fehler.length ? h("div", { class: "warnung" }, h("b", {}, "Nicht übernommen:"), h("ul", {}, ...erg.fehler.map(x => h("li", {}, x)))) : null), [{ text: "Schließen", value: "ok", class: "primaer" }]);
    } catch (err) { toast("Die Datei konnte nicht gelesen werden: " + err.message, "fehler", 8000); }
    e.target.value = "";
  } });
  const suche = h("input", { type: "search", placeholder: "Name, Aufgabe, Qualifikation, Ort suchen", value: filter.text, style: "max-width:340px", oninput: debounce(() => { filter.text = suche.value; tabelleNeu(); }, 150) });
  const sort = h("select", { title: "Reihenfolge der Liste", style: "width:auto", onchange: e => { filter.sortierung = e.target.value; tabelleNeu(); } },
    ...[["einheit", "nach Einheit"], ["name", "nach Name"], ["anfahrt", "nach Anfahrt zum Stabsraum"]].map(([v, t]) => h("option", { value: v, selected: filter.sortierung === v }, t)));
  const chips = h("div", { class: "chip-zeile" }, h("button", { type: "button", class: filter.einheit ? "" : "an", onclick: () => { filter.einheit = ""; zeichnen(); } }, `alle (${mitgl.length})`),
    ...EINHEITEN.map(e => h("button", { type: "button", class: filter.einheit === e.id ? "an" : "", title: e.name, onclick: () => { filter.einheit = e.id; zeichnen(); } }, `${e.kurz || e.id} (${mitgl.filter(m => P.passt(m, e.id)).length})`)));
  const tb = h("div", { id: "sp-tabelle" }, tabelle());
  const tabelleNeu = () => { tb.innerHTML = ""; tb.append(tabelle()); };
  return [
    h("div", { class: "hinweis" }, h("b", {}, "Personenbezogene Daten. "), "Die Angaben bleiben an diesem Arbeitsplatz oder auf dem Stabsserver und gehören nicht in das veröffentlichte Programm. Private Rufnummern nur mit Einwilligung der Person eintragen. Sie erscheinen in keiner Liste. ",
      P.darfAlles() ? "Als Leitung oder Innerer Dienst können Sie alle Einträge ändern." : P.meine() ? `Sie ändern die Mitglieder Ihrer Einheit (${einheitName(P.meine())}). Alle anderen Einträge sehen Sie zur Information.` : "Bitte zuerst oben rechts die eigene Einheit wählen."),
    h("div", { class: "kacheln", style: "margin:10px 0" },
      kachel(String(mitgl.length), "Mitglieder hinterlegt"),
      kachel(String(verfuegbar.length), "jetzt verfügbar"),
      kachel(String(mitgl.length - verfuegbar.length), "abwesend oder nicht verfügbar", mitgl.length - verfuegbar.length ? "gelb" : ""),
      kachel(String(ohne.length), "Einheiten ohne Person", ohne.length ? "rot" : "")),
    ohne.length && mitgl.length ? h("div", { class: "alarm" }, h("b", {}, "Ohne hinterlegte Person: "), ohne.map(e => e.name).join(", "), ".") : null,
    ohneLeitung.length ? h("div", { class: "warnung" }, h("b", {}, "Niemand als Leitung der Einheit gekennzeichnet: "), ohneLeitung.map(e => e.name).join(", "), ".") : null,
    h("div", { class: "werkzeugzeile" },
      h("button", { type: "button", class: "primaer", id: "sp-neu", onclick: () => maske(null) }, "+ Mitglied"),
      h("button", { type: "button", title: "Liste aus einer CSV-Datei (Excel: Speichern unter, CSV mit Semikolon) einlesen. Gleiche Namen werden aktualisiert.", onclick: () => datei.click() }, "Liste einlesen (CSV)"), datei,
      h("button", { type: "button", title: "Leere Tabelle mit allen Spalten zum Ausfüllen in Excel", onclick: () => download("Stabspersonal_Vorlage.csv", P.csvVorlage(), "text/csv;charset=utf-8") }, "Vorlage"),
      h("button", { type: "button", disabled: !mitgl.length, title: "Mitgliederliste als CSV-Datei speichern, ohne private Rufnummern", onclick: () => download(`Stabspersonal_${new Date().toISOString().slice(0, 10)}.csv`, P.csvExport(gefiltert()), "text/csv;charset=utf-8") }, "Liste speichern (CSV)"),
      h("button", { type: "button", disabled: !mitgl.length, id: "sp-pdf-liste", title: "Mitgliederliste als PDF mit Wappen und Datum", onclick: () => pdfErstellen(P.mitgliederDok(gefiltert(), { titel: filter.einheit ? `Mitglieder des Verwaltungsstabes: ${einheitName(filter.einheit)}` : undefined })) }, "PDF Mitgliederliste"),
      h("span", { class: "wachsen" }), suche, sort),
    chips, tb,
  ];
}
function tabelle() {
  const l = gefiltert();
  if (!mitgl.length) return h("div", { class: "kachel-leer muted" }, "Noch keine Mitglieder hinterlegt. Mit „+ Mitglied“ einzeln anlegen oder mit „Vorlage“ eine Tabelle zum Ausfüllen holen und über „Liste einlesen“ übernehmen.");
  if (!l.length) return h("div", { class: "kachel-leer muted" }, "Keine Mitglieder zu dieser Auswahl.");
  const naechste = m => schichtListe.filter(s => s.mitgliedId === m.id && s.status !== "ausgefallen" && new Date(s.bis) > new Date()).sort((a, b) => a.von.localeCompare(b.von))[0];
  return h("div", { class: "tabellenbox" }, h("table", { class: "tbl", style: "--sp:9" },
    h("thead", {}, h("tr", {}, ...["Name", "Einheit", "Aufgabe im Stab", "Telefon, Mobil dienstlich", "E-Mail", "Qualifikationen", "Anfahrt", "Verfügbarkeit", ""].map(t => h("th", {}, t)))),
    h("tbody", {}, ...l.map(m => {
      const v = P.verfuegbarText(m), n = naechste(m);
      return h("tr", { class: m.einheit === P.meine() ? "eigen" : "", "data-id": m.id },
        h("td", {}, h("button", { type: "button", class: "link", style: "font-weight:700;text-align:left", onclick: () => maske(m) }, m.name), m.dienststelle ? h("div", { class: "muted" }, m.dienststelle) : null),
        h("td", {}, einheitBadge(m.einheit, true), (m.weitereEinheiten || []).length ? h("div", { class: "muted", title: "Kann auch eingesetzt werden in" }, "auch " + m.weitereEinheiten.map(kurz).join(", ")) : null),
        h("td", {}, m.rolle || "", m.leitung ? h("div", { class: "muted" }, "kann die Einheit leiten") : null),
        h("td", {}, tel(m.telefonDienst), m.telefonDienst && m.mobilDienst ? h("br") : null, tel(m.mobilDienst), !m.telefonDienst && !m.mobilDienst ? h("span", { class: "luecke" }, "fehlt") : null),
        h("td", {}, mail(m.email) || h("span", { class: "luecke" }, "fehlt")),
        h("td", {}, m.qualifikationen || ""),
        h("td", {}, m.anfahrtMin ? `${m.anfahrtMin} min` : "", m.wohnort ? h("div", { class: "muted" }, m.wohnort) : null),
        h("td", {}, h("span", { class: "badge " + (v === "verfügbar" ? "st-ok" : v.startsWith("verfügbar") ? "st-warn" : "st-rot") }, v), n ? h("div", { class: "muted" }, `nächste Schicht ${tag(n.von)} ${zeit(n.von)}, ${kurz(n.einheit)}`) : null, m.erreichbarkeit ? h("div", { class: "muted" }, m.erreichbarkeit) : null),
        h("td", { style: "white-space:nowrap" }, h("a", { class: "blattlink knopf klein", href: "#blatt/m/" + m.id, "data-blatt": "m/" + m.id, title: "Personenblatt DIN A4 mit Kreiswappen (ohne private Nummern), auch als HTML-Datei und PDF" }, "Blatt"), " ", h("button", { type: "button", class: "klein", title: "Personenblatt mit Stammdaten und Einsatzplanung als PDF", onclick: () => personPdf(m) }, "PDF")));
    }))));
}
async function personPdf(m) {
  let mitPrivat = false;
  if (m.telefonPrivat && P.darfEinheit(m.einheit)) mitPrivat = await rueckfrage("Soll die private Rufnummer auf dem Personenblatt stehen?", { ja: "Ja, mit privater Nummer", nein: "Nein, ohne" });
  pdfErstellen(P.personDok(m, schichtListe, { mitPrivat, lageTitel: lage?.titel || "" }));
}

// Maske zum Anlegen und Ändern. Wer nicht ändern darf, sieht die dienstlichen Angaben ohne private Nummer.
function maske(m) {
  const neu = !m, darf = neu ? !!P.meine() : P.darfEinheit(m.einheit);
  if (neu && !P.meine()) return toast("Bitte zuerst oben rechts die eigene Einheit wählen.", "warn");
  const wert = { aktiv: true, einheit: P.darfAlles() ? (filter.einheit || P.meine()) : P.meine(), weitereEinheiten: [], ...(m || {}) };
  const felder = {};
  const eingabe = f => {
    const v = wert[f.id];
    if (f.art === "einheit") return h("select", { disabled: !darf || !P.darfAlles() }, ...EINHEITEN.map(e => h("option", { value: e.id, selected: v === e.id }, e.name)));
    if (f.art === "einheiten") return h("div", { class: "chip-zeile sp-weitere" }, ...EINHEITEN.map(e => h("label", { class: "check", style: "margin:0 10px 0 0" }, h("input", { type: "checkbox", value: e.id, checked: (v || []).includes(e.id), disabled: !darf }), " " + (e.kurz || e.id))));
    if (f.art === "ja") return h("input", { type: "checkbox", checked: f.id === "aktiv" ? v !== false : !!v, disabled: !darf });
    if (f.lang) return h("textarea", { rows: 3, readOnly: !darf }, v || "");
    return h("input", { type: f.art === "tel" ? "tel" : f.art === "mail" ? "email" : f.art === "zahl" ? "number" : f.art === "datum" ? "date" : "text", value: v ?? "", min: f.art === "zahl" ? 0 : null, placeholder: f.hilfe || "", readOnly: !darf, autocomplete: "off" });
  };
  const raster = h("div", { class: "sp-maske" });
  for (const f of P.FELDER) {
    if (f.privat && !darf) continue;
    const el = felder[f.id] = eingabe(f);
    raster.append(f.art === "ja" ? h("label", { class: "check" + (f.breit ? " breit" : "") }, el, " " + f.name) : h("div", { class: f.breit ? "breit" : "" }, h("label", {}, f.name + (f.pflicht ? " *" : "")), el));
  }
  const lies = () => {
    const o = { ...(m || {}) };
    for (const f of P.FELDER) {
      const el = felder[f.id]; if (!el) continue;
      if (f.art === "einheiten") o[f.id] = [...el.querySelectorAll("input:checked")].map(x => x.value);
      else if (f.art === "ja") o[f.id] = el.checked;
      else if (f.art === "zahl") o[f.id] = el.value === "" ? "" : Math.max(0, +el.value);
      else o[f.id] = el.value.trim();
    }
    return o;
  };
  const id = "mitglied." + (m?.id || "neu");
  const eigene = m ? schichtListe.filter(s => s.mitgliedId === m.id) : [];
  const fuss = h("div", { class: "zeile" },
    m && darf ? h("button", { type: "button", class: "gefahr", onclick: async () => {
      if (!await rueckfrage(`${m.name} aus dem Stabspersonal entfernen?${eigene.length ? ` Die ${mz(eigene.length, "Einteilung", "Einteilungen")} im Schichtplan dieser Lage ${eigene.length === 1 ? "wird" : "werden"} mit entfernt.` : ""}`, { ja: "Ja, entfernen", nein: "Nein" })) return;
      for (const s of eigene) await P.schichtLoeschen(s);
      await P.mitgliedLoeschen(m); fensterOffen(id)?.schliessen(); toast(`${m.name} entfernt.`, "ok");
    } }, "Entfernen") : null,
    h("span", { class: "wachsen" }),
    h("button", { type: "button", onclick: () => fensterOffen(id)?.schliessen() }, darf ? "Abbrechen" : "Schließen"),
    darf ? h("button", { type: "button", class: "primaer", id: "sp-speichern", onclick: async () => {
      try { const g = await P.mitgliedSpeichern(lies()); fensterOffen(id)?.schliessen(); toast(`${g?.name || "Mitglied"} gespeichert.`, "ok"); }
      catch (e) { toast(e.message, "warn", 6000); }
    } }, "Speichern") : null);
  fenster({ id, titel: neu ? "Neues Mitglied des Stabes" : m.name, breite: 760, inhalt: h("div", {}, darf ? null : h("div", { class: "hinweis" }, `Diesen Eintrag ändert die Einheit ${einheitName(m.einheit)}, die Leitung oder der Innere Dienst.`), raster, h("p", { class: "muted" }, "* Pflichtangabe. Rufnummern werden einheitlich mit führender 0 gespeichert.")), fuss,
    pdf: m ? () => P.personDok(m, schichtListe, { lageTitel: lage?.titel || "" }) : null });
  felder.name?.focus?.();
}

// ---------------------------------------------------------------- Einsatzplanung
function planTeil() {
  if (!lage) return [h("div", { class: "hinweis" }, "Die Einsatzplanung gehört zu einer Lage. Bitte oben in der Kopfzeile eine Lage wählen oder anlegen. Die Mitgliederliste gilt für alle Lagen.")];
  if (!mitgl.length) return [h("div", { class: "hinweis" }, "Für die Einsatzplanung zuerst die Mitglieder des Stabes hinterlegen.")];
  const einst = P.planEinstellung(lage.id), fenster_ = P.zeitfenster(einst), akt = schichtListe.filter(s => s.status !== "ausgefallen");
  const befunde = P.pruefen(mitgl, schichtListe, fenster_), mitBefund = new Set(befunde.map(b => b.schichtId).filter(Boolean));
  const jetzt = Date.now(), setze = async o => { P.planEinstellungSetzen(lage.id, o); await zeichnen(); };
  const feld = (name, el, tipp = "") => h("div", { title: tipp }, h("label", {}, name), el);
  const einstellungen = h("div", { class: "sp-einst" },
    feld("Beginn der ersten Schicht", h("input", { type: "datetime-local", value: isoLokal(new Date(einst.beginn)), disabled: !P.darfAlles(), onchange: e => { if (e.target.value) setze({ beginn: new Date(e.target.value).toISOString() }); } })),
    feld("Schichtlänge in Stunden", h("input", { type: "number", min: 1, max: 24, step: 1, value: einst.stunden, disabled: !P.darfAlles(), onchange: e => setze({ stunden: Math.max(1, Math.min(24, +e.target.value || 8)) }) }), "Planungswert des Programms, hier für diese Lage änderbar"),
    feld("Anzahl der Schichten", h("input", { type: "number", min: 1, max: 60, step: 1, value: einst.anzahl, disabled: !P.darfAlles(), onchange: e => setze({ anzahl: Math.max(1, Math.min(60, +e.target.value || 6)) }) })),
    feld("Personen je Einheit und Schicht", h("input", { type: "number", min: 1, max: 6, step: 1, value: einst.jeEinheit, disabled: !P.darfAlles(), onchange: e => setze({ jeEinheit: Math.max(1, Math.min(6, +e.target.value || 1)) }) }), "So viele Personen sieht der Vorschlag je Einheit und Schicht vor"));

  // Raster: Zeilen = Einheiten, Spalten = Schichten
  const raster = h("div", { class: "plan-raster", style: `grid-template-columns: minmax(190px, 230px) repeat(${fenster_.length}, minmax(170px, 1fr))` });
  raster.append(h("div", { class: "plan-zelle kopf zeile" }, "Einheit"));
  for (const f of fenster_) {
    const laeuft = new Date(f.von) <= jetzt && jetzt < new Date(f.bis);
    raster.append(h("div", { class: "plan-zelle kopf" + (laeuft ? " jetzt" : ""), title: laeuft ? "Diese Schicht läuft gerade" : "" }, `Schicht ${f.nr}`, h("div", { class: "muted" }, `${tag(f.von)} ${zeit(f.von)} bis ${datum(f.von) === datum(f.bis) ? "" : tag(f.bis) + " "}${zeit(f.bis)}`)));
  }
  for (const e of EINHEITEN) {
    const darf = P.darfEinheit(e.id);
    raster.append(h("div", { class: "plan-zelle zeile" }, einheitBadge(e.id, true), h("div", { style: "font-weight:400;font-size:14.5px" }, e.name)));
    for (const f of fenster_) {
      const hier = P.inFenster(akt, f, e.id);
      const zelle = h("div", { class: "plan-zelle" + (hier.length ? "" : " leer"), "data-einheit": e.id, "data-nr": f.nr });
      for (const s of hier) {
        const m = mitgl.find(x => x.id === s.mitgliedId);
        zelle.append(h("div", { class: "plan-person" + (mitBefund.has(s.id) ? " warn" : "") + (s.status === "im Dienst" ? " dienst" : ""), title: [s.status, s.bemerkung, m?.mobilDienst || m?.telefonDienst].filter(Boolean).join(" · ") },
          h("button", { type: "button", class: "plan-name", onclick: () => schichtDialog(s, darf) }, m?.name || s.name || "?"),
          s.status !== "geplant" ? h("span", { class: "muted", style: "font-size:13px" }, s.status) : null,
          darf ? h("button", { type: "button", title: "Einteilung entfernen", onclick: async () => { await P.schichtLoeschen(s); } }, "✕") : null));
      }
      if (!hier.length) zelle.append(h("div", { class: "plan-leer" }, "nicht besetzt"));
      if (darf) {
        const kand = mitgl.filter(m => P.passt(m, e.id) && !hier.some(s => s.mitgliedId === m.id)).map(m => ({ m, grund: P.hindernis(m, f, schichtListe) }));
        const opt = k => h("option", { value: k.m.id, disabled: !!k.grund && !k.grund.startsWith("Ruhezeit") }, k.m.name + (k.grund ? ` (${k.grund})` : ""));
        const eigen = kand.filter(k => k.m.einheit === e.id), weitere = kand.filter(k => k.m.einheit !== e.id);
        const wahl = h("select", { "aria-label": `Person für ${e.name}, Schicht ${f.nr} einteilen`, onchange: async ev => {
          const m = mitgl.find(x => x.id === ev.target.value); if (!m) return;
          const grund = P.hindernis(m, f, schichtListe);
          if (grund && !await rueckfrage(`${m.name}: ${grund}. Trotzdem einteilen?`, { ja: "Ja, einteilen", nein: "Nein" })) { ev.target.value = ""; return; }
          await P.einteilen({ lageId: lage.id, mitglied: m, einheit: e.id, von: f.von, bis: f.bis });
        } }, h("option", { value: "" }, kand.length ? "+ Person einteilen" : "niemand hinterlegt"),
          eigen.length ? h("optgroup", { label: "Mitglieder der Einheit" }, ...eigen.map(opt)) : null,
          weitere.length ? h("optgroup", { label: "Kann auch hier eingesetzt werden" }, ...weitere.map(opt)) : null);
        if (!kand.length) wahl.disabled = true;
        zelle.append(wahl);
      }
      raster.append(zelle);
    }
  }
  const rot = befunde.filter(b => b.stufe === "rot"), gelb = befunde.filter(b => b.stufe !== "rot");
  const offen = fenster_.length * EINHEITEN.length - fenster_.reduce((n, f) => n + EINHEITEN.filter(e => P.inFenster(akt, f, e.id).length).length, 0);
  return [
    h("p", { class: "muted", style: "margin-top:0" }, `Lage: ${lage.titel}. Zeilen sind die Einheiten, Spalten die Schichten. Jede Einheit teilt ihre eigene Zeile ein, Leitung und Innerer Dienst alle Zeilen. Der Vorschlag füllt nur leere Felder und achtet auf Abwesenheit, Doppelbelegung und Ruhezeit.`),
    einstellungen,
    h("div", { class: "werkzeugzeile" },
      h("button", { type: "button", class: "primaer", id: "sp-vorschlag", disabled: !P.meine(), title: "Leere Felder aus dem Stabspersonal füllen. Wer bisher am wenigsten Stunden hat, kommt zuerst.", onclick: () => vorschlagen(einst, fenster_) }, "Vorschlag erstellen"),
      h("button", { type: "button", id: "sp-pdf-plan", title: "Schichtplan mit Prüfung und Einsätzen je Person als PDF", onclick: () => pdfErstellen(P.schichtplanDok(lage, einst, schichtListe, mitgl)) }, "PDF Schichtplan"),
      h("button", { type: "button", class: "gefahr", disabled: !akt.some(s => s.status === "geplant" && P.darfEinheit(s.einheit)), title: "Löscht alle Einteilungen mit dem Stand „geplant“, die Sie ändern dürfen. Bestätigte und laufende Schichten bleiben.", onclick: leeren }, "Geplante Einteilungen löschen"),
      h("span", { class: "wachsen" }),
      h("span", { class: "badge " + (offen ? "st-rot" : "st-ok") }, offen ? `${offen} von ${fenster_.length * EINHEITEN.length} Feldern nicht besetzt` : "alle Felder besetzt")),
    raster,
    h("h4", { style: "margin:14px 0 6px" }, "Prüfung des Plans"),
    befunde.length ? h("div", {},
      rot.length ? h("div", { class: "alarm" }, h("b", {}, mz(rot.length, "Lücke oder Fehler", "Lücken oder Fehler") + ":"), h("ul", { style: "margin:4px 0 0" }, ...rot.map(b => h("li", {}, b.text)))) : null,
      gelb.length ? h("div", { class: "warnung" }, h("b", {}, mz(gelb.length, "Hinweis", "Hinweise") + ":"), h("ul", { style: "margin:4px 0 0" }, ...gelb.map(b => h("li", {}, b.text)))) : null)
      : h("div", { class: "hinweis" }, "Keine Lücken und keine Verstöße gegen die Planungswerte gefunden."),
    h("p", { class: "muted" }, `Planungswerte: Schichtlänge ${planungswert("schichtStunden")} Stunden, Ruhezeit ${planungswert("ruhezeitStunden")} Stunden. Beides sind Annahmen des Programms und keine Vorschrift. Sie lassen sich unter „Einsatzpläne“ bei den Planungswerten ändern und sind nach der Dienstanweisung des Kreises zu setzen.`),
  ];
}
async function vorschlagen(einst, fenster_) {
  const basis = P.darfAlles() ? mitgl : mitgl.filter(m => P.passt(m, P.meine()));
  let neu = P.vorschlag(basis, schichtListe, fenster_, { lageId: lage.id, jeEinheit: einst.jeEinheit });
  if (!P.darfAlles()) neu = neu.filter(s => s.einheit === P.meine());
  if (!neu.length) return toast("Der Vorschlag findet für die leeren Felder niemanden: Es fehlen verfügbare Personen, oder Ruhezeiten und Abwesenheiten stehen dagegen.", "warn", 8000);
  const jeEinheit = EINHEITEN.map(e => [e, neu.filter(s => s.einheit === e.id).length]).filter(x => x[1]);
  const ok = await dialog("Vorschlag für den Schichtplan", h("div", {},
    h("p", {}, `Der Vorschlag füllt ${mz(neu.length, "leeres Feld", "leere Felder")}${P.darfAlles() ? "" : " Ihrer Einheit"}. Bestehende Einteilungen bleiben unverändert.`),
    h("ul", {}, ...jeEinheit.map(([e, n]) => h("li", {}, `${e.name}: ${mz(n, "Einteilung", "Einteilungen")}`))),
    h("p", { class: "muted" }, "Die Einteilungen erhalten den Stand „geplant“. Bitte mit den Personen abstimmen und danach bestätigen.")),
    [{ text: "Abbrechen", value: "nein" }, { text: "Vorschlag übernehmen", value: "ja", class: "primaer" }]);
  if (ok !== "ja") return;
  await speichernViele(neu.map(s => ({ ...s, erstellt: new Date().toISOString() })));
  await zeichnen();
  toast(`${mz(neu.length, "Einteilung", "Einteilungen")} eingetragen.`, "ok");
}
async function leeren() {
  const l = schichtListe.filter(s => s.status === "geplant" && P.darfEinheit(s.einheit));
  if (!l.length || !await rueckfrage(`${mz(l.length, "geplante Einteilung", "geplante Einteilungen")} löschen? Bestätigte und laufende Schichten bleiben.`, { ja: "Ja, löschen", nein: "Nein" })) return;
  for (const s of l) await P.schichtLoeschen(s);
  toast("Geplante Einteilungen gelöscht.", "ok");
}
async function schichtDialog(s, darf) {
  const m = mitgl.find(x => x.id === s.mitgliedId);
  const status = h("select", { disabled: !darf }, ...P.STATUS.map(x => h("option", { selected: s.status === x }, x)));
  const von = h("input", { type: "datetime-local", value: isoLokal(new Date(s.von)), disabled: !darf }), bis = h("input", { type: "datetime-local", value: isoLokal(new Date(s.bis)), disabled: !darf });
  const bem = h("input", { type: "text", value: s.bemerkung || "", readOnly: !darf, placeholder: "z. B. Vertretung, kommt später" });
  const erg = await dialog(`${m?.name || s.name}: ${einheitName(s.einheit)}`, h("div", {},
    m ? h("p", { class: "muted", style: "margin-top:0" }, [m.rolle, m.mobilDienst || m.telefonDienst, m.email].filter(Boolean).join(" · ") || "Keine dienstlichen Kontaktdaten hinterlegt.") : h("div", { class: "warnung" }, "Diese Person steht nicht mehr im Stabspersonal."),
    h("div", { class: "sp-einst" }, h("div", {}, h("label", {}, "Beginn"), von), h("div", {}, h("label", {}, "Ende"), bis), h("div", {}, h("label", {}, "Stand"), status)),
    h("label", {}, "Bemerkung"), bem),
    darf ? [{ text: "Abbrechen", value: "" }, { text: "Einteilung entfernen", value: "weg", class: "gefahr" }, { text: "Speichern", value: "ok", class: "primaer" }] : [{ text: "Schließen", value: "" }]);
  if (erg === "weg") return P.schichtLoeschen(s);
  if (erg !== "ok") return;
  const v = new Date(von.value), b = new Date(bis.value);
  if (isNaN(v) || isNaN(b) || b <= v) return toast("Das Ende muss nach dem Beginn liegen.", "warn");
  await P.schichtAendern(s, { status: status.value, bemerkung: bem.value.trim(), von: v.toISOString(), bis: b.toISOString() });
}

// ---------------------------------------------------------------- Einsätze je Person
function personenTeil() {
  if (!lage) return [h("p", { class: "muted", style: "margin:0" }, "Ohne Lage gibt es keine Einsätze.")];
  const akt = schichtListe.filter(s => s.status !== "ausgefallen");
  const personen = [...new Set(akt.map(s => s.mitgliedId))].map(id => ({ m: mitgl.find(x => x.id === id), l: akt.filter(s => s.mitgliedId === id).sort((a, b) => a.von.localeCompare(b.von)) }))
    .sort((a, b) => b.l.reduce((t, s) => t + P.stunden(s), 0) - a.l.reduce((t, s) => t + P.stunden(s), 0));
  const ohne = mitgl.filter(m => m.aktiv !== false && !akt.some(s => s.mitgliedId === m.id));
  if (!personen.length) return [h("p", { class: "muted", style: "margin:0" }, "Noch niemand eingeteilt.")];
  const jetzt = new Date();
  return [
    h("p", { class: "muted", style: "margin-top:0" }, "Wer wie viele Stunden eingeplant ist. Die Liste hilft, die Last gleichmäßig zu verteilen und Ablösungen rechtzeitig zu planen."),
    h("div", { class: "tabellenbox" }, h("table", { class: "tbl", style: "--sp:6" },
      h("thead", {}, h("tr", {}, ...["Name", "Einheit", "Schichten", "Stunden", "Einsätze", ""].map(t => h("th", {}, t)))),
      h("tbody", {}, ...personen.map(p => {
        const summe = p.l.reduce((t, s) => t + P.stunden(s), 0), imDienst = p.l.find(s => new Date(s.von) <= jetzt && jetzt < new Date(s.bis));
        return h("tr", {},
          h("td", {}, h("b", {}, p.m?.name || p.l[0].name || "?"), imDienst ? h("div", {}, h("span", { class: "badge st-ok" }, "jetzt im Plan")) : null, tel(p.m?.mobilDienst || p.m?.telefonDienst) ? h("div", {}, tel(p.m?.mobilDienst || p.m?.telefonDienst)) : null),
          h("td", {}, p.m ? einheitBadge(p.m.einheit, true) : ""),
          h("td", { style: "text-align:right" }, String(p.l.length)),
          h("td", { style: "text-align:right" }, std(summe)),
          h("td", {}, ...p.l.map(s => h("div", {}, `${tag(s.von)} ${zeit(s.von)} bis ${zeit(s.bis)}, ${einheitName(s.einheit)}`, s.status !== "geplant" ? h("span", { class: "muted" }, ` (${s.status})`) : null))),
          h("td", {}, p.m ? h("button", { type: "button", class: "klein", title: "Einsatzplan dieser Person als PDF", onclick: () => personPdf(p.m) }, "PDF") : null));
      })))),
    ohne.length ? h("p", { class: "muted" }, h("b", {}, `Verfügbar, aber noch nicht eingeteilt (${ohne.length}): `), ohne.map(m => `${m.name} (${kurz(m.einheit)})`).join(", "), ".") : null,
  ];
}
