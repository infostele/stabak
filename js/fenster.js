// Fenster und Bildschirmaufteilung: schwebende Fenster (verschieben, Größe ändern, einklappen, maximieren),
// verschiebbare Dialoge, frei anordenbare Kacheln (Reihenfolge, Breite, Höhe, ein- und ausblenden, auf- und
// zuklappen, als Fenster lösen), Tabellen mit eigenem Rollbereich in beide Richtungen, aufklappbare Karten.
// Jede Anordnung wird je Arbeitsplatz gespeichert.
import { h, lsGet, lsSet, debounce } from "./util.js";
import { einstellung, setzeEinstellung } from "./store.js";

// ---------------------------------------------------------------- Schwebende Fenster
const offene = new Map();
let zOben = 3000;
const lies = k => { try { return JSON.parse(lsGet(k) || "null"); } catch { return null; } };
const grenze = (v, min, max) => Math.max(min, Math.min(max, v));

export function fenster({ id, titel, inhalt = null, breite = 620, hoehe = null, klasse = "", onClose = null, fuss = null }) {
  let f = offene.get(id);
  if (f) { if (inhalt) f.setze(inhalt, fuss); if (titel) f.titel(titel); f.nachVorn(); if (f.el.classList.contains("zu")) f.klappen(false); return f; }
  const g = lies("fenster." + id) || {};
  const vw = window.innerWidth, vh = window.innerHeight, n = offene.size;
  const b = grenze(g.b || breite, 320, vw - 16), ht = g.h || hoehe;
  const titelEl = h("span", { class: "fenster-titel" }, titel || "");
  const koerper = h("div", { class: "fenster-inhalt" });
  const fussEl = h("div", { class: "fenster-fuss", hidden: true });
  const el = h("div", { class: "fenster " + klasse, "data-id": id, role: "dialog", "aria-label": titel || id });
  const merken = debounce(() => { if (el.classList.contains("max")) return; const r = el.getBoundingClientRect(); lsSet("fenster." + id, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top), b: Math.round(r.width), h: el.classList.contains("zu") ? (g.h || null) : Math.round(r.height), zu: el.classList.contains("zu") })); }, 200);
  const api = {
    el, koerper, id,
    titel: t => { titelEl.textContent = t; el.setAttribute("aria-label", t); },
    setze: (kind, fu = null) => { koerper.innerHTML = ""; if (kind) koerper.append(kind); fussEl.innerHTML = ""; fussEl.hidden = !fu; if (fu) fussEl.append(fu); },
    nachVorn: () => { el.style.zIndex = ++zOben; },
    klappen: zu => { el.classList.toggle("zu", zu ?? !el.classList.contains("zu")); merken(); },
    schliessen: () => { if (!offene.has(id)) return; offene.delete(id); beob.disconnect(); el.remove(); onClose?.(); },
  };
  const kopf = h("div", { class: "fenster-kopf", title: "Ziehen zum Verschieben, Doppelklick zum Maximieren" }, titelEl,
    h("button", { class: "fk", title: "Einklappen oder aufklappen", onclick: () => api.klappen() }, "▁"),
    h("button", { class: "fk", title: "Ganzer Bildschirm oder Fenster", onclick: () => { el.classList.toggle("max"); } }, "▢"),
    h("button", { class: "fk fk-zu", title: "Schließen", onclick: () => api.schliessen() }, "✕"));
  kopf.addEventListener("dblclick", e => { if (!e.target.closest("button")) el.classList.toggle("max"); });
  el.append(kopf, koerper, fussEl);
  el.style.width = b + "px"; if (ht) el.style.height = grenze(ht, 160, vh - 16) + "px";
  el.style.left = grenze(g.x ?? Math.max(8, vw - b - 28 - n * 26), 0, Math.max(0, vw - 120)) + "px";
  el.style.top = grenze(g.y ?? 76 + n * 26, 0, Math.max(0, vh - 60)) + "px";
  if (g.zu) el.classList.add("zu");
  ziehbar(kopf, el, merken);
  el.addEventListener("pointerdown", () => api.nachVorn(), true);
  el.addEventListener("keydown", e => { if (e.key === "Escape" && !e.target.closest("dialog")) { e.stopPropagation(); api.schliessen(); } });
  const beob = new ResizeObserver(merken); beob.observe(el);
  document.body.append(el);
  offene.set(id, api); api.setze(inhalt, fuss); api.nachVorn();
  return api;
}
export const fensterOffen = id => offene.get(id) || null;
export function alleFensterSchliessen() { for (const f of [...offene.values()]) f.schliessen(); }

