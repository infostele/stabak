// Kommunikation: Pressemitteilung, Beitrag für soziale Medien, Warn- und Durchsagetext, Antworten für das
// Bürgertelefon. Erzeugt aus den Daten der Lage (bestätigte Meldungen, Lagekarte, Unterkünfte, Sammelplätze,
// Anlaufstellen, Notrufnummern). Sachlich, ehrlich, mit Verhaltenshinweisen, ohne Panik.
// Jeder Text ist ein ENTWURF und braucht die Freigabe durch Gesamtleitung und Pressestelle.
import { h, anhaengen, datumZeit, zeit, toast, download, eingabe, mz } from "./util.js";
import { alle, speichern, einstellung, setzeEinstellung } from "./store.js";
import { aktiveLage, log } from "./lagebuch.js";
import { DB, orteErkennen, gemeinde } from "./datenbasis.js";
import { auswerten as analyse } from "./analyse.js";
import { auswerten as lkAuswerten } from "./lagekarte.js";

export const ARTEN = {
  presse: "Pressemitteilung",
  social: "Soziale Medien (max. 500 Zeichen)",
  warnung: "Warn- und Durchsagetext",
  faq: "Bürgertelefon: Fragen und Antworten",
};

const VERHALTEN = {
  hochwasser: ["Meiden Sie Uferbereiche, Brücken und überflutete Straßen. Schon wenig fließendes Wasser kann Menschen und Autos mitreißen.", "Betreten Sie keine Keller und Tiefgaragen, in die Wasser eindringt. Es besteht Lebensgefahr durch Strom und Strömung.", "Bringen Sie Fahrzeuge aus tief liegenden Bereichen weg, solange das gefahrlos möglich ist.", "Schalten Sie den Strom in gefährdeten Räumen nur ab, wenn der Sicherungskasten trocken erreichbar ist."],
  starkregen: ["Gehen Sie nicht in Keller, Unterführungen und Tiefgaragen. Dort kann Wasser sehr schnell steigen.", "Halten Sie Abstand zu Bächen und Gräben. Sie können in Minuten stark anschwellen.", "Fahren Sie nicht durch überflutete Straßen. Die Wassertiefe ist nicht erkennbar."],
  hangrutsch: ["Meiden Sie den gesperrten Bereich und beachten Sie Absperrungen. Der Hang kann weiter in Bewegung sein.", "Nutzen Sie die ausgeschilderte Umleitung."],
  sperrung: ["Meiden Sie den gesperrten Bereich und folgen Sie der Umleitung. So bleiben Wege für Rettungskräfte frei."],
  strom: ["Schalten Sie elektrische Geräte aus. So vermeiden Sie Schäden, wenn der Strom zurückkommt.", "Halten Sie Kühl- und Gefrierschrank geschlossen. Die Kälte hält dann länger.", "Nutzen Sie Kerzen nur unter Aufsicht. Brandgefahr.", "Wenn Telefon und Mobilfunk ausfallen: Notrufe können an den Notfall-Anlaufstellen abgesetzt werden."],
  wasser: ["Befolgen Sie die Hinweise des Gesundheitsamts zur Nutzung des Leitungswassers.", "Nutzen Sie die angegebenen Ausgabestellen für Trinkwasser."],
  brand: ["Schließen Sie Fenster und Türen. Schalten Sie Lüftung und Klimaanlage aus.", "Meiden Sie das Gebiet. So behindern Sie die Einsatzkräfte nicht."],
  gefahrstoff: ["Bleiben Sie in geschlossenen Räumen. Schließen Sie Fenster und Türen, schalten Sie Lüftung und Klimaanlage aus.", "Meiden Sie das Gebiet und folgen Sie den Anweisungen von Feuerwehr und Polizei."],
  hitze: ["Trinken Sie ausreichend Wasser, auch ohne Durst.", "Meiden Sie körperliche Anstrengung in der Mittagshitze.", "Schauen Sie nach älteren und alleinlebenden Nachbarn."],
  sturm: ["Meiden Sie Wälder und Alleen. Äste und Bäume können umstürzen.", "Sichern Sie lose Gegenstände im Freien.", "Verzichten Sie auf nicht notwendige Fahrten."],
  tk: ["Notrufe sind bei Ausfall von Telefon und Mobilfunk an den Notfall-Anlaufstellen möglich.", "Informieren Sie sich über das Radio."],
  evakuierung: ["Folgen Sie den Anweisungen von Feuerwehr und Polizei.", "Nehmen Sie das Nötigste mit: Medikamente, Ausweise, Ladegerät, warme Kleidung.", "Informieren Sie Ihre Nachbarn und helfen Sie Menschen, die Unterstützung brauchen.", "Wer nicht bei Verwandten oder Freunden unterkommen kann, findet Platz in den Notunterkünften."],
};
const ALLGEMEIN = ["Wählen Sie 112 nur in Notfällen, damit die Leitungen für Notrufe frei bleiben.", "Informieren Sie sich über das Radio, die Warn-App NINA und die Kanäle der Kreisverwaltung.", "Teilen Sie keine unbestätigten Meldungen.", "Achten Sie auf Ihre Nachbarn, besonders auf ältere Menschen und Menschen mit Behinderungen."];

