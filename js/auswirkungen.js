// Auswirkungen und Vorschau: Was bedeutet eine neue Lageinformation für die laufenden Aufgaben, auch die
// der anderen Einheiten? Beispiel: Verpflegung ist bestellt, inzwischen versperren umgestürzte Bäume die
// Zufahrt. Die Prüfung läuft nach jeder Änderung und jede Minute. Sie verbindet Aufgaben (Ort, Lieferweg,
// Abhängigkeiten, Fristen), Lagekarte (Sperrungen, Gefahrenbereiche), Brückenstatus, Anfragen, Meldungen,
// externe Werte und die Prognose. Ergebnis sind Hinweise je Einheit und eine Vorschau "was kommt auf mich zu".
import { alle, einstellung, onChange } from "./store.js";
import { DB, gemeindeVonPunkt } from "./datenbasis.js";
import { netzVerfuegbar, sperrKanten, route, zeitenVon, ausgangsKnoten, naechsterKnoten } from "./netz.js";
import { imEintrag } from "./karteikarte.js";
import { LAGE_TYPEN, formVon, istFlaeche, gilt } from "./lagekarte.js";
import { distKm, zeit as uhr, dauerText, norm, alterMin } from "./util.js";
import { einheitDer, einheitName, offen, naechsterSchritt, beginn, vorbereiten, standKurz } from "./aufgabe.js";
import { vorlage, brauchtAnfahrt } from "./vorlagen.js";
import { EINHEITEN, einheitVon } from "./analyse.js";
import { prognose } from "./prognose.js";
import { aktiveLageId } from "./lagebuch.js";

let stand = { lageId: null, zeit: null, hinweise: [], vorschau: [], sperr: { kanten: new Set(), quellen: [] }, wege: new Map() };
const lauscher = new Set();
export const aktuell = () => stand;
export function beiAenderung(fn) { lauscher.add(fn); return () => lauscher.delete(fn); }

// Gelesen-Vermerk je Arbeitsplatz (Hinweis bleibt sichtbar, zählt aber nicht mehr als neu)
const gelesen = () => einstellung("hinweisGelesen", {});
export const istGelesen = h => !!gelesen()[h.id];
export async function alsGelesen(ids) {
  const { setzeEinstellung } = await import("./store.js");
  const g = gelesen(), grenze = Date.now() - 3 * 864e5;
  for (const k of Object.keys(g)) if (g[k] < grenze) delete g[k];
  for (const id of [].concat(ids)) g[id] = Date.now();
  setzeEinstellung("hinweisGelesen", g);
}
export function fuerEinheit(einheit, { nurNeu = false } = {}) {
  return stand.hinweise.filter(h => (!einheit || h.einheiten.includes(einheit) || h.einheiten.includes("*")) && (!nurNeu || !istGelesen(h)));
}
export function vorschauFuer(einheit) { return stand.vorschau.filter(v => !einheit || v.einheiten.includes(einheit) || v.einheiten.includes("*")); }
export const fuerAufgabe = id => stand.hinweise.filter(h => h.aufgabeId === id || h.aufgaben?.includes(id));

const kurzId = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const eintragName = e => e.name || e.text || (LAGE_TYPEN[e.art]?.label ?? "Eintrag");
const eintragWer = e => `eingetragen ${uhr(e.zeit || e.erstellt)}${e.von ? " von " + e.von : ""}${e.einheit ? " (" + e.einheit + ")" : ""}`;
const ortVon = a => a.ort?.lat != null ? { lat: +a.ort.lat, lon: +a.ort.lon, name: a.ort.name || "Ort der Aufgabe" } : null;
const mitForm = e => ({ ...e, form: formVon(e) });
// Liegt ein Punkt in oder an einem Karteneintrag? Punkte und Kommentare: Umkreis 200 m
function trifft(e, lat, lon) {
  const f = formVon(e);
  if (f === "punkt" || f === "kommentar") return distKm(lat, lon, e.punkte[0][0], e.punkte[0][1]) <= 0.2;
  return imEintrag(mitForm(e), lat, lon);
}

// Sperrungen der Lage für die Wegberechnung: Sperrlinien, gesperrte Flächen, Gefahren- und Räumungsbereiche, gesperrte Brücken
function sperrungen(eintraege, brueckenstatus) {
  const linien = [], punkte = [], innen = [], quellen = [];
  for (const e of eintraege) {
    const f = formVon(e);
    if (e.art === "sperrung") {
      if (f === "strecke") linien.push(e.punkte); else if (istFlaeche(e)) innen.push((lat, lon) => imEintrag(mitForm(e), lat, lon)); else punkte.push(e.punkte[0]);
      quellen.push({ e, name: eintragName(e), wer: eintragWer(e), art: "Sperrung" });
    } else if (["gefahr", "evakuierung"].includes(e.art) && istFlaeche(e)) {
      innen.push((lat, lon) => imEintrag(mitForm(e), lat, lon));
      quellen.push({ e, name: eintragName(e), wer: eintragWer(e), art: LAGE_TYPEN[e.art].label });
    }
  }
  const letzte = new Map();
  for (const b of brueckenstatus.slice().sort((a, b) => (a.zeit || "").localeCompare(b.zeit || ""))) letzte.set(b.brueckeId, b);
  for (const b of letzte.values()) if (b.status === "gesperrt" && b.lat != null) {
    punkte.push([b.lat, b.lon]);
    quellen.push({ e: { id: b.id, art: "sperrung", form: "punkt", punkte: [[b.lat, b.lon]], zeit: b.zeit, von: b.von }, name: `Brücke ${b.name || ""} gesperrt`.trim(), wer: `festgehalten ${uhr(b.zeit)}${b.von ? " von " + b.von : ""}${b.grund ? ", " + b.grund : ""}`, art: "Brücke" });
  }
  const kanten = netzVerfuegbar() && (linien.length || punkte.length || innen.length) ? sperrKanten({ linien, punkte, innen, pufferM: 60 }) : new Set();
  return { kanten, quellen, brueckenNichtFrei: [...letzte.values()].filter(b => b.status !== "befahrbar") };
}