// Element mit dem Griff verschieben (bleibt im sichtbaren Bereich)
function ziehbar(griff, el, fertig = () => {}) {
  griff.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.target.closest("button, input, select, textarea, a")) return;
    if (el.classList.contains("max")) return;
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    griff.setPointerCapture(e.pointerId);
    const zieh = ev => {
      el.style.left = grenze(ev.clientX - dx, 100 - r.width, window.innerWidth - 100) + "px";
      el.style.top = grenze(ev.clientY - dy, 0, window.innerHeight - 40) + "px";
      if (el.tagName === "DIALOG") { el.style.margin = "0"; el.style.position = "fixed"; }
    };
    const ende = () => { griff.removeEventListener("pointermove", zieh); griff.removeEventListener("pointerup", ende); griff.removeEventListener("pointercancel", ende); fertig(); };
    griff.addEventListener("pointermove", zieh); griff.addEventListener("pointerup", ende); griff.addEventListener("pointercancel", ende);
    e.preventDefault();
  });
}

// Jeder Dialog bekommt ein ✕ und lässt sich an der Überschrift verschieben
export function dialogeEinrichten() {
  const richte = d => {
    if (d.dataset.fertig) return; d.dataset.fertig = "1";
    if (!d.querySelector(".dlg-x")) d.prepend(h("button", { class: "dlg-x", type: "button", title: "Schließen", onclick: () => d.close() }, "✕"));
    const griff = d.querySelector("h3"); if (griff) { griff.classList.add("dlg-griff"); griff.title = "Ziehen zum Verschieben"; ziehbar(griff, d); }
  };
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches?.("dialog.dlg")) richte(n); }).observe(document.body, { childList: true });
}

// Tabellen: eigener Rollbereich (hoch/runter und links/rechts), Kopfzeile bleibt stehen
export function tabellenEinrichten(wurzel = document.body) {
  const huelle = () => { for (const t of wurzel.querySelectorAll("table.tbl:not(.rechner)")) { const p = t.parentElement; if (!p || p.classList.contains("tabellenbox") || p.classList.contains("chat-tabelle") || t.closest(".leaflet-container")) continue; const box = h("div", { class: "tabellenbox auto" }); t.replaceWith(box); box.append(t); } };
  const spaeter = debounce(huelle, 60);
  new MutationObserver(spaeter).observe(wurzel, { childList: true, subtree: true });
  huelle();
}

// Karten der Fachseiten auf- und zuklappen (Zustand je Überschrift gemerkt)
export function kartenKlappbar(wurzel) {
  const richte = () => {
    for (const k of wurzel.querySelectorAll(".karte:not([data-klapp]):not(.ebenen):not(.leer):not(.start)")) {
      const erst = k.firstElementChild; if (!erst) continue;
      const kopf = erst.matches("h2, h3") ? erst : erst.matches(".zeile") && erst.querySelector("h2, h3") ? erst : null;
      if (!kopf || k.children.length < 2) continue;
      k.dataset.klapp = "1";
      const text = (kopf.matches("h2, h3") ? kopf : kopf.querySelector("h2, h3")).textContent.replace(/\(.*?\)|\d+/g, "").trim().slice(0, 50);
      const schl = "karte.zu." + text;
      const knopf = h("button", { class: "klapp-knopf", type: "button", title: "Abschnitt auf- oder zuklappen" }, "▾");
      const setze = zu => { k.classList.toggle("zugeklappt", zu); knopf.textContent = zu ? "▸" : "▾"; };
      knopf.onclick = e => { e.stopPropagation(); const zu = !k.classList.contains("zugeklappt"); setze(zu); lsSet(schl, zu ? "1" : "0"); };
      (kopf.matches("h2, h3") ? kopf : kopf.querySelector("h2, h3")).prepend(knopf);
      if (lsGet(schl) === "1") setze(true);
    }
  };
  new MutationObserver(debounce(richte, 80)).observe(wurzel, { childList: true, subtree: true });
  richte();
}

