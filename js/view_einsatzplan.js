// Seite „Einsatzpläne“: Musterszenarien je Gewässer, Ort und Verbandsgemeinde.
// Links das Verzeichnis zum Auf- und Zuklappen, rechts der gewählte Plan in Kästen. Jeder Plan lässt sich als PDF speichern
// und seine Aufgaben lassen sich in die laufende Lage übernehmen.
import { h, toast, anhaengen, debounce, rueckfrage, dialog, mz, norm } from "./util.js";
import { DB } from "./datenbasis.js";
import { einstellung, setzeEinstellung, alle } from "./store.js";
import * as E from "./einsatzplan.js";
import { blockHtml, pdfErstellen } from "./pdf.js";
import * as PW from "./planungswerte.js";
import * as A from "./aufgabe.js";
import { aktiveLageId } from "./lagebuch.js";
import { PRIO, SCHUTZZIELE, EINHEITEN } from "./analyse.js";
import { kachel } from "./view_teile.js";

let box, liste = [], gewaehlt = null, plan = null, laeuft = 0;
const opt = () => ({ stufe: "hq100", tage: 2, einsatzkraefte: "", betroffene: "", ...(einstellung("einsatzplan.opt", null) || {}) });
const optSetzen = o => setzeEinstellung("einsatzplan.opt", { ...opt(), ...o });
const zahlOderLeer = v => v === "" || v == null || isNaN(+v) ? null : Math.max(0, +v);

export async function render(container, opts = {}) {
  box = container; box.innerHTML = "";
  if (!DB.geladen) { anhaengen(box, h("div", { class: "karte" }, h("div", { class: "alarm" }, "Die Datenbasis ist nicht geladen. ", h("button", { class: "klein", onclick: () => window.stabsportal.zeige("daten") }, "Datenbasis laden")))); return; }
  liste = E.katalog();
  gewaehlt = liste.find(e => e.id === (opts.id || einstellung("einsatzplan.auswahl", ""))) || null;
  plan = null;
  anhaengen(box, wahlKarte(), h("div", { id: "ep-plan" }), planungswerteKarte());
  if (gewaehlt) erstellen();
}
export function aktualisieren() {}

// ---------------------------------------------------------------- Verzeichnis und Einstellungen
function wahlKarte() {
  const zu = new Set(einstellung("einsatzplan.zu", null) || [...new Set(liste.map(e => e.gruppe))].filter(g => g !== (gewaehlt?.gruppe || "Hochwasser Sieg")));
  const merken = () => setzeEinstellung("einsatzplan.zu", [...zu]);
  const gruppen = [...new Set(liste.map(e => e.gruppe))];
  const baum = h("ul", { class: "baum ep-baum" });
  const zeichne = (filter = "") => {
    baum.innerHTML = "";
    const f = norm(filter);
    for (const g of gruppen) {
      const eintraege = liste.filter(e => e.gruppe === g && (!f || norm(e.titel + " " + g).includes(f)));
      if (!eintraege.length) continue;
      const li = h("li", { class: zu.has(g) && !f ? "zu" : "" });
      const auf = h("button", { class: "baum-auf", type: "button", title: "Auf- oder zuklappen", onclick: () => { const jetztZu = !li.classList.contains("zu"); li.classList.toggle("zu", jetztZu); auf.textContent = jetztZu ? "▸" : "▾"; if (jetztZu) zu.add(g); else zu.delete(g); merken(); } }, zu.has(g) && !f ? "▸" : "▾");
      li.append(h("div", { class: "baum-zeile", onclick: e => { if (e.target !== auf) auf.click(); }, style: "cursor:pointer" }, auf, h("div", { class: "baum-text" }, h("b", {}, g), h("span", { class: "muted" }, mz(eintraege.length, "Szenario", "Szenarien")))),
        h("ul", {}, ...eintraege.map(e => h("li", {}, h("button", { type: "button", class: "ep-eintrag" + (gewaehlt?.id === e.id ? " aktiv" : ""), "data-id": e.id, onclick: () => waehlen(e) }, e.titel.replace(g + ", ", "").replace(g + " ", ""), e.umfang ? h("span", { class: "muted" }, " · " + e.umfang) : null)))));
      baum.append(li);
    }
    if (!baum.children.length) baum.append(h("li", { class: "muted", style: "padding:8px" }, "Kein Szenario gefunden."));
  };
  zeichne();
  const suche = h("input", { type: "search", placeholder: "Ort, Gewässer oder Ereignis suchen", oninput: debounce(() => zeichne(suche.value), 150) });
  const leiste = h("div", { class: "baum-leiste" },
    h("button", { type: "button", onclick: () => { zu.clear(); merken(); zeichne(suche.value); } }, "▾ alles aufklappen"),
    h("button", { type: "button", onclick: () => { gruppen.forEach(g => zu.add(g)); merken(); zeichne(suche.value); } }, "▸ alles zuklappen"),
    h("span", { class: "muted" }, mz(liste.length, "Musterszenario", "Musterszenarien")));
  return h("div", { class: "karte" },
    h("h3", { style: "margin-top:0" }, "Musterszenario wählen"),
    h("p", { class: "muted", style: "margin-top:0" }, "Jedes Szenario wird aus der Datenbasis für den gewählten Ort berechnet: Lage je Ort, Aufgaben je Stabseinheit, Versorgungspunkte, Kräfte, Bedarf und Kontakte. Musterpläne dienen der Vorbereitung und sind kein Lagebild."),
    h("div", { class: "ep-wahl" }, h("div", {}, suche, leiste, baum), h("div", { id: "ep-einstellungen" }, einstellungen())));
}

