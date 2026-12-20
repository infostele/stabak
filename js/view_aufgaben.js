// Aufgabentafel: alle Einheiten mit ihren Aufgaben nebeneinander oder nur die eigene Einheit.
// Ansichten: Tafel nach Einheit, Tafel nach Status, Liste (Tabelle mit eigenem Rollbereich).
// Anlegen nur für die eigene Einheit; für andere Einheiten gibt es die Anfrage.
import { h, anhaengen, lsGet, lsSet, toCSV, download, datumZeit, dauerText, toast, mz } from "./util.js";
import { alle } from "./store.js";
import { aktiveLageId } from "./lagebuch.js";
import { EINHEITEN, einheitVon, PRIO, STATUS } from "./analyse.js";
import * as A from "./aufgabe.js";
import { aufgabeKarte, aufgabeOeffnen, neueAufgabeDialog, anfrageDialog, einheitBadge, statusBadge, fristBadge, schrittLeiste } from "./aufgabe_fenster.js";
import { beiAenderung, fuerAufgabe } from "./auswirkungen.js";
import { eur, vorlage } from "./vorlagen.js";
import { breitenGriff } from "./ziehen.js";

// Jede Spalte der Tafel lässt sich am rechten Rand breiter oder schmaler ziehen; die Breite merkt sich der Arbeitsplatz
const spalteZiehbar = (sp, schl) => { breitenGriff(sp, { schl: "tafel.breite." + schl, min: 220, max: 1500, setze: b => { sp.style.flex = `0 0 ${b}px`; sp.style.maxWidth = "none"; }, zurueck: () => { sp.style.flex = ""; sp.style.maxWidth = ""; } }); return sp; };

let box, abo = null;
const zustand = { umfang: lsGet("tafel.umfang") || "alle", ansicht: lsGet("tafel.ansicht") || "einheit", status: lsGet("tafel.status") || "offen", text: "" };
export const einheitDer = A.einheitDer;

export async function render(container, opts = {}) {
  box = container;
  if (opts.umfang) zustand.umfang = opts.umfang;
  if (opts.einheit) { zustand.umfang = "alle"; zustand.text = ""; }
  const lageId = aktiveLageId();
  if (!lageId) { box.append(h("div", { class: "leer karte" }, "Bitte zuerst oben eine Lage anlegen oder wählen.")); return; }
  abo?.(); abo = beiAenderung(() => { if (box?.isConnected && !box.querySelector("input:focus")) neu(); });
  const meine = A.meineEinheit();
  const alleA = await A.aufgabenDerLage(lageId);
  const anfragen = (await alle("anfrage", lageId)).filter(q => q.status === "offen");
  const passtText = a => !zustand.text || `${a.titel} ${a.beschreibung} ${a.zustaendig || ""} #${a.nr} ${a.ort?.name || ""}`.toLowerCase().includes(zustand.text.toLowerCase());
  const passtStatus = a => zustand.status === "alle" || (zustand.status === "offen" ? A.offen(a) : !A.offen(a));
  const imUmfang = a => zustand.umfang === "alle" || A.einheitDer(a) === meine;
  const sichtbar = A.ordnen(alleA.filter(a => imUmfang(a) && passtText(a) && (zustand.ansicht === "status" || passtStatus(a))));
  const setze = (k, v) => { zustand[k] = v; lsSet("tafel." + k, v); neu(); };
  const umschalter = (k, werte) => h("div", { class: "umschalter" }, ...werte.map(([v, t, titel]) => h("button", { class: zustand[k] === v ? "an" : "", title: titel || "", onclick: () => setze(k, v) }, t)));
  const offenZahl = alleA.filter(A.offen).length, meineZahl = alleA.filter(a => A.offen(a) && A.einheitDer(a) === meine).length;

  anhaengen(box,
    h("div", { class: "werkzeugzeile" },
      h("h2", {}, "Aufgaben"),
      umschalter("umfang", [["alle", `Alle Einheiten (${offenZahl})`, "Alle Einheiten mit ihren Aufgaben"], ["meine", `Nur meine Einheit (${meineZahl})`, meine ? "Nur Aufgaben der Einheit " + A.einheitName(meine) : "Bitte zuerst die eigene Einheit festlegen"]]),
      umschalter("ansicht", [["einheit", "Tafel nach Einheit"], ["status", "Tafel nach Status"], ["liste", "Liste"]]),
      zustand.ansicht !== "status" ? umschalter("status", [["offen", "offen"], ["erledigt", "erledigt"], ["alle", "alle"]]) : null,
      h("input", { class: "suchfeld", placeholder: "Suchen …", value: zustand.text, oninput: e => { zustand.text = e.target.value; clearTimeout(window._tafT); window._tafT = setTimeout(neu, 300); } }),
      h("span", { class: "wachsen" }),
      h("button", { class: "primaer", onclick: () => neueAufgabeDialog() }, meine ? `+ Aufgabe für ${einheitVon(meine)?.name || "meine Einheit"}` : "+ Aufgabe"),
      h("button", { onclick: () => anfrageDialog() }, "Anfrage an andere Einheit"),
      h("button", { class: "klein", title: "Tabelle als Datei", onclick: () => exportieren(sichtbar) }, "CSV"),
      h("button", { class: "klein", title: "Die angezeigten Aufgaben als PDF mit Wappen und Datum", onclick: async () => { const [D, P] = await Promise.all([import("./dokumente.js"), import("./pdf.js")]); P.pdfErstellen(D.aufgabenDok(sichtbar, zustand.umfang === "meine" && meine ? `Aufgaben der Einheit ${A.einheitName(meine)}` : "Aufgaben aller Einheiten")); } }, "PDF")),
    !meine ? h("div", { class: "warnung" }, "Sie haben noch keine Einheit festgelegt. Sie sehen alle Aufgaben, können aber keine anlegen oder bearbeiten. ", h("button", { class: "klein", onclick: () => window.stabsportal.profil() }, "Einheit festlegen")) : null,
    zustand.ansicht === "einheit" ? tafelEinheit(sichtbar, anfragen, meine) : zustand.ansicht === "status" ? tafelStatus(sichtbar, meine) : liste(sichtbar),
    !alleA.length ? h("div", { class: "leer" }, "Noch keine Aufgaben in dieser Lage. Aufgaben entstehen über „+ Aufgabe“, aus der Auswertung einer Meldung (Menü Lage) oder aus Anfragen.") : null);
}