// Welche Sperrquellen liegen auf einem Weg (Liste von [lat, lon])?
function ursachenAufWeg(weg, quellen) {
  const out = [];
  for (const q of quellen) { for (let i = 0; i < weg.length; i += 2) if (trifft(q.e, weg[i][0], weg[i][1])) { out.push(q); break; } }
  return out;
}

// Wegprüfung für eine Aufgabe: mit Lieferort genau, sonst Erreichbarkeit von außen
function wegPruefen(a, sperr, ausVorher, ausNachher) {
  const ziel = ortVon(a); if (!ziel || !netzVerfuegbar()) return null;
  const von = a.vonOrt?.lat != null ? { lat: +a.vonOrt.lat, lon: +a.vonOrt.lon, name: a.vonOrt.name } : null;
  if (von) {
    const frei = route(von, ziel), jetzt = sperr.kanten.size ? route(von, ziel, sperr.kanten) : frei;
    if (!frei || !jetzt) return { art: "ohneNetz" };
    const ursachen = frei.weg.length && sperr.quellen.length ? ursachenAufWeg(frei.weg, sperr.quellen) : [];
    if (!isFinite(jetzt.sek)) return { art: "versperrt", von, ziel, vorherMin: frei.min, ursachen, frei, ueblich: frei.weg };
    const mehr = (jetzt.min || 0) - (frei.min || 0);
    return { art: mehr >= 5 || (frei.min && mehr / frei.min >= 0.5 && mehr >= 3) ? "umweg" : "frei", von, ziel, vorherMin: frei.min, nachherMin: jetzt.min, km: jetzt.km, mehr, ursachen, weg: jetzt.weg, ueblich: frei.weg };
  }
  const k = naechsterKnoten(ziel.lat, ziel.lon, 1.5); if (k == null) return { art: "ohneNetz" };
  const v = ausVorher[k], n = ausNachher[k];
  const nahe = sperr.quellen.filter(q => { const p = q.e.punkte?.[0]; return trifft(q.e, ziel.lat, ziel.lon) || (p && distKm(ziel.lat, ziel.lon, p[0], p[1]) <= 1.5); });
  if (isFinite(v) && !isFinite(n)) return { art: "abgeschnitten", ziel, ursachen: nahe };
  const mehr = Math.round((n - v) / 60);
  return { art: mehr >= 5 ? "umweg" : "frei", ziel, mehr, ursachen: nahe, vonAussen: true };
}

