// Ablaufplan einer Aufgabe als Baum wie in einem Dateiverzeichnis: Phase › Schritt › Unterpunkte.
// Jede Ebene lässt sich auf- und zuklappen. Die Unterpunkte sind Merkhilfen (Vorschläge), keine Vorschrift.
// Sie lassen sich abhaken; der Haken gehört zur Aufgabe und ist an allen Arbeitsplätzen sichtbar.
import { h, datumZeit, lsGet, lsSet, rueckfrage, eingabe, toast } from "./util.js";
import { vorlage } from "./vorlagen.js";
import * as A from "./aufgabe.js";

export const PHASEN = ["Klären und vorbereiten", "Veranlassen", "Durchführen und überwachen", "Abschließen und dokumentieren"];

// je Ablauf und Schritt: [Phase (0–3), Unterpunkte]
const P = {
  allgemein: {
    uebernommen: [0, ["Bearbeiter in der Aufgabe eintragen", "Frist und Rückmeldeweg mit der Leitung klären", "Ort der Aufgabe eintragen, damit Karte und Hinweise greifen"]],
    arbeit: [2, ["Zwischenstand als Sachstand eintragen", "Hindernisse sofort der eigenen Einheit und der Leitung melden"]],
    ergebnis: [2, ["Ergebnis kurz und prüfbar festhalten: wer, was, wann", "Offene Reste als neue Aufgabe oder als Anfrage an die zuständige Einheit anlegen"]],
    rueck: [3, ["Rückmeldung an die Leitung geben", "Aufgabe mit Ergebnis abschließen"]] },
  verpflegung: {
    bedarf: [0, ["Personenzahl getrennt nach Betroffenen und Einsatzkräften", "Ausgabeort, Uhrzeit und voraussichtliche Dauer", "Besondere Kost: vegetarisch, ohne Schweinefleisch, Allergien, Kleinkinder", "Getränke und Trinkwasser mitplanen"]],
    angefragt: [1, ["Lieferanten aus den Empfehlungen wählen und als Lieferant eintragen", "Leistung je Stunde und Lieferzeit erfragen", "Preis je Portion erfragen und in den Mengen prüfen"]],
    bestellt: [1, ["Bestellung mit Menge, Ort, Uhrzeit und Ansprechperson bestätigen lassen", "Kostenübernahme klären (Auftrag durch den Kreis)", "Ausgabestelle, Geschirr und Helfer für die Ausgabe regeln"]],
    unterwegs: [2, ["Lieferweg prüfen: Hinweise des Programms zu Sperrungen beachten", "Empfang am Ausgabeort ankündigen"]],
    geliefert: [2, ["Menge und Zustand bei der Übergabe prüfen", "Ausgabe vermerken, Folgebedarf für die nächste Mahlzeit klären"]],
    abrechnung: [3, ["Lieferschein mit der Bestellung vergleichen", "Rechnungsbetrag als tatsächliche Kosten eintragen"]] },
  geraet: {
    bedarf: [0, ["Art des Geräts, Einsatzort und Dauer festlegen", "Bediener nötig? Wer weist vor Ort ein?", "Zufahrt und Aufstellfläche prüfen (Brücken, Engstellen, Tragfähigkeit)"]],
    angefragt: [1, ["Unternehmen aus den Empfehlungen anfragen, Alternativen: Bauhof, Technisches Hilfswerk", "Verfügbarkeit, Anfahrtszeit und Stundensatz erfragen"]],
    zusage: [1, ["Auftrag mit Umfang, Zeit und Ansprechperson bestätigen", "Kostenübernahme klären", "Einweiser vor Ort benennen"]],
    unterwegs: [2, ["Anfahrtsweg prüfen: Hinweise des Programms zu Sperrungen beachten", "Ankunft an der Einsatzstelle ankündigen"]],
    einsatz: [2, ["Beginn vermerken, Stunden mitschreiben lassen", "Betankung für längere Einsätze klären"]],
    ende: [2, ["Einsatzende vermerken", "Schäden und Besonderheiten festhalten"]],
    abrechnung: [3, ["Stundenzettel gegenzeichnen und prüfen", "Rechnungsbetrag als tatsächliche Kosten eintragen"]] },
  raeumen: {
    erkundet: [0, ["Umfang: Länge, Zahl der Bäume, Art des Materials", "Gefahr: Freileitungen, Hang, Wasser, Nachrutschen", "Zufahrt für Gerät", "Sperrstelle auf der Lagekarte eintragen"]],
    beauftragt: [1, ["Zuständigkeit klären: Straßenbaulastträger, Bauhof, Feuerwehr, Forst oder Unternehmen", "Gerät anfordern (eigene Aufgabe „Gerät“ oder Anfrage)", "Absicherung der Arbeitsstelle regeln"]],
    laeuft: [2, ["Zwischenstand melden lassen", "Voraussichtliche Freigabe an Leitung und wartende Einheiten geben"]],
    frei: [2, ["Befahrbarkeit prüfen lassen: Fahrbahn, Bankett, Brücke"]],
    gemeldet: [3, ["Sperrung auf der Lagekarte aufheben", "Einheiten mit wartenden Lieferungen informieren"]] },
  personal: {
    bedarf: [0, ["Anzahl, Tätigkeit, Qualifikation und Zeitraum festlegen", "Treffpunkt und Ansprechperson benennen", "Schutzkleidung und Verpflegung der Helfer mitplanen"]],
    angefragt: [1, ["Hilfsorganisationen, Verwaltung oder Unternehmen anfragen", "Kostenregelung klären"]],
    zusage: [1, ["Stärke, Ankunftszeit und Führungskraft notieren"]],
    einsatz: [2, ["Einweisung und Registrierung der Helfer", "Ablösung rechtzeitig planen"]],
    ende: [2, ["Helfer entlassen, Rückmeldung an die anfordernde Stelle"]],
    abrechnung: [3, ["Stundennachweise prüfen", "Kosten eintragen"]] },
  unterkunft: {
    objekt: [0, ["Objekt außerhalb des Gefahrengebiets wählen", "Kapazität, Heizung, Sanitär, Küche, Barrierefreiheit und Notstrom prüfen", "Schlüsselträger oder Hausmeister erreichen"]],
    offen: [1, ["Betten, Decken und Sitzgelegenheiten", "Sanitär und Heizung in Betrieb", "Registrierung der Aufgenommenen vorbereiten", "Beschilderung und Zufahrt"]],
    betreuung: [1, ["Betreuungsdienst anfordern", "Verpflegung als eigene Aufgabe anlegen", "Pflegebedürftige, Kinder und Haustiere bedenken"]],
    betrieb: [2, ["Belegung regelmäßig melden", "Bedarf an Medikamenten, Babynahrung, Hygieneartikeln erfragen", "Untergebrachte regelmäßig informieren"]],
    zu: [3, ["Rückkehr oder andere Unterbringung klären", "Reinigung und Übergabe an den Eigentümer"]],
    abrechnung: [3, ["Kosten erfassen und prüfen"]] },
  transport: {
    bedarf: [0, ["Personen (davon liegend oder im Rollstuhl) oder Güter", "Start, Ziel und Zeitpunkt", "Begleitpersonal nötig?"]],
    angefragt: [1, ["Busunternehmen oder Hilfsorganisation anfragen", "Fahrzeugart und Kosten klären"]],
    zusage: [1, ["Fahrer, Fahrzeug, Abfahrtszeit und Rufnummer notieren"]],
    unterwegs: [2, ["Strecke prüfen: Hinweise des Programms zu Sperrungen beachten", "Ankunft am Ziel ankündigen"]],
    erledigt: [2, ["Übergabe am Ziel bestätigen lassen", "Zahl der Beförderten festhalten"]],
    abrechnung: [3, ["Fahrten erfassen und prüfen"]] },
  material: {
    bedarf: [0, ["Artikel, Menge, Lieferort und Termin festlegen", "Bestände bei Kreis, Gemeinden und Feuerwehr prüfen"]],
    angebot: [1, ["Preis und Lieferzeit erfragen", "Bei Dringlichkeit den Grund für die Direktvergabe vermerken"]],
    bestellt: [1, ["Bestellung bestätigen lassen", "Empfänger und Abladehilfe benennen"]],
    unterwegs: [2, ["Lieferweg prüfen: Hinweise des Programms zu Sperrungen beachten"]],
    geliefert: [2, ["Menge prüfen", "Ausgabe dokumentieren"]],
    abrechnung: [3, ["Lieferschein und Rechnung prüfen", "Kosten eintragen"]] },
  notstrom: {
    bedarf: [0, ["Benötigte Leistung und Anschlussart klären", "Einspeisepunkt vorhanden? Elektrofachkraft für den Anschluss?", "Dringlichkeit: Beatmung, Heimbetrieb, Pumpen, Kühlung"]],
    angefragt: [1, ["Technisches Hilfswerk, Netzbetreiber oder Unternehmen anfragen", "Leistung, Kabel und Anschlussart abgleichen"]],
    zusage: [1, ["Ankunftszeit notieren", "Fachkraft für den Anschluss sicherstellen"]],
    unterwegs: [2, ["Zufahrt und Aufstellort festlegen"]],
    laeuft: [2, ["Übergabe an den Betreiber", "Laufzeit und Verbrauch notieren"]],
    tanken: [2, ["Kraftstoffart und Verbrauch je Stunde", "Lieferant und Tankintervall festlegen"]],
    abbau: [3, ["Netz wieder stabil? Rückbau erst nach Bestätigung des Betreibers", "Betriebsstunden und Kraftstoff abrechnen"]] },
  warnung: {
    entwurf: [0, ["Was ist passiert, wo, was sollen die Menschen tun, wo gibt es Hilfe, wann folgt die nächste Information", "Nur bestätigte Tatsachen verwenden", "Einfache Sprache, keine Abkürzungen"]],
    freigabe: [1, ["Freigabe der Leitung einholen", "Mit Einsatzleitung und Polizei abstimmen"]],
    raus: [2, ["Kanäle: Warn-Apps über die Leitstelle, Internetseite, soziale Medien, Rundfunk, Lautsprecher", "Uhrzeit und Kanäle vermerken"]],
    wirkung: [3, ["Rückfragen am Bürgertelefon auswerten", "Zeitpunkt der nächsten Information festlegen"]] },
  einrichtung: {
    erreicht: [0, ["Leitung oder Notfallnummer anrufen", "Nicht erreichbar: Träger anrufen oder Kontrolle vor Ort veranlassen"]],
    lage: [1, ["Zahl der Personen, davon nicht gehfähig", "Strom, Wasser, Heizung, Personal", "Medizinischer Bedarf, Medikamente, Sauerstoff", "Muss verlegt oder geräumt werden?"]],
    veranlasst: [2, ["Unterstützung als Aufgabe oder Anfrage anlegen", "Rückruftermin vereinbaren"]],
    rueck: [3, ["Ergebnis an Lage und Leitung melden"]] },
  kontrolle: {
    beauftragt: [0, ["Wer fährt, mit welchem Auftrag, Rückmeldung an wen", "Eigenschutz ansprechen"]],
    vorort: [2, ["Ankunft melden lassen"]],
    ergebnis: [2, ["Befund mit Uhrzeit festhalten, möglichst mit Foto"]],
    karte: [3, ["Lagekarte berichtigen", "Brücken- und Straßenzustand eintragen"]] },
  sperrung: {
    abgestimmt: [0, ["Polizei und Straßenbaulastträger beteiligen", "Rettungswege und Anfahrt der Feuerwehr bedenken"]],
    steht: [1, ["Beschilderung und Absperrmaterial", "Sperrung mit Uhrzeit auf der Lagekarte eintragen"]],
    umleitung: [1, ["Brücken, Engstellen und Tragfähigkeit der Umleitung prüfen", "Busse und Schwerverkehr bedenken"]],
    info: [2, ["Leitstelle, Rettungsdienst und Busunternehmen informieren", "Meldung für die Bevölkerung über die Pressestelle"]],
    auf: [3, ["Freigabe durch die zuständige Stelle", "Sperrung auf der Lagekarte aufheben"]] },
  raeumung: {
    entscheidung: [0, ["Anordnung der zuständigen Stelle mit Uhrzeit im Stabstagebuch vermerken"]],
    gebiet: [0, ["Straßenzüge und Personenzahl", "Hilflose: Heime, Pflegebedürftige zu Hause, Kinder", "Sammelstellen und Wege außerhalb der Gefahr"]],
    gewarnt: [1, ["Warntext und Kanäle festlegen", "Lautsprecherdurchsagen und Kontakt an der Haustür"]],
    bereit: [1, ["Busse und Krankentransport bestellt", "Unterkunft geöffnet, Registrierung vorbereitet"]],
    laeuft: [2, ["Hilflose zuerst", "Fortschritt je Abschnitt melden lassen", "Geräumtes Gebiet sichern (Polizei)"]],
    fertig: [2, ["Kontrolle des Gebiets", "Tiere und zurückgebliebene Personen bedenken"]],
    rueckkehr: [3, ["Freigabe erst nach Prüfung von Standsicherheit, Strom und Wasser", "Bevölkerung über die Rückkehr informieren"]] },
  entscheidung: {
    vorlage: [0, ["Lage in einem Satz", "Möglichkeiten mit Folgen, Kosten und Frist", "Empfehlung der Einheit"]],
    vortrag: [1, ["Vortrag in der Lagebesprechung oder sofort bei Gefahr im Verzug"]],
    entschieden: [2, ["Entscheidung mit Uhrzeit und Namen im Stabstagebuch vermerken"]],
    bekannt: [3, ["Betroffene Einheiten informieren", "Folgeaufgaben anlegen"]] },
};

