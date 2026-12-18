#!/usr/bin/env python3
"""Stufe 3 für Kitas und Schulen ohne Anschrift: Anschrift über Namensabgleich aus Overture Maps
(nicht amtlich) holen und nur dann übernehmen, wenn diese Anschrift in den amtlichen Hauskoordinaten
RLP der gleichen Gemeinde existiert. Koordinate = amtliche Hauskoordinate. Herkunft wird vermerkt.

Aufruf: python3 werkzeuge/anschrift_aus_overture.py <Datenbasis> <HAUSKOORDINATEN_RP_hk.csv>
"""
import csv, glob, os, re, sys, unicodedata
import pyarrow.parquet as pq
sys.path.insert(0, os.path.dirname(__file__))
from koordinaten_ergaenzen import norm_str, zerlege
from gebaeude_hochwasser import utm32_zu_wgs84

STOP = {"kita", "kindertagesstaette", "kindergarten", "ev", "kath", "evangelische", "katholische", "kommunale", "kommunaler", "die", "der", "st", "fuer", "und", "kindertagesstatte", "schule", "grundschule", "gymnasium", "realschule", "plus", "gesamtschule", "drk", "integrative", "betriebskita", "kinder", "kindertagesstaette", "kindergarten", "haus", "foerderverein", "verein"}

def worte(s):
    s = unicodedata.normalize("NFKD", (s or "").lower()).encode("ascii", "ignore").decode()
    s = s.replace("kita", " kita ")
    return {w for w in re.findall(r"[a-z]{3,}", s) if w not in STOP}

def main():
    basis, hk_csv = sys.argv[1], sys.argv[2]
    gem = {r["ags"]: r["name"] for r in csv.DictReader(open(os.path.join(basis, "00_Stamm", "gemeinden.csv"), encoding="utf-8-sig"), delimiter=";")}
    adr = {}
    for r in csv.DictReader(open(hk_csv, encoding="utf-8"), delimiter=";"):
        if r["kreisschl"] == "32" and r["regbezschl"] == "1":
            adr[("07132" + r["gmdschl"], norm_str(r["str"]), r["hnr"], (r["adz"] or "").lower())] = (float(r["ostwert"]), float(r["nordwert"]))
    ov = pq.read_table(glob.glob(os.path.join(basis, "04_Quellen_Rohdaten", "Overture", "overture_places_*.parquet"))[0], columns=["id", "names", "addresses", "confidence"]).to_pylist()
    kand = []
    for o in ov:
        n = (o.get("names") or {}).get("primary") or ""
        a = (o.get("addresses") or [{}])[0] or {}
        if n and a.get("freeform"):
            kand.append((worte(n), n, a.get("freeform"), (a.get("locality") or ""), o["id"]))
    PFLICHT = {"KIT_kitas.csv": ("kita", "kinder", "kindergarten", "kindertagesst", "krippe"), "SCH_schulen.csv": ("schule", "gymnas", "realschule", "gesamtschule")}
    for datei in ("KIT_kitas.csv", "SCH_schulen.csv"):
        p = os.path.join(basis, "01_Kategorien", datei)
        rows = list(csv.DictReader(open(p, encoding="utf-8-sig"), delimiter=";")); felder = list(rows[0].keys()); n = 0
        for r in rows:
            if (r.get("lat") or "").strip():
                continue
            ags = r["ags"] if r.get("ags", "").startswith("07132") else next((a for a, x in gem.items() if x == r["ortsgemeinde"]), "")
            # Ortsnamen sind kein Erkennungsmerkmal (sonst passt jede Kita im Ort)
            orts = worte(r.get("ortsgemeinde")) | worte(r.get("ort")) | worte(gem.get(ags, "")) | {"sieg", "westerwald", "hamm", "wissen"}
            w = (worte(r["name"]) | worte(r.get("ortsteil"))) - orts
            if not w or not ags:
                continue
            best = None
            for kw, name, ff, ort, oid in kand:
                if not any(x in name.lower() for x in PFLICHT[datei]):
                    continue  # nur Orte, die laut Name eine Kita bzw. Schule sind
                s = len(w & (kw - orts))
                z = zerlege(ff)
                if s and z and ((ags, z[0], z[1], z[2]) in adr or (ags, z[0], z[1], "") in adr):
                    if not best or s > best[0]:
                        best = (s, name, ff, oid, adr.get((ags, z[0], z[1], z[2])) or adr.get((ags, z[0], z[1], "")))
            if best and best[0] >= 1:
                r["_kand"] = best
        nutz = {}
        for r in rows:
            if "_kand" in r: nutz.setdefault(r["_kand"][3], []).append(r)
        for r in rows:
            best = r.pop("_kand", None)
            if best and len(nutz[best[3]]) > 1:
                best = None
            if best:
                la, lo = utm32_zu_wgs84(*best[4])
                r["lat"], r["lon"] = f"{la:.6f}", f"{lo:.6f}"
                if not r.get("strasse"):
                    r["strasse"] = best[2]
                r["koord_quelle"] = f"Hauskoordinaten RLP © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0); Anschrift über Namensabgleich aus Overture Maps (nicht amtlich, {best[1]})"
                r["koord_genauigkeit"] = "Hauskoordinate, Anschrift ungeprüft"
                r["zweitquelle_url"] = r.get("zweitquelle_url") or f"overture:{best[3]}"
                n += 1
        with open(p, "w", encoding="utf-8-sig", newline="") as f:
            wr = csv.DictWriter(f, fieldnames=felder, delimiter=";"); wr.writeheader(); wr.writerows(rows)
        print(datei, n, "ergänzt; ohne Koordinate:", sum(1 for r in rows if not r["lat"].strip()))

if __name__ == "__main__":
    main()
