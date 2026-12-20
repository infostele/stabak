// Größe mit der Maus ändern. Überall dieselbe Bedienung:
//   Kasten:      rechter Rand = Breite, unterer Rand = Höhe, Ecke unten rechts = beides
//   Fenster:     alle vier Ränder und alle vier Ecken
//   Rollbereich: (Tabelle, Liste, Schichtraster) unterer Rand = Höhe
//   Spalte:      (Aufgabentafel, Seitenleiste der Karte) seitlicher Rand = Breite
// Doppelklick auf eine Ziehstelle zeigt den ganzen Inhalt beziehungsweise stellt die Standardbreite wieder her.
// Ein Ziehvorgang hängt am Browserfenster, nicht an der Ziehstelle: Er läuft weiter, auch wenn die Seite
// währenddessen neu zeichnet. Die Größe wird schon während des Ziehens gemerkt.
import { h, lsGet, lsSet, debounce } from "./util.js";

const grenze = (v, min, max) => Math.max(min, Math.min(max, v));

// Kleines Schild am Mauszeiger: zeigt beim Ziehen die aktuelle Größe
let schild = null;
function schildZeigen(text, x, y) {
  if (!schild) { schild = h("div", { class: "zieh-schild" }); document.body.append(schild); }
  schild.textContent = text;
  schild.style.left = Math.max(4, Math.min(window.innerWidth - 250, x + 16)) + "px";
  schild.style.top = Math.max(4, Math.min(window.innerHeight - 40, y + 18)) + "px";
}
function schildWeg() { schild?.remove(); schild = null; }

// Gemeinsamer Ablauf: bewege(dx, dy, ereignis) läuft bei jeder Mausbewegung, ende() beim Loslassen
export function zug(e, { bewege, ende = null, cursor = "nwse-resize" }) {
  if (e.button != null && e.button !== 0) return false;
  e.preventDefault(); e.stopPropagation();
  const x0 = e.clientX, y0 = e.clientY, wurzel = document.documentElement;
  wurzel.classList.add("zieht-groesse"); wurzel.style.setProperty("--zieh-cursor", cursor);
  let fertig = false;
  const zieh = ev => { if (fertig) return; ev.preventDefault(); bewege(ev.clientX - x0, ev.clientY - y0, ev); };
  const schluss = () => {
    if (fertig) return; fertig = true;
    window.removeEventListener("pointermove", zieh, true); window.removeEventListener("pointerup", schluss, true);
    window.removeEventListener("pointercancel", schluss, true); window.removeEventListener("blur", schluss);
    wurzel.classList.remove("zieht-groesse"); wurzel.style.removeProperty("--zieh-cursor"); schildWeg(); ende?.();
  };
  window.addEventListener("pointermove", zieh, true); window.addEventListener("pointerup", schluss, true);
  window.addEventListener("pointercancel", schluss, true); window.addEventListener("blur", schluss);
  return true;
}

