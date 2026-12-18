// Aufgabenfenster und Eingabedialoge: Ablauf in Schritten, Mengen und Kosten, Ort und Lieferweg, Abhängigkeiten,
// Hinweise, Empfehlungen, Chronik, Abschluss mit Rückfrage. Fremde Aufgaben sind lesbar, aber nicht änderbar.
import { h, anhaengen, klapp, toast, datumZeit, zeit as uhr, dauerText, isoLokal, eingabe, rueckfrage, sprachKnopf, mz } from "./util.js";
import { alle, hole, onChange, einstellung } from "./store.js";
import { aktiveLageId } from "./lagebuch.js";
import { EINHEITEN, einheitVon, PRIO, SCHUTZZIELE } from "./analyse.js";
import { DB, suche, KATEGORIEN } from "./datenbasis.js";
import { VORLAGEN, vorlage, vorlageErkennen, kostenRechnen, eur } from "./vorlagen.js";
import { saetze } from "./kosten.js";
import * as A from "./aufgabe.js";
import { fuerAufgabe, aktuell, beiAenderung, alsGelesen, istGelesen } from "./auswirkungen.js";
import { empfehlungen } from "./empfehlung.js";
import { fenster, fensterOffen } from "./fenster.js";
import { LAGE_TYPEN } from "./lagekarte.js";

const ST_KLASSE = { "Offen": "st-Offen", "In Bearbeitung": "st-InBearbeitung", "In Klärung": "st-InKlaerung", "Wartet auf Rückmeldung": "st-Wartet", "Abgeschlossen": "st-Abgeschlossen", "Verworfen": "st-Verworfen" };
const fehler = e => toast(e.message || String(e), e instanceof A.Rechtefehler ? "warn" : "fehler", 7000);
const versuch = async fn => { try { return await fn(); } catch (e) { fehler(e); return null; } };

// Laufende Zeitangaben überall nachführen
setInterval(() => {
  document.querySelectorAll("[data-seit]").forEach(el => { el.textContent = (el.dataset.vor || "") + dauerText(el.dataset.seit); });
  document.querySelectorAll("[data-frist]").forEach(el => el.replaceWith(fristBadge(el.dataset.frist)));
}, 30000);

export function fristBadge(frist) {
  if (!frist) return h("span", { class: "frist frist-ohne" }, "ohne Frist");
  const min = Math.round((new Date(frist) - Date.now()) / 60000);
  return h("span", { class: min < 0 ? "frist frist-rot" : min <= 30 ? "frist frist-gelb" : "frist", "data-frist": frist, title: "Frist " + datumZeit(frist) }, min < 0 ? `überfällig seit ${dauerText(frist)}` : `Frist in ${dauerText(Date.now(), frist)}`);
}
export const einheitBadge = (id, kurz = false) => { const e = einheitVon(id); return h("span", { class: "badge einheit-badge", style: `background:${e?.farbe || "#d80019"};color:#fff`, title: e ? `${e.name}: ${e.zweck}` : "" }, e ? (kurz ? (e.kurz || e.id) : e.name) : "ohne Einheit"); };
export const statusBadge = a => h("span", { class: "badge " + (ST_KLASSE[a.status] || "") }, a.status);

// Fortschritt als Punktreihe mit dem aktuellen Stand in Worten ("bestellt 14:32")
export function schrittLeiste(a) {
  const f = A.fortschritt(a);
  return h("span", { class: "schrittleiste", title: a.schritte.map(s => `${s.erledigt ? "✓" : "○"} ${s.titel}${s.erledigt ? " " + uhr(s.erledigt) : ""}`).join("\n") },
    ...a.schritte.map(s => h("i", { class: s.erledigt ? "an" : "" })), h("span", { class: "sl-text" }, `${f.erledigt}/${f.gesamt} · ${A.standKurz(a)}`));
}

// ---------------------------------------------------------------- Hinweis (Auswirkung) als Element mit Aktionen
export function hinweisElement(hw, { mitAufgabe = true } = {}) {
  const el = h("div", { class: `hinweis2 stufe${hw.stufe}${istGelesen(hw) ? " gelesen" : ""}` });
  const knoepfe = h("div", { class: "zeile hw-knoepfe" });
  el.append(h("div", { class: "hw-kopf" }, h("span", { class: "hw-punkt" }), h("b", {}, hw.titel), h("span", { class: "muted hw-zeit" }, hw.zeit ? uhr(hw.zeit) : "")), h("div", { class: "hw-text" }, hw.text), knoepfe);
  if (hw.aufgabeId && mitAufgabe) knoepfe.append(h("button", { class: "klein", onclick: () => aufgabeOeffnen(hw.aufgabeId) }, "Aufgabe öffnen"));
  const ak = hw.aktion;
  if (ak?.typ === "anfrage") knoepfe.append(h("button", { class: "klein primaer", onclick: () => anfrageDialog({ an: ak.an, titel: ak.titel, text: ak.text, vorlageId: ak.vorlageId, prio: ak.prio, schutzziel: ak.schutzziel, ort: ak.ort, bezugAufgabe: ak.bezugAufgabe, hebtAuf: ak.hebtAuf }) }, `Anfrage an ${A.einheitName(ak.an)} vorbereiten`));
  if (ak?.typ === "karte") knoepfe.append(h("button", { class: "klein", onclick: () => window.stabsportal.zeige("karte", { eintrag: ak.eintragId }) }, "In der Karte zeigen"));
  if (ak?.typ === "zeige") knoepfe.append(h("button", { class: "klein", onclick: () => window.stabsportal.zeige(ak.view, ak.opts || {}) }, "Ansehen"));
  if (hw.anfrageId && hw.art === "anfrage" && ak?.typ === "anfrageOeffnen") anfrageKnoepfe(hw.anfrageId, knoepfe);
  if (!istGelesen(hw)) knoepfe.append(h("button", { class: "klein hw-gelesen", title: "Als gelesen vermerken. Der Hinweis bleibt, solange der Grund besteht.", onclick: async () => { await alsGelesen(hw.id); el.classList.add("gelesen"); } }, "gelesen"));
  return el;
}
async function anfrageKnoepfe(id, box) {
  const q = await hole(id); if (!q || q.status !== "offen") return;
  if (q.an !== A.meineEinheit()) return;
  if (q.art === "Hinweis") box.prepend(h("button", { class: "klein primaer", onclick: () => versuch(() => A.anfrageAbschliessen(q, "zur Kenntnis genommen")) }, "Zur Kenntnis genommen"));
  else box.prepend(
    h("button", { class: "klein primaer", onclick: async () => { const a = await versuch(() => A.anfrageAnnehmen(q)); if (a) { toast(`Angenommen: Aufgabe #${a.nr} Ihrer Einheit`, "ok"); aufgabeOeffnen(a.id); } } }, q.art === "Anweisung" ? "Übernehmen" : "Annehmen (wird meine Aufgabe)"),
    h("button", { class: "klein", onclick: async () => { const g = await eingabe(q.art === "Anweisung" ? "Rückfrage an die Leitung" : "Ablehnen: bitte kurz begründen", ""); if (g?.trim()) versuch(() => A.anfrageAbschliessen(q, q.art === "Anweisung" ? "Rückfrage" : "abgelehnt", g.trim())); } }, q.art === "Anweisung" ? "Rückfrage" : "Ablehnen …"));
}

