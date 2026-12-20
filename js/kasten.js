// Einheitliche Infokästen auf allen Seiten.
// Jeder Kasten (.karte) bekommt denselben Kopf: Griff zum Verschieben, Überschrift, PDF, als Fenster lösen,
// auf- und zuklappen, schließen (✕). Unten rechts sitzt ein Griff für Breite und Höhe. Der Inhalt fließt mit,
// wie der Text einer Tabellenzelle mit Zeilenumbruch. Anordnung, Größe und Zustand merkt sich der Arbeitsplatz
// je Einheit und Seite. Die Ansichten selbst müssen dafür nichts tun: Die Kästen werden nach dem Zeichnen eingerichtet.
import { h, lsGet, lsSet, debounce, toast } from "./util.js";
import { einstellung } from "./store.js";
import { fenster } from "./fenster.js";
import { groesseGriff, groesseMenue } from "./ziehen.js";

const einheit = () => einstellung("meineEinheit", "") || "alle";
const schl = seite => `kasten.${einheit()}.${seite}`;
const lesen = seite => { try { return JSON.parse(lsGet(schl(seite)) || "{}"); } catch { return {}; } };
const schreiben = (seite, z) => lsSet(schl(seite), JSON.stringify(z));
const kennung = t => String(t || "").replace(/\(.*?\)|\d+|[▾▸]/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 48) || "kasten";
const STD_SPANNE = { r2: [6, 6], r3: [4, 4, 4], r21: [8, 4], r12: [4, 8] };

function titelSuchen(k, seitenName) {
  let erst = k.firstElementChild;
  while (erst && erst.matches(".uebung, .uebung-band, .uebungsband")) erst = erst.nextElementSibling;   // das Band ÜBUNG ist keine Überschrift
  if (!erst) return { text: seitenName };
  if (erst.matches("details.klapp") && k.children.length === 1) {
    const s = erst.querySelector(":scope > summary"), inhalt = erst.querySelector(":scope > .klapp-inhalt");
    const text = s?.textContent.trim() || seitenName, zu = !erst.open;
    if (inhalt) erst.replaceWith(inhalt); else erst.remove();
    return { text, zu };
  }
  const kopf = erst.matches("h2, h3") ? erst : erst.matches(".zeile, .werkzeugzeile") ? erst.querySelector(":scope > h2, :scope > h3") : null;
  if (!kopf) return { text: k.dataset.titel || seitenName };
  kopf.querySelector(".klapp-knopf")?.remove();
  const zeile = kopf === erst ? null : erst;
  kopf.remove();
  if (zeile && !zeile.children.length && !zeile.textContent.trim()) zeile.remove();
  return { text: kopf.textContent.trim() || seitenName, el: kopf };
}