const info = (a, st) => P[a.vorlage || "allgemein"]?.[st.id] || (st.eigen ? [2, []] : null);

// Baum als Daten: [{ nr, titel, schritte: [{ schritt, punkte, erledigtePunkte }] }]
export function baum(a) {
  const n = a.schritte.length, phasen = PHASEN.map((titel, i) => ({ nr: i + 1, titel, schritte: [] }));
  a.schritte.forEach((st, i) => {
    const x = info(a, st), phase = x ? x[0] : Math.min(3, Math.floor(i / Math.max(1, n) * 4));
    phasen[phase].schritte.push({ schritt: st, punkte: x?.[1] || [], haken: a.unter?.[st.id] || [] });
  });
  return phasen.filter(p => p.schritte.length);
}

// Für das PDF und die Dokumentvorschau
export function ablaufBloecke(a) {
  const next = A.naechsterSchritt(a);
  return [{ liste: baum(a).map(p => ({ text: `Phase ${p.nr}: ${p.titel} (${p.schritte.filter(x => x.schritt.erledigt).length} von ${p.schritte.length} erledigt)`, fett: true,
    kinder: p.schritte.map(x => ({ text: `${x.schritt.erledigt ? "☑" : "☐"} ${x.schritt.titel}${x.schritt.erledigt ? ` · erledigt ${datumZeit(x.schritt.erledigt)}${x.schritt.von ? " · " + x.schritt.von : ""}${x.schritt.notiz ? " · " + x.schritt.notiz : ""}` : next && next.id === x.schritt.id && A.offen(a) ? " · als Nächstes" : ""}`,
      kinder: x.punkte.map((t, i) => `${x.haken[i] ? "☑" : "☐"} ${t}`) })) })) }];
}