// ---------------------------------------------------------------- Ortsauswahl (Datenbasis, Gemeinden, Lagekarte)
export function ortFeld({ wert = null, onWahl, platzhalter = "Einrichtung, Betrieb oder Gemeinde suchen …", gesperrt = false }) {
  const box = h("div", { class: "ortfeld" });
  const zeichne = () => {
    box.innerHTML = "";
    if (wert?.name) box.append(h("span", { class: "ort-chip" }, "📍 " + wert.name, gesperrt ? null : h("button", { class: "ort-x", title: "Ort entfernen", onclick: () => { wert = null; onWahl(null); zeichne(); } }, "✕")));
    if (gesperrt) { if (!wert?.name) box.append(h("span", { class: "muted" }, "nicht eingetragen")); return; }
    const feld = h("input", { placeholder: wert?.name ? "anderen Ort suchen …" : platzhalter });
    const liste = h("div", { class: "ort-liste", hidden: true });
    let lk = null;
    feld.addEventListener("input", async () => {
      const t = feld.value.trim(); liste.innerHTML = ""; liste.hidden = t.length < 2; if (t.length < 2) return;
      const treffer = DB.geladen ? suche(t, { limit: 30 }).filter(r => r._lat != null || r._kat === "GEM").slice(0, 8) : [];
      if (lk === null) lk = aktiveLageId() ? (await alle("karteneintrag", aktiveLageId())).filter(e => !e.aufgehoben) : [];
      const ausKarte = lk.filter(e => (e.name || "").toLowerCase().includes(t.toLowerCase()) && e.punkte?.[0]).slice(0, 3);
      for (const e of ausKarte) liste.append(h("div", { class: "ort-z", onclick: () => waehle({ name: `${e.name} (Lagekarte)`, lat: e.punkte[0][0], lon: e.punkte[0][1], eintrag: e.id }) }, h("b", {}, e.name), h("span", { class: "muted" }, ` · Lagekarte, ${LAGE_TYPEN[e.art]?.label || ""}`)));
      for (const r of treffer) liste.append(h("div", { class: "ort-z", onclick: () => waehle(r._kat === "GEM" ? { name: r.name, lat: +r.lat, lon: +r.lon, ags: r.ags } : { name: `${r.name}${r.ortsgemeinde ? ", " + r.ortsgemeinde : ""}`, lat: r._lat, lon: r._lon, kennung: r.kennung, ags: r.ags }) }, h("b", {}, r.name), h("span", { class: "muted" }, ` · ${r._kat === "GEM" ? "Gemeinde (Ortsmitte)" : (KATEGORIEN[r._kat]?.label || "") + (r.ortsgemeinde ? ", " + r.ortsgemeinde : "")}`)));
      if (!liste.children.length) liste.append(h("div", { class: "muted", style: "padding:6px" }, DB.geladen ? "Kein Treffer mit Kartenposition." : "Datenbasis nicht geladen."));
    });
    const waehle = o => { wert = o; onWahl(o); zeichne(); };
    box.append(feld, liste);
  };
  zeichne();
  return box;
}