function einstellungen() {
  const o = opt();
  if (!gewaehlt) return h("div", { class: "hinweis" }, "Links ein Szenario wählen. Die Gruppen lassen sich auf- und zuklappen. Beispiel: Hochwasser Sieg › Betzdorf.");
  const stufe = h("select", { onchange: () => { optSetzen({ stufe: stufe.value }); erstellen(); } }, ...Object.entries(E.STUFEN).map(([k, v]) => h("option", { value: k, selected: k === o.stufe || null }, v)));
  const tage = h("input", { type: "number", min: 1, max: 30, value: o.tage, style: "width:90px", onchange: () => { optSetzen({ tage: Math.max(1, +tage.value || 1) }); erstellen(); } });
  const kraefte = h("input", { type: "number", min: 0, value: o.einsatzkraefte, placeholder: "offen", style: "width:110px", onchange: () => { optSetzen({ einsatzkraefte: kraefte.value }); erstellen(); } });
  const betr = h("input", { type: "number", min: 0, value: o.betroffene, placeholder: "aus Daten", style: "width:110px", onchange: () => { optSetzen({ betroffene: betr.value }); erstellen(); } });
  const gruppe = liste.filter(e => e.gruppe === gewaehlt.gruppe);
  return h("div", {},
    h("div", { class: "ep-titel" }, gewaehlt.titel),
    h("div", { class: "ep-felder" },
      gewaehlt.art === "hq" ? h("label", {}, "Ausmaß", stufe) : null,
      h("label", {}, "Dauer in Tagen", tage),
      h("label", { title: "Zahl der eingesetzten Kräfte für die Verpflegung. Ohne Eingabe rechnet der Plan ein Beispiel für 100 Kräfte." }, "Einsatzkräfte", kraefte),
      h("label", { title: "Nur ausfüllen, wenn der Stab eine eigene Zahl ansetzen will. Sonst nimmt der Plan die Schätzung aus den Daten." }, "Betroffene (eigene Zahl)", betr)),
    h("div", { id: "ep-kennzahlen" }),
    h("div", { class: "zeile", style: "margin-top:10px" },
      h("button", { class: "primaer", id: "ep-pdf", onclick: () => plan && pdfErstellen(E.planDok(plan)) }, "PDF dieses Plans"),
      h("button", { id: "ep-uebernehmen", onclick: uebernehmen, title: "Aufgaben der eigenen Einheit anlegen, die übrigen als Vorschlag an die zuständigen Einheiten senden" }, "Aufgaben in die laufende Lage übernehmen"),
      h("button", { onclick: () => alleDerGruppe(gruppe), title: "Für jedes Szenario dieser Gruppe ein PDF erzeugen und speichern" }, `Alle ${gruppe.length} PDFs der Gruppe „${gewaehlt.gruppe}“`)));
}

