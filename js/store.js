// Datenhaltung: IndexedDB im Browser, optional Abgleich mit dem Stabsserver (werkzeuge/stabsserver.py)
// Alle Lagedaten sind "Datensätze" mit Feldern id, typ, lageId, erstellt, geaendert.
import { uid, toast } from "./util.js";

const DB_NAME = "stabsportal", DB_VER = 1;
let db;
const listeners = new Set();
export const server = { aktiv: false, letzterAbgleich: null, fehler: null };

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

// Ersatzspeicher im Arbeitsspeicher, falls der Browser IndexedDB sperrt (z. B. eingebettete Vorschau,
// privater Modus). Daten gehen beim Schließen verloren; die Kopfzeile weist darauf hin.
export let nurFluechtig = false;
function speicherImRam() {
  const stores = { records: new Map(), kv: new Map() };
  const anfrage = f => { const r = {}; setTimeout(() => { try { r.result = f(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); } }); return r; };
  const kopie = v => v === undefined ? v : structuredClone(v);
  return { transaction() {
    const tx = { objectStore(n) { const m = stores[n]; return {
      get: k => anfrage(() => kopie(m.get(k))), put: (v, k) => anfrage(() => { m.set(k ?? v.id, kopie(v)); return k ?? v.id; }),
      delete: k => anfrage(() => m.delete(k)), getAll: () => anfrage(() => [...m.values()].map(kopie)),
      index: () => ({ getAll: t => anfrage(() => [...m.values()].filter(v => v.typ === t).map(kopie)) }) }; } };
    setTimeout(() => setTimeout(() => tx.oncomplete?.(), 5), 5);
    return tx; } };
}

export async function oeffnen() {
  try { db = await idbOeffnen(); }
  catch (e) { console.warn("IndexedDB nicht verfügbar, nutze Arbeitsspeicher", e); db = speicherImRam(); nurFluechtig = true; }
  await serverPruefen();
}

async function idbOeffnen() {
  if (!window.indexedDB) throw new Error("kein IndexedDB");
  return await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("records")) {
        const s = d.createObjectStore("records", { keyPath: "id" });
        s.createIndex("typ", "typ");
      }
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error("blockiert"));
  });
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function melden(typ) { for (const fn of [...listeners]) { if (!listeners.has(fn)) continue; try { fn(typ); } catch (e) { console.error(e); } } }

// ---- Schlüssel/Wert (Datenbasis-Cache, Einstellungen, Live-Daten) ----
export async function kvGet(key) { return req(db.transaction("kv").objectStore("kv").get(key)); }
export async function kvSet(key, val) { return req(db.transaction("kv", "readwrite").objectStore("kv").put(val, key)); }
export async function kvDel(key) { return req(db.transaction("kv", "readwrite").objectStore("kv").delete(key)); }

// ---- Datensätze ----
export async function alle(typ, lageId) {
  const rows = await req(db.transaction("records").objectStore("records").index("typ").getAll(typ));
  return rows.filter(r => !r._geloescht && (lageId === undefined || r.lageId === lageId));
}
export async function hole(id) { return req(db.transaction("records").objectStore("records").get(id)); }

export async function speichern(rec, { still = false } = {}) {
  const jetzt = new Date().toISOString();
  if (!rec.id) rec.id = uid(rec.typ.slice(0, 3) + "-");
  if (!rec.erstellt) rec.erstellt = jetzt;
  rec.geaendert = jetzt;
  rec.geaendertVon = einstellung("nutzer") || "";
  await req(db.transaction("records", "readwrite").objectStore("records").put(rec));
  if (server.aktiv) pushQueue.push(rec), pushPlanen();
  if (!still) melden(rec.typ);
  return rec;
}

export async function speichernViele(recs) {
  const tx = db.transaction("records", "readwrite"), st = tx.objectStore("records");
  const jetzt = new Date().toISOString();
  for (const r of recs) { if (!r.id) r.id = uid(r.typ.slice(0, 3) + "-"); r.erstellt ||= jetzt; r.geaendert = jetzt; st.put(r); }
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  if (server.aktiv) { pushQueue.push(...recs); pushPlanen(); }
  new Set(recs.map(r => r.typ)).forEach(melden);
}