export function aktualisieren(typ) { if (["aufgabe", "anfrage", "*"].includes(typ) && box?.isConnected && !box.querySelector("input:focus")) neu(); }
function neu() { if (!box) return; const l = box.querySelector(".tafel2, .tabellenbox"); const sc = document.getElementById("inhalt"), x = l?.scrollLeft || 0, y = sc?.scrollTop || 0; box.innerHTML = ""; render(box).then(() => { const n = box.querySelector(".tafel2, .tabellenbox"); if (n) n.scrollLeft = x; if (sc && box.isConnected && !box.closest(".fenster")) sc.scrollTop = y; }); }

// Spalten = Einheiten. Die eigene Einheit steht vorn und ist hervorgehoben.
function tafelEinheit(aufg, anfragen, meine) {
  const einheiten = zustand.umfang === "meine" ? EINHEITEN.filter(e => e.id === meine) : [...EINHEITEN.filter(e => e.id === meine), ...EINHEITEN.filter(e => e.id !== meine)];
  const ohne = aufg.filter(a => !A.einheitDer(a));
  const spalten = einheiten.map(e => {
    const a = aufg.filter(x => A.einheitDer(x) === e.id), off = a.filter(A.offen), q = anfragen.filter(x => x.an === e.id);
    const kosten = a.reduce((s, x) => s + (x.istKosten ?? x.kosten?.netto ?? 0), 0);
    return spalteZiehbar(h("div", { class: "spalte2" + (e.id === meine ? " meine" : ""), style: `--ef:${e.farbe}` },
      h("div", { class: "spalte2-kopf", title: e.zweck }, h("button", { class: "klein sk-pdf", title: `Alle Aufgaben, Ablaufpläne, Anfragen und Kosten der Einheit ${e.name} als PDF`, onclick: () => einheitPdf(e.id) }, "PDF"), h("div", { class: "sk-name" }, e.name, e.id === meine ? h("span", { class: "badge sk-ich" }, "meine Einheit") : null),
        h("div", { class: "sk-zahlen" }, `${off.length} offen`, off.filter(A.ueberfaellig).length ? h("span", { class: "ueberfaellig" }, ` · ${off.filter(A.ueberfaellig).length} überfällig`) : null, a.length - off.length ? ` · ${a.length - off.length} erledigt` : "", kosten ? ` · ${eur(kosten)}` : "")),
      q.length ? h("div", { class: "spalte2-anfragen", title: q.map(x => `F${x.nr} ${x.titel}`).join("\n") }, `${q.length} offene ${q.length === 1 ? "Anfrage" : "Anfragen"} an diese Einheit`) : null,
      h("div", { class: "spalte2-inhalt" }, ...a.map(x => aufgabeKarte(x, { mitEinheit: false })), !a.length ? h("div", { class: "muted spalte2-leer" }, zustand.status === "offen" ? "keine offenen Aufgaben" : "keine Aufgaben") : null),
      e.id === meine ? h("button", { class: "klein spalte2-neu", onclick: () => neueAufgabeDialog() }, "+ Aufgabe") : h("button", { class: "klein spalte2-neu", onclick: () => anfrageDialog({ an: e.id }) }, "Anfrage senden")), (zustand.umfang === "meine" ? "eine." : "") + e.id);
  });
  if (ohne.length && zustand.umfang === "alle") spalten.push(h("div", { class: "spalte2", style: "--ef:#d80019" }, h("div", { class: "spalte2-kopf" }, h("div", { class: "sk-name" }, "Ohne Einheit"), h("div", { class: "sk-zahlen" }, `${ohne.length} aus älteren Lagen: per Anfrage einer Einheit zuweisen`)), h("div", { class: "spalte2-inhalt" }, ...ohne.map(x => aufgabeKarte(x)))));
  return h("div", { class: "tafel2" + (zustand.umfang === "meine" ? " eine" : "") }, ...spalten);
}

