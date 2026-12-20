// Hilfsfunktionen: Zeit, Text, Geometrie, DOM
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else if (k === "class") el.className = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function uid(prefix = "") {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return prefix + Date.now().toString(36) + r[0].toString(36) + r[1].toString(36).slice(0, 4);
}

const pad = n => String(n).padStart(2, "0");
export function zeit(d = new Date()) { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function datum(d = new Date()) { d = new Date(d); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; }
export function datumZeit(d = new Date()) { if (!d) return ""; d = new Date(d); if (isNaN(d)) return ""; return `${datum(d)} ${zeit(d)}`; }
export function isoLokal(d = new Date()) {
  d = new Date(d);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function alterText(iso) {
  if (!iso) return "unbekannt";
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return "gerade eben";
  if (min < 60) return `vor ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `vor ${h} h ${min % 60} min`;
  return `vor ${Math.floor(h / 24)} Tagen`;
}
export function alterMin(iso) { return iso ? (Date.now() - new Date(iso)) / 60000 : Infinity; }

export function norm(s) {
  return String(s ?? "").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Entfernung in km (Haversine)
export function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Abstand Punkt zu Strecke (km), flache Näherung
export function distPunktStrecke(lat, lon, a, b) {
  const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57;
  const px = (lon - a[1]) * kx, py = (lat - a[0]) * ky;
  const bx = (b[1] - a[1]) * kx, by = (b[0] - a[0]) * ky;
  const L = bx * bx + by * by;
  let t = L ? (px * bx + py * by) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - t * bx, py - t * by);
}

export function punktInPolygon(lon, lat, geom) {
  if (!geom) return false;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
  for (const poly of polys) {
    let inside = false;
    const ring = poly[0];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) {
      let inHole = false;
      for (let k = 1; k < poly.length; k++) {
        const hole = poly[k]; let ins = false;
        for (let i = 0, j = hole.length - 1; i < hole.length; j = i++) {
          const [xi, yi] = hole[i], [xj, yj] = hole[j];
          if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) ins = !ins;
        }
        if (ins) { inHole = true; break; }
      }
      if (!inHole) return true;
    }
  }
  return false;
}

// CSV (Semikolon, Anführungszeichen, UTF-8 mit BOM)
export function parseCSV(text, sep = ";") {
  text = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const head = (rows.shift() || []).map(s => s.trim());
  return rows.filter(r => r.some(x => x !== "")).map(r => Object.fromEntries(head.map((k, i) => [k, (r[i] ?? "").trim()]).filter(([k]) => k)));
}

export function toCSV(rows, cols) {
  cols = cols || [...new Set(rows.flatMap(r => Object.keys(r)))];
  const q = v => { v = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  return "\uFEFF" + [cols.join(";"), ...rows.map(r => cols.map(c => q(r[c])).join(";"))].join("\r\n");
}

export function download(name, content, type = "application/json") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function toast(msg, art = "info", ms = 4000) {
  let box = $("#toasts");
  if (!box) { box = h("div", { id: "toasts" }); document.body.append(box); }
  const t = h("div", { class: `toast toast-${art}` }, msg);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

export function dialog(titel, inhalt, buttons = [{ text: "Schließen" }]) {
  return new Promise(resolve => {
    const d = h("dialog", { class: "dlg" });
    const form = h("form", { method: "dialog" },
      h("h3", {}, titel), inhalt instanceof Node ? inhalt : h("div", { html: inhalt }),
      h("div", { class: "dlg-buttons" }, buttons.map(b => h("button", { value: b.value ?? b.text, class: b.class || "" }, b.text))));
    d.append(form);
    document.body.append(d);
    d.addEventListener("close", () => { resolve(d.returnValue); d.remove(); });
    d.showModal();
  });
}

export function debounce(fn, ms = 250) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Sehr einfache Markdown-Darstellung für KI-Antworten
export function md(text) {
  const lines = esc(text).split("\n");
  let out = "", inList = false, inTable = false, inOl = false;
  const inline = s => s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const close = () => { if (inList) { out += "</ul>"; inList = false; } if (inOl) { out += "</ol>"; inOl = false; } if (inTable) { out += "</table>"; inTable = false; } };
  for (const l of lines) {
    if (/^\s*\|/.test(l)) {
      if (/^\s*\|[\s\-:|]+\|\s*$/.test(l)) continue;
      if (!inTable) { close(); out += '<table class="tbl">'; inTable = true; }
      out += "<tr>" + l.trim().replace(/^\||\|$/g, "").split("|").map(c => `<td>${inline(c.trim())}</td>`).join("") + "</tr>";
      continue;
    }
    if (/^\s*[-*] /.test(l)) { if (!inList) { close(); out += "<ul>"; inList = true; } out += `<li>${inline(l.replace(/^\s*[-*] /, ""))}</li>`; continue; }
    if (/^\s*\d+[.)] /.test(l)) { if (!inOl) { close(); out += "<ol>"; inOl = true; } out += `<li>${inline(l.replace(/^\s*\d+[.)] /, ""))}</li>`; continue; }
    close();
    const m = l.match(/^(#{1,4}) (.*)/);
    if (m) out += `<h${m[1].length + 2}>${inline(m[2])}</h${m[1].length + 2}>`;
    else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  close();
  return out;
}

// Wie el.append, lässt aber null/false aus (für bedingte Bausteine)
// Zahl mit Einzahl oder Mehrzahl: mz(1, "Aufgabe", "Aufgaben") → "1 Aufgabe"
export const mz = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
export function anhaengen(el, ...kinder) { for (const k of kinder.flat()) if (k != null && k !== false) el.append(k); return el; }

// Spracheingabe (Web Speech API). Nur wenn in den Einstellungen erlaubt; Chrome/Edge verarbeiten Sprache auf Servern des Browserherstellers.
export function sprachKnopf(feld) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let erlaubt = false; try { erlaubt = !!JSON.parse(localStorage.getItem("stabsportal.einstellungen") || "{}").sprache; } catch {}
  if (!SR || !erlaubt) return null;
  let rec = null;
  const b = h("button", { class: "klein", type: "button", title: "Spracheingabe (Diktat)" }, "🎤 Sprechen");
  b.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = "de-DE"; rec.interimResults = true; rec.continuous = true;
    const basis = feld.value ? feld.value.replace(/\s*$/, " ") : "";
    rec.onresult = e => { let t = ""; for (const r of e.results) t += r[0].transcript; feld.value = basis + t; };
    rec.onerror = e => toast("Spracheingabe: " + e.error, "warn");
    rec.onend = () => { rec = null; b.textContent = "🎤 Sprechen"; b.classList.remove("gefahr"); };
    rec.start(); b.textContent = "■ Diktat beenden"; b.classList.add("gefahr");
  };
  return b;
}

// Eigene Eingabe- und Rückfragedialoge (statt prompt/confirm, die in eingebetteten Seiten gesperrt sein können)
export function eingabe(titel, vorgabe = "", { mehrzeilig = false, ok = "Übernehmen" } = {}) {
  return new Promise(res => {
    const f = mehrzeilig ? h("textarea", {}, vorgabe) : h("input", { value: vorgabe });
    const d = h("dialog", { class: "dlg" });
    let wert = null;
    d.append(h("h3", {}, titel), f, h("div", { class: "dlg-buttons" }, h("button", { onclick: () => d.close() }, "Abbrechen"), h("button", { class: "primaer", onclick: () => { wert = f.value; d.close(); } }, ok)));
    f.addEventListener("keydown", e => { if (e.key === "Enter" && !mehrzeilig) { wert = f.value; d.close(); } });
    d.addEventListener("close", () => { d.remove(); res(wert); });
    document.body.append(d); d.showModal(); f.focus();
  });
}
export function rueckfrage(titel, { ja = "Ja", nein = "Nein" } = {}) {
  return new Promise(res => {
    const d = h("dialog", { class: "dlg" });
    let wert = false;
    d.append(h("h3", {}, titel), h("div", { class: "dlg-buttons" }, h("button", { onclick: () => d.close() }, nein), h("button", { class: "primaer", onclick: () => { wert = true; d.close(); } }, ja)));
    d.addEventListener("close", () => { d.remove(); res(wert); });
    document.body.append(d); d.showModal();
  });
}

// localStorage kann gesperrt sein (eingebettete Vorschau, Richtlinien): dann im Arbeitsspeicher
const _ls = new Map();
export function lsGet(k) { try { return localStorage.getItem(k); } catch { return _ls.get(k) ?? null; } }
export function lsSet(k, v) { _ls.set(k, v); try { localStorage.setItem(k, v); } catch {} }

// Aufklappbarer Abschnitt mit gut sichtbarer Kopfzeile (Zustand je Titel im Browser gemerkt)
export function klapp(titel, offen = false, ...kinder) {
  const schluessel = "klapp." + String(titel).replace(/\s*\(.*?\)/g, "").slice(0, 60);
  const gemerkt = lsGet(schluessel);
  const d = h("details", { class: "klapp", open: gemerkt === null ? offen : gemerkt === "1" }, h("summary", {}, titel), h("div", { class: "klapp-inhalt" }, ...kinder.flat().filter(k => k != null && k !== false)));
  d.addEventListener("toggle", () => lsSet(schluessel, d.open ? "1" : "0"));
  return d;
}

// Dauer seit einem Zeitpunkt, kurz und gut lesbar ("2 h 15 min", "3 Tage 4 h")
export function dauerText(von, bis = Date.now()) {
  if (!von) return "–";
  const min = Math.max(0, Math.round((new Date(bis) - new Date(von)) / 60000));
  if (min < 60) return `${min} min`;
  const st = Math.floor(min / 60);
  if (st < 48) return `${st} h ${min % 60} min`;
  return `${Math.floor(st / 24)} Tage ${st % 24} h`;
}

// Kontaktangaben eines Datensatzes: Telefon, 24-Stunden-Nummer, Störungsnummer und E-Mail, soweit vorhanden.
// kontaktText für Texte und PDF, kontaktEl für die Anzeige (Nummern und Adressen sind anklickbar).
// Rufnummern aus offenen Verzeichnissen stehen teils als +49… oder verstümmelt als 049… ohne Trennzeichen da.
// Gezeigt und gewählt wird die Inlandsform 0…; die Form 04926…/04927… wird nur umgesetzt, wenn dahinter eine Vorwahl des Kreises (026…, 027…) steht.
export const telefonLesbar = w => String(w || "").trim().replace(/^(?:\+49|0049)\s?\(?0?\)?\s?(?=\d)/, "0").replace(/^049(?=2[67]\d{6,}$)/, "0");
export function kontaktTeile(r) {
  if (!r) return [];
  const t = [], gesehen = new Set(), dazu = (art, wert, typ) => { const w = typ === "tel" ? telefonLesbar(wert) : String(wert || "").trim(); if (w && !gesehen.has(w)) { gesehen.add(w); t.push({ art, wert: w, typ }); } };
  dazu("24 h", r.telefon_24h, "tel"); dazu("Störung", r.stoerungsnummer_24h, "tel"); dazu("Tel.", r.telefon || r.nummer, "tel"); dazu("E-Mail", r.funktions_email || r.email, "mail");
  return t;
}
export const kontaktText = r => kontaktTeile(r).map(x => `${x.art} ${x.wert}`).join(" · ");
// Erreichbarkeit als Wert für Dokumente: Telefon und E-Mail sind anklickbar (Anzeige und PDF)
export const kontaktWert = r => { const t = kontaktTeile(r); return t.length ? { teile: t.flatMap((x, i) => [(i ? " · " : "") + (x.art === "Tel." || x.art === "E-Mail" ? "" : x.art + " "), { text: x.wert, [x.typ === "mail" ? "mail" : "tel"]: x.wert }]) } : ""; };

// ---------------------------------------------------------------- Verweise auf Datenblätter (DIN A4 mit Kreiswappen)
// ref: "e/<Kennung>" Eintrag der Datenbasis · "a/<id>" Aufgabe · "u/<Einheit>" Stabseinheit · "g/<AGS>" Gemeinde · "p/<Plan>" Einsatzplan · "m/<id>" Stabsmitglied
export const blattRef = r => !r ? null : r.kennung ? "e/" + encodeURIComponent(r.kennung) : r._kat && r._nr != null ? `e/~${r._kat}~${r._nr}` : null;
export function blattLink(ref, text, titel = "Datenblatt öffnen (DIN A4, auch als PDF)") {
  return ref ? h("a", { class: "blattlink", href: "#blatt/" + ref, "data-blatt": ref, title: titel }, text ?? "") : document.createTextNode(text ?? "");
}
export const eintragLink = (r, text = r?.name || "") => blattLink(blattRef(r), text);
// derselbe Verweis als Wert für Tabellen und Listen in Dokumenten
export const eintragWert = (r, extra = {}) => ({ text: r?.name || "", ...(blattRef(r) ? { blatt: blattRef(r) } : {}), ...extra });
export const aufgabeWert = (a, text = "#" + a.nr) => ({ text, blatt: "a/" + a.id });
export const einheitWert = (id, text) => id ? { text: text || id, blatt: "u/" + id } : (text || "");
export const gemeindeWert = (ags, text) => ags && text ? { text, blatt: "g/" + ags } : (text || "");
export const telWert = t => { const w = telefonLesbar(t); return w ? { text: w, tel: w } : ""; };
export const mailWert = m => { const w = String(m || "").trim(); return /^\S+@\S+\.\S+$/.test(w) ? { text: w, mail: w } : w; };
export const urlWert = u => { const w = String(u || "").trim(); return /^(https?:\/\/|www\.)\S+$/i.test(w) ? { text: w, url: /^https?:/i.test(w) ? w : "https://" + w } : w; };
export function kontaktEl(r, { leer = "Telefon: Lücke" } = {}) {
  const t = kontaktTeile(r);
  if (!t.length) return h("span", { class: "luecke" }, leer);
  return h("span", { class: "kontaktzeile" }, ...t.map(x => h("span", {}, x.art === "Tel." || x.art === "E-Mail" ? "" : x.art + " ", h("a", { href: x.typ === "mail" ? "mailto:" + x.wert : "tel:" + x.wert.replace(/[^\d+]/g, ""), onclick: e => e.stopPropagation() }, x.wert))));
}