// ---------------------------------------------------------------- Kacheln (eigene Bildschirmaufteilung)
// panels: [{ id, titel, breite (Spalten von 12), render: async koerper => {}, zahl: () => Zahl oder Text, hilfe }]
const BREITEN = [3, 4, 6, 8, 12];
export function kacheln(id, panels) {
  const schl = "layout." + id;
  const zustand = () => ({ reihenfolge: [], breite: {}, zu: {}, aus: {}, hoehe: {}, ...(einstellung(schl, null) || {}) });
  const sichern = z => setzeEinstellung(schl, z);
  const raster = h("div", { class: "kacheln2" });
  const teile = new Map();

  function ordnen() {
    const z = zustand();
    const reihe = [...z.reihenfolge.filter(x => teile.has(x)), ...panels.map(p => p.id).filter(x => !z.reihenfolge.includes(x))];
    for (const pid of reihe) {
      const t = teile.get(pid), p = t.p;
      t.el.hidden = !!z.aus[pid];
      t.el.style.gridColumn = `span ${z.breite[pid] || p.breite || 6}`;
      t.el.classList.toggle("zu", !!z.zu[pid]);
      t.koerper.style.height = z.hoehe[pid] ? z.hoehe[pid] + "px" : "";
      t.klappKnopf.textContent = z.zu[pid] ? "▸" : "▾";
      raster.append(t.el);
    }
  }
  async function fuellen(pid) {
    const t = teile.get(pid); if (!t || t.el.hidden) return;
    const neu = document.createDocumentFragment(), halter = h("div");
    try { await t.p.render(halter); } catch (e) { console.error(e); halter.append(h("div", { class: "alarm" }, "Fehler: " + e.message)); }
    while (halter.firstChild) neu.append(halter.firstChild);
    const oben = t.koerper.scrollTop;
    t.koerper.innerHTML = ""; t.koerper.append(neu); t.koerper.scrollTop = oben;
    const zahl = t.p.zahl?.();
    t.zahl.textContent = zahl == null || zahl === "" || zahl === 0 ? "" : zahl; t.zahl.hidden = !t.zahl.textContent;
    t.zahl.className = "kz-zahl" + (t.p.zahlKlasse?.() ? " " + t.p.zahlKlasse() : "");
    if (t.fenster) { const f = h("div"); try { await t.p.render(f); } catch {} t.fenster.setze(f); }
  }
  for (const p of panels) {
    const koerper = h("div", { class: "kachel2-inhalt" });
    const zahl = h("span", { class: "kz-zahl", hidden: true });
    const klappKnopf = h("button", { class: "kk", title: "Auf- oder zuklappen", onclick: () => { const z = zustand(); z.zu[p.id] = !z.zu[p.id]; sichern(z); ordnen(); } }, "▾");
    const kopf = h("header", { class: "kachel2-kopf", draggable: "true", title: "Am Titel ziehen, um die Kachel an eine andere Stelle zu legen" },
      h("span", { class: "kz-griff" }, "⠿"), h("h3", {}, p.titel), zahl, h("span", { class: "wachsen" }),
      h("button", { class: "kk", title: "Schmaler", onclick: () => breiter(p, -1) }, "⇤"), h("button", { class: "kk", title: "Breiter", onclick: () => breiter(p, 1) }, "⇥"),
      h("button", { class: "kk", title: "Als eigenes Fenster lösen (verschiebbar)", onclick: async () => { const f = h("div"); await p.render(f); const t = teile.get(p.id); t.fenster = fenster({ id: `kachel.${id}.${p.id}`, titel: p.titel, inhalt: f, breite: 560, hoehe: 520, onClose: () => { t.fenster = null; } }); } }, "⧉"),
      klappKnopf,
      h("button", { class: "kk", title: "Ausblenden (über „Ansicht anpassen“ wieder einblenden)", onclick: () => { const z = zustand(); z.aus[p.id] = true; sichern(z); ordnen(); } }, "✕"));
    const el = h("section", { class: "kachel2", "data-kachel": p.id }, kopf, koerper);
    kopf.addEventListener("dragstart", e => { if (e.target.closest("button")) { e.preventDefault(); return; } e.dataTransfer.setData("text/kachel", p.id); e.dataTransfer.effectAllowed = "move"; el.classList.add("zieht"); });
    kopf.addEventListener("dragend", () => { el.classList.remove("zieht"); raster.querySelectorAll(".ziel").forEach(x => x.classList.remove("ziel")); });
    el.addEventListener("dragover", e => { if (![...e.dataTransfer.types].includes("text/kachel")) return; e.preventDefault(); el.classList.add("ziel"); });
    el.addEventListener("dragleave", () => el.classList.remove("ziel"));
    el.addEventListener("drop", e => {
      const von = e.dataTransfer.getData("text/kachel"); el.classList.remove("ziel"); if (!von || von === p.id) return; e.preventDefault();
      const z = zustand(); const reihe = [...raster.children].map(x => x.dataset.kachel).filter(x => x !== von);
      reihe.splice(reihe.indexOf(p.id) + (e.offsetX > el.offsetWidth / 2 ? 1 : 0), 0, von); z.reihenfolge = reihe; sichern(z); ordnen();
    });
    new ResizeObserver(debounce(() => { if (el.hidden || el.classList.contains("zu") || !koerper.style.height) return; const z = zustand(); const px = Math.round(koerper.getBoundingClientRect().height); if (px > 40 && Math.abs((z.hoehe[p.id] || 0) - px) > 4) { z.hoehe[p.id] = px; sichern(z); } }, 300)).observe(koerper);
    teile.set(p.id, { p, el, koerper, zahl, klappKnopf, fenster: null });
  }
  function breiter(p, d) { const z = zustand(), akt = z.breite[p.id] || p.breite || 6; z.breite[p.id] = BREITEN[grenze(BREITEN.indexOf(akt) + d, 0, BREITEN.length - 1)] ?? akt; sichern(z); ordnen(); }

  // Knopf „Ansicht anpassen“: Kacheln ein- und ausblenden, Standard wiederherstellen
  const anpassen = h("button", { class: "klein", title: "Kacheln ein- und ausblenden, Standardanordnung", onclick: ev => {
    document.querySelector(".kachel-menue")?.remove();
    const z = zustand();
    const menue = h("div", { class: "kachel-menue" }, h("b", {}, "Was soll der Arbeitsplatz zeigen?"),
      ...panels.map(p => h("label", { class: "check" }, h("input", { type: "checkbox", checked: !z.aus[p.id], style: "width:auto", onchange: e => { const zz = zustand(); zz.aus[p.id] = !e.target.checked; sichern(zz); ordnen(); if (e.target.checked) fuellen(p.id); } }), " " + p.titel)),
      h("div", { class: "muted" }, "Kacheln am Titel ziehen, um sie umzustellen. ⇤ ⇥ ändern die Breite, die untere Kante die Höhe, ⧉ löst die Kachel als Fenster."),
      h("div", { class: "zeile" }, h("button", { class: "klein", onclick: () => { sichern({}); ordnen(); alle(); menue.remove(); } }, "Standard wiederherstellen"), h("button", { class: "klein primaer", onclick: () => menue.remove() }, "Fertig")));
    const r = ev.target.getBoundingClientRect(); menue.style.top = r.bottom + 6 + "px"; menue.style.right = Math.max(8, window.innerWidth - r.right) + "px";
    document.body.append(menue);
    setTimeout(() => document.addEventListener("pointerdown", function weg(e) { if (!menue.contains(e.target)) { menue.remove(); document.removeEventListener("pointerdown", weg); } }), 0);
  } }, "⚙ Ansicht anpassen");

  async function alle() { await Promise.all(panels.map(p => fuellen(p.id))); }
  ordnen();
  return { el: raster, anpassen, neu: pid => pid ? fuellen(pid) : alle(), ordnen };
}