function bauen(k, seite, seitenName, vergeben) {
  const t = titelSuchen(k, seitenName);
  let id = k.dataset.kastenFest || kennung(t.text);
  while (vergeben.has(id)) id += "+";
  vergeben.add(id);
  const koerper = h("div", { class: "kasten-inhalt" });
  while (k.firstChild) koerper.append(k.firstChild);
  const titel = t.el || h("h3", {}, t.text);
  titel.classList.add("kasten-titel");
  const z = () => lesen(seite)[id] || {};
  const setze = teil => { const alle = lesen(seite); alle[id] = { ...(alle[id] || {}), ...teil }; schreiben(seite, alle); };
  const klappKnopf = h("button", { class: "kk", type: "button", title: "Auf- oder zuklappen" }, "▾");
  const klappen = zu => { k.classList.toggle("zu", zu); klappKnopf.textContent = zu ? "▸" : "▾"; klappKnopf.setAttribute("aria-expanded", String(!zu)); };
  klappKnopf.onclick = () => { const zu = !k.classList.contains("zu"); klappen(zu); setze({ zu }); };
  let frei = null;
  const loesen = () => {
    if (frei) return frei.nachVorn();
    const platz = h("div", { class: "muted kasten-platz" }, "Dieser Kasten ist als Fenster geöffnet. Beim Schließen des Fensters kehrt er hierher zurück.");
    const hoehe = koerper.style.height, maxH = koerper.style.maxHeight; koerper.style.height = ""; koerper.style.maxHeight = "";   // im Fenster füllt der Inhalt das Fenster
    koerper.replaceWith(platz);
    frei = fenster({ id: `kasten.${seite}.${id}`, titel: titel.textContent.trim(), inhalt: koerper, breite: 720, hoehe: 560, onClose: () => { frei = null; koerper.style.height = hoehe; koerper.style.maxHeight = maxH; if (platz.isConnected) platz.replaceWith(koerper); } });
  };
  const kopf = h("header", { class: "kasten-kopf", draggable: "true", title: "Am Kopf ziehen, um den Kasten an eine andere Stelle zu legen" },
    h("span", { class: "kz-griff", "aria-hidden": "true" }, "⠿"), titel, h("span", { class: "wachsen" }),
    h("button", { class: "kk", type: "button", title: "Diesen Kasten als PDF mit Wappen und Datum", onclick: async () => { const P = await import("./pdf.js"); P.pdfAusElement(koerper, titel.textContent.trim()); } }, "PDF"),
    h("button", { class: "kk kk-groesse", type: "button", title: "Größe ändern: breiter, schmaler, höher, alles zeigen, ganzer Bildschirm", onclick: e => groesseMenue(e.currentTarget, { ...k._groesse,
      standard: () => { setze({ spanne: null, hoehe: null }); anwenden(k, seite); },
      gross: () => { loesen(); frei?.el.classList.add("max"); } }) }, "↔"),
    h("button", { class: "kk", type: "button", title: "Als eigenes Fenster lösen (frei verschiebbar, Größe frei wählbar)", onclick: () => loesen() }, "⧉"),
    klappKnopf,
    h("button", { class: "kk", type: "button", title: "Schließen. Über „Ansicht“ oben rechts wieder einblenden.", onclick: () => { k.classList.add("kasten-aus"); setze({ aus: true }); toast(`„${titel.textContent.trim()}“ geschlossen. Wieder einblenden über „Ansicht“ oben rechts.`, "info", 5000); } }, "✕"));
  k.append(kopf, koerper);
  k.classList.add("kasten"); k.dataset.kasten = id;
  k._groesse = groesseGriff(k, koerper, { spanne: () => +(k.style.gridColumn.match(/span (\d+)/)?.[1] || 12), merke: teil => setze(teil) });
  // Verschieben: auf einen anderen Kasten derselben Fläche ziehen
  kopf.addEventListener("dragstart", e => { if (e.target.closest("button, input, select, a")) { e.preventDefault(); return; } e.dataTransfer.setData("text/kasten", k.dataset.kasten); e.dataTransfer.effectAllowed = "move"; k.classList.add("zieht"); });
  kopf.addEventListener("dragend", () => { k.classList.remove("zieht"); document.querySelectorAll(".kasten.ziel").forEach(x => x.classList.remove("ziel")); });
  if (!k._kastenHoerer) {
    k._kastenHoerer = true;
    k.addEventListener("dragover", e => { if (![...e.dataTransfer.types].includes("text/kasten")) return; e.preventDefault(); k.classList.add("ziel"); });
    k.addEventListener("dragleave", e => { if (!k.contains(e.relatedTarget)) k.classList.remove("ziel"); });
    k.addEventListener("drop", e => {
      const von = e.dataTransfer.getData("text/kasten"), ich = k.dataset.kasten, s = k._kastenSeite; k.classList.remove("ziel"); if (!von || von === ich) return;
      const fl = k.parentElement, quelle = [...fl.children].find(x => x.dataset?.kasten === von); if (!quelle) return toast("Kästen lassen sich innerhalb ihres Bereichs umordnen.", "info");
      e.preventDefault();
      const r = k.getBoundingClientRect(), danach = e.clientX > r.left + r.width / 2 || e.clientY > r.top + r.height * .75;
      const reihe = reihenfolge(fl).filter(x => x !== von); reihe.splice(reihe.indexOf(ich) + (danach ? 1 : 0), 0, von);
      const alle = lesen(s); (alle["@ordnung"] ||= {})[flaechenNr(fl)] = reihe; schreiben(s, alle); ordnen(fl, s);
    });
  }
  k._kastenSeite = seite;
  k._klappen = klappen;
  if (t.zu && z().zu == null) klappen(true);
  anwenden(k, seite);
}

