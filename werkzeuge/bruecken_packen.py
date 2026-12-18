#!/usr/bin/env python3
"""Brücken für die Karte des Stabsportals aufbereiten -> daten/bruecken.json

Grundlage: ATKIS Basis-DLM (AX_BauwerkImVerkehrsbereich, Bauwerksfunktion 1800-1808 Brücke, 1820 Steg,
1830 Hochstraße), © GeoBasis-DE / LVermGeo RLP, dl-de/by-2-0.
Ergänzt je Brücke:
  - welche Straße sie trägt (nächste Straßenachse, Basis-DLM),
  - was sie quert (Gewässerachse, Bahnstrecke oder Straße),
  - ob sie in einer Hochwassergefahrenfläche liegt (HWGK RLP HQ10/HQ100/HQextrem),
  - zulässiges Gewicht und Durchfahrtshöhe, falls im Straßennetz von Overture Maps hinterlegt
    (stammt aus OpenStreetMap, ODbL; Kennzeichen "ungeprüft").
Die amtliche Tragfähigkeit (Brückenbuch des Baulastträgers) ist nicht öffentlich: Lücke.

Aufruf: bruecken_packen.py <Datenbasis> <ziel.json> [overture_segment.parquet]
"""
import json, sys, math
from shapely.geometry import shape, Point
from shapely.strtree import STRtree

DB, ZIEL = sys.argv[1], sys.argv[2]
SEG = sys.argv[3] if len(sys.argv) > 3 else None
ART = {1800: "Brücke", 1801: "Mehrstöckige Brücke", 1802: "Bogenbrücke", 1803: "Fachwerkbrücke", 1804: "Hängebrücke", 1806: "Drehbrücke", 1807: "Hebebrücke", 1808: "Zugbrücke", 1820: "Steg", 1830: "Hochstraße"}
WDM = {1301: "A", 1303: "B", 1305: "L", 1306: "K", 1307: "G"}
KX = 111320 * math.cos(math.radians(50.75)); KY = 110570  # Meter je Grad

def lade(p):
    return json.load(open(f"{DB}/03_Karten/{p}", encoding="utf-8"))["features"]

def baum(feats, filt=lambda f: True):
    geoms, props = [], []
    for f in feats:
        if not f.get("geometry") or not filt(f): continue
        geoms.append(shape(f["geometry"])); props.append(f["properties"])
    return STRtree(geoms), geoms, props

def m(d_grad):  # Grad -> Meter (grob, für kleine Abstände)
    return d_grad * (KX + KY) / 2

br = [f for f in lade("VRK/dlm_bauwerke_linie.geojson") + lade("VRK/dlm_bauwerke_flaeche.geojson") if f["properties"].get("bwf") in ART]
print("Brücken im Ausschnitt:", len(br))
st_t, st_g, st_p = baum(lade("VRK/dlm_strassenachse.geojson"))
gw_t, gw_g, gw_p = baum(lade("DLM/dlm_gew01_linie.geojson"))
ba_t, ba_g, ba_p = baum(lade("VRK/dlm_bahnstrecken.geojson"))
we_t, we_g, we_p = baum(lade("DLM/dlm_wege.geojson"))
hq = {}
for s in ("hq10", "hq100", "hqextrem"):
    try: hq[s] = baum(lade(f"GEW/hwgk_{s}.geojson"))
    except FileNotFoundError: pass

# Overture: Segmente mit Brückenkennzeichen und Beschränkungen
ov = []
if SEG:
    import pyarrow.parquet as pq
    from shapely import wkb
    t = pq.read_table(SEG, columns=["id", "class", "road_flags", "access_restrictions", "geometry", "names"]).to_pylist()
    for r in t:
        fl = r.get("road_flags") or []
        if not any("is_bridge" in (x.get("values") or []) for x in fl): continue
        gew = hoch = None
        for a in r.get("access_restrictions") or []:
            for v in ((a.get("when") or {}).get("vehicle") or []):
                if v.get("dimension") == "weight" and v.get("comparison") in ("greater_than", "greater_than_equal") and a.get("access_type") == "denied":
                    gew = f"{v.get('value')} {v.get('unit') or 't'}"
                if v.get("dimension") == "height" and v.get("comparison") in ("greater_than", "greater_than_equal") and a.get("access_type") == "denied":
                    hoch = f"{v.get('value')} {v.get('unit') or 'm'}"
        ov.append((wkb.loads(r["geometry"]), gew, hoch, r["id"]))
    print("Overture-Brückensegmente:", len(ov), "mit Gewicht:", sum(1 for o in ov if o[1]), "mit Höhe:", sum(1 for o in ov if o[2]))
