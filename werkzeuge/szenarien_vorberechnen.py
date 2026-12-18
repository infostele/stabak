#!/usr/bin/env python3
"""Vorberechnung für Was-wäre-wenn-Szenarien und Resilienz-Kennzahlen des Stabsportals.

Liest aus dem Ordner „Datenbasis“:
  03_Karten/VRK/dlm_strassenachse.geojson   (ATKIS Basis-DLM, Straßenachsen)
  03_Karten/GEW/hwgk_hq10|hq100|hqextrem.geojson (Hochwassergefahrenkarten RLP, Überflutungsflächen)
  03_Karten/DLM/dlm_ortslagen.geojson       (Ortslagen, Basis-DLM)
  03_Karten/STAMM/wohnplaetze.geojson       (Wohnplatzverzeichnis LVermGeo)
  03_Karten/Grenzen/*.geojson, 00_Stamm/gemeinden.csv

Schreibt 07_Auswertungen/Szenario_Grundlagen.json:
  - Straßengraph (Knoten, Kanten mit Länge, Widmung, Name, Hochwasser-Kennzeichen)
  - Wohnplätze mit Einwohnern, Gemeinde, nächstem Knoten, Lage in HQ-Flächen
  - je Gemeinde: Anteil der Ortslagenfläche in HQ10/HQ100/HQextrem

Aufruf: python3 szenarien_vorberechnen.py /pfad/Datenbasis
Benötigt: shapely (pip install shapely)
"""
import csv, json, math, sys, os
from datetime import datetime, timezone
from shapely.geometry import shape, LineString, Point
from shapely.strtree import STRtree
from shapely.ops import unary_union
from shapely.prepared import prep

HQ = [("hq10", 1), ("hq100", 2), ("hqextrem", 4)]


