#!/usr/bin/env python3
"""Stabsserver für das Stabsportal (Betrieb im Stabsraum, nur Python-Standardbibliothek).

Leistungen:
- liefert die Website aus (Ordner oberhalb von "werkzeuge")
- gemeinsamer Datenbestand aller Arbeitsplätze (SQLite-Datei), Abgleich alle 3 Sekunden
- liefert die interne Datenbasis automatisch aus (Ordner per --datenbasis), nur im internen Netz; ohne --datenbasis die mit der Seite gepackte Fassung daten/datenbasis.json
- Abrufweg für amtliche Dienste ohne Browser-Freigabe (Pegel NRW, BBK, Pegel-Vorhersage RLP), nur freigegebene Hosts
- KI-Zugang: leitet Anfragen an die Anthropic-API weiter, der Schlüssel bleibt auf dem Server (Umgebungsvariable ANTHROPIC_API_KEY)
- optional Kennwortschutz (Umgebungsvariable STABSPORTAL_KENNWORT, Benutzername beliebig)

Start:
    python3 werkzeuge/stabsserver.py --port 8080 --datenbasis /pfad/zu/Datenbasis
Dann im Browser: http://<rechnername>:8080
"""
import argparse, base64, datetime, http.server, json, os, socketserver, sqlite3, sys, threading, urllib.parse, urllib.request

VERSION = "1.0"
WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ERLAUBTE_HOSTS = {
    "hochwasser.rlp.de", "www.hochwasser.rlp.de", "www.hochwasserportal.nrw", "hochwasserportal.nrw", "warnung.bund.de",
    "www.dwd.de", "opendata.dwd.de", "maps.dwd.de", "www.pegelonline.wsv.de", "geodienste-wasser.rlp-umwelt.de", "api.brightsky.dev",
}
sperre = threading.Lock()
DATENBASIS_JSON = None


def db():
    c = sqlite3.connect(os.environ.get("STABSPORTAL_DB", os.path.join(WURZEL, "lagedaten.sqlite")))
    c.execute("CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, geaendert TEXT, stempel TEXT, json TEXT)")
    c.execute("CREATE INDEX IF NOT EXISTS i_stempel ON records(stempel)")
    return c