// ---------------------------------------------------------------- Neue Aufgabe für die eigene Einheit
export function neueAufgabeDialog(vor = {}) {
  const meine = A.meineEinheit();
  if (!meine) { toast("Bitte zuerst oben rechts Name und Einheit festlegen.", "warn"); window.stabsportal.profil?.(); return Promise.resolve(null); }
  if (!aktiveLageId()) { toast("Bitte zuerst eine Lage anlegen oder wählen (oben in der Kopfzeile).", "warn"); return Promise.resolve(null); }
  return new Promise(res => {
    let prio = vor.prio || "2h", ort = vor.ort || null, vonOrt = vor.vonOrt || null, vorlGewaehlt = !!vor.vorlageId, ergebnis = null;
    const titel = h("input", { value: vor.titel || "", placeholder: "Was ist zu tun? Zum Beispiel: Verpflegung für 80 Einsatzkräfte am Feuerwehrhaus Kirchen" });
    const vorl = h("select", {}, ...VORLAGEN.map(v => h("option", { value: v.id, selected: v.id === (vor.vorlageId || "allgemein") }, `${v.symbol} ${v.name}`)));
    const erkannt = h("div", { class: "muted" });
    const schritteVorschau = h("ol", { class: "vorschau-schritte" });
    const zeige = () => { const v = vorlage(vorl.value); schritteVorschau.innerHTML = ""; for (const [, t] of v.schritte) schritteVorschau.append(h("li", {}, t)); };
    let szGewaehlt = !!vor.schutzziel;
    const ortErkannt = h("div", { class: "muted" });
    const erkenne = () => {
      if (!szGewaehlt) sz.value = String(A.schutzzielAusText(`${titel.value} ${beschr.value}`));
      const o = ort ? null : A.ortAusText(`${titel.value} ${beschr.value}`);
      ortErkannt.textContent = o ? `Aus dem Text erkannt: ${o.name}. Wird eingetragen, wenn Sie oben keinen genaueren Ort wählen.` : "";
      if (vorlGewaehlt) return;
      const v = vorlageErkennen(titel.value); vorl.value = v.id; erkannt.textContent = v.id === "allgemein" ? "" : `Ablauf erkannt: ${v.name}. Bei Bedarf oben ändern.`; zeige();
    };
    titel.addEventListener("input", erkenne); vorl.addEventListener("change", () => { vorlGewaehlt = true; erkannt.textContent = ""; zeige(); });
    const prioKnoepfe = h("div", { class: "wahlknoepfe" }, ...Object.entries(PRIO).map(([k, p]) => h("button", { type: "button", "data-k": k, class: k === prio ? "an" : "", onclick: e => { prio = k; prioKnoepfe.querySelectorAll("button").forEach(b => b.classList.toggle("an", b.dataset.k === k)); frist.value = isoLokal(new Date(Date.now() + p.min * 60000)); } }, p.label)));
    const frist = h("input", { type: "datetime-local", value: isoLokal(vor.frist || new Date(Date.now() + PRIO[prio].min * 60000)) });
    const sz = h("select", { title: "Rangfolge der Schutzziele. Das Programm schlägt aus dem Text vor, Sie entscheiden." }, ...Object.entries(SCHUTZZIELE).map(([k, v]) => h("option", { value: k, selected: +k === +(vor.schutzziel || 4) }, `${k} · ${v}`)));
    sz.addEventListener("change", () => { szGewaehlt = true; });
    const beschr = h("textarea", { placeholder: "Einzelheiten, falls nötig: wer, wo, womit, Rückmeldung an wen" }, vor.beschreibung || "");
    beschr.addEventListener("input", () => erkenne());
    const d = h("dialog", { class: "dlg dlg-breit" });
    const anlegen = async () => {
      const a = await versuch(() => A.anlegen({ titel: titel.value, beschreibung: beschr.value, prio, schutzziel: +sz.value, frist: frist.value ? new Date(frist.value).toISOString() : null, vorlageId: vorl.value, ort, vonOrt, quelle: vor.quelle || "manuell", mengen: vor.mengen || null, bezug: vor.bezug || [] }));
      if (a) { ergebnis = a; d.close(); }
    };
    titel.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); anlegen(); } });
    d.append(h("h3", {}, "Neue Aufgabe für ", einheitBadge(meine)),
      h("div", { class: "muted" }, "Aufgaben legt jede Einheit nur für sich selbst an. Für andere Einheiten gibt es die Anfrage."),
      h("label", {}, "Was ist zu tun?"), h("div", { class: "zeile" }, h("div", { class: "wachsen" }, titel), sprachKnopf(titel)),
      h("div", { class: "raster r2" },
        h("div", {}, h("label", {}, "Ablauf"), vorl, erkannt, h("details", { class: "mini" }, h("summary", {}, "Schritte dieses Ablaufs"), schritteVorschau)),
        h("div", {}, h("label", {}, "Bis wann?"), prioKnoepfe, h("label", {}, "Frist"), frist)),
      h("div", { class: "raster r2" },
        h("div", {}, h("label", {}, "Ort der Aufgabe (für Karte, Lieferweg und Hinweise)"), ortFeld({ wert: ort, onWahl: o => { ort = o; erkenne(); } }), ortErkannt),
        h("div", {}, h("label", {}, "Schutzziel (Vorschlag aus dem Text)"), sz)),
      h("details", { class: "mini", open: vor.beschreibung ? true : null }, h("summary", {}, "Beschreibung ergänzen"), beschr),
      h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => d.close() }, "Abbrechen"), h("button", { type: "button", class: "primaer", onclick: anlegen }, "Aufgabe anlegen")));
    d.addEventListener("close", () => { d.remove(); res(ergebnis); if (ergebnis && vor.oeffnen !== false) aufgabeOeffnen(ergebnis.id); });
    document.body.append(d); d.showModal(); zeige(); erkenne(); titel.focus();
  });
}

// ---------------------------------------------------------------- Anfrage an eine andere Einheit
export function anfrageDialog(vor = {}) {
  const meine = A.meineEinheit();
  if (!meine) { toast("Bitte zuerst oben rechts Name und Einheit festlegen.", "warn"); window.stabsportal.profil?.(); return Promise.resolve(null); }
  if (!aktiveLageId()) { toast("Bitte zuerst eine Lage anlegen oder wählen.", "warn"); return Promise.resolve(null); }
  return new Promise(res => {
    let ort = vor.ort || null, ergebnis = null;
    const an = h("select", {}, h("option", { value: "" }, "– Einheit wählen –"), ...EINHEITEN.filter(e => e.id !== meine).map(e => h("option", { value: e.id, selected: e.id === vor.an }, `${e.name}: ${e.zweck}`)));
    const arten = [["Bitte", "Bitte um Übernahme (die Einheit entscheidet)"], ...(meine === "LTG" ? [["Anweisung", "Anweisung der Leitung (verbindlich)"]] : []), ["Hinweis", "Hinweis nur zur Kenntnis"]];
    const art = h("select", {}, ...arten.map(([k, t]) => h("option", { value: k, selected: k === (vor.art || "Bitte") }, t)));
    const titel = h("input", { value: vor.titel || "", placeholder: "Worum geht es? Zum Beispiel: Zufahrt K 73 von Bäumen freimachen" });
    const text = h("textarea", { placeholder: "Was wird gebraucht, wo, bis wann, wofür?" }, vor.text || "");
    const prio = h("select", {}, ...Object.entries(PRIO).map(([k, p]) => h("option", { value: k, selected: k === (vor.prio || "2h") }, p.label)));
    const d = h("dialog", { class: "dlg dlg-breit" });
    const senden = async () => {
      const q = await versuch(() => A.anfrageSenden({ an: an.value, titel: titel.value, text: text.value, art: art.value, prio: prio.value, schutzziel: vor.schutzziel || null, vorlageId: vor.vorlageId || vorlageErkennen(titel.value).id, ort, bezugAufgabe: vor.bezugAufgabe || null, hebtAuf: vor.hebtAuf || [] }));
      if (q) { ergebnis = q; toast(`Gesendet an ${A.einheitName(q.an)} (F${q.nr})`, "ok"); d.close(); }
    };
    d.append(h("h3", {}, "Anfrage an eine andere Einheit"),
      h("div", { class: "muted" }, "Die andere Einheit sieht die Anfrage sofort. Nimmt sie an, wird daraus ihre eigene Aufgabe; Sie sehen den Fortgang."),
      h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "An Einheit"), an), h("div", {}, h("label", {}, "Art"), art)),
      h("label", {}, "Anliegen"), titel, h("label", {}, "Einzelheiten"), text,
      h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "Dringlichkeit"), prio), h("div", {}, h("label", {}, "Ort (falls zutreffend)"), ortFeld({ wert: ort, onWahl: o => { ort = o; } }))),
      h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => d.close() }, "Abbrechen"), h("button", { type: "button", class: "primaer", onclick: senden }, "Senden")));
    d.addEventListener("close", () => { d.remove(); res(ergebnis); });
    document.body.append(d); d.showModal(); (vor.an ? titel : an).focus();
  });
}

