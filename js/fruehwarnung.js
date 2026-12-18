// Frühwarnung: automatische Prüfung amtlicher Daten im Takt, nur in Voralarm und Einsatz.
// Festlegungen des Stabs: in der Vorsorge kein Dauerabruf; in der Übung keine Livedaten (dort liefert die Übung fiktive Werte).
import { einstellung, speichern } from "./store.js";
import * as live from "./live.js";
import { aktiveLageId, log } from "./lagebuch.js";
import { h, zeit, toast } from "./util.js";

const AKTIV_IN = ["Voralarm", "Einsatz"];
let timer = null, letzteTexte = new Set(), letzterStand = {}, zustand = { zeit: null, hinweise: [], fehler: null };

export function zustandLesen() { return zustand; }

export function neuPlanen() {
  if (timer) { clearInterval(timer); timer = null; }
  const takt = +einstellung("pruefTakt", 15);
  const ba = einstellung("betriebsart", "Vorsorge");
  anzeigen();
  if (!AKTIV_IN.includes(ba) || !takt) return;
  timer = setInterval(pruefen, takt * 60000);
  setTimeout(pruefen, 2000);
}

export async function pruefen() {
  if (!AKTIV_IN.includes(einstellung("betriebsart", "Vorsorge"))) return;
  try {
    const res = await live.abrufen(null, () => {});
    const hinweise = [...res.bewertung];
    // Anstieg seit der letzten Prüfung (frühes Erkennen einer Entwicklung)
    for (const w of [...(res.quellen.pegel_rlp?.werte || []), ...(res.quellen.pegel_nrw?.werte || [])]) {
      if (w.w_cm == null) continue;
      const alt = letzterStand[w.name];
      if (alt && w.w_cm - alt.w >= 10) {
        const std = (Date.now() - alt.t) / 3.6e6;
        hinweise.push({ ernst: 2, text: `Pegel ${w.name} steigt: ${alt.w} → ${w.w_cm} cm seit ${zeit(new Date(alt.t))} (${(std > 0 ? (w.w_cm - alt.w) / std : 0).toFixed(0)} cm/h).` });
      }
      letzterStand[w.name] = { w: w.w_cm, t: Date.now() };
    }
    zustand = { zeit: res.zeit, hinweise: hinweise.filter(x => x.ernst >= 2), fehler: null };
    const lageId = aktiveLageId();
    const neue = zustand.hinweise.filter(x => !letzteTexte.has(x.text));
    letzteTexte = new Set(zustand.hinweise.map(x => x.text));
    if (lageId) {
      const ok = Object.values(res.quellen).filter(q => q.ok).length, n = Object.keys(res.quellen).length;
      const rec = await speichern({ typ: "lagedaten", lageId, zeit: res.zeit, art: "Externe Lage", titel: `Automatische Prüfung (${ok} von ${n} Quellen)`, daten: res }, { still: true });
      if (neue.length) await log(`FRÜHWARNUNG (automatische Prüfung): ${neue.map(x => x.text).join(" ")}`, { art: "Lagedaten", quelle: "Amtliche Dienste", bezug: rec.id });
    }
    if (neue.length) toast("Frühwarnung: " + neue[0].text, "warn");
  } catch (e) { zustand = { ...zustand, fehler: e.message || String(e) }; }
  anzeigen();
}

function anzeigen() {
  let el = document.getElementById("fruehwarnung");
  if (!el) { el = h("div", { id: "fruehwarnung", class: "fruehwarnung" }); document.getElementById("meldeleiste")?.prepend(el); }
  const ba = einstellung("betriebsart", "Vorsorge"), takt = +einstellung("pruefTakt", 15);
  el.innerHTML = "";
  if (!AKTIV_IN.includes(ba) || !takt) { el.style.display = "none"; return; }
  el.style.display = "";
  const ernst = Math.max(0, ...zustand.hinweise.map(x => x.ernst));
  el.className = "fruehwarnung" + (ernst >= 3 ? " rot" : ernst >= 2 ? " gelb" : "");
  el.append(
    h("b", {}, ernst >= 2 ? "Frühwarnung: " : "Automatische Prüfung aktiv: "),
    zustand.hinweise.length ? zustand.hinweise.slice(0, 3).map(x => x.text).join(" · ") : zustand.zeit ? "keine Schwelle überschritten" : "erste Prüfung läuft",
    h("span", { class: "muted" }, ` (alle ${takt} min${zustand.zeit ? ", zuletzt " + zeit(new Date(zustand.zeit)) : ""}${zustand.fehler ? ", Fehler: " + zustand.fehler : ""}) `),
    h("button", { class: "klein", onclick: () => window.stabsportal.zeige("extern") }, "Details"));
}