def jetzt():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=WURZEL, **kw)

    def log_message(self, fmt, *args):
        if "/api/records" not in (self.path or ""):
            sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))

    def berechtigt(self):
        kw = os.environ.get("STABSPORTAL_KENNWORT")
        if not kw:
            return True
        h = self.headers.get("Authorization", "")
        if h.startswith("Basic "):
            try:
                if base64.b64decode(h[6:]).decode().split(":", 1)[1] == kw:
                    return True
            except Exception:
                pass
        self.send_response(401)
        self.send_header("WWW-Authenticate", 'Basic realm="Stabsportal"')
        self.end_headers()
        return False

    def json_antwort(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if not self.berechtigt():
            return
        u = urllib.parse.urlparse(self.path)
        if u.path == "/api/status":
            return self.json_antwort({"dienst": "stabsportal", "version": VERSION, "ki": bool(os.environ.get("ANTHROPIC_API_KEY")), "datenbasis": DATENBASIS_JSON is not None})
        if u.path == "/api/records":
            seit = urllib.parse.parse_qs(u.query).get("seit", [""])[0]
            with sperre:
                c = db()
                rows = c.execute("SELECT json FROM records WHERE stempel > ? ORDER BY stempel", (seit,)).fetchall()
                stand = c.execute("SELECT max(stempel) FROM records").fetchone()[0] or ""
                c.close()
            return self.json_antwort({"stand": stand, "datensaetze": [json.loads(r[0]) for r in rows]})
        if u.path == "/api/proxy":
            return self.proxy(urllib.parse.parse_qs(u.query).get("url", [""])[0])
        if u.path == "/daten/datenbasis.json" and DATENBASIS_JSON is not None:
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(DATENBASIS_JSON)))
            self.end_headers()
            self.wfile.write(DATENBASIS_JSON)
            return
        if u.path.startswith("/lagedaten.sqlite") or u.path.startswith("/werkzeuge/"):
            self.send_error(403)
            return
        return super().do_GET()

    def do_POST(self):
        if not self.berechtigt():
            return
        u = urllib.parse.urlparse(self.path)
        laenge = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(laenge)
        if u.path == "/api/records":
            recs = json.loads(body)
            with sperre:
                c = db()
                for r in recs:
                    alt = c.execute("SELECT geaendert FROM records WHERE id = ?", (r["id"],)).fetchone()
                    if alt and (alt[0] or "") > (r.get("geaendert") or ""):
                        continue
                    c.execute("INSERT OR REPLACE INTO records VALUES (?,?,?,?)", (r["id"], r.get("geaendert"), jetzt(), json.dumps(r, ensure_ascii=False)))
                c.commit()
                c.close()
            return self.json_antwort({"ok": True, "anzahl": len(recs)})
        if u.path.startswith("/anthropic/"):
            return self.ki(u, body)
        self.send_error(404)

    def proxy(self, url):
        p = urllib.parse.urlparse(url)
        if p.scheme != "https" or p.hostname not in ERLAUBTE_HOSTS:
            return self.json_antwort({"fehler": "Host nicht freigegeben"}, 403)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Stabsportal/1.0"}), timeout=30) as r:
                b = r.read()
                self.send_response(200)
                self.send_header("Content-Type", r.headers.get("Content-Type", "application/octet-stream"))
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
        except Exception as e:
            self.json_antwort({"fehler": str(e)[:300]}, 502)

    def ki(self, u, body):
        key = os.environ.get("ANTHROPIC_API_KEY")
        if not key:
            return self.json_antwort({"type": "error", "error": {"type": "nicht_eingerichtet", "message": "Stabsserver ohne ANTHROPIC_API_KEY gestartet"}}, 503)
        ziel = "https://api.anthropic.com/" + u.path[len("/anthropic/"):] + (("?" + u.query) if u.query else "")
        kopf = {"x-api-key": key, "content-type": "application/json", "anthropic-version": self.headers.get("anthropic-version", "2023-06-01")}
        if self.headers.get("anthropic-beta"):
            kopf["anthropic-beta"] = self.headers["anthropic-beta"]
        req = urllib.request.Request(ziel, data=body, headers=kopf, method="POST")
        try:
            r = urllib.request.urlopen(req, timeout=600)
            code = r.status
        except urllib.error.HTTPError as e:
            r, code = e, e.code
        self.send_response(code)
        self.send_header("Content-Type", r.headers.get("Content-Type", "application/json"))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        while True:
            chunk = r.read1(8192) if hasattr(r, "read1") else r.read(8192)
            if not chunk:
                break
            self.wfile.write(chunk)
            self.wfile.flush()


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Stabsserver für das Stabsportal")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--bind", default="0.0.0.0")
    ap.add_argument("--datenbasis", help="Pfad zum Ordner Datenbasis (wird beim Start gepackt und an die Arbeitsplätze ausgeliefert)")
    a = ap.parse_args()
    if a.datenbasis:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from datenbasis_packen import packen
        DATENBASIS_JSON = json.dumps(packen(a.datenbasis), ensure_ascii=False, separators=(",", ":")).encode()
        print(f"Datenbasis gepackt: {len(DATENBASIS_JSON) // 1024} kB")
    db().close()
    print(f"Stabsportal läuft: http://{a.bind if a.bind != '0.0.0.0' else 'localhost'}:{a.port}  (KI: {'ja' if os.environ.get('ANTHROPIC_API_KEY') else 'nein'}, Kennwort: {'ja' if os.environ.get('STABSPORTAL_KENNWORT') else 'nein'})")
    Server((a.bind, a.port), Handler).serve_forever()