// ---------------------------------------------------------------- Abschluss mit Rückfrage
function abschlussDialog(a, frei = []) {
  return new Promise(res => {
    const offeneS = a.schritte.filter(s => !s.erledigt);
    const freiHaken = frei.map(x => ({ id: x.e.id, feld: h("input", { type: "checkbox", style: "width:auto", checked: x.vorschlag || null }), name: `${LAGE_TYPEN[x.e.art]?.label || "Eintrag"} „${x.e.name || ""}“` }));
    const erg = h("textarea", { class: "notizfeld", style: "min-height:110px", placeholder: "Ergebnis in ein bis zwei Sätzen: Was wurde erreicht, was bleibt offen? Dieser Text steht im Lagewissen und im Lagebericht." });
    const ist = h("input", { type: "number", step: "any", placeholder: "leer lassen, wenn noch keine Rechnung vorliegt", value: a.istKosten ?? "" });
    const d = h("dialog", { class: "dlg dlg-breit" }); let ok = null;
    anhaengen(d, h("h3", {}, `Aufgabe #${a.nr} wirklich abschließen?`),
      h("div", {}, h("b", {}, a.titel)),
      offeneS.length ? h("div", { class: "warnung" }, `Noch nicht erledigt: ${offeneS.map(s => s.titel).join("; ")}. Trotzdem abschließen, wenn diese Schritte entfallen.`) : h("div", { class: "ok" }, "Alle Schritte des Ablaufs sind erledigt."),
      h("div", { class: "zeile", style: "justify-content:space-between;margin-top:8px" }, h("label", { style: "margin:0" }, "Ergebnis"), sprachKnopf(erg)), erg,
      h("div", { class: "raster r2" }, h("div", {}, h("label", {}, `Geschätzte Kosten: ${eur(a.kosten?.netto)} netto`), h("div", { class: "muted" }, "aus Mengen und Planungssätzen")), h("div", {}, h("label", {}, "Tatsächliche Kosten netto in € (falls bekannt)"), ist)),
      freiHaken.length ? h("div", { class: "hinweis", style: "margin-top:8px" }, h("b", {}, "Gilt das auf der Lagekarte noch?"), h("div", { class: "muted" }, "Angekreuzte Einträge werden mit dem Abschluss aufgehoben. Wege gelten dann wieder als frei, und die betroffenen Einheiten erhalten eine Entwarnung."),
        ...freiHaken.map(x => h("label", { class: "check" }, x.feld, ` ${x.name} aufheben`))) : null,
      h("div", { class: "muted", style: "margin-top:8px" }, "Nach dem Abschluss steht die Aufgabe mit Ergebnis im Lagewissen und im nächsten Lagebericht. Sie lässt sich bei Bedarf wieder öffnen."),
      h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => d.close() }, "Nein, noch nicht"), h("button", { type: "button", class: "primaer", onclick: () => { if (erg.value.trim().length < 3) { erg.focus(); return toast("Bitte kurz das Ergebnis eintragen.", "warn"); } ok = { ergebnis: erg.value.trim(), istKosten: ist.value, aufheben: freiHaken.filter(x => x.feld.checked).map(x => x.id) }; d.close(); } }, "Ja, abschließen")));
    d.addEventListener("close", () => { d.remove(); res(ok); });
    document.body.append(d); d.showModal(); erg.focus();
  });
}
export async function abschliessenMitRueckfrage(a) {
  const r = await abschlussDialog(a, await A.aufhebbareEintraege(a).catch(() => [])); if (!r) return null;
  const x = await versuch(() => A.abschliessen(a, r.ergebnis, { istKosten: r.istKosten, aufheben: r.aufheben }));
  if (x) toast(`Aufgabe #${a.nr} abgeschlossen. Ergebnis steht im Lagewissen.${x.aufgehobeneEintraege?.length ? " Auf der Lagekarte aufgehoben: " + x.aufgehobeneEintraege.join("; ") + "." : ""}`, "ok", 6000);
  return x;
}

// Stammdaten bearbeiten
function bearbeitenDialog(a) {
  const titel = h("input", { value: a.titel }), beschr = h("textarea", {}, a.beschreibung || "");
  const frist = h("input", { type: "datetime-local", value: a.frist ? isoLokal(a.frist) : "" });
  const prio = h("select", {}, ...Object.entries(PRIO).map(([k, p]) => h("option", { value: k, selected: k === a.prio }, p.label)));
  const sz = h("select", {}, ...Object.entries(SCHUTZZIELE).map(([k, v]) => h("option", { value: k, selected: +k === +a.schutzziel }, `${k} · ${v}`)));
  const person = h("input", { value: a.zustaendig || "", placeholder: "Wer bearbeitet die Aufgabe?" });
  const vorl = h("select", {}, ...VORLAGEN.map(v => h("option", { value: v.id, selected: v.id === a.vorlage }, `${v.symbol} ${v.name}`)));
  const grund = h("input", { placeholder: "Bei Fristverlängerung: kurze Begründung" });
  const d = h("dialog", { class: "dlg dlg-breit" });
  d.append(h("h3", {}, `Aufgabe #${a.nr} bearbeiten`), h("label", {}, "Was ist zu tun?"), titel, h("label", {}, "Beschreibung"), beschr,
    h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "Frist"), frist), h("div", {}, h("label", {}, "Zeitfenster"), prio), h("div", {}, h("label", {}, "Schutzziel"), sz), h("div", {}, h("label", {}, "Bearbeiter"), person)),
    h("label", {}, "Ablauf (ein Wechsel setzt die Schritte neu; Erledigtes bleibt in der Chronik)"), vorl, h("label", {}, "Vermerk zur Änderung"), grund,
    h("div", { class: "dlg-buttons" }, h("button", { type: "button", onclick: () => d.close() }, "Abbrechen"), h("button", { type: "button", class: "primaer", onclick: async () => {
      if (!titel.value.trim()) return toast("Titel fehlt", "warn");
      const felder = { titel: titel.value.trim(), beschreibung: beschr.value.trim(), frist: frist.value ? new Date(frist.value).toISOString() : null, prio: prio.value, schutzziel: +sz.value, zustaendig: person.value.trim() };
      if (vorl.value !== a.vorlage) felder.vorlage = vorl.value;
      if (await versuch(() => A.aendern(a, felder, grund.value.trim()))) d.close();
    } }, "Speichern")));
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal(); titel.focus();
}