function anwenden(k, seite) {
  const z = lesen(seite)[k.dataset.kasten] || {}, koerper = k.querySelector(":scope > .kasten-inhalt");
  k.classList.toggle("kasten-aus", !!z.aus);
  if (z.zu != null) k._klappen?.(!!z.zu);
  const std = +k.dataset.stdSpanne || 12;
  if (k._groesse && koerper) k._groesse.anwenden(z.spanne || std, z.hoehe || null);
  else k.style.gridColumn = `span ${z.spanne || std}`;
}

// Fläche = Element, das Kästen direkt enthält: zwölf Spalten, die Kästen lassen sich darin nebeneinander legen
const flaechenNr = fl => fl.dataset.flaeche;
const kaesten = fl => [...fl.children].filter(x => x.classList?.contains("kasten"));
function reihenfolge(fl) { return kaesten(fl).sort((a, b) => (+a.style.order || 0) - (+b.style.order || 0)).map(x => x.dataset.kasten); }
function ordnen(fl, seite) {
  const kinder = [...fl.children], ks = kaesten(fl), plaetze = ks.map(k => kinder.indexOf(k));
  const gemerkt = (lesen(seite)["@ordnung"] || {})[flaechenNr(fl)] || [];
  const ids = ks.map(k => k.dataset.kasten), reihe = [...gemerkt.filter(x => ids.includes(x)), ...ids.filter(x => !gemerkt.includes(x))];
  kinder.forEach((el, i) => { if (el.style) el.style.order = String(i * 10); });
  reihe.forEach((id, i) => { const k = ks.find(x => x.dataset.kasten === id); if (k) k.style.order = String(plaetze[i] * 10); });
}

function richte(wurzel, seite, seitenName) {
  const vergeben = new Set([...wurzel.querySelectorAll(".kasten")].map(k => k.dataset.kasten));
  for (const k of wurzel.querySelectorAll(".karte")) {
    if (k.matches(".start, .ebenen, .ohne-kasten") || k.closest(".leaflet-container, .kartenlayout, .fenster-inhalt .kasten-inhalt")) continue;
    if (k.parentElement?.closest(".karte")) continue;
    const kopf = k.querySelector(":scope > .kasten-kopf"), koerper = k.querySelector(":scope > .kasten-inhalt, :scope > .kasten-platz");
    if (kopf && koerper) {       // Nachzügler, die eine Ansicht später angehängt hat, gehören in den Inhalt
      for (const kind of [...k.children]) if (kind !== kopf && kind !== koerper && !kind.classList.contains("groesse-griff") && koerper.classList.contains("kasten-inhalt")) koerper.append(kind);
      continue;
    }
    if (!k.children.length) continue;
    kopf?.remove(); k.querySelectorAll(":scope > .groesse-griff").forEach(g => g.remove());
    if (k.dataset.kasten) { vergeben.delete(k.dataset.kasten); delete k.dataset.kasten; }
    if ([...k.children].every(x => x.classList.contains("groesse-griff"))) continue;
    bauen(k, seite, seitenName, vergeben);
  }
  let nr = 0;
  for (const fl of new Set([...wurzel.querySelectorAll(".kasten")].map(k => k.parentElement))) {
    if (!fl) continue;
    fl.classList.add("kasten-flaeche"); fl.dataset.flaeche = String(nr++);
    const std = Object.entries(STD_SPANNE).find(([c]) => fl.classList.contains(c))?.[1];
    kaesten(fl).forEach((k, i) => { const s = std?.[i % std.length] || 12; if (+k.dataset.stdSpanne !== s) { k.dataset.stdSpanne = s; anwenden(k, seite); } });
    ordnen(fl, seite);
  }
}

