#!/usr/bin/env python3
"""Straßennetz für die Karte packen: daten/strassen.json (wird von der Karte erst bei Bedarf geladen).

Quelle: ATKIS Basis-DLM, AX_Strassenachse (03_Karten/VRK/dlm_strassenachse.geojson),
© GeoBasis-DE / LVermGeo RLP, Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0).
Widmung (wdm): 1301 Bundesautobahn, 1303 Bundesstraße, 1305 Landesstraße, 1306 Kreisstraße,
1307 Gemeindestraße, 9997 sonstige (nicht klassifiziert).
Geometrie vereinfacht (Toleranz ca. 3 m), Koordinaten auf 5 Nachkommastellen (ca. 1 m).

Aufruf: python3 werkzeuge/strassen_packen.py <Datenbasis> daten/strassen.json
"""
import json, os, sys, datetime
from shapely.geometry import shape, mapping

KLASSE = {1301: "A", 1303: "B", 1305: "L", 1306: "K", 1307: "G", 9997: "S"}


def main(basis, ziel):
    gj = json.load(open(os.path.join(basis, "03_Karten", "VRK", "dlm_strassenachse.geojson"), encoding="utf-8"))
    aus = {"quelle": "ATKIS Basis-DLM Straßenachsen © GeoBasis-DE / LVermGeo RLP (dl-de/by-2-0)", "stand": datetime.date.today().isoformat(),
           "klassen": {"A": "Bundesautobahn", "B": "Bundesstraße", "L": "Landesstraße", "K": "Kreisstraße", "G": "Gemeindestraße", "S": "sonstige Straße/Weg"}, "s": []}
    for f in gj["features"]:
        p = f["properties"]; g = f.get("geometry")
        if not g:
            continue
        k = KLASSE.get(p.get("wdm"), "S")
        geo = shape(g).simplify(0.00003, preserve_topology=False)
        linien = [geo] if geo.geom_type == "LineString" else list(getattr(geo, "geoms", []))
        for l in linien:
            c = [[round(y, 5), round(x, 5)] for x, y in l.coords]
            if len(c) >= 2:
                aus["s"].append([k, p.get("bez") or "", p.get("nam") or "", c])
    json.dump(aus, open(ziel, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(aus["s"]), "Abschnitte ->", ziel, round(os.path.getsize(ziel) / 1e6, 1), "MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