// ---------------------------------------------------------------- Aufgabenfenster
const abos = new Map();
export async function aufgabeOeffnen(id) {
  const roh = await hole(id);
  if (!roh || roh._geloescht) { toast("Aufgabe nicht gefunden", "warn"); return; }
  const wid = "aufgabe." + id;
  const f = fenster({ id: wid, titel: `Aufgabe #${roh.nr}`, breite: 720, hoehe: Math.min(820, window.innerHeight - 100), klasse: "aufgabenfenster", onClose: () => { abos.get(wid)?.forEach(ab => ab()); abos.delete(wid); } });
  const zeichne = async (erzwingen = false) => {
    if (!fensterOffen(wid)) return;
    const akt = document.activeElement;
    if (!erzwingen && akt && f.koerper.contains(akt) && /INPUT|TEXTAREA|SELECT/.test(akt.tagName)) return;
    const a = await hole(id); if (!a || a._geloescht) { f.schliessen(); return; }
    A.vorbereiten(a);
    const oben = f.koerper.scrollTop;
    f.titel(`Aufgabe #${a.nr} · ${A.einheitName(A.einheitDer(a))}`);
    f.setze(await inhalt(a, () => zeichne(true)), fuss(a, () => zeichne(true)));
    f.koerper.scrollTop = oben;
  };
  if (!abos.has(wid)) abos.set(wid, [onChange(typ => { if (["aufgabe", "anfrage", "*"].includes(typ)) zeichne(); }), beiAenderung(() => zeichne())]);
  await zeichne(true);
  return f;
}

function fuss(a, neu) {
  const darf = A.darfBearbeiten(a), box = h("div", { class: "zeile" });
  if (!darf) { box.append(h("span", { class: "muted wachsen" }, `Nur die Einheit „${A.einheitName(A.einheitDer(a))}“ kann diese Aufgabe ändern.`), h("button", { class: "primaer", onclick: () => anfrageDialog({ an: A.einheitDer(a), art: "Hinweis", titel: `Hinweis zu Aufgabe #${a.nr}: `, bezugAufgabe: a.id, ort: a.ort }) }, "Hinweis an die Einheit senden")); return box; }
  if (A.offen(a)) box.append(
    h("button", { class: "primaer abschluss-knopf", onclick: async () => { if (await abschliessenMitRueckfrage(a)) neu(); } }, "✓ Aufgabe abschließen …"),
    h("button", { onclick: async () => { const t = await eingabe(`Sachstand zu #${a.nr}: wer, was, Ergebnis`, "", { mehrzeilig: true, ok: "Eintragen" }); if (t?.trim()) { await versuch(() => A.sachstand(a, t)); neu(); } } }, "Sachstand …"),
    h("button", { onclick: () => bearbeitenDialog(a) }, "Bearbeiten …"),
    h("span", { class: "wachsen" }),
    h("select", { class: "mehr-wahl", title: "Weitere Zustände", onchange: async e => { const v = e.target.value; e.target.value = ""; if (!v) return;
      if (v === "Verworfen") { const g = await eingabe(`Aufgabe #${a.nr} verwerfen: bitte Grund angeben`, ""); if (!g?.trim()) return; if (!(await rueckfrage(`Aufgabe #${a.nr} wirklich verwerfen?`, { ja: "Ja, verwerfen", nein: "Nein" }))) return; await versuch(() => A.statusSetzen(a, "Verworfen", g.trim())); }
      else await versuch(() => A.statusSetzen(a, v)); neu(); } },
      h("option", { value: "" }, "Weiterer Zustand …"), ...["In Klärung", "Wartet auf Rückmeldung", "In Bearbeitung", "Verworfen"].filter(s => s !== a.status).map(s => h("option", { value: s }, s === "Verworfen" ? "Verwerfen (entfällt) …" : s))));
  else box.append(h("span", { class: "wachsen muted" }, a.status === "Abgeschlossen" ? `Abgeschlossen ${datumZeit(a.erledigt)}${a.abgeschlossen?.von ? " durch " + a.abgeschlossen.von : ""}` : "Verworfen"), h("button", { onclick: async () => { if (await rueckfrage(`Aufgabe #${a.nr} wieder öffnen?`, { ja: "Wieder öffnen", nein: "Nein" })) { await versuch(() => A.wiederOeffnen(a)); neu(); } } }, "Wieder öffnen"));
  return box;
}