// Nach dem Zeichnen einer Seite aufrufen. Beobachtet die Seite und richtet neu gezeichnete Kästen wieder ein.
export function einrichten(wurzel, seite, seitenName = "Übersicht") {
  let laeuft = false;
  const los = () => { if (laeuft || !wurzel.isConnected) return; laeuft = true; try { richte(wurzel, seite, seitenName); } catch (e) { console.error("Kästen", e); } finally { beob.takeRecords(); laeuft = false; } };
  const beob = new MutationObserver(debounce(los, 40));
  beob.observe(wurzel, { childList: true, subtree: true });
  los(); setTimeout(los, 120);
  return () => beob.disconnect();
}

// Menü „Ansicht“: geschlossene Kästen wieder einblenden, Standard wiederherstellen
export function ansichtMenue(wurzel, seite, anker) {
  document.querySelector(".kachel-menue")?.remove();
  const ks = [...wurzel.querySelectorAll(".kasten")];
  const menue = h("div", { class: "kachel-menue" }, h("b", {}, "Was soll diese Seite zeigen?"),
    ks.length ? null : h("div", { class: "muted" }, "Diese Seite hat keine einzelnen Kästen."),
    ...ks.map(k => { const c = h("input", { type: "checkbox" }); c.checked = !k.classList.contains("kasten-aus");
      c.onchange = () => { k.classList.toggle("kasten-aus", !c.checked); const alle = lesen(seite); alle[k.dataset.kasten] = { ...(alle[k.dataset.kasten] || {}), aus: !c.checked }; schreiben(seite, alle); };
      return h("label", { class: "check" }, c, " ", k.querySelector(".kasten-titel")?.textContent.trim() || k.dataset.kasten); }),
    h("div", { class: "zeile", style: "margin-top:8px" },
      h("button", { class: "klein", onclick: () => { ks.forEach(k => k._klappen?.(false)); const alle = lesen(seite); for (const k of ks) alle[k.dataset.kasten] = { ...(alle[k.dataset.kasten] || {}), zu: false }; schreiben(seite, alle); } }, "Alle aufklappen"),
      h("button", { class: "klein", onclick: () => { ks.forEach(k => k._klappen?.(true)); const alle = lesen(seite); for (const k of ks) alle[k.dataset.kasten] = { ...(alle[k.dataset.kasten] || {}), zu: true }; schreiben(seite, alle); } }, "Alle zuklappen"),
      h("button", { class: "klein", onclick: () => { schreiben(seite, {}); ks.forEach(k => { k.dataset.stdSpanne = k.dataset.stdSpanne || 12; k._klappen?.(false); anwenden(k, seite); }); for (const fl of new Set(ks.map(k => k.parentElement))) ordnen(fl, seite); menue.remove(); toast("Standardansicht dieser Seite wiederhergestellt", "ok"); } }, "Standard wiederherstellen")),
    h("div", { class: "muted", style: "font-size:14px;margin-top:6px" }, "Kästen am Kopf ziehen zum Umordnen. Größe: am rechten Rand ziehen für die Breite, am unteren Rand für die Höhe, an der Ecke für beides, oder Knopf ↔ im Kopf des Kastens. Die Ansicht gilt für Ihre Einheit an diesem Arbeitsplatz."));
  const r = anker.getBoundingClientRect();
  Object.assign(menue.style, { position: "fixed", top: r.bottom + 6 + "px", right: Math.max(8, window.innerWidth - r.right) + "px", zIndex: 5000 });
  document.body.append(menue);
  setTimeout(() => document.addEventListener("pointerdown", function zu(e) { if (!menue.contains(e.target)) { menue.remove(); document.removeEventListener("pointerdown", zu); } }), 0);
}