// ---------------------------------------------------------------- Kästen
// el = Kasten in einer Fläche mit zwölf Spalten, koerper = sein Inhalt.
// spanne() liefert die aktuelle Breite in Zwölfteln, merke({ spanne, hoehe }) speichert Teile davon.
// hoehe: Zahl in Pixeln, "alles" (ganzen Inhalt zeigen) oder null (Standard).
export function groesseGriff(el, koerper, { spanne, merke, min = 2 }) {
  const raster = () => { const fl = el.parentElement, st = getComputedStyle(fl), luecke = parseFloat(st.columnGap) || 0; return { luecke, spalte: Math.max(20, (fl.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) + luecke) / 12) }; };
  const setzeSpanne = sp => { sp = grenze(Math.round(sp), min, 12); el.style.gridColumn = `span ${sp}`; return sp; };
  const setzeHoehe = ho => {
    if (ho === "alles") { koerper.style.height = ""; koerper.style.maxHeight = "none"; }
    else if (ho) { koerper.style.height = Math.max(60, Math.round(ho)) + "px"; koerper.style.maxHeight = "none"; }
    else { koerper.style.height = ""; koerper.style.maxHeight = ""; }
  };
  const griff = (art, titel, cursor) => {
    const g = h("div", { class: `groesse-griff gg-${art}`, title: titel });
    g.addEventListener("pointerdown", e => {
      const r = el.getBoundingClientRect(), kr = koerper.getBoundingClientRect(), { luecke, spalte } = raster();
      let sp = spanne(), ho = null;
      const sichern = () => merke({ ...(art !== "u" ? { spanne: sp } : {}), ...(ho ? { hoehe: ho } : {}) });
      const zwischendurch = debounce(sichern, 350);
      el.classList.add("groesse-aendern");
      zug(e, { cursor,
        bewege: (dx, dy, ev) => {
          if (art !== "u") sp = setzeSpanne((r.width + dx + luecke) / spalte);
          if (art !== "r" && (ho || Math.abs(dy) > 3)) { ho = Math.max(60, Math.round(kr.height + dy)); setzeHoehe(ho); }
          schildZeigen(art === "u" ? `Höhe ${ho || Math.round(kr.height)} px` : `Breite ${sp} von 12${ho ? ` · Höhe ${ho} px` : ""}`, ev.clientX, ev.clientY);
          zwischendurch();
        },
        ende: () => { el.classList.remove("groesse-aendern"); sichern(); } });
    });
    g.addEventListener("dblclick", e => { e.preventDefault(); e.stopPropagation(); setzeHoehe("alles"); merke({ hoehe: "alles" }); });
    el.append(g);
    return g;
  };
  griff("r", "Am rechten Rand ziehen: Kasten breiter oder schmaler. Doppelklick: ganzen Inhalt zeigen.", "ew-resize");
  griff("u", "Am unteren Rand ziehen: Kasten höher oder niedriger. Doppelklick: ganzen Inhalt zeigen.", "ns-resize");
  griff("e", "An der Ecke ziehen: Breite und Höhe zugleich. Doppelklick: ganzen Inhalt zeigen.", "nwse-resize");
  return {
    spanne,
    anwenden: (sp, ho) => { setzeSpanne(sp); setzeHoehe(ho || null); },
    setzeSpanne: sp => { sp = setzeSpanne(sp); merke({ spanne: sp }); return sp; },
    hoeher: d => { const ho = Math.max(60, Math.round(koerper.getBoundingClientRect().height + d)); setzeHoehe(ho); merke({ hoehe: ho }); },
    allesZeigen: () => { setzeHoehe("alles"); merke({ hoehe: "alles" }); },
  };
}

// Menü „Größe“ am Kastenkopf: dieselben Möglichkeiten ohne Ziehen, damit die Größe in jedem Fall änderbar ist
export function groesseMenue(anker, api) {
  document.querySelector(".kachel-menue")?.remove();
  const breiten = [[3, "¼"], [4, "⅓"], [6, "½"], [8, "⅔"], [9, "¾"], [12, "ganz"]];
  const knoepfe = breiten.map(([n, t]) => h("button", { type: "button", class: n === api.spanne() ? "an" : "", title: `${n} von 12 Spalten`, onclick: () => { api.setzeSpanne(n); knoepfe.forEach((b, i) => b.classList.toggle("an", breiten[i][0] === n)); } }, t));
  const menue = h("div", { class: "kachel-menue groesse-menue" }, h("b", {}, "Größe dieses Kastens"),
    h("div", { class: "gm-zeile" }, h("span", { class: "gm-name" }, "Breite"), h("div", { class: "umschalter klein" }, ...knoepfe)),
    h("div", { class: "gm-zeile" }, h("span", { class: "gm-name" }, "Höhe"),
      h("button", { class: "klein", type: "button", onclick: () => api.hoeher(-140) }, "− niedriger"),
      h("button", { class: "klein", type: "button", onclick: () => api.hoeher(140) }, "+ höher"),
      h("button", { class: "klein", type: "button", title: "Der Kasten wird so hoch wie sein Inhalt, nichts muss mehr gerollt werden", onclick: () => api.allesZeigen() }, "alles zeigen")),
    h("div", { class: "gm-zeile" },
      api.gross ? h("button", { class: "klein", type: "button", title: "Den Kasten als eigenes Fenster über den ganzen Bildschirm öffnen", onclick: () => { menue.remove(); api.gross(); } }, "▢ Ganzer Bildschirm") : null,
      h("button", { class: "klein", type: "button", onclick: () => { api.standard(); menue.remove(); } }, "Standardgröße")),
    h("div", { class: "muted gm-tipp" }, "Mit der Maus: am rechten Rand ziehen für die Breite, am unteren Rand für die Höhe, an der Ecke unten rechts für beides. Doppelklick auf Rand oder Ecke zeigt den ganzen Inhalt."));
  const r = anker.getBoundingClientRect();
  Object.assign(menue.style, { position: "fixed", top: Math.min(r.bottom + 6, window.innerHeight - 300) + "px", right: Math.max(8, window.innerWidth - r.right) + "px", zIndex: 5000 });
  document.body.append(menue);
  setTimeout(() => document.addEventListener("pointerdown", function zu(e) { if (!menue.isConnected) return document.removeEventListener("pointerdown", zu); if (!menue.contains(e.target)) { menue.remove(); document.removeEventListener("pointerdown", zu); } }), 0);
  return menue;
}