// Löschen nur als Markierung (Nachvollziehbarkeit)
export async function loeschen(rec) { rec._geloescht = true; return speichern(rec); }

// ---- Einstellungen (localStorage, je Arbeitsplatz) ----
const EKEY = "stabsportal.einstellungen";
let ramEinst = {};
export function einstellungen() { try { return JSON.parse(localStorage.getItem(EKEY)) || ramEinst; } catch { return ramEinst; } }
export function einstellung(k, def) { const e = einstellungen(); return e[k] ?? def; }
export function setzeEinstellung(k, v) { const e = einstellungen(); e[k] = v; ramEinst = e; try { localStorage.setItem(EKEY, JSON.stringify(e)); } catch {} melden("einstellungen"); }

// ---- Export / Import (Lagestand als Datei) ----
export async function exportAlles() {
  const rows = await req(db.transaction("records").objectStore("records").getAll());
  return { format: "stabsportal-lagestand", version: 1, exportiert: new Date().toISOString(), von: einstellung("nutzer") || "", datensaetze: rows };
}
export async function importAlles(obj) {
  if (obj?.format !== "stabsportal-lagestand") throw new Error("Keine Lagestand-Datei des Stabsportals");
  const vorhanden = new Map((await req(db.transaction("records").objectStore("records").getAll())).map(r => [r.id, r]));
  const neu = obj.datensaetze.filter(r => !vorhanden.has(r.id) || (vorhanden.get(r.id).geaendert || "") < (r.geaendert || ""));
  const tx = db.transaction("records", "readwrite");
  neu.forEach(r => tx.objectStore("records").put(r));
  await new Promise(res => tx.oncomplete = res);
  if (server.aktiv) { pushQueue.push(...neu); pushPlanen(); }
  melden("*");
  return neu.length;
}

// ---- Stabsserver: gemeinsamer Datenbestand für alle Arbeitsplätze im Stabsraum ----
let pushQueue = [], pushTimer = null, pollTimer = null;
function apiBasis() { return (einstellung("serverUrl") || "").replace(/\/$/, "") || "."; }

async function serverPruefen() {
  try {
    const r = await fetch(apiBasis() + "/api/status", { cache: "no-store" });
    if (!r.ok) throw 0;
    const j = await r.json();
    if (j.dienst !== "stabsportal") throw 0;
    server.aktiv = true; server.info = j;
    await abgleich();
    clearInterval(pollTimer);
    pollTimer = setInterval(abgleich, 3000);
  } catch { server.aktiv = false; }
}

// Vor dem Vergeben einer laufenden Nummer (Aufgabe, Anfrage): eigenen Stand abgeben und den der anderen Plätze holen,
// damit zwei Plätze nicht dieselbe Nummer vergeben. Ohne Stabsserver geschieht nichts.
export async function frisch() { if (!server.aktiv) return; try { clearTimeout(pushTimer); await push(); await abgleich(); } catch { /* lokal weiterarbeiten */ } }

function pushPlanen() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 400); }
async function push() {
  if (!pushQueue.length) return;
  const batch = pushQueue.splice(0);
  try {
    const r = await fetch(apiBasis() + "/api/records", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(batch) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    server.fehler = null;
  } catch (e) {
    pushQueue.unshift(...batch); server.fehler = String(e);
    setTimeout(pushPlanen, 5000);
  }
}

async function abgleich() {
  try {
    const seit = (await kvGet("server.seit")) || "";
    const r = await fetch(apiBasis() + "/api/records?seit=" + encodeURIComponent(seit), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (j.datensaetze?.length) {
      const tx = db.transaction("records", "readwrite"), st = tx.objectStore("records");
      const typen = new Set();
      for (const rec of j.datensaetze) {
        const alt = await req(st.get(rec.id));
        if (!alt || (alt.geaendert || "") <= (rec.geaendert || "")) { st.put(rec); typen.add(rec.typ); }
      }
      await new Promise(res => tx.oncomplete = res);
      typen.forEach(melden);
    }
    await kvSet("server.seit", j.stand);
    server.letzterAbgleich = new Date().toISOString(); server.fehler = null;
    melden("server");
  } catch (e) {
    if (!server.fehler) toast("Stabsserver nicht erreichbar. Daten werden lokal weiter gespeichert.", "warn");
    server.fehler = String(e); melden("server");
  }
}