ov_t = STRtree([o[0] for o in ov]) if ov else None

out = []
for f in br:
    g = shape(f["geometry"]); p = f["properties"]
    c = g.centroid
    lin = g if g.geom_type in ("LineString", "MultiLineString") else g.exterior
    laenge = round(m(lin.length) if g.geom_type != "Polygon" else m(math.sqrt(g.area)), 0)
    # getragene Straße: nächste Achse innerhalb 12 m
    traegt = None
    i = st_t.nearest(c)
    if i is not None and m(st_g[i].distance(c)) <= 12:
        sp = st_p[i]; traegt = {"bez": sp.get("bez") or "", "nam": sp.get("nam") or "", "klasse": WDM.get(sp.get("wdm"), "S")}
    if not traegt:
        j = ba_t.nearest(c)
        if j is not None and m(ba_g[j].distance(c)) <= 12: traegt = {"bez": "", "nam": ba_p[j].get("nam") or "Bahnstrecke", "klasse": "Bahn"}
    if not traegt:
        j = we_t.nearest(c)
        if j is not None and m(we_g[j].distance(c)) <= 12: traegt = {"bez": "", "nam": we_p[j].get("nam") or "Weg", "klasse": "W"}
    # was wird gequert
    quert = []
    puffer = g.buffer(0.00008)
    for j in gw_t.query(puffer):
        if gw_g[j].intersects(puffer): quert.append(gw_p[j].get("nam") or "Gewässer"); break
    for j in ba_t.query(puffer):
        if ba_g[j].intersects(puffer): quert.append("Bahnstrecke"); break
    if not quert:
        for j in st_t.query(puffer):
            sp = st_p[j]
            if st_g[j].intersects(puffer) and m(st_g[j].distance(c)) > 4 and (not traegt or (sp.get("bez") or sp.get("nam")) != (traegt["bez"] or traegt["nam"])):
                quert.append(sp.get("bez") or sp.get("nam") or "Straße"); break
    stufe = None
    for s in ("hq10", "hq100", "hqextrem"):
        if s in hq:
            t, gg, _ = hq[s]
            if any(gg[k].intersects(g) for k in t.query(g)): stufe = s; break
    gew = hoch = ovid = None
    if ov_t is not None:
        for k in ov_t.query(g.buffer(0.00012)):
            if ov[k][0].distance(g) < 0.00012 and (ov[k][1] or ov[k][2]):
                gew, hoch, ovid = ov[k][1], ov[k][2], ov[k][3]; break
    lage = [[round(y, 5), round(x, 5)] for x, y in (list(lin.geoms)[0].coords if lin.geom_type == "MultiLineString" else lin.coords)]
    out.append({"id": p.get("objid"), "art": ART[p["bwf"]], "lat": round(c.y, 5), "lon": round(c.x, 5), "l": laenge, "linie": lage if len(lage) <= 40 else lage[::max(1, len(lage) // 40)],
                "traegt": traegt, "quert": quert, "hq": stufe, "gewicht": gew, "hoehe": hoch, "osm": ovid, "im_kreis": bool(p.get("im_kreis"))})

json.dump({"quelle": "ATKIS Basis-DLM © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0); Hochwassergefahrenkarten RLP; Gewicht/Höhe aus OpenStreetMap über Overture Maps (ODbL, ungeprüft)",
           "hinweis": "Amtliche Tragfähigkeit und Zustand stehen im Brückenbuch des Baulastträgers (LBM, Kreis, Gemeinde) und sind nicht öffentlich.",
           "bruecken": out}, open(ZIEL, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(len(out), "Brücken ->", ZIEL, "| im Kreis", sum(1 for b in out if b["im_kreis"]), "| in HQ-Fläche", sum(1 for b in out if b["hq"]), "| mit Gewicht", sum(1 for b in out if b["gewicht"]))
