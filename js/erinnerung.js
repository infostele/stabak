// Erinnerungen: anstehende Lagebesprechung, unbeantwortete Anforderungen, veraltete Datenbasis.
// Fristen und Auswirkungen der Aufgaben meldet auswirkungen.js. Prüft jede Minute, meldet jeden Anlass nur einmal.
import { alle, einstellung } from "./store.js";
import { aktiveLage } from "./lagebuch.js";
import { DB } from "./datenbasis.js";
import { toast } from "./util.js";

const gemeldet = new Set();
let timer = null;
export const stand = { anzahl: 0, texte: [] };

export function starten() { if (timer) clearInterval(timer); timer = setInterval(pruefen, 60000); setTimeout(pruefen, 3000); }

export async function pruefen() {
  const lage = await aktiveLage();
  const texte = [];
  const neu = (schluessel, text, art = "warn") => { texte.push(text); if (!gemeldet.has(schluessel)) { gemeldet.add(schluessel); toast(text, art, 9000); } };
  if (lage) {
    const jetzt = Date.now();
    if (lage.naechsteBesprechung) { const m = (new Date(lage.naechsteBesprechung) - jetzt) / 60000; if (m <= 10 && m > -5) neu("b" + lage.naechsteBesprechung, `Lagebesprechung um ${new Date(lage.naechsteBesprechung).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}: Lagebericht erstellen (Menü Lage, Lagebericht).`, "info"); }
    for (const a of await alle("anforderung", lage.id)) {
      const t = a.verlauf?.at(-1)?.zeit || a.erstellt;
      if (a.status === "Angefragt" && jetzt - new Date(t) > 60 * 60000) neu("r" + a.id + t, `Anforderung A${a.nr} (${a.was}) seit über 1 Stunde ohne Antwort.`);
    }
  }
  const gepackt = DB.meta?.gepackt || DB.meta?.geladen;
  if (DB.geladen && gepackt && Date.now() - new Date(gepackt) > 40 * 864e5 && einstellung("betriebsart") === "Vorsorge") neu("d" + gepackt, "Die Datenbasis ist älter als 40 Tage. Bitte Aktualität prüfen (Reiter Datenbasis).", "info");
  stand.anzahl = texte.length; stand.texte = texte;
}