function waehlen(e) {
  gewaehlt = e; setzeEinstellung("einsatzplan.auswahl", e.id);
  box.querySelectorAll(".ep-eintrag").forEach(b => b.classList.toggle("aktiv", b.dataset.id === e.id));
  const ziel = box.querySelector("#ep-einstellungen"); if (ziel) { ziel.innerHTML = ""; ziel.append(einstellungen()); }
  erstellen();
}

// ---------------------------------------------------------------- Plan berechnen und zeigen
async function erstellen() {
  if (!gewaehlt) return;
  const ziel = box.querySelector("#ep-plan"), nr = ++laeuft, o = opt();
  if (!ziel) return;
  ziel.innerHTML = ""; ziel.append(h("div", { class: "karte" }, h("div", { class: "muted" }, "Der Plan wird berechnet …")));
  await new Promise(r => setTimeout(r, 20));
  try {
    const p = await E.planErstellen(gewaehlt, { stufe: o.stufe, tage: o.tage, einsatzkraefte: zahlOderLeer(o.einsatzkraefte), betroffene: zahlOderLeer(o.betroffene) });
    if (nr !== laeuft || !box.isConnected) return;
    plan = p; zeigen(ziel);
  } catch (e) { console.error(e); if (nr === laeuft) { ziel.innerHTML = ""; ziel.append(h("div", { class: "karte" }, h("div", { class: "alarm" }, "Der Plan konnte nicht berechnet werden: " + e.message))); } }
}

function zeigen(ziel) {
  const z = plan.zahlen, kz = box.querySelector("#ep-kennzahlen");
  if (kz) { kz.innerHTML = ""; kz.append(h("div", { class: "kacheln" },
    kachel(z.einwohner.toLocaleString("de-DE"), mz(plan.orte.length, "Ort", "Orte") + ", Einwohner im Gebiet"),
    plan.art === "hq" ? kachel(z.gefahrEw.toLocaleString("de-DE"), "Einwohner in der Gefahrenfläche (Schätzung)", z.gefahrEw ? "rot" : "") : kachel(z.ue80.toLocaleString("de-DE"), "Menschen über 80 Jahre (Schätzung)"),
    z.unterkunft ? kachel(z.unterkunft.toLocaleString("de-DE"), "Plätze in Betreuungsstellen (Annahme)", "gelb") : null,
    kachel(plan.aufgaben.length, `Aufgaben, davon ${plan.aufgaben.filter(x => x.prio === "sofort").length} sofort`),
    kachel(plan.kontakte.length, "Kontakte mit Telefon oder E-Mail"),
    kachel(plan.luecken.length, "Lücken, vorher zu schließen", plan.luecken.length ? "gelb" : ""))); }
  ziel.innerHTML = "";
  const dok = E.planDok(plan), abschnitte = [];
  let akt = null; const vorab = [];
  for (const b of dok.bloecke) { if (b.h != null && (b.stufe || 2) === 1) { akt = { titel: b.h, bloecke: akt ? [] : [...vorab] }; abschnitte.push(akt); } else if (akt) akt.bloecke.push(b); else vorab.push(b); }
  for (const a of abschnitte) {
    const karte = h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, a.titel));
    if (/^4 /.test(a.titel)) karte.append(aufgabenBaum());
    else for (const b of a.bloecke) { const el = blockHtml(b); if (el) karte.append(b.tabelle ? h("div", { class: "tabellenbox" }, el) : el); }
    ziel.append(karte);
  }
}