let box;
export async function render(container) {
  box = container;
  const lage = await aktiveLage();
  if (!lage) { anhaengen(box, h("div", { class: "leer" }, "Bitte zuerst oben eine Lage anlegen oder wählen.")); return; }
  const ue = einstellung("betriebsart") === "Übung";
  const daten = await sammeln(lage);
  const art = h("select", {}, ...Object.entries(ARTEN).map(([k, v]) => h("option", { value: k }, v)));
  const gebiet = h("input", { value: daten.gebiet.map(g => g.name).join(", "), placeholder: "Betroffene Gemeinden (für Anlaufstellen und Ansprache)" });
  const kern = h("textarea", { placeholder: "Kernbotschaft in einem Satz (optional, sonst aus der Lage gebildet)", style: "min-height:50px" });
  const naechste = h("input", { type: "time", value: zeit(new Date(Date.now() + 2 * 3600e3)) });
  const telefon = h("input", { value: einstellung("buergertelefon", ""), placeholder: "Nummer Bürgertelefon, falls geschaltet" });
  telefon.onchange = () => setzeEinstellung("buergertelefon", telefon.value.trim());
  const SZ_NAME = { hochwasser: "Hochwasser", starkregen: "Starkregen", hangrutsch: "Hangrutsch", sperrung: "Straßensperrung", strom: "Stromausfall", wasser: "Ausfall Trinkwasser", brand: "Brand", gefahrstoff: "Gefahrstoff", hitze: "Hitze", sturm: "Sturm", tk: "Ausfall Telefon und Internet", evakuierung: "Evakuierung" };
  const szWahl = h("div", { class: "zeile" }, ...Object.keys(VERHALTEN).map(id => h("label", { class: "check", style: "display:flex;gap:6px;align-items:center;margin:0 10px 0 0;color:inherit" }, h("input", { type: "checkbox", value: id, checked: daten.szIds.has(id) || null }), SZ_NAME[id] || id)));
  const ta = h("textarea", { class: "textausgabe", style: "min-height:420px" });
  const zz = h("div", { class: "zeichen" });
  ta.oninput = () => { const n = ta.value.length; zz.textContent = `${n} Zeichen`; zz.classList.toggle("zuviel", art.value === "social" && n > 500); };
  const verlauf = h("div", { class: "versionen" });
  const erzeugen = () => {
    const sz = [...szWahl.querySelectorAll("input:checked")].map(i => i.value);
    const ags = orteErkennen(gebiet.value).map(o => o.ags);
    ta.value = text(art.value, { lage, daten, sz, ags, kern: kern.value.trim(), naechste: naechste.value, telefon: telefon.value.trim(), ue });
    ta.oninput();
  };
  const zeigeVerlauf = async () => {
    const k = (await alle("kommunikation", lage.id)).sort((a, b) => b.zeit.localeCompare(a.zeit));
    verlauf.innerHTML = "";
    if (!k.length) verlauf.append(h("div", { class: "muted" }, "Noch nichts gespeichert."));
    for (const x of k) verlauf.append(h("div", { class: "version", onclick: () => { art.value = x.artId || "presse"; ta.value = x.text; ta.oninput(); } },
      h("b", {}, `${datumZeit(x.zeit)} ${ARTEN[x.artId] || x.art}`), h("div", { class: "muted" }, `${x.status}${x.freigabe ? " durch " + x.freigabe.von + " " + datumZeit(x.freigabe.zeit) : ""} · ${x.von || ""}`)));
  };
  const sichern = async (status) => {
    if (!ta.value.trim()) return toast("Kein Text", "warn");
    let freigabe = null;
    if (status === "Freigegeben") {
      const wer = (await eingabe("Freigegeben durch (Name, Funktion)", "", { ok: "Freigabe dokumentieren" }))?.trim();
      if (!wer) return;
      freigabe = { von: wer, zeit: new Date().toISOString() };
    }
    const t = status === "Freigegeben" ? ta.value.replace(/^ENTWURF, Freigabe durch Gesamtleitung und Pressestelle erforderlich\n*/m, "") : ta.value;
    await speichern({ typ: "kommunikation", lageId: lage.id, artId: art.value, art: ARTEN[art.value], titel: t.split("\n").find(l => l.trim() && !/^(ÜBUNG|ENTWURF)/.test(l))?.slice(0, 90), text: t, status, freigabe, zeit: new Date().toISOString(), von: einstellung("nutzer", "") });
    await log(`${ARTEN[art.value]} ${status === "Freigegeben" ? "freigegeben durch " + freigabe.von : "als Entwurf gespeichert"}`, { art: "Bevölkerungsinformation", entscheidung: status === "Freigegeben" ? "Freigabe Veröffentlichung" : "" });
    toast(status === "Freigegeben" ? "Freigabe dokumentiert" : "Entwurf gespeichert", "ok"); zeigeVerlauf();
  };
  anhaengen(box, h("div", { class: "raster r12" },
    h("div", {},
      h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Bevölkerungsinformation"),
        h("label", {}, "Art des Textes"), art, h("label", {}, "Gebiet"), gebiet, h("label", {}, "Kernbotschaft"), kern,
        h("div", { class: "raster r2" }, h("div", {}, h("label", {}, "Nächste Information um"), naechste), h("div", {}, h("label", {}, "Bürgertelefon"), telefon)),
        h("label", {}, "Verhaltenshinweise für"), szWahl,
        h("div", { class: "zeile", style: "margin-top:10px" }, h("button", { class: "primaer", onclick: erzeugen }, "Text erzeugen"),
          h("button", { onclick: () => kiUeberarbeiten(ta, art.value) }, "Mit KI überarbeiten")),
        h("div", { class: "muted", style: "margin-top:8px" }, "Inhalt aus der Lage: ", `${mz(daten.best.length, "bestätigte Meldung", "bestätigte Meldungen")}, ${mz(daten.unterkuenfte.length, "Notunterkunft", "Notunterkünfte")}, ${mz(daten.sammel.length, "Sammelplatz", "Sammelplätze")}, ${mz(daten.anlauf.length, "Anlaufstelle", "Anlaufstellen")}, ${mz(daten.notrufe.length, "Notrufnummer", "Notrufnummern")}. Unbestätigte Meldungen werden nicht verwendet.`)),
      h("div", { class: "karte" }, h("h3", { style: "margin-top:0" }, "Gespeicherte Texte"), verlauf)),
    h("div", { class: "karte" },
      h("div", { class: "zeile" }, h("h3", { class: "wachsen", style: "margin:0" }, "Text (bearbeitbar)"),
        h("button", { onclick: () => { navigator.clipboard?.writeText(ta.value); toast("Kopiert", "ok"); } }, "Kopieren"),
        h("button", { onclick: () => download(`${art.value}_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "")}.txt`, ta.value, "text/plain") }, "Als Datei"),
        h("button", { onclick: () => sichern("Entwurf") }, "Als Entwurf speichern"),
        h("button", { class: "primaer", onclick: () => sichern("Freigegeben") }, "Freigabe dokumentieren")),
      ta, zz,
      h("div", { class: "hinweis" }, "Prüfen vor Freigabe: nur bestätigte Tatsachen, keine Opferzahlen ohne Bestätigung durch Polizei oder Einsatzleitung, Uhrzeit und Stand, Ansprechstelle. Freigabe durch Gesamtleitung und Pressestelle."))));
  erzeugen(); zeigeVerlauf();
}
export function aktualisieren() {}