async function inhalt(a, neu) {
  const darf = A.darfBearbeiten(a), v = vorlage(a.vorlage), s = saetze(), b = A.beginn(a);
  const box = h("div", { class: "aufgabe-voll" });
  if (einstellung("betriebsart") === "Übung") box.append(h("div", { class: "uebung", style: "position:static;margin-bottom:8px" }, "ÜBUNG"));
  // Kopf
  box.append(h("div", { class: "av-kopf" },
    h("h2", {}, `#${a.nr} ${a.titel}`),
    h("div", { class: "zeile" }, einheitBadge(A.einheitDer(a)), statusBadge(a), h("span", { class: "badge b-sz" + a.schutzziel, title: SCHUTZZIELE[a.schutzziel] }, "Schutzziel " + a.schutzziel), h("span", { class: "badge b-" + a.prio }, PRIO[a.prio]?.label || a.prio), h("span", { class: "badge ablauf-badge" }, `${v.symbol} ${v.name}`)),
    h("div", { class: "zeitzeile" },
      A.offen(a) ? h("span", { class: "alter", "data-seit": b || "", "data-vor": "⏱ besteht seit " }, "⏱ besteht seit " + dauerText(b)) : h("span", { class: "alter fertig" }, `✓ ${a.status === "Verworfen" ? "verworfen" : "erledigt"} ${a.erledigt ? datumZeit(a.erledigt) : ""} nach ${dauerText(b, a.erledigt || a.geaendert)}`),
      A.offen(a) ? fristBadge(a.frist) : null,
      h("span", { class: "muted" }, `angelegt ${datumZeit(b)}${a.erteiltVon ? " von " + a.erteiltVon : ""}${a.zustaendig ? " · Bearbeiter: " + a.zustaendig : ""}${a.quelle && a.quelle !== "manuell" ? " · Herkunft: " + a.quelle : ""}`)),
    a.beschreibung ? h("div", { class: "av-beschreibung" }, a.beschreibung) : null,
    a.ergebnis ? h("div", { class: "ok" }, h("b", {}, "Ergebnis: "), a.ergebnis) : null));
  if (!darf) box.append(h("div", { class: "hinweis" }, `Aufgabe der Einheit „${A.einheitName(A.einheitDer(a))}“. Sie sehen alles, ändern kann nur diese Einheit.${A.meineEinheit() ? "" : " Legen Sie oben rechts Ihre eigene Einheit fest."}`));

  // Hinweise zu dieser Aufgabe
  const hin = fuerAufgabe(a.id);
  if (hin.length) box.append(h("div", { class: "av-hinweise" }, ...hin.map(x => hinweisElement(x, { mitAufgabe: false }))));

  // Ablauf
  const next = A.naechsterSchritt(a);
  const ablauf = h("ol", { class: "ablauf" }, ...a.schritte.map(st => {
    const istNext = next && st.id === next.id && A.offen(a);
    return h("li", { class: st.erledigt ? "fertig" : istNext ? "dran" : "" },
      h("span", { class: "ab-punkt" }, st.erledigt ? "✓" : ""),
      h("div", { class: "ab-text" }, h("div", { class: "ab-titel" }, st.titel), st.erledigt ? h("div", { class: "muted" }, `${datumZeit(st.erledigt)}${st.von ? " · " + st.von : ""}${st.notiz ? " · " + st.notiz : ""}`) : null),
      darf && A.offen(a) ? (st.erledigt
        ? h("button", { class: "klein ab-zurueck", title: "Schritt zurücknehmen (bleibt in der Chronik sichtbar)", onclick: async () => { if (await rueckfrage(`Schritt „${st.titel}“ zurücknehmen?`)) { await versuch(() => A.schrittSetzen(a, st.id, false)); neu(); } } }, "zurück")
        : h("span", { class: "zeile" },
            h("button", { class: istNext ? "primaer erledigt-knopf" : "klein", onclick: async () => { await versuch(() => A.schrittSetzen(a, st.id, true)); neu(); } }, "✓ erledigt"),
            h("button", { class: "klein", title: "Erledigt mit kurzer Notiz", onclick: async () => { const n = await eingabe(`„${st.titel}“ erledigt. Notiz dazu (z. B. bei wem, bis wann):`, ""); if (n !== null) { await versuch(() => A.schrittSetzen(a, st.id, true, n.trim())); neu(); } } }, "mit Notiz …"))) : null);
  }));
  box.append(klapp(`Ablauf (${A.fortschritt(a).erledigt} von ${a.schritte.length} Schritten)`, true, ablauf,
    darf && A.offen(a) ? h("button", { class: "klein", onclick: async () => { const t = await eingabe("Eigenen Schritt ergänzen", ""); if (t?.trim()) { await versuch(() => A.schrittDazu(a, t)); neu(); } } }, "+ eigenen Schritt ergänzen") : null));

  // Mengen und Kosten
  const tabelle = h("div");
  const kostenTabelle = k => {
    tabelle.innerHTML = "";
    anhaengen(tabelle, k.positionen.length ? h("table", { class: "tbl rechner" },
      h("tr", {}, h("th", {}, "Position"), h("th", { class: "re" }, "Menge"), h("th", { class: "re" }, "Satz"), h("th", { class: "re" }, "Summe")),
      ...k.positionen.map(p => h("tr", {}, h("td", {}, p.text), h("td", { class: "re" }, `${(+p.menge).toLocaleString("de-DE")} ${p.einheit}`), h("td", { class: "re" }, p.einheit === "pauschal" ? "" : eur(p.satz)), h("td", { class: "re" }, eur(p.summe)))),
      h("tr", { class: "summe" }, h("td", { colspan: 3 }, "Summe netto"), h("td", { class: "re" }, eur(k.netto))),
      h("tr", {}, h("td", { colspan: 3 }, `Umsatzsteuer ${k.ust} %`), h("td", { class: "re" }, eur(k.brutto - k.netto))),
      h("tr", { class: "summe" }, h("td", { colspan: 3 }, "Schätzwert brutto"), h("td", { class: "re" }, eur(k.brutto)))) : h("div", { class: "muted" }, v.felder.length ? "Noch keine Kosten: Mengen eintragen." : "Für diesen Ablauf fallen in der Regel keine Fremdkosten an."),
      k.merke ? h("div", { class: "hinweis" }, k.merke) : null);
  };
  const mengen = { ...(a.mengen || {}) };
  const speichereMengen = async () => { await versuch(() => A.aendern(a, { mengen: { ...mengen } })); neu(); };
  const vorschau = () => kostenTabelle(kostenRechnen({ ...a, mengen }));
  const felder = v.felder.map(fd => {
    let el;
    if (fd.typ === "wahl") el = h("select", { disabled: !darf || null, onchange: e => { mengen[fd.id] = e.target.value; vorschau(); speichereMengen(); } }, ...fd.optionen(s).map(o => h("option", { value: o.id, selected: o.id === mengen[fd.id] }, o.name)));
    else if (fd.typ === "mehrfach") el = h("div", { class: "haken" }, ...fd.optionen(s).map(o => h("label", { class: "check" }, h("input", { type: "checkbox", style: "width:auto", disabled: !darf || null, checked: (mengen[fd.id] || []).includes(o.id), onchange: e => { const set = new Set(mengen[fd.id] || []); e.target.checked ? set.add(o.id) : set.delete(o.id); mengen[fd.id] = [...set]; vorschau(); speichereMengen(); } }), " " + o.name)));
    else el = h("input", { type: fd.typ === "zahl" ? "number" : "text", step: "any", min: fd.typ === "zahl" ? 0 : null, value: mengen[fd.id] ?? "", disabled: !darf || null, oninput: e => { mengen[fd.id] = fd.typ === "zahl" ? e.target.value : e.target.value; vorschau(); }, onchange: speichereMengen });
    return h("div", { class: fd.typ === "mehrfach" || fd.typ === "text" ? "breit" : "" }, h("label", {}, fd.label + (fd.einheit ? ` (${fd.einheit})` : "")), el);
  });
  const ist = h("input", { type: "number", step: "any", value: a.istKosten ?? "", disabled: !darf || null, placeholder: "noch offen", onchange: async e => { await versuch(() => A.aendern(a, { istKosten: e.target.value === "" ? null : +e.target.value })); neu(); } });
  kostenTabelle(a.kosten || kostenRechnen(a));
  box.append(klapp(`Mengen und Kosten (${eur(a.kosten?.netto)} netto geschätzt${a.istKosten != null ? ", " + eur(a.istKosten) + " laut Rechnung" : ""})`, !!v.felder.length && (a.kosten?.netto || 0) === 0 ? true : false,
    felder.length ? h("div", { class: "mengenraster" }, ...felder) : null, tabelle,
    h("div", { class: "raster r2", style: "margin-top:8px" }, h("div", {}, h("label", {}, "Tatsächliche Kosten netto in € (nach Rechnung)"), ist), h("div", { class: "muted", style: "align-self:end" }, "Sätze sind Planungsannahmen, kein Angebot. Ändern: Menü Stab › Anforderungen und Kosten."))));

  // Ort, Lieferweg, Abhängigkeiten
  const weg = aktuell().wege?.get(a.id);
  const wegText = !a.ort?.lat ? "Kein Ort eingetragen: Karte, Lieferweg und Auswirkungen können nicht geprüft werden."
    : !weg ? "Weg wird geprüft, sobald die Lage neu berechnet ist."
    : weg.art === "ohneNetz" ? "Kein Straßenanschluss im Umkreis von 1,5 km in den Kartendaten."
    : weg.ursachen?.length && weg.ursachen.every(q => (a.hebtAuf || []).includes(q.e.id) || a.ort?.eintrag === q.e.id) ? "Der Ort ist die Sperrstelle selbst. Sie zu beseitigen ist der Auftrag dieser Aufgabe; beim Abschluss fragt das Programm, ob die Sperrung aufgehoben wird."
    : weg.art === "versperrt" || weg.art === "abgeschnitten" ? "ZUFAHRT VERSPERRT: siehe Hinweis oben."
    : weg.von ? `Weg von ${weg.von.name}: rund ${weg.nachherMin} Minuten, ${String(weg.km).replace(".", ",")} km${weg.art === "umweg" ? ` (Umweg, sonst ${weg.vorherMin} Minuten)` : ", frei"}.` : `Von außen erreichbar${weg.art === "umweg" ? `, Umweg rund ${weg.mehr} Minuten` : ""}. Für eine genaue Prüfung den Lieferanten oder Abfahrtsort eintragen.`;
  const andere = (await A.aufgabenDerLage(a.lageId)).filter(x => x.id !== a.id);
  const abhChips = h("div", { class: "zeile" }, ...(a.abhaengig || []).map(id => { const x = andere.find(y => y.id === id); return x ? h("span", { class: "ort-chip" }, h("a", { href: "#", onclick: e => { e.preventDefault(); aufgabeOeffnen(x.id); } }, `#${x.nr} ${x.titel.slice(0, 50)}`), ` · ${A.einheitName(A.einheitDer(x))} · ${A.standKurz(x)}`, darf ? h("button", { class: "ort-x", onclick: async () => { await versuch(() => A.aendern(a, { abhaengig: a.abhaengig.filter(y => y !== id) })); neu(); } }, "✕") : null) : null; }));
  const abhWahl = darf ? h("select", { onchange: async e => { if (!e.target.value) return; await versuch(() => A.aendern(a, { abhaengig: [...new Set([...(a.abhaengig || []), e.target.value])] })); neu(); } }, h("option", { value: "" }, "+ Aufgabe wählen, auf die diese wartet …"), ...A.ordnen(andere.filter(x => A.offen(x) && !(a.abhaengig || []).includes(x.id))).map(x => h("option", { value: x.id }, `#${x.nr} ${x.titel.slice(0, 70)} (${A.einheitName(A.einheitDer(x))})`))) : null;
  const betrifft = h("div", { class: "haken" }, ...EINHEITEN.filter(e => e.id !== A.einheitDer(a)).map(e => h("label", { class: "check" }, h("input", { type: "checkbox", style: "width:auto", disabled: !darf || null, checked: (a.betrifft || []).includes(e.id), onchange: async ev => { const set = new Set(a.betrifft || []); ev.target.checked ? set.add(e.id) : set.delete(e.id); await versuch(() => A.aendern(a, { betrifft: [...set] })); neu(); } }), " " + e.name)));
  box.append(klapp("Ort, Lieferweg, Abhängigkeiten", !a.ort?.lat && A.offen(a) && darf,
    h("div", { class: "raster r2" },
      h("div", {}, h("label", {}, "Ort der Aufgabe"), ortFeld({ wert: a.ort, gesperrt: !darf, onWahl: async o => { await versuch(() => A.aendern(a, { ort: o })); neu(); } }), a.ort?.ausText ? h("div", { class: "muted" }, "Ungefähre Lage, aus dem Text erkannt. Für genaue Wege bitte die Einrichtung oder Anschrift wählen.") : null),
      h("div", {}, h("label", {}, "Lieferung oder Anfahrt von (Lieferant, Betrieb, Standort)"), ortFeld({ wert: a.vonOrt, gesperrt: !darf, platzhalter: "Lieferant oder Abfahrtsort suchen …", onWahl: async o => { await versuch(() => A.aendern(a, { vonOrt: o, ...(o && !a.mengen?.partner && v.felder.some(f => f.id === "partner") ? { mengen: { ...a.mengen, partner: o.name } } : {}) })); neu(); } }))),
    h("div", { class: weg && ["versperrt", "abgeschnitten"].includes(weg.art) ? "alarm" : weg?.art === "umweg" ? "warnung" : "muted", style: "margin:6px 0" }, wegText),
    a.ort?.lat ? h("button", { class: "klein", onclick: () => window.stabsportal.zeige("karte", { aufgabe: a.id }) }, "Auf der Karte zeigen") : null,
    h("label", {}, "Wartet auf (Voraussetzungen)"), abhChips, abhWahl,
    h("label", {}, "Betrifft auch diese Einheiten (sie erhalten den Fortgang zur Kenntnis)"), betrifft));

  // Empfehlungen aus der Datenbasis
  const empf = empfehlungen(a);
  if (empf.length && A.offen(a)) box.append(klapp(`Empfehlungen und Ansprechstellen (${empf.length})`, false, ...empf.map(e => h("div", { class: "empf" + (e.luecke ? " luecke" : "") }, h("b", {}, e.titel), e.text ? h("div", {}, e.text) : null,
    e.zeilen?.length ? h("table", { class: "tbl" }, ...e.zeilen.map(z => h("tr", {}, h("td", {}, z.r?.kennung && z.r?._lat != null ? h("a", { href: "#", onclick: ev => { ev.preventDefault(); window.stabsportal.zeige("karte", { kennung: z.r.kennung }); } }, z.name) : z.name, h("div", { class: "muted" }, z.zusatz)), h("td", {}, z.ort), h("td", {}, z.telefon || h("span", { class: "luecke" }, "Telefon: Lücke")), h("td", { class: "re", style: "white-space:nowrap" }, z.dist != null ? z.dist.toFixed(1).replace(".", ",") + " km" : ""),
      h("td", {}, darf && z.r?._lat != null ? h("button", { class: "klein", title: "Als Lieferant oder Abfahrtsort übernehmen", onclick: async () => { await versuch(() => A.aendern(a, { vonOrt: { name: `${z.name}${z.ort ? ", " + z.ort : ""}`, lat: z.r._lat, lon: z.r._lon, kennung: z.r.kennung }, ...(v.felder.some(f => f.id === "partner") ? { mengen: { ...a.mengen, partner: z.name } } : {}) })); neu(); } }, "übernehmen") : null)))) : null)),
    h("button", { class: "klein", onclick: () => window.stabsportal.assistent?.(`Hinweise zu Aufgabe #${a.nr}`) }, "Assistent dazu fragen")));

  // Chronik
  const ev = A.chronik(a);
  box.append(klapp(`Chronik (${mz(ev.length, "Eintrag", "Einträge")})`, !A.offen(a), h("ol", { class: "zeitleiste" }, ...ev.map(e => h("li", { class: "zl-" + ({ start: "start", abschluss: "fertig", sachstand: "sachstand", schritt: "status", status: "status" }[e.art] || "info") },
    h("span", { class: "zl-zeit" }, datumZeit(e.zeit), h("small", {}, e.art === "start" ? "" : ` +${dauerText(b, e.zeit)}`)), h("span", { class: "zl-text" }, e.text, e.von ? h("span", { class: "muted" }, ` (${e.von})`) : null))))));
  return box;
}