// Aufgaben je Einheit als Verzeichnis: Einheit › Aufgabe › Beschreibung
function aufgabenBaum() {
  const meine = A.meineEinheit(), wurzel = h("ul", { class: "baum" });
  for (const x of plan.jeEinheit) {
    const li = h("li", { class: meine && x.einheit.id !== meine ? "zu" : "" });
    const auf = h("button", { class: "baum-auf", type: "button", title: "Auf- oder zuklappen", onclick: () => { const jetztZu = !li.classList.contains("zu"); li.classList.toggle("zu", jetztZu); auf.textContent = jetztZu ? "▸" : "▾"; } }, li.classList.contains("zu") ? "▸" : "▾");
    li.append(h("div", { class: "baum-zeile" }, auf, h("span", { class: "baum-marke phase", style: `background:${x.einheit.farbe};border-color:${x.einheit.farbe}` }, String(x.aufgaben.length)),
      h("div", { class: "baum-text" }, h("b", {}, x.einheit.name + (x.einheit.id === meine ? " (Ihre Einheit)" : "")), h("span", { class: "muted" }, `${mz(x.aufgaben.length, "Aufgabe", "Aufgaben")}, davon ${x.aufgaben.filter(y => y.prio === "sofort").length} sofort`)),
      h("div", { class: "baum-knoepfe" }, h("button", { type: "button", onclick: () => uebernehmen(null, [x.einheit.id]), title: "Nur die Aufgaben dieser Einheit in die laufende Lage übernehmen" }, "übernehmen"))),
      h("ul", {}, ...x.aufgaben.map(y => {
        const kind = h("li", { class: "zu" }), hat = !!y.beschreibung;
        const a2 = h("button", { class: "baum-auf", type: "button", disabled: !hat || null, onclick: () => { const jetztZu = !kind.classList.contains("zu"); kind.classList.toggle("zu", jetztZu); a2.textContent = jetztZu ? "▸" : "▾"; } }, "▸");
        kind.append(h("div", { class: "baum-zeile" }, a2, h("span", { class: "badge b-sz" + y.schutzziel, title: SCHUTZZIELE[y.schutzziel] }, String(y.schutzziel)),
          h("div", { class: "baum-text" }, h("b", {}, y.titel), h("span", { class: "muted" }, `${PRIO[y.prio]?.label || y.prio}${y.herkunft === "Einsatzplan" ? " · aus den Daten dieses Ortes" : " · Regelwerk"}`))),
          hat ? h("ul", {}, h("li", {}, h("div", { class: "baum-blatt info" }, y.beschreibung))) : null);
        return kind;
      })));
    wurzel.append(li);
  }
  const alle = zuSetzen => wurzel.querySelectorAll("li").forEach(li => { if (!li.querySelector(":scope > ul")) return; li.classList.toggle("zu", zuSetzen); const b = li.querySelector(":scope > .baum-zeile > .baum-auf"); if (b) b.textContent = zuSetzen ? "▸" : "▾"; });
  return h("div", {},
    h("p", { class: "muted", style: "margin-top:0" }, "Aufgaben, die bei diesem Ereignis mit hoher Wahrscheinlichkeit anfallen, geordnet nach Schutzziel und Zeitfenster. Die Zahl im Kreis ist das Schutzziel."),
    h("div", { class: "baum-leiste" }, h("button", { type: "button", onclick: () => alle(false) }, "▾ alles aufklappen"), h("button", { type: "button", onclick: () => alle(true) }, "▸ alles zuklappen")),
    wurzel);
}