const zuSchluessel = id => "baum." + id;
function zuMenge(a) { try { return new Set(JSON.parse(lsGet(zuSchluessel(a.id)) || "null") || []); } catch { return new Set(); } }

// Baum als Element. darf = eigene Einheit darf ändern, neu = Neuzeichnen nach Änderung
export function ablaufBaum(a, { darf = false, neu = () => {}, versuch = fn => fn() } = {}) {
  const phasen = baum(a), next = A.naechsterSchritt(a), offen = A.offen(a);
  const gemerkt = lsGet(zuSchluessel(a.id)) !== null, zu = zuMenge(a);
  // Ohne gemerkten Zustand: Phasen offen, nur der nächste Schritt aufgeklappt
  if (!gemerkt) for (const p of phasen) for (const x of p.schritte) if (!(next && x.schritt.id === next.id)) zu.add("s." + x.schritt.id);
  const merke = () => lsSet(zuSchluessel(a.id), JSON.stringify([...zu]));
  const wurzel = h("ul", { class: "baum" });
  const knoten = (id, hatKinder, zeile, kinder) => {
    const li = h("li", { class: zu.has(id) ? "zu" : "", "data-knoten": id });
    const auf = h("button", { class: "baum-auf", type: "button", disabled: !hatKinder || null, title: "Auf- oder zuklappen", "aria-expanded": String(!zu.has(id)), onclick: () => { const jetztZu = !li.classList.contains("zu"); li.classList.toggle("zu", jetztZu); auf.textContent = jetztZu ? "▸" : "▾"; auf.setAttribute("aria-expanded", String(!jetztZu)); jetztZu ? zu.add(id) : zu.delete(id); merke(); } }, zu.has(id) ? "▸" : "▾");
    zeile.prepend(auf);
    zeile.addEventListener("dblclick", e => { if (!e.target.closest("button, input")) auf.click(); });
    li.append(zeile); if (kinder) li.append(kinder);
    return li;
  };
  for (const p of phasen) {
    const fertig = p.schritte.filter(x => x.schritt.erledigt).length, alle = fertig === p.schritte.length;
    const kinder = h("ul", {});
    for (const x of p.schritte) {
      const st = x.schritt, dran = offen && next && st.id === next.id;
      const zeile = h("div", { class: "baum-zeile" + (st.erledigt ? " fertig" : dran ? " aktuell" : "") },
        h("span", { class: "baum-marke" + (st.erledigt ? " fertig" : dran ? " laeuft" : "") }, st.erledigt ? "✓" : dran ? "➤" : ""),
        h("div", { class: "baum-text" }, h("b", {}, st.titel),
          st.erledigt ? h("span", { class: "muted" }, `erledigt ${datumZeit(st.erledigt)}${st.von ? " · " + st.von : ""}${st.notiz ? " · " + st.notiz : ""}`) : dran ? h("span", { class: "muted" }, "als Nächstes zu tun") : null),
        darf && offen ? h("div", { class: "baum-knoepfe" }, ...(st.erledigt
          ? [h("button", { class: "klein ab-zurueck", type: "button", title: "Schritt zurücknehmen (bleibt in der Chronik sichtbar)", onclick: async () => { if (await rueckfrage(`Schritt „${st.titel}“ zurücknehmen?`)) { await versuch(() => A.schrittSetzen(a, st.id, false)); neu(); } } }, "zurück")]
          : [h("button", { class: dran ? "primaer erledigt-knopf" : "klein", type: "button", onclick: async () => { await versuch(() => A.schrittSetzen(a, st.id, true)); neu(); } }, "✓ erledigt"),
             h("button", { class: "klein", type: "button", title: "Erledigt mit kurzer Notiz", onclick: async () => { const t = await eingabe(`„${st.titel}“ erledigt. Notiz dazu (z. B. bei wem, bis wann):`, ""); if (t !== null) { await versuch(() => A.schrittSetzen(a, st.id, true, t.trim())); neu(); } } }, "mit Notiz …")])) : null);
      const blaetter = x.punkte.length ? h("ul", {}, ...x.punkte.map((t, i) => h("li", {}, h("label", { class: "baum-blatt" },
        h("input", { type: "checkbox", checked: !!x.haken[i] || null, disabled: !(darf && offen) || null, onchange: async e => { await versuch(() => A.unterpunktSetzen(a, st.id, i, e.target.checked)); } }), h("span", {}, t))))) : null;
      kinder.append(knoten("s." + st.id, !!blaetter, zeile, blaetter));
    }
    const zeile = h("div", { class: "baum-zeile" + (alle ? " fertig" : "") },
      h("span", { class: "baum-marke phase" + (alle ? " fertig" : "") }, alle ? "✓" : String(p.nr)),
      h("div", { class: "baum-text" }, h("b", {}, `Phase ${p.nr}: ${p.titel}`), h("span", { class: "muted" }, `${fertig} von ${p.schritte.length} ${p.schritte.length === 1 ? "Schritt" : "Schritten"} erledigt`)));
    wurzel.append(knoten("p." + p.nr, true, zeile, kinder));
  }
  const alleSetzen = zuAlle => { zu.clear(); wurzel.querySelectorAll("li[data-knoten]").forEach(li => { const id = li.dataset.knoten, soll = zuAlle && !id.startsWith("p."); li.classList.toggle("zu", soll); const b = li.querySelector(":scope > .baum-zeile > .baum-auf"); if (b) { b.textContent = soll ? "▸" : "▾"; b.setAttribute("aria-expanded", String(!soll)); } if (soll) zu.add(id); }); merke(); };
  const leiste = h("div", { class: "baum-leiste" },
    h("button", { class: "klein", type: "button", onclick: () => alleSetzen(false) }, "▾ alles aufklappen"),
    h("button", { class: "klein", type: "button", onclick: () => alleSetzen(true) }, "▸ Schritte zuklappen"),
    darf && offen ? h("button", { class: "klein", type: "button", onclick: async () => { const t = await eingabe("Eigenen Schritt ergänzen", ""); if (t?.trim()) { await versuch(() => A.schrittDazu(a, t)); neu(); } } }, "+ eigenen Schritt") : null,
    h("span", { class: "muted" }, `Ablauf „${vorlage(a.vorlage).name}“ · Unterpunkte sind Merkhilfen`));
  return h("div", { class: "ablaufplan" }, leiste, wurzel);
}
export { toast };
