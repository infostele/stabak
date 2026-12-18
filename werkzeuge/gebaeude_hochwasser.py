#!/usr/bin/env python3
"""Gebäude in den Hochwassergefahrenflächen (HQ10, HQ100, HQextrem) je Gemeinde zählen.

Quelle Gebäude: Hausumringe Rheinland-Pfalz (HU), LVermGeo RLP, Open Data,
Lizenz Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0).
Download (ganzes Land, ca. 330 MB):
    https://geobasis-rlp.de/data/hu/current/zip/HAUSUMRINGE_RP.zip
Quelle Flächen: Hochwassergefahrenkarten RLP (03_Karten/GEW/hwgk_*.geojson, aus abruf_wasser_rlp.py).

Ein Gebäude gilt als betroffen, wenn sein Umriss die Überflutungsfläche berührt.
Das ist eine Obergrenze: Ein Gebäude am Rand der Fläche kann trocken bleiben.

Aufruf:
    python3 werkzeuge/gebaeude_hochwasser.py /pfad/zu/gebaeude_hu.shp /pfad/zu/Datenbasis
Braucht: pyshp, shapely.
"""
import csv, datetime, json, math, os, sys
import shapefile
from shapely.geometry import shape, Polygon
from shapely.strtree import STRtree
from shapely.ops import unary_union

KREIS = "07132"
QUELLE = "Hausumringe RP © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0); Hochwassergefahrenkarten © Wasserwirtschaftsverwaltung RLP"
STUFEN = ["hq10", "hq100", "hqextrem"]


def utm32_zu_wgs84(e, n):
    """ETRS89/UTM 32N -> Breite, Länge (Krüger-Reihe, genauer als 1 mm)."""
    a, f = 6378137.0, 1 / 298.257222101
    k0, e0, lon0 = 0.9996, 500000.0, math.radians(9.0)
    nn = f / (2 - f)
    A = a / (1 + nn) * (1 + nn**2 / 4 + nn**4 / 64)
    b = [0, nn / 2 - 2 * nn**2 / 3 + 37 * nn**3 / 96, nn**2 / 48 + nn**3 / 15, 17 * nn**3 / 480]
    d = [0, 2 * nn - 2 * nn**2 / 3 - 2 * nn**3, 7 * nn**2 / 3 - 8 * nn**3 / 5, 56 * nn**3 / 15]
    xi = n / (k0 * A)
    eta = (e - e0) / (k0 * A)
    xi_ = xi - sum(b[j] * math.sin(2 * j * xi) * math.cosh(2 * j * eta) for j in range(1, 4))
    eta_ = eta - sum(b[j] * math.cos(2 * j * xi) * math.sinh(2 * j * eta) for j in range(1, 4))
    chi = math.asin(math.sin(xi_) / math.cosh(eta_))
    lat = chi + sum(d[j] * math.sin(2 * j * chi) for j in range(1, 4))
    lon = lon0 + math.atan2(math.sinh(eta_), math.cos(xi_))
    return math.degrees(lat), math.degrees(lon)


def gruppe(k):
    k = int(k) if k.isdigit() else 0
    if 1000 <= k < 1300 or k in (2310, 2320): return "Wohnen"
    if 1300 <= k < 1400: return "Freizeit und Gartenhaus"
    if 2000 <= k < 2400: return "Wirtschaft und Gewerbe"
    if 2400 <= k < 2500: return "Verkehr und Garagen"
    if 2500 <= k < 2700: return "Ver- und Entsorgung"
    if 2700 <= k < 2800: return "Land- und Forstwirtschaft"
    if 3000 <= k < 4000: return "Öffentlich"
    return "Sonstiges"