// ---------------------------------------------------------------- Übernahme in die laufende Lage
async function uebernehmen(_ereignis = null, nurEinheiten = null) {
  if (!plan) return;
  if (!aktiveLageId()) { toast("Keine Lage aktiv. Bitte oben zuerst eine Lage anlegen oder wählen.", "warn", 7000); return; }
  if (!A.meineEinheit()) { toast("Bitte zuerst oben rechts die eigene Stabseinheit festlegen.", "warn", 7000); return; }
  let einheiten = nurEinheiten;
  if (!einheiten) {
    const haken = plan.jeEinheit.map(x => { const c = h("input", { type: "checkbox", style: "width:auto" }); c.checked = true; return { id: x.einheit.id, el: h("label", { class: "check" }, c, ` ${x.einheit.name} (${x.aufgaben.length})`), c }; });
    const wahl = await dialog("Aufgaben des Plans übernehmen", h("div", {},
      h("p", {}, `Plan: ${plan.titel}`),
      h("p", { class: "muted" }, "Aufgaben Ihrer eigenen Einheit werden angelegt. Alle anderen gehen als Vorschlag an die zuständige Einheit, die annimmt oder ablehnt."),
      ...haken.map(x => x.el)), [{ text: "Abbrechen", value: "" }, { text: "Übernehmen", value: "ja", class: "primaer" }]);
    if (wahl !== "ja") return;
    einheiten = haken.filter(x => x.c.checked).map(x => x.id);
    if (!einheiten.length) return;
  } else if (!await rueckfrage(`${mz(plan.aufgaben.filter(x => einheiten.includes(x.einheit)).length, "Aufgabe", "Aufgaben")} der Einheit „${EINHEITEN.find(u => u.id === einheiten[0])?.name}“ in die laufende Lage übernehmen?`, { ja: "Übernehmen", nein: "Abbrechen" })) return;
  try {
    // Was aus einem Plan schon in der Lage steht, wird nicht doppelt angelegt
    const lageId = aktiveLageId(), vorhanden = new Set([...(await alle("aufgabe", lageId)), ...(await alle("anfrage", lageId))].map(x => x.titel));
    const alleAufgaben = E.planAufgaben(plan, einheiten), neu = alleAufgaben.filter(x => !vorhanden.has(x.titel)), doppelt = alleAufgaben.length - neu.length;
    if (!neu.length) { toast("Diese Aufgaben stehen bereits in der laufenden Lage. Nichts übernommen.", "info", 7000); return; }
    const r = await A.vorschlaegeUebernehmen(neu, { quelle: "Einsatzplan" });
    toast(A.uebernahmeText(r) + (doppelt ? `. ${mz(doppelt, "Aufgabe war", "Aufgaben waren")} schon vorhanden und wurden übersprungen.` : ""), "ok", 9000);
  } catch (e) { toast(e.message, "warn", 8000); }
}

// ---------------------------------------------------------------- Alle PDFs einer Gruppe
async function alleDerGruppe(gruppe) {
  if (!await rueckfrage(`${gruppe.length} PDFs erzeugen und speichern? Der Browser fragt möglicherweise, ob mehrere Dateien gespeichert werden dürfen.`, { ja: "Erzeugen", nein: "Abbrechen" })) return;
  const o = opt(); let fertig = 0;
  for (const e of gruppe) {
    try { const p = await E.planErstellen(e, { stufe: o.stufe, tage: o.tage, einsatzkraefte: zahlOderLeer(o.einsatzkraefte), betroffene: null }); await pdfErstellen(E.planDok(p)); fertig++; }
    catch (err) { console.error(err); toast(`${e.titel}: ${err.message}`, "warn", 8000); }
    await new Promise(r => setTimeout(r, 350));
  }
  toast(`${fertig} von ${gruppe.length} PDFs erzeugt.`, "ok", 8000);
}

function planungswerteKarte() {
  return h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Planungswerte für den Versorgungsbedarf"), h("div", { id: "ep-planungswerte" }, planungswerteTabelle()));
}
function planungswerteTabelle() {
  return PW.tabelle({ nachAenderung: () => { const k = box.querySelector("#ep-planungswerte"); if (k) { k.innerHTML = ""; k.append(planungswerteTabelle()); } erstellen(); } });
}