async function sammeln(lage) {
  const [meld, ausw, eintr, kap] = await Promise.all(["meldung", "auswertung", "karteneintrag", "kapazitaet"].map(t => alle(t, lage.id)));
  const best = meld.filter(m => m.verlaesslichkeit === "bestätigt").sort((a, b) => a.zeit.localeCompare(b.zeit));
  const a = ausw.sort((x, y) => y.zeit.localeCompare(x.zeit))[0];
  const szIds = new Set(a?.erkannt?.szIds || analyse({ text: `${lage.titel || ""}. ${lage.beschreibung || ""}` }).erkannt.szIds);
  const lk = lkAuswerten(eintr);
  for (const x of lk) { if (x.e.art === "evakuierung") szIds.add("evakuierung"); if (["sperrung", "umleitung"].includes(x.e.art)) szIds.add("sperrung"); }
  const gebiet = orteErkennen(`${lage.titel} ${lage.schadengebiet || ""} ${lage.beschreibung || ""}`);
  const ort = e => e.text || e.name || "";
  return {
    best, szIds, lk, gebiet,
    unterkuenfte: [...kap.filter(k => ["geöffnet", "vorbereitet"].includes(k.status)).map(k => ({ name: k.name, ort: k.ort, status: k.status, frei: (+k.plaetze || 0) - (+k.belegt || 0) })), ...lk.filter(x => x.e.art === "unterkunft").map(x => ({ name: ort(x.e) || "Notunterkunft (Lagekarte)", ort: "", status: "laut Lagekarte" }))],
    sammel: lk.filter(x => x.e.art === "sammel").map(x => ort(x.e) || "Sammelplatz (Lagekarte, Bezeichnung fehlt)"),
    anlauf: [...lk.filter(x => x.e.art === "anlauf").map(x => ({ name: ort(x.e) || "Anlaufstelle (Lagekarte)", ort: "" })), ...(DB.kat.ANL || []).map(r => ({ name: r.name, ort: [r.strasse, r.ort].filter(Boolean).join(", "), ags: r.ags, vg: r.verbandsgemeinde }))],
    sperrungen: lk.filter(x => ["sperrung", "umleitung"].includes(x.e.art)).map(x => `${x.typ}: ${ort(x.e) || "siehe Lagekarte"}`),
    notrufe: (DB.kat.NOT || []).filter(r => /^(110|112|116 ?117)$/.test((r.nummer || r.telefon || "").replace(/\s/g, "").replace("116117", "116117")) || /notruf|bereitschaftsdienst/i.test(r.unterkategorie || "")),
  };
}