def main():
    shp, basis = sys.argv[1], sys.argv[2]
    funktionen = json.load(open(os.path.join(os.path.dirname(__file__), "alkis_gebaeudefunktion.json"), encoding="utf-8"))
    gem = {r["ags"]: r for r in csv.DictReader(open(os.path.join(basis, "00_Stamm", "gemeinden.csv"), encoding="utf-8-sig"), delimiter=";")}

    flaechen = {}
    for st in STUFEN:
        gj = json.load(open(os.path.join(basis, "03_Karten", "GEW", f"hwgk_{st}.geojson"), encoding="utf-8"))
        geoms = [shape(f["geometry"]).buffer(0) for f in gj["features"] if f.get("geometry")]
        flaechen[st] = STRtree(geoms), geoms
        print(st, len(geoms), "Flächen", flush=True)

    r = shapefile.Reader(shp, encoding="utf-8")
    i_ags = [f[0] for f in r.fields[1:]].index("AGS")
    i_oi = [f[0] for f in r.fields[1:]].index("OI")
    i_gfk = [f[0] for f in r.fields[1:]].index("GFK")
    gesamt, betroffen = {}, []
    n = 0
    for i, rec in enumerate(r.iterRecords()):
        if not rec[i_ags].startswith(KREIS):
            continue
        n += 1
        ags = rec[i_ags][:8]
        gfk = rec[i_gfk] or ""
        fk = gfk.split("_")[-1] if "_" in gfk else gfk
        gr = gruppe(fk)
        g = gesamt.setdefault(ags, {"gebaeude": 0, "wohngebaeude": 0, **{f"{s}_{t}": 0 for s in STUFEN for t in ("gebaeude", "wohngebaeude", "heime")}})
        g["gebaeude"] += 1
        if gr == "Wohnen": g["wohngebaeude"] += 1
        pts = r.shape(i).points
        if len(pts) < 3:
            continue
        ll = [utm32_zu_wgs84(x, y) for x, y in pts]
        poly = Polygon([(lo, la) for la, lo in ll]).buffer(0)
        stufe = None
        for st in STUFEN:
            tree, geoms = flaechen[st]
            # Flächen sind gestuft: was bei HQ10 nass ist, zählt auch bei HQ100 und HQextrem
            if stufe or any(geoms[j].intersects(poly) for j in tree.query(poly)):
                stufe = stufe or st
                g[f"{st}_gebaeude"] += 1
                if gr == "Wohnen": g[f"{st}_wohngebaeude"] += 1
                if fk in ("1020", "1021", "1022", "1023", "1024"): g[f"{st}_heime"] += 1
        if stufe:
            c = poly.centroid
            flaeche = Polygon(pts).area
            betroffen.append({"oi": rec[i_oi], "ags": ags, "ortsgemeinde": gem.get(ags, {}).get("name", ""),
                              "funktion_schluessel": fk, "funktion": funktionen.get(fk, ""), "gruppe": gr,
                              "grundflaeche_m2": round(flaeche), "hq_stufe": stufe,
                              "lat": round(c.y, 6), "lon": round(c.x, 6)})
        if n % 10000 == 0:
            print(f"  {n} Gebäude im Kreis geprüft, {len(betroffen)} betroffen", flush=True)

    heute = datetime.date.today().isoformat()
    ziel = os.path.join(basis, "07_Auswertungen")
    os.makedirs(ziel, exist_ok=True)
    with open(os.path.join(ziel, "Gebaeude_in_Hochwassergefahrenflaechen.csv"), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, delimiter=";", fieldnames=list(betroffen[0].keys()) + ["stand", "quelle"])
        w.writeheader()
        for b in betroffen:
            w.writerow({**b, "stand": heute, "quelle": QUELLE})
    with open(os.path.join(ziel, "Gebaeude_Hochwasser_je_Gemeinde.csv"), "w", encoding="utf-8-sig", newline="") as f:
        felder = ["ags", "ortsgemeinde", "verbandsgemeinde", "gebaeude", "wohngebaeude"] + [f"{s}_{t}" for s in STUFEN for t in ("gebaeude", "wohngebaeude", "heime")] + ["stand", "quelle"]
        w = csv.DictWriter(f, delimiter=";", fieldnames=felder)
        w.writeheader()
        for ags in sorted(gesamt):
            w.writerow({"ags": ags, "ortsgemeinde": gem.get(ags, {}).get("name", ""), "verbandsgemeinde": gem.get(ags, {}).get("verbandsgemeinde", ""),
                        **gesamt[ags], "stand": heute, "quelle": QUELLE})
    summe = {k: sum(g[k] for g in gesamt.values()) for k in next(iter(gesamt.values()))}
    print("Gebäude im Kreis:", n, summe)


if __name__ == "__main__":
    main()