// Kompakte Karte einer Aufgabe für Tafel und Listen
export function aufgabeKarte(a, { mitEinheit = true, ziehbar = false } = {}) {
  const hin = fuerAufgabe(a.id), rot = hin.some(x => x.stufe >= 3), gelb = hin.some(x => x.stufe === 2);
  const next = A.naechsterSchritt(a), darf = A.darfBearbeiten(a);
  const el = h("div", { class: `tk2 sz${a.schutzziel}${A.offen(a) ? "" : " erledigt"}${darf ? " eigen" : ""}${rot ? " rot" : ""}`, tabindex: "0", "data-id": a.id, draggable: ziehbar && darf ? "true" : null, onclick: e => { if (!e.target.closest("button")) aufgabeOeffnen(a.id); }, onkeydown: e => { if (e.key === "Enter") aufgabeOeffnen(a.id); } },
    h("div", { class: "tk2-kopf" }, h("b", {}, "#" + a.nr), h("span", { class: "badge b-sz" + a.schutzziel, title: SCHUTZZIELE[a.schutzziel] }, "SZ " + a.schutzziel), h("span", { class: "badge b-" + a.prio }, PRIO[a.prio]?.label || a.prio), mitEinheit ? einheitBadge(A.einheitDer(a), true) : null,
      rot ? h("span", { class: "badge hw-rot", title: hin.filter(x => x.stufe >= 3).map(x => x.titel).join("\n") }, "⚠ Hinweis") : gelb ? h("span", { class: "badge hw-gelb", title: hin.filter(x => x.stufe === 2).map(x => x.titel).join("\n") }, "! Hinweis") : null),
    h("div", { class: "tk2-titel" }, a.titel),
    schrittLeiste(a),
    h("div", { class: "tk2-fuss" }, A.offen(a) ? fristBadge(a.frist) : h("span", { class: "muted" }, a.erledigt ? `erledigt ${uhr(a.erledigt)}` : a.status), (a.kosten?.netto || 0) > 0 ? h("span", { class: "muted" }, eur(a.istKosten ?? a.kosten.netto)) : null, a.ort?.name ? h("span", { class: "muted tk2-ort", title: a.ort.name }, "📍 " + a.ort.name.slice(0, 26)) : null),
    darf && A.offen(a) && next ? h("button", { class: "klein tk2-next", title: "Nächsten Schritt als erledigt vermerken", onclick: async e => { e.stopPropagation(); await versuch(() => A.schrittSetzen(a, next.id, true)); } }, "✓ " + (next.kurz || next.titel)) : null);
  if (ziehbar && darf) el.addEventListener("dragstart", e => e.dataTransfer.setData("text/aufgabe", a.id));
  return el;
}