export async function berechnen(lageId = aktiveLageId()) {
  if (!lageId) { stand = { lageId: null, zeit: new Date().toISOString(), hinweise: [], vorschau: [], sperr: { kanten: new Set(), quellen: [] }, wege: new Map() }; melden(); return stand; }
  const [aufgRoh, eintraegeAlle, brst, anfragen, meldungen, daten, lagen] = await Promise.all(["aufgabe", "karteneintrag", "brueckenstatus", "anfrage", "meldung", "lagedaten", "lage"].map((t, i) => alle(t, i === 6 ? undefined : lageId)));
  const lage = lagen.find(l => l.id === lageId);
  const eintraege = eintraegeAlle.filter(k => gilt(k) && k.punkte?.length);       // aufgehobene und unvollständige Einträge zählen nicht
  const frischFrei = eintraegeAlle.filter(k => !k._geloescht && k.punkte?.length && k.aufgehoben && alterMin(k.aufgehoben.zeit) < 120 && ["sperrung", "gefahr", "evakuierung"].includes(k.art));
  const aufg = aufgRoh.map(vorbereiten), jeId = new Map(aufg.map(a => [a.id, a]));
  const H = [], V = [], jetzt = Date.now(), wege = new Map();
  const H_ = (h) => { h.id = kurzId([h.art, h.aufgabeId || "", h.schluessel || h.titel].join("|")); h.zeit ||= new Date().toISOString(); H.push(h); };
  const nr = a => `#${a.nr}`;
  const sperr = sperrungen(eintraege, brst);
  const leer = new Set();
  let ausVorher = null, ausNachher = null;
  const offene = aufg.filter(offen);
  if (netzVerfuegbar() && offene.some(a => ortVon(a) && !a.vonOrt)) { ausVorher = zeitenVon(ausgangsKnoten(), leer); ausNachher = sperr.kanten.size ? zeitenVon(ausgangsKnoten(), sperr.kanten) : ausVorher; }

  for (const a of offene) {
    const e = einheitDer(a), v = vorlage(a.vorlage), ziel = ortVon(a), next = naechsterSchritt(a);
    // 1. Gefahr am Ort der Aufgabe
    const eigene = new Set([...(a.hebtAuf || []), a.ort?.eintrag].filter(Boolean));   // Einträge, die diese Aufgabe selbst beseitigen soll
    if (ziel) for (const k of eintraege) {
      if (eigene.has(k.id) || !["gefahr", "schaden", "ausfall", "evakuierung", "sperrung", "ereignis"].includes(k.art) || !trifft(k, ziel.lat, ziel.lon)) continue;
      const neu = (k.zeit || k.erstellt || "") > (beginn(a) || "");
      const schwer = ["gefahr", "evakuierung"].includes(k.art) ? 3 : 2;
      H_({ art: "ort", stufe: schwer, einheiten: [e], aufgabeId: a.id, eintragId: k.id, schluessel: k.id, zeit: k.zeit || k.erstellt,
        titel: `${nr(a)}: Ort liegt im Bereich „${eintragName(k)}“`,
        text: `Der Ort der Aufgabe (${ziel.name}) liegt in oder an „${eintragName(k)}“ (${LAGE_TYPEN[k.art]?.label}, ${eintragWer(k)})${neu ? ". Der Eintrag kam nach dem Anlegen der Aufgabe hinzu" : ""}.${k.notiz ? " Notiz: " + k.notiz.replace(/\s+/g, " ").slice(0, 240) : ""} Prüfen: Ist die Aufgabe dort noch durchführbar, muss der Ort verlegt werden?`,
        aktion: { typ: "karte", eintragId: k.id } });
    }
    // 2. Weg zum Ort (Lieferung, Anfahrt)
    const w = brauchtAnfahrt(a) ? wegPruefen(a, sperr, ausVorher, ausNachher) : null;
    if (w) wege.set(a.id, w);
    const aufWeg = !!(w && w.art === "frei" && w.von && w.ursachen?.length);   // Sperrung auf dem üblichen Weg, kurze Umfahrung möglich
    const nurEigene = !!(w?.ursachen?.length && w.ursachen.every(q => eigene.has(q.e.id)));   // die Sperre ist der Auftrag selbst
    if (w && !nurEigene && (["versperrt", "abgeschnitten", "umweg"].includes(w.art) || aufWeg)) {
      const [ab, bis] = v.lieferung || [];
      const abS = a.schritte.find(s => s.id === ab), bisS = a.schritte.find(s => s.id === bis);
      const unterwegs = abS?.erledigt && !bisS?.erledigt;
      const ursache = w.ursachen?.length ? w.ursachen.map(q => `„${q.name}“ (${q.art}, ${q.wer})`).join(" und ") : "Sperrungen der Lagekarte";
      const andere = [...new Set((w.ursachen || []).map(q => einheitVon(q.e.einheit)?.id).filter(x => x && x !== e))];
      const zielEinheit = e === "ORDNUNG" ? "VERB" : "ORDNUNG";
      const sperrEintraege = (w.ursachen || []).filter(q => q.art !== "Brücke" && q.e?.punkte?.[0]);
      const sperrOrt = sperrEintraege[0] ? { name: `${sperrEintraege[0].name} (Lagekarte)`, lat: sperrEintraege[0].e.punkte[0][0], lon: sperrEintraege[0].e.punkte[0][1], eintrag: sperrEintraege[0].e.id } : a.ort;
      const hebtAuf = sperrEintraege.map(q => q.e.id);
      const freimachen = { typ: "anfrage", an: zielEinheit, titel: `Zufahrt nach ${ziel.name} freimachen`, text: `Für Aufgabe #${a.nr} der Einheit ${einheitName(e)} („${a.titel}“) liegt eine Sperrung auf dem Weg: ${ursache}. Bitte Räumung oder befahrbare Umleitung veranlassen und Rückmeldung geben.`, vorlageId: "raeumen", prio: a.prio, schutzziel: a.schutzziel, ort: sperrOrt, bezugAufgabe: a.id, hebtAuf };
      if (aufWeg) H_({ art: "weg", stufe: unterwegs ? 3 : 2, einheiten: [e], aufgabeId: a.id, schluessel: "aufweg" + w.ursachen.map(q => q.e.id).join(),
        titel: `${nr(a)}: Sperrung auf dem Lieferweg${unterwegs ? `, „${abS.kurz || abS.titel}“ läuft bereits` : ""}`,
        text: `Auf dem üblichen Weg von ${w.von.name} nach ${ziel.name} liegt ${ursache}. Eine Umfahrung ist möglich und ${w.mehr >= 1 ? `kostet rund ${w.mehr} ${w.mehr === 1 ? "Minute" : "Minuten"} (jetzt ${w.nachherMin} statt ${w.vorherMin})` : "kostet kaum Zeit"}.${unterwegs ? ` „${abS.titel}“ ist erledigt (${uhr(abS.erledigt)}), „${bisS.titel}“ steht aus: Lieferanten oder Fahrer jetzt über Sperrung und Umfahrung unterrichten, sonst steht die Lieferung vor der Sperre.` : " Bei Bestellung oder Abruf die Umfahrung nennen."} Näherung auf dem amtlichen Straßennetz, vor Ort bestätigen.`, aktion: freimachen });
      else if (w.art === "umweg") H_({ art: "weg", stufe: unterwegs ? 3 : 2, einheiten: [e], aufgabeId: a.id, schluessel: "umweg" + (w.ursachen || []).map(q => q.e.id).join(),
        titel: `${nr(a)}: Umweg von rund ${w.mehr} Minuten${unterwegs ? `, „${abS.kurz || abS.titel}“ läuft bereits` : ""}`,
        text: `${w.von ? `Der Weg von ${w.von.name} nach ${ziel.name} dauert wegen ${ursache} jetzt rund ${w.nachherMin} statt ${w.vorherMin} Minuten.` : `Die Anfahrt nach ${ziel.name} verlängert sich wegen ${ursache} um rund ${w.mehr} Minuten.`}${unterwegs ? ` „${abS.titel}“ ist erledigt: Lieferanten oder Fahrer über die Umleitung unterrichten.` : ""} Regelgeschwindigkeiten, Näherung.`, aktion: freimachen });
      else H_({ art: "weg", stufe: 3, einheiten: [e, ...andere, ...(unterwegs ? [zielEinheit] : [])], aufgabeId: a.id, schluessel: "zu" + (w.ursachen || []).map(q => q.e.id).join(),
        titel: `${nr(a)}: Zufahrt versperrt${unterwegs ? `, „${abS.kurz || abS.titel}“ läuft bereits` : ""}`,
        text: `${w.von ? `Von ${w.von.name} gibt es im Straßennetz derzeit keinen Weg nach ${ziel.name}` : `${ziel.name} ist im Straßennetz von außen nicht erreichbar`}. Ursache: ${ursache}.${unterwegs ? ` Für die Aufgabe „${a.titel}“ (${einheitName(e)}) ist „${abS.titel}“ schon erledigt (${uhr(abS.erledigt)}), „${bisS.titel}“ steht aus.` : ""} Möglichkeiten: Lieferant oder Kräfte verständigen, Übergabeort an eine erreichbare Stelle verlegen, Zufahrt freimachen lassen. Näherung auf dem amtlichen Straßennetz, vor Ort bestätigen.`,
        aktion: { typ: "anfrage", an: zielEinheit, titel: `Zufahrt nach ${ziel.name} freimachen`, text: `Für Aufgabe #${a.nr} der Einheit ${einheitName(e)} („${a.titel}“) ist die Zufahrt versperrt: ${ursache}. Bitte Räumung oder befahrbare Umleitung veranlassen und Rückmeldung geben.`, vorlageId: "raeumen", prio: a.prio, schutzziel: a.schutzziel, ort: sperrOrt, bezugAufgabe: a.id, hebtAuf } });
    }
    // 2b. Sperrung auf dem Weg oder am Ort wurde aufgehoben: Entwarnung an die betroffene Einheit (zwei Stunden lang)
    if (ziel && brauchtAnfahrt(a)) for (const k of frischFrei) {
      if ((k.aufgehoben.zeit || "") < (beginn(a) || "")) continue;
      const amWeg = w?.ueblich?.length ? ursachenAufWeg(w.ueblich, [{ e: k }]).length > 0 : (trifft(k, ziel.lat, ziel.lon) || (k.punkte?.[0] && distKm(ziel.lat, ziel.lon, k.punkte[0][0], k.punkte[0][1]) <= 1.5));
      if (!amWeg) continue;
      H_({ art: "frei", stufe: 1, einheiten: [e], aufgabeId: a.id, eintragId: k.id, schluessel: "frei" + k.id, zeit: k.aufgehoben.zeit,
        titel: `${nr(a)}: Weg wieder frei („${eintragName(k)}“ aufgehoben)`,
        text: `${LAGE_TYPEN[k.art]?.label || "Eintrag"} „${eintragName(k)}“ wurde um ${uhr(k.aufgehoben.zeit)}${k.aufgehoben.von ? " von " + k.aufgehoben.von : ""} aufgehoben${k.aufgehoben.grund ? " (" + k.aufgehoben.grund + ")" : ""}. ${w?.von ? `Der Weg von ${w.von.name} nach ${ziel.name} dauert jetzt rund ${w.nachherMin ?? w.vorherMin} Minuten.` : `${ziel.name} ist wieder auf dem üblichen Weg erreichbar.`} Lieferanten oder Kräfte unterrichten.` });
    }
    // 3. Brücke in der Nähe nicht frei
    if (ziel) for (const b of sperr.brueckenNichtFrei) if (b.lat != null && distKm(ziel.lat, ziel.lon, b.lat, b.lon) <= 0.4)
      H_({ art: "bruecke", stufe: 2, einheiten: [e], aufgabeId: a.id, schluessel: b.brueckeId + b.status, zeit: b.zeit, titel: `${nr(a)}: Brücke ${b.name || ""} in der Nähe ist ${b.status}`, text: `Rund ${Math.round(distKm(ziel.lat, ziel.lon, b.lat, b.lon) * 1000)} m vom Ort der Aufgabe: Brücke ${b.name || ""} ${b.status}${b.grund ? " (" + b.grund + ")" : ""}, festgehalten ${uhr(b.zeit)}. Anfahrt und Gewicht der Fahrzeuge prüfen.` });
    // 4. Fristen und Stillstand
    if (a.frist) {
      const min = (new Date(a.frist) - jetzt) / 60000;
      if (min < 0) H_({ art: "frist", stufe: 3, einheiten: [e], aufgabeId: a.id, schluessel: "ueber" + a.frist, zeit: a.frist, titel: `${nr(a)} ist überfällig`, text: `„${a.titel}“: Frist seit ${dauerText(a.frist)} überschritten. Stand: ${standKurz(a)}.${next ? " Nächster Schritt: " + next.titel + "." : ""} Schritt erledigen, Frist begründet verlängern oder der Leitung melden.` });
      else if (min <= 30) H_({ art: "frist", stufe: 2, einheiten: [e], aufgabeId: a.id, schluessel: "bald" + a.frist, titel: `${nr(a)}: Frist in ${Math.max(1, Math.round(min))} Minuten`, text: `„${a.titel}“. Stand: ${standKurz(a)}.${next ? " Nächster Schritt: " + next.titel + "." : ""}` });
    }
    const start = beginn(a);
    if (a.prio === "sofort" && !a.schritte.some(s => s.erledigt) && start && jetzt - new Date(start) > 30 * 60000)
      H_({ art: "stillstand", stufe: 2, einheiten: [e], aufgabeId: a.id, schluessel: "still", titel: `${nr(a)}: Sofort-Aufgabe seit ${dauerText(start)} ohne Fortschritt`, text: `„${a.titel}“ wurde als sofort eingestuft, aber noch kein Schritt ist erledigt. Übernehmen oder abgeben.` });
    if (a.status === "Wartet auf Rückmeldung") { const seit = (a.verlauf || []).filter(x => x.neu === a.status).at(-1)?.zeit; if (seit && jetzt - new Date(seit) > 30 * 60000) H_({ art: "stillstand", stufe: 1, einheiten: [e], aufgabeId: a.id, schluessel: "wartet" + seit, titel: `${nr(a)}: wartet seit ${dauerText(seit)} auf Rückmeldung`, text: `„${a.titel}“: nachfassen oder anderen Weg wählen.` }); }
    // 5. Abhängigkeiten
    for (const id of a.abhaengig || []) {
      const b = jeId.get(id); if (!b) continue;
      const eb = einheitDer(b);
      if (b.status === "Verworfen") H_({ art: "abhaengig", stufe: 2, einheiten: [e], aufgabeId: a.id, schluessel: "verw" + id, titel: `${nr(a)}: Voraussetzung #${b.nr} wurde verworfen`, text: `„${a.titel}“ baut auf Aufgabe #${b.nr} der Einheit ${einheitName(eb)} auf („${b.titel}“). Diese wurde verworfen${b.ergebnis ? ": " + b.ergebnis : ""}. Anderen Weg festlegen.` });
      else if (b.status === "Abgeschlossen") { if (alterMin(b.erledigt) < 180) H_({ art: "abhaengig", stufe: 1, einheiten: [e], aufgabeId: a.id, schluessel: "fertig" + id, zeit: b.erledigt, titel: `${nr(a)}: Voraussetzung #${b.nr} ist erfüllt`, text: `Aufgabe #${b.nr} der Einheit ${einheitName(eb)} („${b.titel}“) ist seit ${uhr(b.erledigt)} abgeschlossen${b.ergebnis ? ". Ergebnis: " + b.ergebnis : ""}. „${a.titel}“ kann weitergehen${next ? ": " + next.titel : ""}.` }); }
      else {
        const eng = (b.frist && new Date(b.frist) < jetzt) || (a.frist && new Date(a.frist) - jetzt < 60 * 60000);
        H_({ art: "abhaengig", stufe: eng ? 2 : 1, einheiten: eng ? [e, eb] : [e], aufgabeId: a.id, aufgaben: [b.id], schluessel: "wartet" + id + (eng ? "eng" : ""), titel: `${nr(a)} wartet auf #${b.nr} (${einheitName(eb)})`, text: `„${a.titel}“ (${einheitName(e)}) kann erst weitergehen, wenn Aufgabe #${b.nr} „${b.titel}“ der Einheit ${einheitName(eb)} erledigt ist. Deren Stand: ${standKurz(b)}${b.frist ? ", Frist " + uhr(b.frist) : ""}.${eng ? " Die Zeit wird knapp: zwischen beiden Einheiten abstimmen." : ""}` });
      }
    }
    // 6. Derselbe Partner in mehreren Aufgaben
    const partner = norm(a.mengen?.partner || "").trim();
    if (partner.length >= 4) for (const b of offene) if (b.id > a.id && norm(b.mengen?.partner || "").trim() === partner)
      H_({ art: "partner", stufe: 1, einheiten: [...new Set([e, einheitDer(b)])], aufgabeId: a.id, aufgaben: [b.id], schluessel: "partner" + b.id, titel: `${a.mengen.partner}: in #${a.nr} und #${b.nr} eingeplant`, text: `„${a.mengen.partner}“ steht in Aufgabe #${a.nr} (${einheitName(e)}) und #${b.nr} (${einheitName(einheitDer(b))}). Leistungsfähigkeit und Reihenfolge abstimmen.` });
  }

  // 7. Kenntnis für betroffene Einheiten (Schritte der letzten 60 Minuten, Abschluss der letzten 3 Stunden)
  for (const a of aufg) for (const ziel of a.betrifft || []) {
    if (ziel === einheitDer(a)) continue;
    const s = (a.schritte || []).filter(x => x.erledigt && alterMin(x.erledigt) < 60).at(-1);
    if (a.status === "Abgeschlossen" && alterMin(a.erledigt) < 180) H_({ art: "kenntnis", stufe: 1, einheiten: [ziel], aufgabeId: a.id, schluessel: "fertig" + ziel, zeit: a.erledigt, titel: `Zur Kenntnis: #${a.nr} (${einheitName(einheitDer(a))}) ist abgeschlossen`, text: `„${a.titel}“${a.ergebnis ? ". Ergebnis: " + a.ergebnis : ""}. Ihre Einheit ist als betroffen eingetragen.` });
    else if (offen(a) && s) H_({ art: "kenntnis", stufe: 1, einheiten: [ziel], aufgabeId: a.id, schluessel: s.id + ziel, zeit: s.erledigt, titel: `Zur Kenntnis: #${a.nr} (${einheitName(einheitDer(a))}) – ${s.kurz || s.titel}`, text: `„${a.titel}“: Schritt „${s.titel}“ erledigt um ${uhr(s.erledigt)}${s.notiz ? " – " + s.notiz : ""}. Ihre Einheit ist als betroffen eingetragen.` });
    else if (offen(a) && alterMin(beginn(a)) < 60) H_({ art: "kenntnis", stufe: 1, einheiten: [ziel], aufgabeId: a.id, schluessel: "neu" + ziel, zeit: beginn(a), titel: `Zur Kenntnis: neue Aufgabe #${a.nr} der Einheit ${einheitName(einheitDer(a))} betrifft Sie`, text: `„${a.titel}“${a.ort?.name ? ", Ort: " + a.ort.name : ""}. Auswirkungen auf eigene Aufgaben prüfen.` });
  }

  // 8. Anfragen
  for (const q of anfragen) {
    if (q.status === "offen") H_({ art: "anfrage", stufe: q.art === "Anweisung" || q.prio === "sofort" ? 3 : q.art === "Hinweis" ? 1 : 2, einheiten: [q.an], anfrageId: q.id, schluessel: q.id, zeit: q.zeit, titel: `${q.art === "Anweisung" ? "Anweisung der Leitung" : q.art === "Hinweis" ? "Hinweis" : q.art === "Vorschlag" ? "Vorschlag" : "Anfrage"} F${q.nr}${q.von ? " von " + einheitName(q.von) : q.quelle ? " (" + q.quelle + ")" : ""}: ${q.titel}`, text: `${q.text || ""}${q.art === "Hinweis" ? "" : " Bitte annehmen oder mit Begründung ablehnen."}`.trim(), aktion: { typ: "anfrageOeffnen", id: q.id } });
    else if (q.von && q.antwortZeit && alterMin(q.antwortZeit) < 180 && q.status !== "zurückgezogen") H_({ art: "anfrage", stufe: q.status === "abgelehnt" ? 2 : 1, einheiten: [q.von], anfrageId: q.id, aufgabeId: q.aufgabeId, schluessel: q.id + q.status, zeit: q.antwortZeit, titel: `Ihre Anfrage F${q.nr} an ${einheitName(q.an)}: ${q.status}`, text: `„${q.titel}“ wurde um ${uhr(q.antwortZeit)} ${q.status}${q.aufgabeNr ? " und läuft dort als Aufgabe #" + q.aufgabeNr : ""}${q.antwort ? ". Antwort: " + q.antwort : ""}.` });
    if (q.status === "offen" && q.art !== "Hinweis" && jetzt - new Date(q.zeit) > 30 * 60000 && q.von) H_({ art: "anfrage", stufe: 2, einheiten: [q.von], anfrageId: q.id, schluessel: q.id + "ohneAntwort", titel: `Anfrage F${q.nr} an ${einheitName(q.an)} seit ${dauerText(q.zeit)} ohne Antwort`, text: `„${q.titel}“: nachfassen oder die Leitung einschalten.` });
  }

  // 9. Aufgaben ohne Einheit (Altbestand)
  const ohne = offene.filter(a => !einheitDer(a));
  if (ohne.length) H_({ art: "ohneEinheit", stufe: 2, einheiten: ["LTG", "LAGE"], schluessel: "ohne" + ohne.length, titel: `${ohne.length} offene Aufgaben ohne Einheit`, text: `Aufgaben ${ohne.map(nr).slice(0, 8).join(", ")} sind keiner Einheit zugeordnet und werden von niemandem bearbeitet. In der Aufgabentafel einer Einheit als Anfrage zuweisen.` });

  // 10. Neue Meldungen aus Gemeinden, in denen eigene Aufgaben liegen (letzte 60 Minuten)
  const agsJe = new Map();
  for (const a of offene) { const z = ortVon(a); const g = a.ort?.ags || (z && DB.geladen ? gemeindeVonPunkt(z.lat, z.lon)?.ags : null); if (g) (agsJe.get(g) || agsJe.set(g, []).get(g)).push(a); }
  for (const m of meldungen) if (alterMin(m.zeit) < 60) for (const g of [].concat(m.ags || [])) for (const a of agsJe.get(g) || []) if ((m.zeit || "") > (beginn(a) || ""))
    H_({ art: "meldung", stufe: 1, einheiten: [einheitDer(a)], aufgabeId: a.id, schluessel: m.id, zeit: m.zeit, titel: `${nr(a)}: neue Meldung aus derselben Gemeinde`, text: `${uhr(m.zeit)} [${m.verlaesslichkeit || "unbestätigt"}] ${String(m.inhalt || "").replace(/\s+/g, " ").slice(0, 260)}` });

  // 11. Externe Werte (im Ernstfall amtlicher Abruf, in der Übung fiktive Werte)
  const ext = daten.filter(d => d.art === "Externe Lage" && d.daten?.bewertung).sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
  if (ext && alterMin(ext.zeit) < 180) for (const b of ext.daten.bewertung.filter(b => b.ernst >= 2).slice(0, 4)) {
    const bt = b.text.replace(/^ÜBUNG \(fiktiver Wert\): /, "");
    H_({ art: "extern", stufe: b.ernst >= 3 ? 3 : 2, einheiten: ["*"], schluessel: bt.slice(0, 60), zeit: ext.zeit, titel: `${ext.fiktiv ? "ÜBUNG (fiktiver Wert): " : "Amtliche Daten: "}${bt.slice(0, 80)}${bt.length > 80 ? " …" : ""}`, text: `${bt} Stand ${uhr(ext.zeit)}${ext.fiktiv ? ". Fiktiver Übungswert, keine echte Messung." : "."}`, aktion: { typ: "zeige", view: "extern" } });
  }

  // ---------------- Vorschau: was kommt möglicherweise auf die Einheit zu
  const V_ = v => { v.id = kurzId(["v", v.schluessel || v.titel, v.einheiten.join()].join("|")); V.push(v); };
  for (const a of offene) {
    const e = einheitDer(a), v = vorlage(a.vorlage), next = naechsterSchritt(a);
    if (next && a.frist && new Date(a.frist) - jetzt > 0 && new Date(a.frist) - jetzt < 120 * 60000) V_({ wann: `bis ${uhr(a.frist)}`, rang: (new Date(a.frist) - jetzt) / 60000, einheiten: [e], aufgabeId: a.id, titel: `#${a.nr}: ${next.titel}`, text: `Frist der Aufgabe „${a.titel}“ in ${dauerText(jetzt, a.frist)}.` });
    const erledigt = id => a.schritte.find(s => s.id === id)?.erledigt;
    if (v.id === "verpflegung" && erledigt("geliefert")) { const t = new Date(new Date(erledigt("geliefert")).getTime() + 5 * 3600e3); if (t > jetzt) V_({ wann: `gegen ${uhr(t)}`, rang: (t - jetzt) / 60000, einheiten: [e], aufgabeId: a.id, schluessel: "folge" + a.id, titel: `Folgeverpflegung für ${a.mengen?.personen || "die"} Personen klären`, text: `Die letzte Lieferung zu #${a.nr} war um ${uhr(erledigt("geliefert"))}. Dauert der Einsatz an, wird nach etwa fünf Stunden die nächste Mahlzeit fällig. Rechtzeitig bestellen.`, aktion: { typ: "aufgabe", titel: `Folgeverpflegung: ${a.titel}`, vorlageId: "verpflegung", prio: "2h", schutzziel: a.schutzziel, ort: a.ort, vonOrt: a.vonOrt, mengen: a.mengen } }); }
    if (v.id === "notstrom" && erledigt("laeuft") && !erledigt("abbau")) { const t = new Date(new Date(erledigt("laeuft")).getTime() + 6 * 3600e3); V_({ wann: t > jetzt ? `gegen ${uhr(t)}` : "jetzt", rang: Math.max(0, (t - jetzt) / 60000), einheiten: [e], aufgabeId: a.id, schluessel: "tank" + a.id, titel: `Kraftstoff für Aggregat prüfen (#${a.nr})`, text: `Das Aggregat läuft seit ${uhr(erledigt("laeuft"))}. Tankinhalt und Nachschub prüfen, bevor es leerläuft.` }); }
    if (v.id === "unterkunft" && erledigt("betrieb") && !erledigt("zu")) V_({ wann: "laufend", rang: 300, einheiten: [e], aufgabeId: a.id, schluessel: "unt" + a.id, titel: `Unterkunft #${a.nr}: Belegung melden, Ablösung der Betreuung planen`, text: `In Betrieb seit ${uhr(erledigt("betrieb"))}. Nach rund acht Stunden braucht die Betreuung Ablösung; Verpflegung für den nächsten Tag klären.` });
    if (v.id === "sperrung" && erledigt("steht") && !erledigt("auf")) V_({ wann: "laufend", rang: 400, einheiten: [e], aufgabeId: a.id, schluessel: "sp" + a.id, titel: `Sperrung #${a.nr}: Aufhebung prüfen, sobald der Grund entfällt`, text: `Sperrung steht seit ${uhr(erledigt("steht"))}. Aufhebung auch in der Lagekarte nachtragen, sonst rechnen andere Einheiten weiter mit dem Umweg.` });
  }
  // Andere Einheiten warten auf mich
  for (const a of offene) for (const id of a.abhaengig || []) { const b = jeId.get(id); if (b && offen(b) && einheitDer(b) !== einheitDer(a)) V_({ wann: a.frist ? `vor ${uhr(a.frist)}` : "bald", rang: a.frist ? Math.max(0, (new Date(a.frist) - jetzt) / 60000) : 200, einheiten: [einheitDer(b)], aufgabeId: b.id, schluessel: "wartetAufMich" + a.id + id, titel: `${einheitName(einheitDer(a))} wartet auf Ihre Aufgabe #${b.nr}`, text: `Aufgabe #${a.nr} „${a.titel}“ baut auf „${b.titel}“ auf.` }); }
  // Prognose: Reaktionen, die noch keine Aufgabe der Einheit abdeckt
  if (lage) try {
    const p = await prognose(lage);
    const woerter = t => new Set(norm(t).split(/[^a-z0-9]+/).filter(w => w.length > 4));
    const vorhanden = aufg.map(a => ({ e: einheitDer(a), w: woerter(a.titel) }));
    for (const b of p.bausteine) for (const r of b.reaktionen || []) {
      const e = einheitVon(r.einheit)?.id; if (!e) continue;
      const w = woerter(r.titel);
      const gedeckt = vorhanden.some(x => x.e === e && [...w].filter(k => x.w.has(k)).length >= Math.max(2, Math.ceil(w.size * 0.5)));
      if (gedeckt) continue;
      const stuf = p.tendenz === "unguenstig" ? b.unguenstig : b.wahrscheinlich;
      V_({ wann: { sofort: "jetzt vorbereiten", "2h": "in den nächsten 2 Stunden", "24h": "in den nächsten 24 Stunden" }[r.prio] || "bald", rang: { sofort: 20, "2h": 120, "24h": 900 }[r.prio] || 500, einheiten: [e], schluessel: b.id + r.titel, prognose: true,
        titel: r.titel, text: `Mögliche Entwicklung (${b.label}${p.tendenz === "unguenstig" ? ", eher ungünstig" : ""}): ${stuf} Annahme aus der Prognose, keine Vorhersage.`,
        aktion: { typ: "aufgabe", titel: r.titel, prio: r.prio, schutzziel: r.schutzziel, beschreibung: `Aus der Vorschau (${b.label}).` } });
    }
    for (const f of p.fakten.filter(f => /Rechnerisch|Meldehöhe in etwa/.test(f)).filter(f => { const m = /in etwa (\d+) h/.exec(f); return !m || +m[1] <= 24; })) V_({ wann: "Entwicklung", rang: 60, einheiten: ["LAGE", "UMWELT", "ORDNUNG", "LTG"], schluessel: f.slice(0, 50), titel: "Pegelentwicklung", text: f });
  } catch (err) { console.warn("Vorschau Prognose", err); }
  if (lage?.beginn && jetzt - new Date(lage.beginn) > 6 * 3600e3 && lage.status !== "beendet") V_({ wann: "jetzt planen", rang: 100, einheiten: ["INNEN", "LTG"], schluessel: "abloesung", titel: "Ablösung des Stabes planen", text: `Die Lage läuft seit ${dauerText(lage.beginn)}. Schichtplan, Verpflegung des Stabes und Übergabe vorbereiten.` });

  H.sort((a, b) => (b.stufe - a.stufe) || (b.zeit || "").localeCompare(a.zeit || ""));
  V.sort((a, b) => a.rang - b.rang);
  const neuRot = H.filter(h => h.stufe >= 3 && !stand.hinweise.some(x => x.id === h.id));
  stand = { lageId, zeit: new Date().toISOString(), hinweise: H, vorschau: V, sperr, wege, neuRot };
  melden();
  return stand;
}

// Über eine Kopie laufen: Ansichten melden sich beim Neuzeichnen ab und wieder an (sonst Endlosschleife im Set)
function melden() { for (const fn of [...lauscher]) { if (!lauscher.has(fn)) continue; try { fn(stand); } catch (e) { console.error(e); } } }

// Laufende Prüfung: nach Änderungen (gebündelt) und jede Minute
let warte = null, timer = null, laeuft = false, nochmal = false;
export async function pruefen() {
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  try { await berechnen(); } catch (e) { console.error("Auswirkungen", e); }
  laeuft = false;
  if (nochmal) { nochmal = false; planen(); }
}
function planen(ms = 900) { clearTimeout(warte); warte = setTimeout(pruefen, ms); }
export function starten() {
  onChange(typ => { if (["aufgabe", "karteneintrag", "brueckenstatus", "anfrage", "meldung", "lagedaten", "lage", "auswertung", "*"].includes(typ) || (typ === "einstellungen" && stand.lageId !== aktiveLageId())) planen(); });
  if (!timer) timer = setInterval(pruefen, 60000);
  planen(1500);
}
export const EINHEIT_IDS = EINHEITEN.map(e => e.id);