def lade(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def laenge_m(coords):
    s = 0.0
    for (x1, y1), (x2, y2) in zip(coords, coords[1:]):
        dx = (x2 - x1) * 111320 * math.cos(math.radians((y1 + y2) / 2))
        dy = (y2 - y1) * 110540
        s += math.hypot(dx, dy)
    return s


def flaechenmass(g):
    # Für Anteile genügt eine lokale Verzerrungskorrektur (Breite ~50,7°)
    return g.area * math.cos(math.radians(50.75))


def main(basis):
    k = lambda *p: os.path.join(basis, *p)
    print("Lese Hochwasserflächen …")
    hq_geo = {}
    for name, bit in HQ:
        fs = lade(k("03_Karten", "GEW", f"hwgk_{name}.geojson"))["features"]
        geoms = [shape(f["geometry"]).buffer(0) for f in fs]
        hq_geo[name] = geoms
    hq_baum = {n: STRtree(g) for n, g in hq_geo.items()}

    def in_hq(geom):
        m = 0
        for name, bit in HQ:
            for i in hq_baum[name].query(geom):
                if hq_geo[name][i].intersects(geom):
                    m |= bit
                    break
        return m

    def linien_m(g):
        if g.is_empty:
            return 0.0
        if g.geom_type == "LineString":
            return laenge_m(list(g.coords))
        if hasattr(g, "geoms"):
            return sum(linien_m(x) for x in g.geoms)
        return 0.0

    # Straße gilt als unpassierbar, wenn mindestens MIN_UEBERFLUTET_M ihrer Achse in der Fläche liegen
    # (oder die ganze Kante, wenn sie kürzer ist)
    MIN_UEBERFLUTET_M = 25

    def kante_hq(ls, laenge):
        m = 0
        for name, bit in HQ:
            drin = 0.0
            for i in hq_baum[name].query(ls):
                p = hq_geo[name][i]
                if p.intersects(ls):
                    drin += linien_m(p.intersection(ls))
            if drin >= min(MIN_UEBERFLUTET_M, 0.8 * laenge):
                m |= bit
        return m

    kreis = unary_union([shape(f["geometry"]) for f in lade(k("03_Karten", "Grenzen", "kreis_altenkirchen.geojson"))["features"]])
    kreis_p = prep(kreis)
    gem_fs = lade(k("03_Karten", "Grenzen", "gemeinden_altenkirchen.geojson"))["features"]
    gemeinden = []
    for f in gem_fs:
        p = f["properties"]
        ags = "07132" + str(p.get("gmdesch", ""))[3:]
        gemeinden.append((ags, p.get("gemeinde") or p.get("name") or ags, shape(f["geometry"]).buffer(0)))
    gem_baum = STRtree([g for _, _, g in gemeinden])

    def gemeinde_von(pt):
        for i in gem_baum.query(pt):
            if gemeinden[i][2].contains(pt):
                return gemeinden[i][0]
        return ""

    print("Baue Straßengraph …")
    fs = lade(k("03_Karten", "VRK", "dlm_strassenachse.geojson"))["features"]
    knoten, knoten_idx, kanten = [], {}, []

    def kn(c):
        key = (round(c[0], 5), round(c[1], 5))
        if key not in knoten_idx:
            knoten_idx[key] = len(knoten)
            knoten.append(list(key))
        return knoten_idx[key]

    for f in fs:
        g = f["geometry"]
        teile = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        p = f["properties"]
        for c in teile:
            if len(c) < 2:
                continue
            a, b = kn(c[0]), kn(c[-1])
            if a == b:
                continue
            ls = LineString(c)
            lm = laenge_m(c)
            m = kante_hq(ls, lm)
            e = {"a": a, "b": b, "l": round(lm), "w": p.get("wdm"), "n": p.get("bez") or p.get("nam") or ""}
            if m:
                e["hq"] = m
                e["g"] = [[round(x, 5), round(y, 5)] for x, y in ls.simplify(0.00005).coords]
            kanten.append(e)

    # Ausgänge: Knoten außerhalb des Kreises an überörtlichen Straßen (A, B, L, K)
    ausserhalb = set()
    for e in kanten:
        if e["w"] in (1301, 1303, 1305, 1306):
            for n in (e["a"], e["b"]):
                if not kreis_p.contains(Point(knoten[n])):
                    ausserhalb.add(n)
    print(f"  {len(knoten)} Knoten, {len(kanten)} Kanten, {len(ausserhalb)} Ausgänge, {sum(1 for e in kanten if e.get('hq'))} Kanten in HQ-Flächen")

    # Nächster Knoten (einfaches Raster)
    raster = {}
    for i, (x, y) in enumerate(knoten):
        raster.setdefault((int(x * 100), int(y * 100)), []).append(i)

    def naechster(x, y, max_m=2000):
        best, bd = None, 1e18
        cx, cy = int(x * 100), int(y * 100)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for i in raster.get((cx + dx, cy + dy), []):
                    d = laenge_m([(x, y), tuple(knoten[i])])
                    if d < bd:
                        best, bd = i, d
        return (best, round(bd)) if bd <= max_m else (None, None)

    def zugaenge(x, y, radius_m=400, max_n=25):
        # Knoten im Umkreis des Wohnplatzes: der Ort gilt als erreichbar, wenn einer davon erreichbar ist
        cx, cy = int(x * 100), int(y * 100)
        kand = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for i in raster.get((cx + dx, cy + dy), []):
                    d = laenge_m([(x, y), tuple(knoten[i])])
                    if d <= radius_m:
                        kand.append((d, i))
        kand.sort()
        return [i for _, i in kand[:max_n]]

    print("Wohnplätze …")
    wps = []
    for f in lade(k("03_Karten", "STAMM", "wohnplaetze.geojson"))["features"]:
        p = f["properties"]
        if not p.get("im_kreis"):
            continue
        if ", Stadt" in (p.get("gemeinde_gemeindeteile") or ""):
            continue  # Summenzeile der Stadt, Teile sind einzeln enthalten
        x, y = f["geometry"]["coordinates"][:2]
        pt = Point(x, y)
        n, d = naechster(x, y)
        zug = zugaenge(x, y)
        wps.append({"zugang": zug, "name": p.get("name_gn") or p.get("gemeinde_gemeindeteile"), "ew": p.get("att_ewz_int") or 0, "ags": gemeinde_von(pt),
                    "vg": p.get("verbandsgemeinde", ""), "lat": round(y, 5), "lon": round(x, 5), "knoten": n, "abstand_m": d, "hq": in_hq(pt)})

    print("Ortslagen in Hochwasserflächen je Gemeinde …")
    ol = [shape(f["geometry"]).buffer(0) for f in lade(k("03_Karten", "DLM", "dlm_ortslagen.geojson"))["features"]]
    ol_union = unary_union(ol)
    hq_union = {n: unary_union(g) for n, g in hq_geo.items()}
    ew = {}
    with open(k("00_Stamm", "gemeinden.csv"), encoding="utf-8-sig") as f:
        for r in csv.DictReader(f, delimiter=";"):
            ew[r["ags"]] = int(r["einwohner"] or 0)
    je_gem = {}
    for ags, name, g in gemeinden:
        o = ol_union.intersection(g)
        fo = flaechenmass(o)
        z = {"ortslage_km2": round(fo * 111320 * 110540 / 1e6, 3)}
        for n, _ in HQ:
            a = flaechenmass(o.intersection(hq_union[n])) if fo > 0 else 0
            z[n + "_anteil"] = round(a / fo, 4) if fo > 0 else 0
            z[n + "_ew_schaetzung"] = round(ew.get(ags, 0) * (a / fo)) if fo > 0 else 0
        je_gem[ags] = z

    aus = {
        "erstellt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "hinweis": "Abgeleitet aus ATKIS Basis-DLM, Hochwassergefahrenkarten RLP (Überflutungsflächen), Wohnplatzverzeichnis LVermGeo. "
                   "Annahmen: Straße gilt als nicht befahrbar, wenn mindestens 25 m ihrer Achse in der Überflutungsfläche liegen; ein Wohnplatz gilt als abgeschnitten, wenn kein Straßenknoten im Umkreis von 400 m mehr von außerhalb des Kreises erreichbar ist; Fahrzeit nach Widmung (A 100, B 70, L 60, K 50, Gemeindestraße 30, sonst 20 km/h), keine Sonderrechte. "
                   "Einwohnerschätzung = Einwohner der Gemeinde × Anteil der Ortslagenfläche in der Gefahrenfläche. Alles Planungsnäherungen, keine Lagemeldung.",
        "geschwindigkeit_kmh": {"1301": 100, "1303": 70, "1305": 60, "1306": 50, "1307": 30, "sonst": 20},
        "knoten": knoten,
        "kanten": kanten,
        "ausgaenge": sorted(ausserhalb),
        "wohnplaetze": wps,
        "gemeinden": je_gem,
    }
    ziel = k("07_Auswertungen", "Szenario_Grundlagen.json")
    with open(ziel, "w", encoding="utf-8") as f:
        json.dump(aus, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Geschrieben: {ziel} ({os.path.getsize(ziel) // 1024} kB)")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