// ---------------------------------------------------------------- Fenster: alle Ränder und Ecken
const FZ = { n: "ns-resize", s: "ns-resize", o: "ew-resize", w: "ew-resize", no: "nesw-resize", sw: "nesw-resize", nw: "nwse-resize", so: "nwse-resize" };
export function fensterGriffe(el, fertig = () => {}, { minB = 320, minH = 160 } = {}) {
  for (const k of Object.keys(FZ)) {
    const g = h("div", { class: `fz fz-${k}`, title: "Ziehen: Größe des Fensters ändern" });
    g.addEventListener("pointerdown", e => {
      if (el.classList.contains("max") || el.classList.contains("zu")) return;
      const r = el.getBoundingClientRect();
      zug(e, { cursor: FZ[k],
        bewege: (dx, dy, ev) => {
          let l = r.left, t = r.top, b = r.width, ho = r.height;
          if (k.includes("o")) b = grenze(r.width + dx, minB, Math.max(minB, window.innerWidth - r.left));
          if (k.includes("w")) { b = grenze(r.width - dx, minB, Math.max(minB, r.right)); l = r.right - b; }
          if (k.includes("s")) ho = grenze(r.height + dy, minH, Math.max(minH, window.innerHeight - r.top));
          if (k.includes("n")) { ho = grenze(r.height - dy, minH, Math.max(minH, r.bottom)); t = r.bottom - ho; }
          Object.assign(el.style, { left: Math.round(l) + "px", top: Math.round(t) + "px", width: Math.round(b) + "px", height: Math.round(ho) + "px" });
          schildZeigen(`${Math.round(b)} × ${Math.round(ho)} px`, ev.clientX, ev.clientY);
        },
        ende: fertig });
    });
    el.append(g);
  }
}

// ---------------------------------------------------------------- Rollbereiche: Höhe am unteren Rand
// Die Ziehstelle sitzt als schmale Leiste direkt unter dem Bereich. schl = Schlüssel zum Merken (oder null).
export function hoehenGriff(box, schl = null) {
  if (box._hoehenGriff?.isConnected) return box._hoehenGriff;
  const setze = v => {
    if (v === "alles") { box.style.height = "auto"; box.style.maxHeight = "none"; }
    else if (v) { box.style.height = v + "px"; box.style.maxHeight = "none"; }
    else { box.style.height = ""; box.style.maxHeight = ""; }
  };
  const gemerkt = schl ? lsGet(schl) : null;
  if (gemerkt) setze(gemerkt === "alles" ? "alles" : +gemerkt || null);
  const g = h("div", { class: "hoehen-griff", title: "Am Rand ziehen: Bereich höher oder niedriger. Doppelklick: ganzen Inhalt zeigen, noch ein Doppelklick: Standardhöhe." }, h("span"));
  g.addEventListener("pointerdown", e => {
    const r = box.getBoundingClientRect(); let ho = null;
    zug(e, { cursor: "ns-resize",
      bewege: (dx, dy, ev) => { ho = Math.max(80, Math.round(r.height + dy)); setze(ho); schildZeigen(`Höhe ${ho} px`, ev.clientX, ev.clientY); },
      ende: () => { if (ho && schl) lsSet(schl, String(ho)); } });
  });
  g.addEventListener("dblclick", e => { e.preventDefault(); const alles = box.style.height === "auto"; setze(alles ? null : "alles"); if (schl) lsSet(schl, alles ? "" : "alles"); });
  box.classList.add("hat-hg"); box.after(g); box._hoehenGriff = g;
  return g;
}