function text(art, { lage, daten, sz, ags, kern, naechste, telefon, ue }) {
  const jetzt = new Date();
  const gebietTxt = ags.length ? ags.map(a => gemeinde(a)?.name).filter(Boolean).join(", ") : "dem Kreisgebiet";
  const vgs = new Set(ags.map(a => gemeinde(a)?.verbandsgemeinde));
  const anlauf = daten.anlauf.filter(x => !x.vg || !vgs.size || vgs.has(x.vg));
  const hinweise = [...new Set([...sz.flatMap(s => VERHALTEN[s] || []), ...ALLGEMEIN])];
  const fakten = daten.best.slice(-5).map(m => m.inhalt.replace(/\s+/g, " ").trim());
  const kernsatz = kern || `${lage.titel}: Die Kreisverwaltung Altenkirchen informiert über die aktuelle Lage in ${gebietTxt}.`;
  const kopf = [ue ? "ÜBUNG ÜBUNG ÜBUNG" : null, "ENTWURF, Freigabe durch Gesamtleitung und Pressestelle erforderlich"].filter(Boolean);
  const fuss = ue ? ["", "ÜBUNG ÜBUNG ÜBUNG"] : [];
  const unterk = daten.unterkuenfte.map(u => `${u.name}${u.ort ? ", " + u.ort : ""}${u.status === "geöffnet" ? " (geöffnet)" : u.status === "vorbereitet" ? " (wird vorbereitet)" : ""}`);
  const notruf = ["Notruf Feuerwehr und Rettungsdienst: 112", "Polizei: 110", "Ärztlicher Bereitschaftsdienst: 116 117"];
  const stand = `Stand: ${datumZeit(jetzt)} Uhr`;
  if (art === "social") {
    let t = `${kernsatz} ${fakten[0] ? fakten[0].slice(0, 140) + " " : ""}${hinweise.slice(0, 2).join(" ")} ${unterk.length ? "Notunterkunft: " + unterk[0] + ". " : ""}Notruf nur im Notfall: 112. Infos: www.kreis-altenkirchen.de ${zeit(jetzt)} Uhr`;
    t = t.replace(/\s+/g, " ").trim();
    if (t.length > 500) t = t.slice(0, 495).replace(/\s\S*$/, "") + " …";
    return [...kopf, "", t, ...fuss].join("\n");
  }
  if (art === "warnung") {
    return [...kopf, "", `Achtung, eine Durchsage der Kreisverwaltung Altenkirchen für ${gebietTxt}.`, "", kernsatz, ...fakten.slice(-2), "",
      "Was Sie jetzt tun sollten:", ...hinweise.slice(0, 5).map((x, i) => `${i + 1}. ${x}`), "",
      unterk.length ? `Notunterkunft: ${unterk.slice(0, 2).join("; ")}.` : null, daten.sammel.length ? `Sammelplatz: ${daten.sammel.slice(0, 2).join("; ")}.` : null,
      "Im Notfall wählen Sie 112.", `Weitere Informationen im Radio und auf www.kreis-altenkirchen.de. Nächste Information gegen ${naechste} Uhr.`, "", "Ich wiederhole: " + kernsatz, ...fuss].filter(x => x !== null).join("\n");
  }
  if (art === "faq") {
    const F = (f, a) => `F: ${f}\nA: ${a}\n`;
    return [...kopf, "", `Bürgertelefon – Fragen und Antworten zur Lage „${lage.titel}“`, stand, "Nur bestätigte Angaben weitergeben. Unbekanntes ehrlich sagen und Rückruf anbieten.", "",
      F("Was ist passiert?", fakten.length ? fakten.join(" ") : "Die Lage wird gerade erkundet. Bestätigte Angaben folgen."),
      F("Bin ich betroffen?", `Betroffen ist nach derzeitigem Stand ${gebietTxt}. ${daten.sperrungen.length ? "Gesperrt: " + daten.sperrungen.slice(0, 4).join("; ") + "." : ""}`),
      F("Was soll ich tun?", hinweise.slice(0, 5).join(" ")),
      F("Wo kann ich unterkommen?", unterk.length ? unterk.join("; ") + ". Bitte Medikamente, Ausweis und Ladegerät mitnehmen." : "Derzeit ist keine Notunterkunft geöffnet. Falls nötig, wird sie bekannt gegeben."),
      F("Gibt es einen Sammelplatz?", daten.sammel.length ? daten.sammel.join("; ") : "Derzeit nicht. Bei einer Räumung werden Sammelplätze durchgesagt."),
      F("Wo bekomme ich Hilfe, wenn Telefon oder Strom ausfallen?", anlauf.length ? "Notfall-Anlaufstellen: " + anlauf.slice(0, 6).map(x => x.name + (x.ort ? " (" + x.ort + ")" : "")).join("; ") + "." : "Wenden Sie sich an das nächste Feuerwehrhaus."),
      F("Welche Nummern gelten?", notruf.join(", ") + (telefon ? `, Bürgertelefon: ${telefon}` : "") + ". Die 112 bitte nur im Notfall."),
      F("Was ist mit Pflegebedürftigen und Menschen mit Behinderungen?", "Die Einrichtungen im betroffenen Gebiet werden durch den Krisenstab kontaktiert. Angehörige wenden sich bitte zuerst an die Einrichtung. Wer zu Hause Hilfe braucht, nennt Name, Anschrift und Art der Hilfe; wir geben das weiter."),
      F("Wann gibt es neue Informationen?", `Gegen ${naechste} Uhr, im Radio und auf www.kreis-altenkirchen.de.`), ...fuss].join("\n");
  }
  // Pressemitteilung
  return [...kopf, "", `Pressemitteilung der Kreisverwaltung Altenkirchen`, stand, "", kernsatz, "",
    "Was ist passiert?", fakten.length ? fakten.join(" ") : "Die Lage wird derzeit erkundet. Bestätigte Angaben folgen.", "",
    `Wer ist betroffen? Nach derzeitigem Stand ${gebietTxt}.${daten.sperrungen.length ? " Gesperrt sind: " + daten.sperrungen.slice(0, 5).join("; ") + "." : ""}`, "",
    "Was tun die Behörden? Der Verwaltungsstab des Landkreises arbeitet eng mit Feuerwehr, Polizei, Hilfsorganisationen und den Verbandsgemeinden zusammen. Die Einrichtungen für pflegebedürftige Menschen, Kinder und Menschen mit Behinderungen im betroffenen Gebiet werden gezielt informiert.", "",
    "Die Kreisverwaltung bittet die Bevölkerung:", ...hinweise.map((x, i) => `${i + 1}. ${x}`), "",
    unterk.length ? "Notunterkünfte:\n" + unterk.map(u => "- " + u).join("\n") + "\nBitte Medikamente, Ausweis, Ladegerät und warme Kleidung mitnehmen.\n" : null,
    daten.sammel.length ? "Sammelplätze:\n" + daten.sammel.map(s => "- " + s).join("\n") + "\n" : null,
    anlauf.length ? "Notfall-Anlaufstellen (Hilfe und Notruf bei Ausfall von Strom oder Telefon):\n" + anlauf.slice(0, 8).map(x => `- ${x.name}${x.ort ? ", " + x.ort : ""}`).join("\n") + "\n" : null,
    "Wichtige Nummern:", ...notruf.map(n => "- " + n), telefon ? `- Bürgertelefon des Kreises: ${telefon}` : null, "",
    "Unternehmen werden gebeten, ihre Beschäftigten zu informieren und Fahrten in das betroffene Gebiet zu vermeiden.", "",
    "Verlässliche Informationen gibt es im Radio, in der Warn-App NINA und auf www.kreis-altenkirchen.de. Bitte teilen Sie keine unbestätigten Meldungen.",
    `Die nächste Information folgt gegen ${naechste} Uhr.`, "",
    "Erwartete Fragen der Presse (intern, nicht veröffentlichen):",
    "1. Gibt es Verletzte? – Nur Zahlen nennen, die Polizei oder Einsatzleitung bestätigt haben.",
    "2. Wie lange dauert die Lage? – Ehrlich sagen, was bekannt ist; nächste Information zusagen.",
    "3. Waren die Behörden vorbereitet? – Auf Maßnahmen und Zusammenarbeit verweisen, keine Spekulation.", ...fuss].filter(x => x !== null).join("\n");
}

async function kiUeberarbeiten(ta, art) {
  let ki; try { ki = await import("./ki.js"); } catch { return toast("KI nicht verfügbar", "warn"); }
  if (!ki.kiVerfuegbar()) return toast("KI nicht eingerichtet (Einstellungen)", "warn");
  const alt = ta.value; ta.value = "KI überarbeitet den Text …";
  try {
    const r = await ki.fragen([], `Überarbeite diesen Entwurf (${ARTEN[art]}) sprachlich: sachlich, ehrlich, ruhig, kurze Sätze, keine Semikolons, keine Panik, Verhaltenshinweise im Imperativ mit kurzer Begründung. Keine neuen Tatsachen erfinden, keine Zahlen ergänzen. Lies vorher den Lagestand. Gib nur den fertigen Text zurück, mit der ENTWURF-Zeile.${art === "social" ? " Höchstens 500 Zeichen." : ""}\n\n${alt}`);
    ta.value = r.text.trim(); ta.oninput?.();
  } catch (e) { ta.value = alt; toast("KI: " + e.message, "fehler"); }
}
