// Offline-Betrieb des Stabsportals: jede Datei der Seite wird beim Abruf zwischengespeichert.
// Mit Netz gilt immer die aktuelle Fassung (zuerst Netz), ohne Netz die zuletzt geladene.
// Live-Daten und Stabsserver-Schnittstellen (/api/) werden nie zwischengespeichert.
const CACHE = "stabsportal-v7";
self.addEventListener("install", e => self.skipWaiting());
// Ältere Zwischenspeicher (frühere Programmfassungen) entfernen, damit keine veralteten Dateien ausgeliefert werden.
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("stabsportal-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/api/") || u.pathname.includes("/live/")) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const k = r.clone(); caches.open(CACHE).then(c => c.put(e.request, k)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || new Response("Offline und nicht zwischengespeichert", { status: 503 }))));
});