// Alle Rollbereiche einer Fläche bekommen die Ziehstelle, auch später gezeichnete
const ROLLBEREICHE = ".tabellenbox, .plan-raster, pre.text, .ep-baum, .versionen";
export function hoehenGriffeEinrichten(wurzel = document.body) {
  const richte = () => {
    const zaehler = {};
    for (const box of wurzel.querySelectorAll(ROLLBEREICHE)) {
      if (box.closest(".leaflet-container, .asst-msg, dialog, .ohne-hg") || box.classList.contains("hoch")) continue;
      const eltern = box.parentElement; if (!eltern) continue;
      const anz = getComputedStyle(eltern).display; if (/flex|grid/.test(anz) && !eltern.classList.contains("kasten-inhalt")) continue;   // in Zeilen und Rastern würde die Leiste die Anordnung stören
      const seite = box.closest("[data-seite]")?.dataset.seite || box.closest(".fenster")?.dataset.id || "x";
      const kasten = box.closest(".kasten, .kachel2"), ort = kasten?.dataset.kasten || kasten?.dataset.kachel || "";
      const art = box.classList[0] || box.tagName.toLowerCase(), basis = `${seite}.${ort}.${art}`;
      zaehler[basis] = (zaehler[basis] || 0) + 1;
      hoehenGriff(box, `hoehe.${basis}.${zaehler[basis]}`);
    }
    for (const g of wurzel.querySelectorAll(".hoehen-griff")) if (!g.previousElementSibling?.classList.contains("hat-hg") || g.previousElementSibling._hoehenGriff !== g) g.remove();
  };
  const spaeter = debounce(richte, 120);
  new MutationObserver(spaeter).observe(wurzel, { childList: true, subtree: true });
  richte();
}

// ---------------------------------------------------------------- Spalten und Seitenleisten: Breite am seitlichen Rand
// setze(b) wendet die Breite an, zurueck() stellt den Standard wieder her. seite "rechts" oder "links" = Rand, an dem gezogen wird.
export function breitenGriff(el, { schl = null, min = 200, max = 1600, seite = "rechts", klasse = null, wo = el, setze = b => { el.style.flex = `0 0 ${b}px`; el.style.width = b + "px"; }, zurueck = () => { el.style.flex = ""; el.style.width = ""; }, nachher = null }) {
  const gemerkt = schl ? +lsGet(schl) : 0;
  if (gemerkt) setze(grenze(gemerkt, min, max));
  const g = h("div", { class: `breiten-griff ${klasse || "bg-" + seite}`, title: "Am Rand ziehen: breiter oder schmaler. Doppelklick: Standardbreite." });
  g.addEventListener("pointerdown", e => {
    const r = el.getBoundingClientRect(); let b = null;
    zug(e, { cursor: "ew-resize",
      bewege: (dx, dy, ev) => { b = grenze(Math.round(r.width + (seite === "links" ? -dx : dx)), min, max); setze(b); schildZeigen(`Breite ${b} px`, ev.clientX, ev.clientY); },
      ende: () => { if (b && schl) lsSet(schl, String(b)); nachher?.(); } });
  });
  g.addEventListener("dblclick", e => { e.preventDefault(); zurueck(); if (schl) lsSet(schl, ""); nachher?.(); });
  wo.append(g);
  return g;
}