// Spalten = Status. Eigene Aufgaben lassen sich in "In Klärung" und "Wartet" ziehen; Abschluss nur mit Rückfrage im Fenster.
function tafelStatus(aufg, meine) {
  return h("div", { class: "tafel2 status" }, ...STATUS.map(st => {
    const a = aufg.filter(x => x.status === st);
    const sp = spalteZiehbar(h("div", { class: "spalte2 st" },
      h("div", { class: "spalte2-kopf" }, h("div", { class: "sk-name" }, st), h("div", { class: "sk-zahlen" }, mz(a.length, "Aufgabe", "Aufgaben"))),
      h("div", { class: "spalte2-inhalt" }, ...a.map(x => aufgabeKarte(x, { ziehbar: true })))), "st." + st);
    sp.addEventListener("dragover", e => { if ([...e.dataTransfer.types].includes("text/aufgabe")) { e.preventDefault(); sp.classList.add("ziel"); } });
    sp.addEventListener("dragleave", () => sp.classList.remove("ziel"));
    sp.addEventListener("drop", async e => {
      e.preventDefault(); sp.classList.remove("ziel");
      const x = aufg.find(y => y.id === e.dataTransfer.getData("text/aufgabe")); if (!x || x.status === st) return;
      if (["Abgeschlossen", "Verworfen"].includes(st)) { toast("Abschließen und Verwerfen geht im Aufgabenfenster, dort wird nachgefragt.", "info"); aufgabeOeffnen(x.id); return; }
      try { await A.statusSetzen(x, st); } catch (err) { toast(err.message, "warn", 6000); }
    });
    return sp;
  }));
}

function liste(aufg) {
  if (!aufg.length) return h("div", { class: "leer" }, "Keine Aufgaben für diese Auswahl.");
  return h("div", { class: "tabellenbox hoch" }, h("table", { class: "tbl aufgabenliste" },
    h("thead", {}, h("tr", {}, ...["Nr.", "Aufgabe", "Einheit", "Status", "Stand im Ablauf", "Frist", "besteht seit", "Zeitfenster", "Schutzziel", "Bearbeiter", "Ort", "Kosten netto", "Hinweise"].map(x => h("th", {}, x)))),
    h("tbody", {}, ...aufg.map(a => { const hin = fuerAufgabe(a.id);
      return h("tr", { class: A.darfBearbeiten(a) ? "eigen" : "", onclick: () => aufgabeOeffnen(a.id), style: "cursor:pointer" },
        h("td", {}, "#" + a.nr), h("td", { style: "min-width:280px" }, h("b", {}, a.titel)), h("td", {}, einheitBadge(A.einheitDer(a))), h("td", {}, statusBadge(a)), h("td", { style: "min-width:230px" }, schrittLeiste(a)),
        h("td", { style: "white-space:nowrap" }, A.offen(a) ? fristBadge(a.frist) : datumZeit(a.erledigt)), h("td", { style: "white-space:nowrap" }, A.offen(a) ? dauerText(A.beginn(a)) : dauerText(A.beginn(a), a.erledigt)),
        h("td", {}, PRIO[a.prio]?.label || a.prio), h("td", {}, a.schutzziel), h("td", {}, a.zustaendig || "–"), h("td", { style: "min-width:160px" }, a.ort?.name || "–"), h("td", { class: "re", style: "white-space:nowrap" }, eur(a.istKosten ?? a.kosten?.netto)),
        h("td", { style: "min-width:220px" }, hin.length ? hin.slice(0, 2).map(x => x.titel).join(" · ") : "")); }))));
}

async function einheitPdf(id) { const [D, P] = await Promise.all([import("./dokumente.js"), import("./pdf.js")]); P.pdfErstellen(await D.einheitDok(id)); }

function exportieren(rows) {
  const out = rows.map(a => ({ Nr: a.nr, Aufgabe: a.titel, Einheit: A.einheitName(A.einheitDer(a)), Status: a.status, Ablauf: vorlage(a.vorlage).name, Stand: A.standKurz(a), Schritte: a.schritte.map(s => `${s.erledigt ? "[x]" : "[ ]"} ${s.titel}${s.erledigt ? " " + datumZeit(s.erledigt) : ""}`).join(" | "), Frist: datumZeit(a.frist), Angelegt: datumZeit(A.beginn(a)), Erledigt: datumZeit(a.erledigt), Bearbeiter: a.zustaendig || "", Schutzziel: a.schutzziel, Zeitfenster: PRIO[a.prio]?.label, Ort: a.ort?.name || "", Kosten_netto_geschaetzt: a.kosten?.netto ?? "", Kosten_netto_Rechnung: a.istKosten ?? "", Ergebnis: a.ergebnis || "", Beschreibung: a.beschreibung }));
  download(`Aufgaben_${new Date().toISOString().slice(0, 16).replace(/:/g, "")}.csv`, toCSV(out), "text/csv");
}
